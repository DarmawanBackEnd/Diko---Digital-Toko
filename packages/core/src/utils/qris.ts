// Utilitas murni QRIS EMVCo Bank Indonesia (100% Offline, tanpa dependency eksternal)
// Mengubah payload QRIS Statis (Tag 01 = '11') menjadi QRIS Dinamis bernominal otomatis (Tag 01 = '12' + Tag 54)
// beserta perhitungan ulang checksum CRC-16/CCITT-FALSE (Tag 63).

export interface QrisTlvTag {
  tag: string;
  value: string;
}

export interface QrisValidationResult {
  valid: boolean;
  error?: string;
  merchantName?: string;
  merchantCity?: string;
  isStatic?: boolean;
  currency?: string;
  existingAmount?: number;
}

export interface DynamicQrisResult {
  payload: string;
  merchantName: string;
  merchantCity: string;
  amount: number;
  crc: string;
}

/**
 * Menghitung checksum CRC-16/CCITT-FALSE sesuai spesifikasi EMVCo QR Code.
 * Poly: 0x1021, Init: 0xFFFF, tanpa refleksi input/output, Final XOR: 0x0000.
 * Test vector standar: computeCrc16Ccitt('123456789') === '29B1'.
 */
export function computeCrc16Ccitt(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Mem-parsing string TLV root-level EMVCo (2 digit tag + 2 digit panjang + value).
 * Mengembalikan null apabila struktur tidak valid atau panjang terpotong.
 */
export function parseQrisTlv(payload: string): QrisTlvTag[] | null {
  const tags: QrisTlvTag[] = [];
  let cursor = 0;

  while (cursor < payload.length) {
    if (cursor + 4 > payload.length) {
      return null;
    }
    const tag = payload.slice(cursor, cursor + 2);
    const lenStr = payload.slice(cursor + 2, cursor + 4);
    if (!/^\d{2}$/.test(lenStr)) {
      return null;
    }
    const len = parseInt(lenStr, 10);
    const valueStart = cursor + 4;
    const valueEnd = valueStart + len;
    if (valueEnd > payload.length) {
      return null;
    }
    const value = payload.slice(valueStart, valueEnd);
    tags.push({ tag, value });
    cursor = valueEnd;
  }

  return tags.length > 0 ? tags : null;
}

function serializeTlv(tag: string, value: string): string {
  if (value.length > 99) {
    throw new Error(`Panjang value untuk tag EMVCo "${tag}" melebihi 99 karakter.`);
  }
  return `${tag}${String(value.length).padStart(2, '0')}${value}`;
}

/**
 * Memvalidasi payload string QRIS Statis/Dinamis standar EMVCo Bank Indonesia.
 */
export function validateQrisPayload(rawPayload: string): QrisValidationResult {
  const trimmed = rawPayload.trim();
  if (!trimmed) {
    return { valid: false, error: 'Payload QRIS tidak boleh kosong.' };
  }

  const tags = parseQrisTlv(trimmed);
  if (!tags) {
    return {
      valid: false,
      error: 'Format TLV EMVCo tidak valid atau string QRIS terpotong.',
    };
  }

  const tag00 = tags.find((t) => t.tag === '00');
  if (!tag00 || tag00.value !== '01') {
    return {
      valid: false,
      error: 'Header EMVCo (Tag 00) harus bernilai "01".',
    };
  }

  const tag58 = tags.find((t) => t.tag === '58');
  if (!tag58 || tag58.value !== 'ID') {
    return {
      valid: false,
      error: 'Kode negara QRIS (Tag 58) harus "ID" (Indonesia).',
    };
  }

  const tag59 = tags.find((t) => t.tag === '59');
  if (!tag59 || tag59.value.trim().length === 0) {
    return {
      valid: false,
      error: 'Nama merchant (Tag 59) tidak ditemukan di payload QRIS.',
    };
  }

  const lastTag = tags[tags.length - 1];
  if (!lastTag || lastTag.tag !== '63' || !/^[0-9A-Fa-f]{4}$/.test(lastTag.value)) {
    return {
      valid: false,
      error: 'Tag checksum CRC-16 (Tag 63) tidak valid atau tidak berada di akhir payload.',
    };
  }

  const bodyWithoutCrc = trimmed.slice(0, -4);
  const expectedCrc = computeCrc16Ccitt(bodyWithoutCrc);
  const actualCrc = lastTag.value.toUpperCase();
  if (expectedCrc !== actualCrc) {
    return {
      valid: false,
      error: `Checksum CRC-16 tidak cocok (diharapkan ${expectedCrc}, ditemukan ${actualCrc}). Pastikan string QRIS disalin utuh.`,
    };
  }

  const tag01 = tags.find((t) => t.tag === '01');
  const tag53 = tags.find((t) => t.tag === '53');
  const tag54 = tags.find((t) => t.tag === '54');
  const tag60 = tags.find((t) => t.tag === '60');

  let existingAmount: number | undefined;
  if (tag54 && /^\d+(\.\d+)?$/.test(tag54.value)) {
    const parsedAmount = Math.round(Number(tag54.value));
    if (Number.isFinite(parsedAmount) && parsedAmount > 0) {
      existingAmount = parsedAmount;
    }
  }

  return {
    valid: true,
    merchantName: tag59.value.trim(),
    merchantCity: tag60?.value.trim() || 'INDONESIA',
    isStatic: tag01 ? tag01.value === '11' : true,
    currency: tag53?.value || '360',
    existingAmount,
  };
}

/**
 * Mengonversi payload QRIS statis menjadi QRIS dinamis bernominal otomatis (100% lokal / offline).
 * - Mengubah Tag 01 menjadi '12' (Dynamic QR)
 * - Menghapus Tag 54 lama (jika ada) & menyisipkan Tag 54 baru berupa integer Rupiah
 * - Menghitung ulang CRC-16/CCITT-FALSE pada Tag 63
 */
export function buildDynamicQris(
  staticPayload: string,
  amountRupiah: number
): DynamicQrisResult {
  const amount = Math.round(amountRupiah);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Nominal QRIS harus berupa angka bulat positif lebih dari 0.');
  }

  const trimmed = staticPayload.trim();
  const validation = validateQrisPayload(trimmed);
  if (!validation.valid) {
    throw new Error(validation.error || 'Payload QRIS statis tidak valid.');
  }

  const tags = parseQrisTlv(trimmed);
  if (!tags) {
    throw new Error('Gagal membaca struktur TLV payload QRIS.');
  }

  // Buang Tag 54 lama (jika ada) dan Tag 63 lama sebelum dibangun ulang
  const filtered = tags.filter((t) => t.tag !== '54' && t.tag !== '63');

  // Pastikan Tag 01 bernilai '12' (Dynamic)
  const tag01Idx = filtered.findIndex((t) => t.tag === '01');
  if (tag01Idx >= 0) {
    filtered[tag01Idx] = { tag: '01', value: '12' };
  } else {
    const tag00Idx = filtered.findIndex((t) => t.tag === '00');
    filtered.splice(tag00Idx >= 0 ? tag00Idx + 1 : 0, 0, { tag: '01', value: '12' });
  }

  // Sisipkan Tag 54 (Transaction Amount) setelah Tag 53, atau sebelum Tag 58 jika Tag 53 absen
  const amountTag: QrisTlvTag = { tag: '54', value: String(amount) };
  const tag53Idx = filtered.findIndex((t) => t.tag === '53');
  if (tag53Idx >= 0) {
    filtered.splice(tag53Idx + 1, 0, amountTag);
  } else {
    const tag58Idx = filtered.findIndex((t) => t.tag === '58');
    if (tag58Idx >= 0) {
      filtered.splice(tag58Idx, 0, amountTag);
    } else {
      filtered.push(amountTag);
    }
  }

  const bodyWithoutCrc =
    filtered.map((t) => serializeTlv(t.tag, t.value)).join('') + '6304';
  const crc = computeCrc16Ccitt(bodyWithoutCrc);
  const payload = bodyWithoutCrc + crc;

  return {
    payload,
    merchantName: validation.merchantName || 'MERCHANT',
    merchantCity: validation.merchantCity || 'INDONESIA',
    amount,
    crc,
  };
}

/**
 * Membangun contoh payload QRIS Statis EMVCo yang 100% valid secara struktur & CRC-16
 * untuk kebutuhan uji coba / simulasi di Backoffice sebelum mengunggah QRIS bank asli.
 */
export function buildSampleStaticQris(
  merchantName: string,
  merchantCity: string = 'JAKARTA'
): string {
  const cleanName =
    merchantName
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9 .,'&-]/g, '')
      .slice(0, 25) || 'TOKO DIKO DEMO';
  const cleanCity =
    merchantCity
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9 ]/g, '')
      .slice(0, 15) || 'JAKARTA';

  const merchantAccountSub =
    serializeTlv('00', 'ID.CO.QRIS.WWW') +
    serializeTlv('01', '936000000000000001') +
    serializeTlv('02', 'ID1020304050607') +
    serializeTlv('03', 'UMI');

  const tags: QrisTlvTag[] = [
    { tag: '00', value: '01' },
    { tag: '01', value: '11' },
    { tag: '51', value: merchantAccountSub },
    { tag: '52', value: '5812' },
    { tag: '53', value: '360' },
    { tag: '58', value: 'ID' },
    { tag: '59', value: cleanName },
    { tag: '60', value: cleanCity },
    { tag: '61', value: '10110' },
  ];

  const bodyWithoutCrc =
    tags.map((t) => serializeTlv(t.tag, t.value)).join('') + '6304';
  return bodyWithoutCrc + computeCrc16Ccitt(bodyWithoutCrc);
}

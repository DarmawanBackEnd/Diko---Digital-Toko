// Engine Notifikasi WhatsApp Otomatis Khusus Owner — Server-Side Diko Backoffice
// Mendukung 3 provider via environment variables Vercel:
// 1. simulation (default Rp 0 — mencatat log & pratinjau pesan tanpa kirim keluar)
// 2. fonnte (FONNTE_TOKEN — tercepat untuk uji coba/skala awal 1-30 toko)
// 3. meta_cloud (META_WA_ACCESS_TOKEN + META_WA_PHONE_NUMBER_ID — resmi Meta, 0% risiko banned)

import { formatRupiah, type MutasiKasShift } from '@kasir-pintar/core';

export type WhatsappProvider = 'simulation' | 'fonnte' | 'meta_cloud';
export type WhatsappEventType = 'test' | 'shift_close' | 'tx_void';
export type WhatsappSendStatus = 'sent' | 'simulated' | 'failed';

export interface WhatsappProviderInfo {
  provider: WhatsappProvider;
  label: string;
  isLive: boolean;
  envHint: string;
}

export interface ShiftCloseNotifyPayload {
  deviceKode: string;
  kasirNama: string;
  dibukaPada: string;
  ditutupPada: string;
  kasAwal: number;
  totalTunai: number;
  totalQris: number;
  totalKasMasuk: number;
  totalKasKeluar: number;
  totalEkspektasi: number;
  kasAkhir: number;
  selisih: number;
  jumlahTransaksi: number;
  mutasiKas?: MutasiKasShift[];
}

export interface TxVoidNotifyPayload {
  nomorStruk: string;
  total: number;
  metodeBayar: 'tunai' | 'qris';
  kasirNama: string;
  voidOleh: string;
  voidAlasan: string;
  waktu: string;
}

export interface SendWhatsappResult {
  ok: boolean;
  provider: WhatsappProvider;
  status: WhatsappSendStatus;
  error?: string;
}

/**
 * Normalisasi nomor HP Indonesia ke format internasional E.164 tanpa '+' (mis. 0812-3456 -> 628123456).
 * Mengembalikan string kosong bila jumlah digit tidak valid.
 */
export function normalizeIndonesianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  const normalized = digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
  if (normalized.length < 10 || normalized.length > 15) return '';
  return normalized;
}

/**
 * Deteksi provider WhatsApp aktif dari environment variables server tanpa pernah mengekspos secret token.
 */
export function getActiveWhatsappProviderInfo(): WhatsappProviderInfo {
  const explicit = (process.env.WA_PROVIDER || '').trim().toLowerCase();
  const fonnteToken = (process.env.FONNTE_TOKEN || '').trim();
  const metaToken = (process.env.META_WA_ACCESS_TOKEN || '').trim();
  const metaPhoneId = (process.env.META_WA_PHONE_NUMBER_ID || '').trim();

  const hasMeta = Boolean(metaToken && metaPhoneId);
  const hasFonnte = Boolean(fonnteToken);

  if (explicit === 'meta_cloud' && hasMeta) {
    return {
      provider: 'meta_cloud',
      label: 'Meta Cloud API (Resmi)',
      isLive: true,
      envHint: 'META_WA_ACCESS_TOKEN & META_WA_PHONE_NUMBER_ID aktif.',
    };
  }

  if (explicit === 'fonnte' && hasFonnte) {
    return {
      provider: 'fonnte',
      label: 'Fonnte Gateway',
      isLive: true,
      envHint: 'FONNTE_TOKEN aktif.',
    };
  }

  if (explicit === 'simulation') {
    return {
      provider: 'simulation',
      label: 'Mode Simulasi (Rp 0)',
      isLive: false,
      envHint: 'WA_PROVIDER=simulation — pesan dicatat di log tanpa dikirim keluar.',
    };
  }

  if (hasMeta) {
    return {
      provider: 'meta_cloud',
      label: 'Meta Cloud API (Resmi)',
      isLive: true,
      envHint: 'META_WA_ACCESS_TOKEN & META_WA_PHONE_NUMBER_ID aktif.',
    };
  }

  if (hasFonnte) {
    return {
      provider: 'fonnte',
      label: 'Fonnte Gateway',
      isLive: true,
      envHint: 'FONNTE_TOKEN aktif.',
    };
  }

  return {
    provider: 'simulation',
    label: 'Mode Simulasi (Rp 0)',
    isLive: false,
    envHint:
      'Isi FONNTE_TOKEN atau META_WA_ACCESS_TOKEN + META_WA_PHONE_NUMBER_ID di environment Vercel untuk pengiriman nyata.',
  };
}

function formatDateTimeId(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Jakarta',
    });
  } catch {
    return iso;
  }
}

export function formatTestOwnerMessage(namaToko: string): string {
  return [
    `*TES NOTIFIKASI OWNER — ${namaToko}*`,
    '----------------------------',
    'Integrasi WhatsApp khusus Owner di Diko POS sudah siap menerima:',
    '- Rekap Tutup Shift otomatis (omzet, kas laci & selisih)',
    '- Alert pembatalan (Void) transaksi secara real-time',
    '----------------------------',
    `Waktu uji: ${formatDateTimeId(new Date().toISOString())} WIB`,
    '_Pesan otomatis dari Diko POS_',
  ].join('\n');
}

export function formatShiftCloseOwnerMessage(
  namaToko: string,
  data: ShiftCloseNotifyPayload
): string {
  const omzetTotal = Math.round(data.totalTunai) + Math.round(data.totalQris);
  const selisih = Math.round(data.selisih);
  const selisihLabel =
    selisih === 0
      ? 'Pas (Rp 0)'
      : selisih > 0
      ? `Lebih +Rp ${formatRupiah(selisih)}`
      : `Kurang -Rp ${formatRupiah(Math.abs(selisih))}`;

  const lines: string[] = [
    `*LAPORAN TUTUP SHIFT — ${namaToko}*`,
    `Perangkat: ${data.deviceKode} | Kasir: ${data.kasirNama}`,
    `Waktu: ${formatDateTimeId(data.dibukaPada)} - ${formatDateTimeId(data.ditutupPada)} WIB`,
    '----------------------------',
    `Total Omzet: *Rp ${formatRupiah(omzetTotal)}* (${data.jumlahTransaksi} trx)`,
    `- Tunai: Rp ${formatRupiah(Math.round(data.totalTunai))}`,
    `- QRIS: Rp ${formatRupiah(Math.round(data.totalQris))}`,
    '----------------------------',
    `Kas Awal Modal: Rp ${formatRupiah(Math.round(data.kasAwal))}`,
  ];

  if (data.totalKasMasuk > 0) {
    lines.push(`Kas Masuk Laci: +Rp ${formatRupiah(Math.round(data.totalKasMasuk))}`);
  }
  if (data.totalKasKeluar > 0) {
    lines.push(`Kas Keluar Laci: -Rp ${formatRupiah(Math.round(data.totalKasKeluar))}`);
  }

  if (Array.isArray(data.mutasiKas) && data.mutasiKas.length > 0) {
    lines.push('', '*Rincian Mutasi Kas Laci:*');
    for (const m of data.mutasiKas) {
      const sign = m.tipe === 'masuk' ? '+' : '-';
      lines.push(`${sign}Rp ${formatRupiah(Math.round(m.nominal))} — ${m.keterangan}`);
    }
  }

  lines.push(
    '----------------------------',
    `Ekspektasi Kas: Rp ${formatRupiah(Math.round(data.totalEkspektasi))}`,
    `Kas Fisik Dihitung: *Rp ${formatRupiah(Math.round(data.kasAkhir))}*`,
    `Selisih Kas: *${selisihLabel}*`,
    '----------------------------',
    '_Pesan otomatis dari Diko POS_'
  );

  return lines.join('\n');
}

export function formatTxVoidOwnerMessage(
  namaToko: string,
  data: TxVoidNotifyPayload
): string {
  return [
    `*ALERT VOID TRANSAKSI — ${namaToko}*`,
    '----------------------------',
    `No. Struk: *${data.nomorStruk}*`,
    `Nominal: *Rp ${formatRupiah(Math.round(data.total))}* (${data.metodeBayar.toUpperCase()})`,
    `Kasir: ${data.kasirNama}`,
    `Dibatalkan oleh: ${data.voidOleh}`,
    `Alasan: ${data.voidAlasan || '-'}`,
    `Waktu: ${formatDateTimeId(data.waktu)} WIB`,
    '----------------------------',
    '_Mohon periksa riwayat Void di Backoffice Diko bila diperlukan._',
  ].join('\n');
}

/**
 * Mengirim pesan WhatsApp ke nomor Owner menggunakan provider aktif.
 * Tidak pernah melempar exception; seluruh kegagalan dikembalikan terstruktur.
 */
export async function sendWhatsappMessage(
  targetPhone: string,
  message: string
): Promise<SendWhatsappResult> {
  const info = getActiveWhatsappProviderInfo();

  if (info.provider === 'simulation') {
    return { ok: true, provider: 'simulation', status: 'simulated' };
  }

  if (info.provider === 'fonnte') {
    const token = (process.env.FONNTE_TOKEN || '').trim();
    try {
      const body = new URLSearchParams({
        target: targetPhone,
        message,
        countryCode: '62',
      });
      const res = await fetch('https://api.fonnte.com/send', {
        method: 'POST',
        headers: {
          Authorization: token,
        },
        body,
      });

      const data = (await res.json().catch(() => null)) as {
        status?: boolean;
        reason?: string;
      } | null;

      if (!res.ok || data?.status === false) {
        return {
          ok: false,
          provider: 'fonnte',
          status: 'failed',
          error: data?.reason || `HTTP ${res.status} dari Fonnte`,
        };
      }

      return { ok: true, provider: 'fonnte', status: 'sent' };
    } catch (err) {
      return {
        ok: false,
        provider: 'fonnte',
        status: 'failed',
        error: err instanceof Error ? err.message : 'Gagal menghubungi server Fonnte.',
      };
    }
  }

  // Meta WhatsApp Cloud API resmi
  const accessToken = (process.env.META_WA_ACCESS_TOKEN || '').trim();
  const phoneNumberId = (process.env.META_WA_PHONE_NUMBER_ID || '').trim();
  const templateName = (process.env.META_WA_TEMPLATE_NAME || '').trim();
  const templateLang = (process.env.META_WA_TEMPLATE_LANG || 'id').trim();

  try {
    const payload = templateName
      ? {
          messaging_product: 'whatsapp',
          to: targetPhone,
          type: 'template',
          template: {
            name: templateName,
            language: { code: templateLang },
            components: [
              {
                type: 'body',
                parameters: [{ type: 'text', text: message.replace(/\s+/g, ' ').slice(0, 950) }],
              },
            ],
          },
        }
      : {
          messaging_product: 'whatsapp',
          to: targetPhone,
          type: 'text',
          text: {
            preview_url: false,
            body: message,
          },
        };

    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );

    const data = (await res.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;

    if (!res.ok || data?.error) {
      return {
        ok: false,
        provider: 'meta_cloud',
        status: 'failed',
        error: data?.error?.message || `HTTP ${res.status} dari Meta Cloud API`,
      };
    }

    return { ok: true, provider: 'meta_cloud', status: 'sent' };
  } catch (err) {
    return {
      ok: false,
      provider: 'meta_cloud',
      status: 'failed',
      error: err instanceof Error ? err.message : 'Gagal menghubungi Meta Cloud API.',
    };
  }
}

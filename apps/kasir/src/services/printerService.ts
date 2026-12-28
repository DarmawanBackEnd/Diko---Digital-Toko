// Layanan Pengaturan, Simulator Printer Thermal 58mm, Cetak PDF 58mm & Inspektor ESC/POS
// Memanggil fungsi murni ESC/POS dari @kasir-pintar/core (buildReceipt, buildKitchenTicket, buildOpenDrawerCommand)
// Sesuai AGENTS.md Aturan 2.8: kegagalan printer TIDAK PERNAH menggagalkan penyimpanan transaksi.

import {
  buildReceipt,
  buildKitchenTicket,
  buildShiftSummaryReceipt,
  buildOpenDrawerCommand,
  concatBytes,
  generateId,
  formatRupiah,
  type DataStruk,
  type DataStrukShift,
} from '@kasir-pintar/core';
import type { ReceiptData } from '../components/ReceiptModal';
import { kasirStaffService } from './staffService';

export type PrinterMode = 'virtual_bt' | 'browser_pdf';
export type SimulatedPrinterState = 'ready' | 'paper_out' | 'disconnected';
export type PrintJobType = 'customer' | 'kitchen' | 'both' | 'test' | 'drawer' | 'shift';

export interface VirtualPrinterDevice {
  id: string;
  name: string;
  address: string;
  paperWidth: 58;
  rssi: number;
  model: string;
}

export interface PrinterConfig {
  mode: PrinterMode;
  connectedDevice: VirtualPrinterDevice | null;
  simulatedState: SimulatedPrinterState;
  autoOpenDrawer: boolean;
}

export interface PrintJobLog {
  id: string;
  waktu: string;
  tipe: PrintJobType;
  nomorStruk: string;
  mode: PrinterMode;
  printerName: string;
  status: 'berhasil' | 'gagal';
  pesanError?: string;
  byteLength: number;
  renderedPreview: string;
  hexPreview: string;
  rawBase64: string;
}

export interface PrintResult {
  ok: boolean;
  error?: string;
  job: PrintJobLog;
}

const STORAGE_CONFIG_KEY = 'diko_printer_config_v1';
const STORAGE_JOBS_KEY = 'diko_printer_jobs_v1';
const MAX_PRINT_JOBS = 15;

export const VIRTUAL_PRINTER_CATALOG: VirtualPrinterDevice[] = [
  {
    id: 'vbt-diko-58',
    name: 'DIKO-BT58 (Virtual)',
    address: '00:11:22:33:58:01',
    paperWidth: 58,
    rssi: -42,
    model: 'Thermal 58mm SPP • 32 Kolom',
  },
  {
    id: 'vbt-rpp02n',
    name: 'RPP02N-58mm (Virtual)',
    address: '66:22:9A:4B:18:C2',
    paperWidth: 58,
    rssi: -58,
    model: 'Panda / Bellav 58mm SPP',
  },
  {
    id: 'vbt-eppos-58d',
    name: 'EPPOS-EP58D (Virtual)',
    address: 'DC:0D:30:8F:44:10',
    paperWidth: 58,
    rssi: -67,
    model: 'EPPOS Mini 58mm Bluetooth',
  },
];

const DEFAULT_CONFIG: PrinterConfig = {
  mode: 'virtual_bt',
  connectedDevice: VIRTUAL_PRINTER_CATALOG[0] ?? null,
  simulatedState: 'ready',
  autoOpenDrawer: false,
};

function formatNowTime(): string {
  try {
    return new Date().toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return new Date().toISOString();
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Encode Uint8Array ke base64 secara aman tanpa spread argumen agar tidak stack overflow. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b !== undefined) {
      binary += String.fromCharCode(b);
    }
  }
  return btoa(binary);
}

/** Decode base64 kembali ke Uint8Array. */
export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/** Format byte ESC/POS menjadi hex dump 16 byte per baris. */
export function bytesToHexPreview(bytes: Uint8Array): string {
  const lines: string[] = [];
  for (let i = 0; i < bytes.length; i += 16) {
    const offset = i.toString(16).toUpperCase().padStart(4, '0');
    const hexParts: string[] = [];
    const asciiParts: string[] = [];
    for (let j = 0; j < 16; j++) {
      const idx = i + j;
      if (idx < bytes.length) {
        const val = bytes[idx] ?? 0;
        hexParts.push(val.toString(16).toUpperCase().padStart(2, '0'));
        asciiParts.push(val >= 0x20 && val <= 0x7e ? String.fromCharCode(val) : '.');
      } else {
        hexParts.push('  ');
        asciiParts.push(' ');
      }
    }
    lines.push(`${offset}  ${hexParts.join(' ')}  ${asciiParts.join('')}`);
  }
  return lines.join('\n');
}

/**
 * Decoder ringan ESC/POS ke teks 32 kolom untuk preview kertas thermal di inspektor.
 * Melewati control sequence ESC (0x1B) & GS (0x1D) agar teks yang tampil 100% berasal dari bytes asli.
 */
export function decodeEscPosToText(bytes: Uint8Array): string {
  const outBytes: number[] = [];
  let i = 0;
  let sawOpenDrawer = false;

  while (i < bytes.length) {
    const b = bytes[i];
    if (b === undefined) break;

    if (b === 0x1b) {
      const next = bytes[i + 1];
      if (next === 0x40) {
        // ESC @ (Init)
        i += 2;
        continue;
      }
      if (next === 0x61 || next === 0x45 || next === 0x2d || next === 0x4d) {
        // ESC a/E/-/M n
        i += 3;
        continue;
      }
      if (next === 0x70) {
        // ESC p m t1 t2 (Open cash drawer)
        sawOpenDrawer = true;
        i += 5;
        continue;
      }
      i += 2;
      continue;
    }

    if (b === 0x1d) {
      const next = bytes[i + 1];
      if (next === 0x21) {
        // GS ! n (Character size)
        i += 3;
        continue;
      }
      if (next === 0x56) {
        // GS V m [n] (Cut paper)
        const mode = bytes[i + 2];
        i += mode === 0x41 || mode === 0x42 ? 4 : 3;
        outBytes.push(0x0a);
        continue;
      }
      i += 2;
      continue;
    }

    if (b === 0x0a || b === 0x0d || b >= 0x20) {
      outBytes.push(b);
    }
    i += 1;
  }

  const decoder = new TextDecoder('utf-8', { fatal: false });
  const text = decoder.decode(new Uint8Array(outBytes)).replace(/\r\n/g, '\n').trimEnd();
  if (text.trim().length === 0 && sawOpenDrawer) {
    return `[PERINTAH ESC/POS: BUKA LACI KAS / CASH DRAWER — ${bytes.length} bytes]\nHex: 1B 40 1B 70 00 19 FA`;
  }
  if (sawOpenDrawer) {
    return `${text}\n\n[+ Sinyal Buka Laci Kas: ESC p 0 25 250]`;
  }
  return text || `[Buffer biner kosong — ${bytes.length} bytes]`;
}

/** Memicu unduhan file raw .bin ESC/POS untuk diuji pada emulator eksternal. */
export function downloadEscPosBin(bytes: Uint8Array, filename: string): void {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName.endsWith('.bin') ? safeName : `${safeName}.bin`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** Konversi ReceiptData UI kasir ke struktur DataStruk murni @kasir-pintar/core. */
export function mapReceiptToDataStruk(receipt: ReceiptData): DataStruk {
  const device = kasirStaffService.getDeviceProfile();
  const alamatMerchant = device.alamat || `${device.namaPerangkat} (${device.kodePerangkat})`;
  return {
    nama_merchant: device.namaToko,
    alamat_merchant: alamatMerchant,
    nomor_struk: receipt.nomorStruk,
    tanggal: receipt.waktu,
    nama_kasir: receipt.kasirNama,
    items: receipt.items.map((item) => ({
      nama: item.nama_produk,
      qty: item.qty,
      harga_satuan: item.harga_satuan,
      subtotal: item.qty * item.harga_satuan - item.diskon * item.qty,
      catatan: item.catatan,
    })),
    subtotal: receipt.subtotal,
    diskon: receipt.diskonTransaksi,
    total: receipt.total,
    metode_bayar: receipt.metodeBayar,
    dibayar: receipt.dibayar,
    kembalian: receipt.kembalian,
    nomor_meja: receipt.nomorMeja,
    catatan_pesanan: receipt.catatanPesanan,
  };
}

function buildHtmlSectionCustomer(receipt: ReceiptData): string {
  const device = kasirStaffService.getDeviceProfile();
  const storeTitle = escapeHtml(device.namaToko.toUpperCase());
  const storeSub = escapeHtml(device.alamat || `${device.namaPerangkat} (${device.kodePerangkat})`);
  const storePhone = device.telepon ? `<div class="center muted">Telp: ${escapeHtml(device.telepon)}</div>` : '';
  const storeFooter = escapeHtml(device.footerStruk || 'Terima kasih telah berbelanja!');
  const tipeLabel = receipt.tipePesanan === 'takeaway' ? 'TAKEAWAY' : 'DINE-IN';

  const itemsHtml = receipt.items
    .map((item) => {
      const lineTotal = item.qty * item.harga_satuan;
      const noteHtml = item.catatan ? `<div class="note">* ${escapeHtml(item.catatan)}</div>` : '';
      const discHtml =
        item.diskon > 0
          ? `<div class="row muted"><span>  Diskon item</span><span>-${escapeHtml(
              formatRupiah(item.diskon * item.qty)
            )}</span></div>`
          : '';
      return `
        <div class="item">
          <div class="item-name">${escapeHtml(item.nama_produk)}</div>
          <div class="row">
            <span>${item.qty} x ${escapeHtml(formatRupiah(item.harga_satuan))}</span>
            <span>${escapeHtml(formatRupiah(lineTotal))}</span>
          </div>
          ${noteHtml}
          ${discHtml}
        </div>
      `;
    })
    .join('');

  const mejaHtml = receipt.nomorMeja
    ? `<div class="row bold"><span>Meja/Nama</span><span>${escapeHtml(receipt.nomorMeja)}</span></div>`
    : '';
  const discTxHtml =
    receipt.diskonTransaksi > 0
      ? `<div class="row"><span>Diskon</span><span>-${escapeHtml(
          formatRupiah(receipt.diskonTransaksi)
        )}</span></div>`
      : '';
  const kembalianHtml =
    receipt.metodeBayar === 'tunai'
      ? `<div class="row bold"><span>Kembalian</span><span>${escapeHtml(
          formatRupiah(receipt.kembalian)
        )}</span></div>`
      : '';

  return `
    <section class="ticket">
      <div class="center brand">${storeTitle}</div>
      <div class="center muted">${storeSub}</div>
      ${storePhone}
      <div class="sep"></div>
      <div class="row"><span>No: ${escapeHtml(receipt.nomorStruk)}</span><span>${escapeHtml(receipt.waktu)}</span></div>
      <div class="row"><span>Kasir: ${escapeHtml(receipt.kasirNama)}</span><span>${tipeLabel}</span></div>
      ${mejaHtml}
      <div class="sep"></div>
      ${itemsHtml}
      <div class="sep"></div>
      <div class="row"><span>Subtotal</span><span>${escapeHtml(formatRupiah(receipt.subtotal))}</span></div>
      ${discTxHtml}
      <div class="row bold total"><span>TOTAL</span><span>${escapeHtml(formatRupiah(receipt.total))}</span></div>
      <div class="sep"></div>
      <div class="row"><span>Bayar (${escapeHtml(receipt.metodeBayar.toUpperCase())})</span><span>${escapeHtml(
        formatRupiah(receipt.dibayar)
      )}</span></div>
      ${kembalianHtml}
      <div class="sep"></div>
      <div class="center bold" style="margin-top:6px;">TERIMA KASIH</div>
      <div class="center muted">${storeFooter}</div>
    </section>
  `;
}

function buildHtmlSectionKitchen(receipt: ReceiptData): string {
  const device = kasirStaffService.getDeviceProfile();
  const totalQty = receipt.items.reduce((sum, item) => sum + item.qty, 0);
  const tipeLabel = receipt.tipePesanan === 'takeaway' ? 'TAKEAWAY' : 'DINE-IN';

  const itemsHtml = receipt.items
    .map((item) => {
      const noteHtml = item.catatan ? `<div class="k-note">* ${escapeHtml(item.catatan)}</div>` : '';
      return `
        <div class="k-item">
          <div class="k-item-row"><span class="k-qty">[${item.qty}x]</span> <span class="k-name">${escapeHtml(
            item.nama_produk
          )}</span></div>
          ${noteHtml}
        </div>
      `;
    })
    .join('');

  const noteOrderHtml = receipt.catatanPesanan
    ? `<div class="k-order-note">Catatan: ${escapeHtml(receipt.catatanPesanan)}</div>`
    : '';

  return `
    <section class="ticket">
      <div class="center bold" style="font-size:13px; letter-spacing:1px;">** TIKET DAPUR **</div>
      <div class="center muted">Pesanan Masuk (Kitchen / Bar)</div>
      <div class="sep-solid"></div>
      <div class="row bold"><span>No: ${escapeHtml(receipt.nomorStruk)}</span><span>${escapeHtml(receipt.waktu)}</span></div>
      <div class="row bold"><span>TIPE: ${tipeLabel}</span><span>${escapeHtml(receipt.nomorMeja || '')}</span></div>
      <div class="row"><span>Kasir: ${escapeHtml(receipt.kasirNama)}</span><span>Dev: ${escapeHtml(
        device.kodePerangkat
      )}</span></div>
      <div class="sep-solid"></div>
      ${itemsHtml}
      <div class="sep-solid"></div>
      <div class="row bold total"><span>TOTAL ITEM</span><span>${totalQty} Porsi</span></div>
      ${noteOrderHtml}
      <div class="sep"></div>
      <div class="center muted">Verifikasi pesanan sebelum disajikan</div>
    </section>
  `;
}

/**
 * Cetak HTML thermal 58mm melalui hidden iframe (lebih andal dari popup window & tidak diblokir popup blocker).
 * Mendukung "Save as PDF" di Chrome/Edge maupun printer thermal USB 58mm.
 */
export function printHtml58mm(
  receipt: ReceiptData,
  type: 'customer' | 'kitchen' | 'both'
): { ok: boolean; error?: string } {
  if (typeof document === 'undefined') {
    return { ok: false, error: 'Lingkungan browser tidak mendukung pencetakan PDF.' };
  }

  const sections: string[] = [];
  if (type === 'customer' || type === 'both') {
    sections.push(buildHtmlSectionCustomer(receipt));
  }
  if (type === 'kitchen' || type === 'both') {
    if (sections.length > 0) {
      sections.push('<div class="page-break"></div>');
    }
    sections.push(buildHtmlSectionKitchen(receipt));
  }

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Struk ${escapeHtml(receipt.nomorStruk)}</title>
  <style>
    @page { size: 58mm auto; margin: 0; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 58mm;
      background: #ffffff;
      color: #000000;
      font-family: "Courier New", Courier, monospace;
      font-size: 10.5px;
      line-height: 1.35;
    }
    .ticket {
      padding: 3mm 2.5mm 6mm 2.5mm;
      width: 58mm;
    }
    .center { text-align: center; }
    .brand { font-size: 13px; font-weight: 700; }
    .muted { font-size: 9.5px; color: #333333; }
    .bold { font-weight: 700; }
    .total { font-size: 12px; margin-top: 2px; }
    .sep { border-top: 1px dashed #000000; margin: 5px 0; }
    .sep-solid { border-top: 1.5px solid #000000; margin: 5px 0; }
    .row { display: flex; justify-content: space-between; gap: 6px; }
    .item { margin-bottom: 4px; }
    .item-name { font-weight: 700; }
    .note { font-size: 9.5px; font-style: italic; margin-left: 6px; }
    .k-item { margin-bottom: 5px; }
    .k-item-row { font-weight: 700; font-size: 11px; }
    .k-qty { font-weight: 800; }
    .k-note { font-size: 10px; margin-left: 24px; font-style: italic; }
    .k-order-note { margin-top: 5px; padding: 3px 4px; border: 1px dashed #000000; font-size: 10px; }
    .page-break { page-break-after: always; break-after: page; border-top: 1px dashed #999999; margin: 4mm 0; }
  </style>
</head>
<body>${sections.join('')}</body>
</html>`;

  try {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    document.body.appendChild(iframe);

    const win = iframe.contentWindow;
    const doc = iframe.contentDocument || win?.document;
    if (!win || !doc) {
      document.body.removeChild(iframe);
      return { ok: false, error: 'Gagal membuka frame cetak browser.' };
    }

    doc.open();
    doc.write(html);
    doc.close();

    setTimeout(() => {
      try {
        win.focus();
        win.print();
      } catch {
        // biarkan cleanup berjalan
      }
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 2000);
    }, 150);

    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal membuka dialog cetak PDF.';
    return { ok: false, error: msg };
  }
}

function printHtmlShift58mm(data: DataStrukShift): { ok: boolean; error?: string } {
  if (typeof document === 'undefined') {
    return { ok: false, error: 'Lingkungan browser tidak mendukung pencetakan PDF.' };
  }

  const selisihText =
    data.selisih === 0
      ? 'Pas (Rp 0)'
      : data.selisih > 0
      ? `+Rp ${formatRupiah(data.selisih)}`
      : `-Rp ${formatRupiah(Math.abs(data.selisih))}`;

  const mutasiRowsHtml =
    data.mutasi_kas && data.mutasi_kas.length > 0
      ? `<div class="sep"></div>
         <div class="bold" style="margin-bottom:3px;">Rincian Mutasi Kas:</div>
         ${data.mutasi_kas
           .map((m) => {
             const sign = m.tipe === 'masuk' ? '+' : '-';
             return `<div class="row"><span>${sign} ${escapeHtml(
               m.keterangan
             )}</span><span>${escapeHtml(formatRupiah(m.nominal))}</span></div>`;
           })
           .join('')}`
      : '';

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Rekap Shift ${escapeHtml(data.device_kode)}</title>
  <style>
    @page { size: 58mm auto; margin: 0; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 58mm;
      background: #ffffff;
      color: #000000;
      font-family: "Courier New", Courier, monospace;
      font-size: 10.5px;
      line-height: 1.35;
    }
    .ticket { padding: 3mm 2.5mm 6mm 2.5mm; width: 58mm; }
    .center { text-align: center; }
    .brand { font-size: 13px; font-weight: 700; }
    .muted { font-size: 9.5px; color: #333333; }
    .bold { font-weight: 700; }
    .total { font-size: 12px; margin-top: 2px; }
    .sep { border-top: 1px dashed #000000; margin: 5px 0; }
    .sep-solid { border-top: 1.5px solid #000000; margin: 5px 0; }
    .row { display: flex; justify-content: space-between; gap: 6px; }
  </style>
</head>
<body>
  <section class="ticket">
    <div class="center brand">${escapeHtml(data.nama_merchant.toUpperCase())}</div>
    <div class="center muted">${escapeHtml(data.alamat_merchant)}</div>
    <div class="center bold" style="margin-top:4px;">LAPORAN TUTUP SHIFT</div>
    <div class="sep-solid"></div>
    <div class="row"><span>Device</span><span>${escapeHtml(data.device_kode)}</span></div>
    <div class="row"><span>Kasir</span><span>${escapeHtml(data.nama_kasir)}</span></div>
    <div class="row"><span>Buka</span><span>${escapeHtml(data.dibuka_pada)}</span></div>
    <div class="row"><span>Tutup</span><span>${escapeHtml(data.ditutup_pada)}</span></div>
    <div class="sep"></div>
    <div class="row"><span>Kas Awal</span><span>${escapeHtml(formatRupiah(data.kas_awal))}</span></div>
    <div class="row"><span>Tunai</span><span>+${escapeHtml(formatRupiah(data.total_tunai))}</span></div>
    <div class="row"><span>QRIS</span><span>${escapeHtml(formatRupiah(data.total_qris))}</span></div>
    ${
      data.total_kas_masuk > 0
        ? `<div class="row"><span>Kas Masuk Laci</span><span>+${escapeHtml(
            formatRupiah(data.total_kas_masuk)
          )}</span></div>`
        : ''
    }
    ${
      data.total_kas_keluar > 0
        ? `<div class="row"><span>Kas Keluar Laci</span><span>-${escapeHtml(
            formatRupiah(data.total_kas_keluar)
          )}</span></div>`
        : ''
    }
    ${mutasiRowsHtml}
    <div class="sep"></div>
    <div class="row"><span>Ekspektasi Kas</span><span>${escapeHtml(
      formatRupiah(data.total_ekspektasi)
    )}</span></div>
    <div class="row bold total"><span>KAS FISIK</span><span>${escapeHtml(
      formatRupiah(data.kas_akhir)
    )}</span></div>
    <div class="row bold"><span>Selisih Kas</span><span>${escapeHtml(selisihText)}</span></div>
    <div class="sep"></div>
    <div class="row"><span>Total Omzet</span><span>${escapeHtml(
      formatRupiah(data.total_tunai + data.total_qris)
    )}</span></div>
    <div class="row"><span>Jumlah Trx</span><span>${data.jumlah_transaksi} trx</span></div>
    <div class="sep-solid"></div>
    <div class="center muted" style="margin-top:6px;">Dicetak oleh Diko POS</div>
  </section>
</body>
</html>`;

  try {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    document.body.appendChild(iframe);

    const win = iframe.contentWindow;
    const doc = iframe.contentDocument || win?.document;
    if (!win || !doc) {
      document.body.removeChild(iframe);
      return { ok: false, error: 'Gagal membuka frame cetak browser.' };
    }

    doc.open();
    doc.write(html);
    doc.close();

    setTimeout(() => {
      try {
        win.focus();
        win.print();
      } catch {
        // biarkan cleanup berjalan
      }
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 2000);
    }, 150);

    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal membuka dialog cetak PDF.';
    return { ok: false, error: msg };
  }
}

export const printerService = {
  getConfig(): PrinterConfig {
    try {
      const raw = localStorage.getItem(STORAGE_CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PrinterConfig>;
        return {
          mode: parsed.mode === 'browser_pdf' ? 'browser_pdf' : 'virtual_bt',
          connectedDevice:
            parsed.connectedDevice !== undefined
              ? parsed.connectedDevice
              : DEFAULT_CONFIG.connectedDevice,
          simulatedState:
            parsed.simulatedState === 'paper_out' || parsed.simulatedState === 'disconnected'
              ? parsed.simulatedState
              : 'ready',
          autoOpenDrawer: Boolean(parsed.autoOpenDrawer),
        };
      }
    } catch {
      // fallback default
    }
    return { ...DEFAULT_CONFIG };
  },

  saveConfig(next: PrinterConfig): PrinterConfig {
    localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(next));
    return next;
  },

  scanVirtualDevices(): VirtualPrinterDevice[] {
    return [...VIRTUAL_PRINTER_CATALOG];
  },

  connectVirtualDevice(deviceId: string): PrinterConfig {
    const found = VIRTUAL_PRINTER_CATALOG.find((d) => d.id === deviceId) ?? null;
    const current = this.getConfig();
    return this.saveConfig({
      ...current,
      connectedDevice: found,
      simulatedState: found ? 'ready' : current.simulatedState,
    });
  },

  disconnectVirtualDevice(): PrinterConfig {
    const current = this.getConfig();
    return this.saveConfig({
      ...current,
      connectedDevice: null,
    });
  },

  getJobs(): PrintJobLog[] {
    try {
      const raw = localStorage.getItem(STORAGE_JOBS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PrintJobLog[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  },

  appendJob(job: PrintJobLog): PrintJobLog[] {
    const next = [job, ...this.getJobs()].slice(0, MAX_PRINT_JOBS);
    localStorage.setItem(STORAGE_JOBS_KEY, JSON.stringify(next));
    return next;
  },

  clearJobs(): void {
    localStorage.removeItem(STORAGE_JOBS_KEY);
  },

  /** Membangun byte ESC/POS asli dari @kasir-pintar/core untuk struk / tiket dapur / keduanya. */
  buildReceiptBytes(
    receipt: ReceiptData,
    type: 'customer' | 'kitchen' | 'both',
    includeDrawer = false
  ): Uint8Array {
    const dataStruk = mapReceiptToDataStruk(receipt);
    const chunks: Uint8Array[] = [];
    if (type === 'customer' || type === 'both') {
      chunks.push(buildReceipt(dataStruk));
    }
    if (type === 'kitchen' || type === 'both') {
      chunks.push(buildKitchenTicket(dataStruk));
    }
    if (includeDrawer && type !== 'kitchen') {
      chunks.push(buildOpenDrawerCommand());
    }
    return concatBytes(...chunks);
  },

  /** Eksekusi pencetakan sesuai mode aktif (Virtual BT ESC/POS atau Browser/PDF 58mm). */
  printReceipt(
    receipt: ReceiptData,
    type: 'customer' | 'kitchen' | 'both',
    overrideMode?: PrinterMode,
    jobTypeOverride?: PrintJobType
  ): PrintResult {
    const config = this.getConfig();
    const effectiveMode: PrinterMode = overrideMode ?? config.mode;
    const includeDrawer = config.autoOpenDrawer && type !== 'kitchen';
    const bytes = this.buildReceiptBytes(receipt, type, includeDrawer);
    const printerName =
      effectiveMode === 'browser_pdf'
        ? 'Browser / PDF 58mm'
        : config.connectedDevice?.name || 'Tidak Ada Printer';

    let ok = true;
    let errorMsg: string | undefined;

    if (effectiveMode === 'browser_pdf') {
      const pdfRes = printHtml58mm(receipt, type);
      ok = pdfRes.ok;
      errorMsg = pdfRes.error;
    } else {
      if (!config.connectedDevice || config.simulatedState === 'disconnected') {
        ok = false;
        errorMsg =
          'Printer Bluetooth terputus / tidak terhubung. Transaksi tetap tersimpan aman — periksa koneksi, cetak PDF 58mm, atau kirim WhatsApp.';
      } else if (config.simulatedState === 'paper_out') {
        ok = false;
        errorMsg =
          'Kertas thermal 58mm habis! Ganti gulungan kertas lalu klik Cetak Ulang. Transaksi tetap tersimpan aman.';
      }
    }

    const job: PrintJobLog = {
      id: generateId(),
      waktu: formatNowTime(),
      tipe: jobTypeOverride ?? type,
      nomorStruk: receipt.nomorStruk,
      mode: effectiveMode,
      printerName,
      status: ok ? 'berhasil' : 'gagal',
      pesanError: errorMsg,
      byteLength: bytes.byteLength,
      renderedPreview: decodeEscPosToText(bytes),
      hexPreview: bytesToHexPreview(bytes),
      rawBase64: bytesToBase64(bytes),
    };

    this.appendJob(job);
    return { ok, error: errorMsg, job };
  },

  /** Mencetak struk rekap tutup shift (Z-Report 58mm) melalui ESC/POS atau Browser/PDF 58mm. */
  printShiftReport(data: DataStrukShift, overrideMode?: PrinterMode): PrintResult {
    const config = this.getConfig();
    const effectiveMode: PrinterMode = overrideMode ?? config.mode;
    const bytes = buildShiftSummaryReceipt(data);
    const printerName =
      effectiveMode === 'browser_pdf'
        ? 'Browser / PDF 58mm'
        : config.connectedDevice?.name || 'Tidak Ada Printer';

    let ok = true;
    let errorMsg: string | undefined;

    if (effectiveMode === 'browser_pdf') {
      const pdfRes = printHtmlShift58mm(data);
      ok = pdfRes.ok;
      errorMsg = pdfRes.error;
    } else {
      if (!config.connectedDevice || config.simulatedState === 'disconnected') {
        ok = false;
        errorMsg =
          'Printer Bluetooth terputus / tidak terhubung. Data shift tetap tersimpan aman — gunakan PDF 58mm atau Kirim WA Owner.';
      } else if (config.simulatedState === 'paper_out') {
        ok = false;
        errorMsg =
          'Kertas thermal 58mm habis! Ganti gulungan kertas lalu cetak ulang, atau gunakan PDF 58mm / WhatsApp.';
      }
    }

    const job: PrintJobLog = {
      id: generateId(),
      waktu: formatNowTime(),
      tipe: 'shift',
      nomorStruk: `SHIFT-${data.device_kode}`,
      mode: effectiveMode,
      printerName,
      status: ok ? 'berhasil' : 'gagal',
      pesanError: errorMsg,
      byteLength: bytes.byteLength,
      renderedPreview: decodeEscPosToText(bytes),
      hexPreview: bytesToHexPreview(bytes),
      rawBase64: bytesToBase64(bytes),
    };

    this.appendJob(job);
    return { ok, error: errorMsg, job };
  },

  /** Mencetak struk contoh 58mm untuk pengujian tanpa transaksi sungguhan. */
  testPrint(overrideMode?: PrinterMode): PrintResult {
    const device = kasirStaffService.getDeviceProfile();
    const sample: ReceiptData = {
      nomorStruk: `${device.kodePerangkat}-TEST58`,
      waktu: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      kasirNama: 'Tester',
      items: [
        {
          produk_id: 'test-1',
          varian_id: null,
          nama_produk: 'Kopi Susu Gula Aren (Dingin)',
          harga_satuan: 18000,
          qty: 2,
          diskon: 0,
          catatan: 'Less sugar',
        },
        {
          produk_id: 'test-2',
          varian_id: null,
          nama_produk: 'Croissant Butter',
          harga_satuan: 22000,
          qty: 1,
          diskon: 2000,
        },
      ],
      subtotal: 58000,
      diskonTransaksi: 2000,
      total: 56000,
      metodeBayar: 'tunai',
      dibayar: 100000,
      kembalian: 44000,
      tipePesanan: 'dine_in',
      nomorMeja: 'Meja 04',
    };
    return this.printReceipt(sample, 'customer', overrideMode, 'test');
  },

  /** Menguji sinyal pembuka laci kas (Cash Drawer — ESC p 0 25 250). */
  testOpenDrawer(): PrintResult {
    const config = this.getConfig();
    const bytes = buildOpenDrawerCommand();
    const printerName = config.connectedDevice?.name || 'Tidak Ada Printer';

    let ok = true;
    let errorMsg: string | undefined;

    if (config.mode === 'virtual_bt') {
      if (!config.connectedDevice || config.simulatedState === 'disconnected') {
        ok = false;
        errorMsg = 'Tidak dapat membuka laci kas: printer Bluetooth sedang terputus.';
      } else if (config.simulatedState === 'paper_out') {
        // Sinyal laci kas secara teknis tetap dapat dikirim atau simulasi warning
        ok = true;
      }
    }

    const job: PrintJobLog = {
      id: generateId(),
      waktu: formatNowTime(),
      tipe: 'drawer',
      nomorStruk: 'DRAWER-CMD',
      mode: config.mode,
      printerName,
      status: ok ? 'berhasil' : 'gagal',
      pesanError: errorMsg,
      byteLength: bytes.byteLength,
      renderedPreview: decodeEscPosToText(bytes),
      hexPreview: bytesToHexPreview(bytes),
      rawBase64: bytesToBase64(bytes),
    };

    this.appendJob(job);
    return { ok, error: errorMsg, job };
  },

  getStatusSummary(): {
    label: string;
    detail: string;
    tone: 'ok' | 'warning' | 'error';
  } {
    const config = this.getConfig();
    if (config.mode === 'browser_pdf') {
      return {
        label: 'Mode PDF / Browser 58mm',
        detail: 'Dialog cetak 58mm siap',
        tone: 'ok',
      };
    }
    if (!config.connectedDevice) {
      return {
        label: 'Printer BT Belum Terhubung',
        detail: 'Terputus',
        tone: 'error',
      };
    }
    if (config.simulatedState === 'disconnected') {
      return {
        label: config.connectedDevice.name,
        detail: 'Simulasi Terputus',
        tone: 'error',
      };
    }
    if (config.simulatedState === 'paper_out') {
      return {
        label: config.connectedDevice.name,
        detail: 'Simulasi Kertas Habis',
        tone: 'warning',
      };
    }
    return {
      label: config.connectedDevice.name,
      detail: 'Siap Cetak (58mm)',
      tone: 'ok',
    };
  },
};

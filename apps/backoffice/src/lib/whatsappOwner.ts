// Engine Notifikasi WhatsApp Otomatis Khusus Owner — Server-Side Diko Backoffice (Fonnte)
// Mendukung 2 mode via environment variables:
// 1. simulation (default Rp 0 — saat FONNTE_TOKEN belum diisi, pesan dicatat di log tanpa dikirim keluar)
// 2. fonnte (FONNTE_TOKEN — pengiriman WA otomatis nyata ke nomor Owner)

import { formatRupiah, type MutasiKasShift } from '@kasir-pintar/core';

export type WhatsappProvider = 'simulation' | 'fonnte';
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
 * Deteksi status Fonnte dari environment variables server tanpa pernah mengekspos secret token.
 */
export function getActiveWhatsappProviderInfo(): WhatsappProviderInfo {
  const explicit = (process.env.WA_PROVIDER || '').trim().toLowerCase();
  const fonnteToken = (process.env.FONNTE_TOKEN || '').trim();

  if (fonnteToken && explicit !== 'simulation') {
    return {
      provider: 'fonnte',
      label: 'Fonnte Aktif',
      isLive: true,
      envHint: 'Terhubung ke Fonnte via FONNTE_TOKEN.',
    };
  }

  return {
    provider: 'simulation',
    label: 'Mode Simulasi (Belum ada Token Fonnte)',
    isLive: false,
    envHint:
      'Tambahkan FONNTE_TOKEN di apps/backoffice/.env.local atau Environment Variables Vercel untuk kirim WA nyata via Fonnte.',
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

function extractFetchError(err: unknown): string {
  if (!(err instanceof Error)) return 'Gagal menghubungi server Fonnte.';
  if (err.name === 'AbortError') {
    return 'Timeout koneksi ke api.fonnte.com (>12 detik).';
  }
  const cause = (err as Error & { cause?: unknown }).cause;
  if (cause && typeof cause === 'object') {
    const c = cause as { code?: unknown; message?: unknown };
    const parts = [
      typeof c.code === 'string' ? c.code : '',
      typeof c.message === 'string' ? c.message : '',
    ].filter(Boolean);
    if (parts.length > 0) {
      return `${err.message} (${parts.join(': ')})`;
    }
  } else if (typeof cause === 'string' && cause.trim()) {
    return `${err.message} (${cause.trim()})`;
  }
  return err.message || 'Gagal menghubungi server Fonnte.';
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Mengirim pesan WhatsApp ke nomor Owner menggunakan Fonnte (atau Mode Simulasi jika token belum diisi).
 * Dilengkapi timeout 12 detik, auto-retry 1x untuk gangguan jaringan/HTTP 5xx, dan detail error cause.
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

  const token = (process.env.FONNTE_TOKEN || '').trim();
  const maxAttempts = 2;
  let lastError = 'Gagal menghubungi server Fonnte.';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);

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
        signal: controller.signal,
      });

      const data = (await res.json().catch(() => null)) as {
        status?: boolean;
        reason?: string;
      } | null;

      if (res.ok && data?.status !== false) {
        return { ok: true, provider: 'fonnte', status: 'sent' };
      }

      lastError = data?.reason || `HTTP ${res.status} dari Fonnte`;

      // Hanya retry otomatis untuk gangguan server 5xx
      if (res.status < 500 || attempt === maxAttempts) {
        return {
          ok: false,
          provider: 'fonnte',
          status: 'failed',
          error: lastError,
        };
      }
    } catch (err) {
      lastError = extractFetchError(err);
      if (attempt === maxAttempts) {
        return {
          ok: false,
          provider: 'fonnte',
          status: 'failed',
          error: lastError,
        };
      }
    } finally {
      clearTimeout(timer);
    }

    await waitMs(800);
  }

  return {
    ok: false,
    provider: 'fonnte',
    status: 'failed',
    error: lastError,
  };
}

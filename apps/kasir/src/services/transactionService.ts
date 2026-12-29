// Layanan Transaksi, Outbox Offline-First, dan Riwayat Shift Kasir Diko
// Menerapkan AGENTS.md:
// - Rule 2.1: ID selalu UUIDv7 dari client
// - Rule 2.2: Outbox Pattern (zero await fetch di jalur bayar)
// - Rule 2.6: Nomor struk ber-prefix perangkat dengan counter lokal (D1-000001)
// - Rule 2.7: Nilai uang selalu integer Rupiah

import {
  generateId,
  type ItemKeranjang,
  type MetodeBayar,
  type StatusTransaksi,
  type MutasiKasShift,
} from '@kasir-pintar/core';
import { warehouseService } from './warehouseService';
import { getSupabaseClient, DEFAULT_MERCHANT_UUID } from './supabaseClient';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveMerchantUuid(): string {
  if (typeof window === 'undefined') return DEFAULT_MERCHANT_UUID;
  try {
    const raw = localStorage.getItem('diko_merchant_profile_v1');
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, string>;
      const candidate = parsed.merchantId || parsed.id || '';
      if (UUID_REGEX.test(candidate)) return candidate;
    }
  } catch {
    // fallback ke default UUID
  }
  return DEFAULT_MERCHANT_UUID;
}

function isDemoMerchant(): boolean {
  return resolveMerchantUuid() === DEFAULT_MERCHANT_UUID;
}

function resolveDeviceCode(): string {
  if (typeof window === 'undefined') return DEVICE_CODE;
  try {
    const raw = localStorage.getItem('diko_merchant_profile_v1');
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, string>;
      const code = parsed.kodePerangkat || parsed.kode_perangkat;
      if (code) return code;
    }
  } catch {
    // fallback
  }
  return DEVICE_CODE;
}

function parseReceiptCounter(nomorStruk: string, deviceCode: string): number {
  const escaped = deviceCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exactMatch = new RegExp(`^${escaped}-(\\d+)$`, 'i').exec(nomorStruk.trim());
  if (exactMatch?.[1]) {
    return parseInt(exactMatch[1], 10) || 0;
  }
  const fallbackMatch = /-(\d+)$/.exec(nomorStruk.trim());
  if (fallbackMatch?.[1]) {
    return parseInt(fallbackMatch[1], 10) || 0;
  }
  return 0;
}

function getLocalCounterNumber(): number {
  const fallbackBase = isDemoMerchant() ? INITIAL_TRANSACTIONS.length : 0;
  if (!isBrowser()) return fallbackBase;
  const raw = localStorage.getItem(STORAGE_KEY_COUNTER);
  if (raw === null) return fallbackBase;
  const parsed = parseInt(raw, 10);
  return Number.isNaN(parsed) ? fallbackBase : Math.max(0, parsed);
}

function bumpLocalCounterAtLeast(minValue: number): number {
  const safeMin = Math.max(0, Math.floor(minValue));
  const next = Math.max(getLocalCounterNumber(), safeMin);
  if (isBrowser()) {
    localStorage.setItem(STORAGE_KEY_COUNTER, String(next));
  }
  return next;
}

async function fetchHighestReceiptCounterAsync(
  merchantId: string,
  deviceCode: string
): Promise<number> {
  const supabase = getSupabaseClient();
  if (!supabase || !UUID_REGEX.test(merchantId)) return 0;

  const { data, error } = await supabase
    .from('transaksi')
    .select('nomor_struk')
    .eq('merchant_id', merchantId)
    .eq('device_kode', deviceCode)
    .order('nomor_struk', { ascending: false })
    .limit(25);

  if (error || !data || data.length === 0) return 0;

  let highest = 0;
  for (const row of data) {
    if (typeof row.nomor_struk === 'string') {
      const num = parseReceiptCounter(row.nomor_struk, deviceCode);
      if (num > highest) highest = num;
    }
  }
  return highest;
}

export interface StoredTransaction {
  id: string; // UUIDv7 client
  shift_id: string;
  nomor_struk: string; // D1-000001
  kasir_nama: string;
  items: ItemKeranjang[];
  subtotal: number;
  diskon_transaksi: number;
  total: number;
  metode_bayar: MetodeBayar;
  dibayar: number;
  kembalian: number;
  status: StatusTransaksi;
  waktu_client: string; // ISO 8601
  sync_status: 'synced' | 'pending' | 'failed';
  tipe_pesanan?: 'dine_in' | 'takeaway';
  nomor_meja?: string;
  void_alasan?: string;
  void_oleh?: string;
  void_pada?: string;
}

export interface LocalOutboxItem {
  id: string; // UUIDv7
  tabel: 'transaksi' | 'shift' | 'pergerakan_stok';
  record_id: string;
  nomor_referensi: string;
  ringkasan: string;
  nominal: number | null;
  payload: string;
  percobaan: number;
  error_terakhir: string | null;
  dibuat_pada: string;
  terkirim_pada: string | null;
}

export interface ClosedShiftRecord {
  id: string; // UUIDv7
  kasir_nama: string;
  device_kode: string;
  dibuka_pada: string;
  ditutup_pada: string;
  kas_awal: number;
  total_tunai: number;
  total_qris: number;
  total_kas_masuk?: number;
  total_kas_keluar?: number;
  mutasi_kas?: MutasiKasShift[];
  total_ekspektasi: number;
  kas_akhir: number;
  selisih: number;
  jumlah_transaksi: number;
  sync_status: 'synced' | 'pending';
}

const DEVICE_CODE = 'D1';
const STORAGE_KEY_TRANSACTIONS = 'diko_transactions_v1';
const STORAGE_KEY_OUTBOX = 'diko_outbox_v1';
const STORAGE_KEY_COUNTER = 'diko_receipt_counter_v1';
const STORAGE_KEY_SHIFTS = 'diko_shift_history_v1';
const STORAGE_KEY_OFFLINE_MODE = 'diko_offline_mode_v1';

const isBrowser = () => typeof window !== 'undefined';

export interface OwnerWaDispatchResult {
  ok: boolean;
  status: 'sent' | 'simulated' | 'skipped' | 'offline' | 'failed';
  targetPhone?: string;
  message: string;
}

const inFlightWaRequests = new Map<string, Promise<OwnerWaDispatchResult>>();
const completedWaResults = new Map<string, OwnerWaDispatchResult>();

function resolveBackofficeBaseUrl(): string {
  if (!isBrowser()) return '';
  const envUrl = (import.meta.env.VITE_BACKOFFICE_URL || '').trim().replace(/\/+$/, '');
  const isLocal =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  return envUrl || (isLocal ? 'http://localhost:3000' : '');
}

/**
 * Pengirim notifikasi WhatsApp otomatis ke Owner via Backend Backoffice (Fonnte).
 * Dideduplikasi berdasarkan refKey agar background worker Outbox dan modal Tutup Shift
 * tidak pernah mengirim pesan ganda untuk shift/void yang sama.
 */
async function dispatchOwnerWhatsappAsync(
  refKey: string,
  body: Record<string, unknown>,
  force = false
): Promise<OwnerWaDispatchResult> {
  if (!isBrowser()) {
    return { ok: false, status: 'offline', message: 'Tidak tersedia di lingkungan non-browser.' };
  }

  const cached = completedWaResults.get(refKey);
  if (cached && (cached.status === 'sent' || cached.status === 'simulated')) {
    if (force) {
      const targetSuffix = cached.targetPhone ? ` (${cached.targetPhone})` : '';
      return {
        ...cached,
        message:
          cached.status === 'sent'
            ? `Rekap shift sudah terkirim ke WA Owner${targetSuffix}.`
            : `Rekap shift sudah tercatat (Mode Simulasi)${targetSuffix}.`,
      };
    }
    return cached;
  }

  const existingPromise = inFlightWaRequests.get(refKey);
  if (existingPromise) {
    return existingPromise;
  }

  if (transactionService.isOfflineMode()) {
    return {
      ok: false,
      status: 'offline',
      message: 'Mode Offline — Rekap tersimpan di Outbox dan otomatis dikirim ke WA Owner saat online.',
    };
  }

  const baseUrl = resolveBackofficeBaseUrl();
  if (!baseUrl) {
    return {
      ok: false,
      status: 'failed',
      message: 'URL Backoffice belum dikonfigurasi (VITE_BACKOFFICE_URL).',
    };
  }

  const task = (async (): Promise<OwnerWaDispatchResult> => {
    try {
      const res = await fetch(`${baseUrl}/api/notifications/whatsapp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        skipped?: boolean;
        reason?: string;
        status?: 'sent' | 'simulated' | 'failed';
        targetPhone?: string;
        error?: string;
      } | null;

      if (!data) {
        return {
          ok: false,
          status: 'failed',
          message: `Respons server tidak valid (HTTP ${res.status}).`,
        };
      }

      if (data.skipped) {
        return {
          ok: true,
          status: 'skipped',
          message: data.reason || 'Notifikasi WA Owner dilewati.',
        };
      }

      if (res.ok && data.ok && data.status === 'sent') {
        const result: OwnerWaDispatchResult = {
          ok: true,
          status: 'sent',
          targetPhone: data.targetPhone,
          message: data.targetPhone
            ? `Rekap shift terkirim otomatis ke WA Owner (${data.targetPhone}).`
            : 'Rekap shift terkirim otomatis ke WA Owner.',
        };
        completedWaResults.set(refKey, result);
        return result;
      }

      if (res.ok && data.ok && data.status === 'simulated') {
        const result: OwnerWaDispatchResult = {
          ok: true,
          status: 'simulated',
          targetPhone: data.targetPhone,
          message: data.targetPhone
            ? `Mode Simulasi — Rekap shift dicatat untuk WA Owner (${data.targetPhone}).`
            : 'Mode Simulasi — Rekap shift dicatat untuk WA Owner.',
        };
        completedWaResults.set(refKey, result);
        return result;
      }

      return {
        ok: false,
        status: 'failed',
        targetPhone: data.targetPhone,
        message: data.error || `Gagal mengirim ke WA Owner (HTTP ${res.status}).`,
      };
    } catch (err) {
      return {
        ok: false,
        status: 'failed',
        message:
          err instanceof Error
            ? `Gagal terhubung ke server notifikasi: ${err.message}`
            : 'Gagal terhubung ke server notifikasi WA Owner.',
      };
    } finally {
      inFlightWaRequests.delete(refKey);
    }
  })();

  inFlightWaRequests.set(refKey, task);
  return task;
}

function minutesAgoIso(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - hours * 3_600_000).toISOString();
}

const INITIAL_TRANSACTIONS: StoredTransaction[] = [
  {
    id: '019b0a10-1000-7000-8000-000000000004',
    shift_id: '019b0a00-0000-7000-8000-000000000002',
    nomor_struk: 'D1-000004',
    kasir_nama: 'Desia',
    items: [
      {
        produk_id: 'p3',
        varian_id: 'v5',
        nama_produk: 'Kopi Susu Diko (Reguler (Dingin))',
        harga_satuan: 22000,
        qty: 2,
        diskon: 0,
      },
      {
        produk_id: 'p9',
        varian_id: null,
        nama_produk: 'Kentang Goreng Krispi',
        harga_satuan: 18000,
        qty: 1,
        diskon: 0,
      },
    ],
    subtotal: 62000,
    diskon_transaksi: 5000,
    total: 57000,
    metode_bayar: 'tunai',
    dibayar: 60000,
    kembalian: 3000,
    status: 'selesai',
    waktu_client: minutesAgoIso(18),
    sync_status: 'synced',
  },
  {
    id: '019b0a10-1000-7000-8000-000000000003',
    shift_id: '019b0a00-0000-7000-8000-000000000002',
    nomor_struk: 'D1-000003',
    kasir_nama: 'Desia',
    items: [
      {
        produk_id: 'p5',
        varian_id: 'v8',
        nama_produk: 'Matcha Latte (Dingin (Iced))',
        harga_satuan: 27000,
        qty: 1,
        diskon: 0,
      },
      {
        produk_id: 'p10',
        varian_id: null,
        nama_produk: 'Roti Bakar Cokelat Keju',
        harga_satuan: 20000,
        qty: 1,
        diskon: 0,
      },
    ],
    subtotal: 47000,
    diskon_transaksi: 0,
    total: 47000,
    metode_bayar: 'qris',
    dibayar: 47000,
    kembalian: 0,
    status: 'selesai',
    waktu_client: minutesAgoIso(42),
    sync_status: 'synced',
  },
  {
    id: '019b0a10-1000-7000-8000-000000000002',
    shift_id: '019b0a00-0000-7000-8000-000000000002',
    nomor_struk: 'D1-000002',
    kasir_nama: 'Desia',
    items: [
      {
        produk_id: 'p7',
        varian_id: null,
        nama_produk: 'Nasi Goreng Kampung Diko',
        harga_satuan: 32000,
        qty: 2,
        diskon: 0,
      },
      {
        produk_id: 'p2',
        varian_id: 'v4',
        nama_produk: 'Americano (Dingin (Iced))',
        harga_satuan: 20000,
        qty: 1,
        diskon: 0,
      },
    ],
    subtotal: 84000,
    diskon_transaksi: 0,
    total: 84000,
    metode_bayar: 'tunai',
    dibayar: 100000,
    kembalian: 16000,
    status: 'selesai',
    waktu_client: minutesAgoIso(75),
    sync_status: 'synced',
  },
  {
    id: '019b0a10-1000-7000-8000-000000000001',
    shift_id: '019b0a00-0000-7000-8000-000000000002',
    nomor_struk: 'D1-000001',
    kasir_nama: 'Desia',
    items: [
      {
        produk_id: 'p4',
        varian_id: null,
        nama_produk: 'Caramel Macchiato',
        harga_satuan: 26000,
        qty: 1,
        diskon: 0,
      },
      {
        produk_id: 'p1',
        varian_id: 'v2',
        nama_produk: 'Espresso (Double Shot)',
        harga_satuan: 20000,
        qty: 1,
        diskon: 0,
      },
    ],
    subtotal: 46000,
    diskon_transaksi: 0,
    total: 46000,
    metode_bayar: 'qris',
    dibayar: 46000,
    kembalian: 0,
    status: 'selesai',
    waktu_client: minutesAgoIso(115),
    sync_status: 'synced',
  },
];

const INITIAL_SHIFTS: ClosedShiftRecord[] = [
  {
    id: '019b0900-0000-7000-8000-000000000001',
    kasir_nama: 'Desia',
    device_kode: DEVICE_CODE,
    dibuka_pada: hoursAgoIso(24),
    ditutup_pada: hoursAgoIso(16),
    kas_awal: 150000,
    total_tunai: 485000,
    total_qris: 320000,
    total_ekspektasi: 635000,
    kas_akhir: 635000,
    selisih: 0,
    jumlah_transaksi: 19,
    sync_status: 'synced',
  },
];

const INITIAL_OUTBOX: LocalOutboxItem[] = INITIAL_TRANSACTIONS.map((tx) => ({
  id: `ob-${tx.id.slice(-8)}`,
  tabel: 'transaksi' as const,
  record_id: tx.id,
  nomor_referensi: tx.nomor_struk,
  ringkasan: `${tx.items.reduce((s, i) => s + i.qty, 0)} item • ${tx.metode_bayar.toUpperCase()}`,
  nominal: tx.total,
  payload: JSON.stringify(tx),
  percobaan: 1,
  error_terakhir: null,
  dibuat_pada: tx.waktu_client,
  terkirim_pada: tx.waktu_client,
}));

export const transactionService = {
  // === MODE OFFLINE DEMO ===
  isOfflineMode(): boolean {
    if (!isBrowser()) return false;
    const simulatedOffline = localStorage.getItem(STORAGE_KEY_OFFLINE_MODE) === 'true';
    return simulatedOffline || !navigator.onLine;
  },

  isSimulatedOffline(): boolean {
    if (!isBrowser()) return false;
    return localStorage.getItem(STORAGE_KEY_OFFLINE_MODE) === 'true';
  },

  setSimulatedOffline(offline: boolean): void {
    if (!isBrowser()) return;
    localStorage.setItem(STORAGE_KEY_OFFLINE_MODE, String(offline));
  },

  // === COUNTER NOMOR STRUK LOKAL (Rule 2.6: D1-000001) ===
  getNextReceiptNumber(): string {
    const devCode = resolveDeviceCode();
    const next = getLocalCounterNumber() + 1;
    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_COUNTER, String(next));
    }
    return `${devCode}-${String(next).padStart(6, '0')}`;
  },

  /**
   * Sinkronkan counter nomor struk lokal agar minimal sama dengan nomor struk tertinggi di Supabase
   * untuk pasangan (merchant_id, device_kode). Mencegah bentrok nomor struk setelah ganti/clear browser.
   */
  async syncReceiptCounterFromSupabaseAsync(
    overrideMerchantId?: string,
    overrideDeviceCode?: string
  ): Promise<number> {
    if (this.isOfflineMode()) return getLocalCounterNumber();
    const merchantId =
      overrideMerchantId && UUID_REGEX.test(overrideMerchantId)
        ? overrideMerchantId
        : resolveMerchantUuid();
    const deviceCode = (overrideDeviceCode || resolveDeviceCode()).toUpperCase();
    const serverMax = await fetchHighestReceiptCounterAsync(merchantId, deviceCode);
    return bumpLocalCounterAtLeast(serverMax);
  },

  // === TRANSAKSI ===
  getTransactions(): StoredTransaction[] {
    const demo = isDemoMerchant();
    if (!isBrowser()) return demo ? INITIAL_TRANSACTIONS : [];
    const stored = localStorage.getItem(STORAGE_KEY_TRANSACTIONS);
    if (!stored) {
      if (demo) {
        localStorage.setItem(STORAGE_KEY_TRANSACTIONS, JSON.stringify(INITIAL_TRANSACTIONS));
        if (!localStorage.getItem(STORAGE_KEY_COUNTER)) {
          localStorage.setItem(STORAGE_KEY_COUNTER, String(INITIAL_TRANSACTIONS.length));
        }
        return INITIAL_TRANSACTIONS;
      }
      return [];
    }
    try {
      return JSON.parse(stored) as StoredTransaction[];
    } catch {
      return demo ? INITIAL_TRANSACTIONS : [];
    }
  },

  resetStoreLocalData(): void {
    if (!isBrowser()) return;
    localStorage.removeItem(STORAGE_KEY_TRANSACTIONS);
    localStorage.removeItem(STORAGE_KEY_OUTBOX);
    localStorage.removeItem(STORAGE_KEY_COUNTER);
    localStorage.removeItem(STORAGE_KEY_SHIFTS);
  },

  // Simpan transaksi secara SINKRON ke penyimpanan lokal + outbox + ledger stok (Rule 2.2 & 2.4)
  createTransaction(input: {
    shift_id: string;
    kasir_nama: string;
    items: ItemKeranjang[];
    subtotal: number;
    diskon_transaksi: number;
    total: number;
    metode_bayar: MetodeBayar;
    dibayar: number;
    kembalian: number;
    tipe_pesanan?: 'dine_in' | 'takeaway';
    nomor_meja?: string;
  }): { transaction: StoredTransaction; outboxItem: LocalOutboxItem; stockCount: number } {
    const id = generateId(); // UUIDv7 client-side
    const nomorStruk = this.getNextReceiptNumber();
    const now = new Date().toISOString();

    const transaction: StoredTransaction = {
      id,
      shift_id: input.shift_id,
      nomor_struk: nomorStruk,
      kasir_nama: input.kasir_nama,
      items: input.items.map((item) => ({ ...item })),
      subtotal: input.subtotal,
      diskon_transaksi: input.diskon_transaksi,
      total: input.total,
      metode_bayar: input.metode_bayar,
      dibayar: input.dibayar,
      kembalian: input.kembalian,
      status: 'selesai',
      waktu_client: now,
      sync_status: 'pending',
      tipe_pesanan: input.tipe_pesanan || 'dine_in',
      nomor_meja: input.nomor_meja?.trim() || undefined,
    };

    // 1. Simpan transaksi lokal (sinkron)
    const allTx = this.getTransactions();
    const updatedTx = [transaction, ...allTx];
    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_TRANSACTIONS, JSON.stringify(updatedTx));
    }

    // 2. Masukkan ke tabel Outbox lokal (sinkron)
    const totalQty = input.items.reduce((sum, i) => sum + i.qty, 0);
    const outboxItem: LocalOutboxItem = {
      id: generateId(),
      tabel: 'transaksi',
      record_id: transaction.id,
      nomor_referensi: transaction.nomor_struk,
      ringkasan: `${totalQty} item • ${input.metode_bayar.toUpperCase()} • ${input.kasir_nama}`,
      nominal: transaction.total,
      payload: JSON.stringify(transaction),
      percobaan: 0,
      error_terakhir: null,
      dibuat_pada: now,
      terkirim_pada: null,
    };

    const allOutbox = this.getOutbox();
    const newOutboxEntries: LocalOutboxItem[] = [outboxItem];

    // 3. Catat pergerakan stok keluar (append-only ledger, tidak pernah memblokir penjualan)
    const stockMovements = warehouseService.catatPenjualan({
      transaksi_id: transaction.id,
      nomor_struk: transaction.nomor_struk,
      items: input.items,
    });

    if (stockMovements.length > 0) {
      newOutboxEntries.push({
        id: generateId(),
        tabel: 'pergerakan_stok',
        record_id: stockMovements[0]?.id || generateId(),
        nomor_referensi: transaction.nomor_struk,
        ringkasan: `Ledger stok -${stockMovements.reduce((s, m) => s + Math.abs(m.qty), 0)} unit (${stockMovements.length} produk)`,
        nominal: null,
        payload: JSON.stringify(stockMovements),
        percobaan: 0,
        error_terakhir: null,
        dibuat_pada: now,
        terkirim_pada: null,
      });
    }

    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_OUTBOX, JSON.stringify([...newOutboxEntries, ...allOutbox]));
    }

    return { transaction, outboxItem, stockCount: stockMovements.length };
  },

  // Void / Batalkan transaksi dengan alasan & otorisasi Owner (tidak menghapus data, kembalikan stok ledger)
  voidTransaction(input: {
    id: string;
    alasan: string;
    oleh: string;
  }): { transaction: StoredTransaction | null; restoredCount: number } {
    const allTx = this.getTransactions();
    const target = allTx.find((t) => t.id === input.id);
    if (!target || target.status === 'void') {
      return { transaction: null, restoredCount: 0 };
    }

    const now = new Date().toISOString();
    const updatedTxItem: StoredTransaction = {
      ...target,
      status: 'void',
      void_alasan: input.alasan.trim() || 'Dibatalkan oleh Owner',
      void_oleh: input.oleh,
      void_pada: now,
      sync_status: 'pending',
    };

    const updatedList = allTx.map((t) => (t.id === input.id ? updatedTxItem : t));
    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_TRANSACTIONS, JSON.stringify(updatedList));
    }

    // Kembalikan stok melalui baris ledger baru (append-only, Rule 2.4)
    const restored = warehouseService.catatPengembalianVoid({
      transaksi_id: target.id,
      nomor_struk: target.nomor_struk,
      items: target.items,
      alasan: updatedTxItem.void_alasan || 'Void transaksi',
    });

    // Catat ke outbox untuk audit server (akan dikirim oleh background worker)
    const voidOutbox: LocalOutboxItem = {
      id: generateId(),
      tabel: 'transaksi',
      record_id: target.id,
      nomor_referensi: `VOID-${target.nomor_struk}`,
      ringkasan: `Void oleh ${input.oleh} • ${updatedTxItem.void_alasan}`,
      nominal: -target.total,
      payload: JSON.stringify(updatedTxItem),
      percobaan: 0,
      error_terakhir: null,
      dibuat_pada: now,
      terkirim_pada: null,
    };

    const allOutbox = this.getOutbox();
    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_OUTBOX, JSON.stringify([voidOutbox, ...allOutbox]));
    }

    // Trigger sync background non-blocking jika sedang online
    if (!this.isOfflineMode()) {
      void this.flushOutboxAsync();
    }

    return { transaction: updatedTxItem, restoredCount: restored.length };
  },

  // === OUTBOX & SYNC WORKER ===
  getOutbox(): LocalOutboxItem[] {
    const demo = isDemoMerchant();
    if (!isBrowser()) return demo ? INITIAL_OUTBOX : [];
    const stored = localStorage.getItem(STORAGE_KEY_OUTBOX);
    if (!stored) {
      if (demo) {
        localStorage.setItem(STORAGE_KEY_OUTBOX, JSON.stringify(INITIAL_OUTBOX));
        return INITIAL_OUTBOX;
      }
      return [];
    }
    try {
      return JSON.parse(stored) as LocalOutboxItem[];
    } catch {
      return demo ? INITIAL_OUTBOX : [];
    }
  },

  getPendingOutbox(): LocalOutboxItem[] {
    return this.getOutbox().filter((item) => item.terkirim_pada === null);
  },

  getFailedOutbox(): LocalOutboxItem[] {
    return this.getOutbox().filter((item) => item.terkirim_pada === null && item.error_terakhir !== null);
  },

  // Background Worker Asinkron: kirim antrean Outbox nyata ke Supabase Postgres secara idempoten (Rule 2.2 & 2.3)
  async flushOutboxAsync(): Promise<{
    syncedCount: number;
    remainingCount: number;
    cloudConnected: boolean;
    lastError?: string;
  }> {
    if (this.isOfflineMode()) {
      const pending = this.getPendingOutbox();
      return { syncedCount: 0, remainingCount: pending.length, cloudConnected: false };
    }

    const pendingItems = this.getPendingOutbox();
    if (pendingItems.length === 0) {
      return { syncedCount: 0, remainingCount: 0, cloudConnected: Boolean(getSupabaseClient()) };
    }

    const supabase = getSupabaseClient();
    // Jika env Supabase belum diisi, fallback ke simulasi lokal agar demo tetap berjalan
    if (!supabase) {
      const fallback = this.flushOutbox();
      return { ...fallback, cloudConnected: false };
    }

    const merchantId = resolveMerchantUuid();
    const deviceCode = resolveDeviceCode();
    const now = new Date().toISOString();

    const succeededIds = new Set<string>();
    const succeededTxIds = new Set<string>();
    const succeededShiftIds = new Set<string>();
    const failedErrors = new Map<string, string>();
    const failedTxIds = new Set<string>();
    const reassignedReceiptByTxId = new Map<string, string>();
    const reassignedReceiptByOutboxId = new Map<string, string>();

    // Urutkan dari yang paling lama dibuat (FIFO) agar kronologis
    const chronological = [...pendingItems].reverse();

    for (const item of chronological) {
      try {
        if (item.tabel === 'transaksi') {
          const tx = JSON.parse(item.payload) as StoredTransaction;
          const isVoid = tx.status === 'void';

          const txRow = {
            id: UUID_REGEX.test(tx.id) ? tx.id : generateId(),
            merchant_id: merchantId,
            device_kode: deviceCode,
            shift_id: tx.shift_id || null,
            kasir_nama: tx.kasir_nama,
            nomor_struk: tx.nomor_struk,
            subtotal: Math.round(tx.subtotal),
            diskon: Math.round(tx.diskon_transaksi || 0),
            total: Math.round(tx.total),
            metode_bayar: tx.metode_bayar,
            dibayar: Math.round(tx.dibayar),
            kembalian: Math.round(tx.kembalian || 0),
            tipe_pesanan: tx.tipe_pesanan || 'dine_in',
            nomor_meja: tx.nomor_meja || null,
            status: tx.status,
            void_alasan: tx.void_alasan || null,
            void_oleh: tx.void_oleh || null,
            void_pada: tx.void_pada || null,
            waktu_client: tx.waktu_client,
          };

          // Idempoten: untuk transaksi baru ON CONFLICT (id) DO NOTHING; untuk Void perbarui status audit
          let { error: txErr } = await supabase
            .from('transaksi')
            .upsert(txRow, { onConflict: 'id', ignoreDuplicates: !isVoid });

          // Lapis Pengaman 2 (Auto-Recovery): jika nomor struk bentrok (unique constraint),
          // geser otomatis ke nomor kosong berikutnya di server agar antrean Outbox langsung pulih.
          let recoveryAttempt = 0;
          while (
            txErr &&
            recoveryAttempt < 3 &&
            (txErr.code === '23505' ||
              txErr.message.includes('transaksi_merchant_id_device_kode_nomor_struk_key') ||
              txErr.message.includes('nomor_struk'))
          ) {
            recoveryAttempt += 1;
            const serverMax = await fetchHighestReceiptCounterAsync(merchantId, deviceCode);
            const nextNum = Math.max(getLocalCounterNumber(), serverMax) + 1;
            bumpLocalCounterAtLeast(nextNum);
            const newNomorStruk = `${deviceCode}-${String(nextNum).padStart(6, '0')}`;
            txRow.nomor_struk = newNomorStruk;

            const retryRes = await supabase
              .from('transaksi')
              .upsert(txRow, { onConflict: 'id', ignoreDuplicates: !isVoid });
            txErr = retryRes.error;

            if (!txErr) {
              reassignedReceiptByTxId.set(item.record_id, newNomorStruk);
              reassignedReceiptByOutboxId.set(item.id, newNomorStruk);
            }
          }

          if (txErr) throw new Error(txErr.message);

          if (!isVoid && tx.items && tx.items.length > 0) {
            const itemRows = tx.items.map((it) => ({
              id: generateId(),
              transaksi_id: txRow.id,
              produk_id: it.produk_id,
              varian_id: it.varian_id || null,
              nama_produk: it.nama_produk,
              harga_satuan: Math.round(it.harga_satuan),
              qty: it.qty,
              diskon: Math.round(it.diskon || 0),
              catatan: it.catatan || null,
              subtotal: Math.round(it.harga_satuan * it.qty - (it.diskon || 0) * it.qty),
            }));

            // Hanya sisipkan item jika transaksi belum punya item di server (mencegah duplikasi saat retry)
            const { count: existingItemsCount } = await supabase
              .from('transaksi_item')
              .select('id', { count: 'exact', head: true })
              .eq('transaksi_id', txRow.id);

            if (!existingItemsCount || existingItemsCount === 0) {
              const { error: itemsErr } = await supabase
                .from('transaksi_item')
                .upsert(itemRows, { onConflict: 'id', ignoreDuplicates: true });
              if (itemsErr) throw new Error(itemsErr.message);
            }
          }

          succeededIds.add(item.id);
          succeededTxIds.add(item.record_id);

          if (isVoid) {
            void dispatchOwnerWhatsappAsync(`void:${txRow.id}`, {
              merchantId,
              eventType: 'tx_void',
              refKey: `void:${txRow.id}`,
              voidData: {
                nomorStruk: txRow.nomor_struk,
                total: txRow.total,
                metodeBayar: txRow.metode_bayar,
                kasirNama: txRow.kasir_nama,
                voidOleh: txRow.void_oleh || 'Owner',
                voidAlasan: txRow.void_alasan || 'Dibatalkan oleh Owner',
                waktu: txRow.void_pada || now,
              },
            });
          }
        } else if (item.tabel === 'shift') {
          const sh = JSON.parse(item.payload) as ClosedShiftRecord;
          const shiftRow = {
            id: UUID_REGEX.test(sh.id) ? sh.id : generateId(),
            merchant_id: merchantId,
            device_kode: sh.device_kode || deviceCode,
            kasir_nama: sh.kasir_nama,
            dibuka_pada: sh.dibuka_pada,
            ditutup_pada: sh.ditutup_pada,
            kas_awal: Math.round(sh.kas_awal),
            total_tunai: Math.round(sh.total_tunai),
            total_qris: Math.round(sh.total_qris),
            total_kas_masuk: Math.round(sh.total_kas_masuk || 0),
            total_kas_keluar: Math.round(sh.total_kas_keluar || 0),
            mutasi_kas: Array.isArray(sh.mutasi_kas) ? sh.mutasi_kas : [],
            total_transaksi: sh.jumlah_transaksi,
            kas_ekspektasi: Math.round(sh.total_ekspektasi),
            kas_akhir: Math.round(sh.kas_akhir),
            selisih: Math.round(sh.selisih),
          };
          const { error: shErr } = await supabase
            .from('shift')
            .upsert(shiftRow, { onConflict: 'id', ignoreDuplicates: true });
          if (shErr) throw new Error(shErr.message);

          succeededIds.add(item.id);
          succeededShiftIds.add(item.record_id);

          void dispatchOwnerWhatsappAsync(`shift:${shiftRow.id}`, {
            merchantId,
            eventType: 'shift_close',
            refKey: `shift:${shiftRow.id}`,
            shiftData: {
              deviceKode: shiftRow.device_kode,
              kasirNama: shiftRow.kasir_nama,
              dibukaPada: shiftRow.dibuka_pada,
              ditutupPada: shiftRow.ditutup_pada,
              kasAwal: shiftRow.kas_awal,
              totalTunai: shiftRow.total_tunai,
              totalQris: shiftRow.total_qris,
              totalKasMasuk: shiftRow.total_kas_masuk,
              totalKasKeluar: shiftRow.total_kas_keluar,
              totalEkspektasi: shiftRow.kas_ekspektasi,
              kasAkhir: shiftRow.kas_akhir,
              selisih: shiftRow.selisih,
              jumlahTransaksi: shiftRow.total_transaksi,
              mutasiKas: shiftRow.mutasi_kas,
            },
          });
        } else if (item.tabel === 'pergerakan_stok') {
          const moves = JSON.parse(item.payload) as Array<{
            id: string;
            produk_id: string;
            produk_nama?: string;
            gudang_id?: string;
            qty: number;
            tipe?: string;
            nomor_referensi?: string;
            catatan?: string;
            waktu_client?: string;
          }>;
          const rows = (Array.isArray(moves) ? moves : []).map((m) => ({
            id: UUID_REGEX.test(m.id) ? m.id : generateId(),
            merchant_id: merchantId,
            produk_id: m.produk_id,
            produk_nama: m.produk_nama || null,
            gudang_id: m.gudang_id || null,
            qty: m.qty,
            tipe: m.tipe && ['penjualan', 'masuk', 'penyesuaian', 'awal', 'void'].includes(m.tipe)
              ? m.tipe
              : 'penjualan',
            nomor_referensi: m.nomor_referensi || item.nomor_referensi,
            catatan: m.catatan || null,
            waktu_client: m.waktu_client || item.dibuat_pada,
          }));
          if (rows.length > 0) {
            const { error: mvErr } = await supabase
              .from('pergerakan_stok')
              .upsert(rows, { onConflict: 'id', ignoreDuplicates: true });
            if (mvErr) throw new Error(mvErr.message);
          }
          succeededIds.add(item.id);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal terhubung ke server Supabase';
        failedErrors.set(item.id, msg);
        if (item.tabel === 'transaksi') failedTxIds.add(item.record_id);
      }
    }

    const updatedOutbox = this.getOutbox().map((item) => {
      if (succeededIds.has(item.id)) {
        const reassignedNo = reassignedReceiptByOutboxId.get(item.id);
        let nextPayload = item.payload;
        if (reassignedNo && item.tabel === 'transaksi') {
          try {
            const parsedTx = JSON.parse(item.payload) as StoredTransaction;
            nextPayload = JSON.stringify({ ...parsedTx, nomor_struk: reassignedNo });
          } catch {
            // biarkan payload lama jika gagal parse
          }
        }
        return {
          ...item,
          nomor_referensi: reassignedNo || item.nomor_referensi,
          payload: nextPayload,
          percobaan: item.percobaan + 1,
          error_terakhir: null,
          terkirim_pada: now,
        };
      }
      if (failedErrors.has(item.id)) {
        return {
          ...item,
          percobaan: item.percobaan + 1,
          error_terakhir: failedErrors.get(item.id) || 'Gagal kirim ke Supabase',
        };
      }
      return item;
    });

    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_OUTBOX, JSON.stringify(updatedOutbox));

      if (succeededTxIds.size > 0 || failedTxIds.size > 0 || reassignedReceiptByTxId.size > 0) {
        const updatedTx = this.getTransactions().map((tx) => {
          const reassignedNo = reassignedReceiptByTxId.get(tx.id);
          if (succeededTxIds.has(tx.id)) {
            return {
              ...tx,
              nomor_struk: reassignedNo || tx.nomor_struk,
              sync_status: 'synced' as const,
            };
          }
          if (failedTxIds.has(tx.id)) return { ...tx, sync_status: 'failed' as const };
          return tx;
        });
        localStorage.setItem(STORAGE_KEY_TRANSACTIONS, JSON.stringify(updatedTx));
      }

      if (succeededShiftIds.size > 0) {
        const updatedShifts = this.getShiftHistory().map((sh) =>
          succeededShiftIds.has(sh.id) ? { ...sh, sync_status: 'synced' as const } : sh
        );
        localStorage.setItem(STORAGE_KEY_SHIFTS, JSON.stringify(updatedShifts));
      }
    }

    const remainingCount = updatedOutbox.filter((i) => i.terkirim_pada === null).length;
    const firstError = failedErrors.size > 0 ? Array.from(failedErrors.values())[0] : undefined;
    return {
      syncedCount: succeededIds.size,
      remainingCount,
      cloudConnected: true,
      lastError: firstError,
    };
  },

  // Flush lokal sinkron (hanya dipakai sebagai fallback jika Supabase env belum dikonfigurasi)
  flushOutbox(): { syncedCount: number; remainingCount: number } {
    if (this.isOfflineMode()) {
      const pending = this.getPendingOutbox();
      return { syncedCount: 0, remainingCount: pending.length };
    }

    const now = new Date().toISOString();
    const outbox = this.getOutbox();
    const syncedTxIds = new Set<string>();
    const syncedShiftIds = new Set<string>();
    let syncedCount = 0;

    const updatedOutbox = outbox.map((item) => {
      if (item.terkirim_pada !== null) return item;
      syncedCount += 1;
      if (item.tabel === 'transaksi') syncedTxIds.add(item.record_id);
      if (item.tabel === 'shift') syncedShiftIds.add(item.record_id);
      return {
        ...item,
        percobaan: item.percobaan + 1,
        error_terakhir: null,
        terkirim_pada: now,
      };
    });

    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_OUTBOX, JSON.stringify(updatedOutbox));

      if (syncedTxIds.size > 0) {
        const updatedTx = this.getTransactions().map((tx) =>
          syncedTxIds.has(tx.id) ? { ...tx, sync_status: 'synced' as const } : tx
        );
        localStorage.setItem(STORAGE_KEY_TRANSACTIONS, JSON.stringify(updatedTx));
      }

      if (syncedShiftIds.size > 0) {
        const updatedShifts = this.getShiftHistory().map((sh) =>
          syncedShiftIds.has(sh.id) ? { ...sh, sync_status: 'synced' as const } : sh
        );
        localStorage.setItem(STORAGE_KEY_SHIFTS, JSON.stringify(updatedShifts));
      }
    }

    return { syncedCount, remainingCount: 0 };
  },

  // Simulasikan kegagalan jaringan untuk demo ketahanan Outbox (data tidak pernah dihapus!)
  simulateSyncFailure(): number {
    const outbox = this.getOutbox();
    let affected = 0;
    const failedTxIds = new Set<string>();

    const updatedOutbox = outbox.map((item) => {
      if (item.terkirim_pada !== null) return item;
      affected += 1;
      if (item.tabel === 'transaksi') failedTxIds.add(item.record_id);
      return {
        ...item,
        percobaan: item.percobaan + 1,
        error_terakhir: 'Timeout koneksi server (retry otomatis aktif — data aman di perangkat)',
      };
    });

    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_OUTBOX, JSON.stringify(updatedOutbox));
      if (failedTxIds.size > 0) {
        const updatedTx = this.getTransactions().map((tx) =>
          failedTxIds.has(tx.id) ? { ...tx, sync_status: 'failed' as const } : tx
        );
        localStorage.setItem(STORAGE_KEY_TRANSACTIONS, JSON.stringify(updatedTx));
      }
    }

    return affected;
  },

  // === RIWAYAT SHIFT ===
  getShiftHistory(): ClosedShiftRecord[] {
    const demo = isDemoMerchant();
    if (!isBrowser()) return demo ? INITIAL_SHIFTS : [];
    const stored = localStorage.getItem(STORAGE_KEY_SHIFTS);
    if (!stored) {
      if (demo) {
        localStorage.setItem(STORAGE_KEY_SHIFTS, JSON.stringify(INITIAL_SHIFTS));
        return INITIAL_SHIFTS;
      }
      return [];
    }
    try {
      return JSON.parse(stored) as ClosedShiftRecord[];
    } catch {
      return demo ? INITIAL_SHIFTS : [];
    }
  },

  recordClosedShift(record: Omit<ClosedShiftRecord, 'device_kode' | 'sync_status'>): ClosedShiftRecord {
    const now = new Date().toISOString();
    const devCode = resolveDeviceCode();
    const fullRecord: ClosedShiftRecord = {
      ...record,
      device_kode: devCode,
      sync_status: 'pending',
    };

    const existing = this.getShiftHistory();
    const updated = [fullRecord, ...existing];
    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_SHIFTS, JSON.stringify(updated));
    }

    // Masukkan ke outbox (dikirim oleh background worker ke Supabase)
    const outboxEntry: LocalOutboxItem = {
      id: generateId(),
      tabel: 'shift',
      record_id: fullRecord.id,
      nomor_referensi: `SHIFT-${fullRecord.id.slice(-6).toUpperCase()}`,
      ringkasan: `Tutup Shift ${fullRecord.kasir_nama} • Selisih Rp ${fullRecord.selisih.toLocaleString('id-ID')}`,
      nominal: fullRecord.kas_akhir,
      payload: JSON.stringify(fullRecord),
      percobaan: 0,
      error_terakhir: null,
      dibuat_pada: now,
      terkirim_pada: null,
    };

    const allOutbox = this.getOutbox();
    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_OUTBOX, JSON.stringify([outboxEntry, ...allOutbox]));
    }

    if (!this.isOfflineMode()) {
      void this.flushOutboxAsync();
    }

    return fullRecord;
  },

  // Kirim notifikasi Tutup Shift langsung ke WA Owner via Fonnte (dideduplikasi dengan background Outbox)
  notifyOwnerShiftCloseAsync(
    input: {
      shiftId: string;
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
    },
    force = false
  ): Promise<OwnerWaDispatchResult> {
    const merchantId = resolveMerchantUuid();
    return dispatchOwnerWhatsappAsync(
      `shift:${input.shiftId}`,
      {
        merchantId,
        eventType: 'shift_close',
        refKey: `shift:${input.shiftId}`,
        shiftData: {
          deviceKode: input.deviceKode,
          kasirNama: input.kasirNama,
          dibukaPada: input.dibukaPada,
          ditutupPada: input.ditutupPada,
          kasAwal: input.kasAwal,
          totalTunai: input.totalTunai,
          totalQris: input.totalQris,
          totalKasMasuk: input.totalKasMasuk,
          totalKasKeluar: input.totalKasKeluar,
          totalEkspektasi: input.totalEkspektasi,
          kasAkhir: input.kasAkhir,
          selisih: input.selisih,
          jumlahTransaksi: input.jumlahTransaksi,
          mutasiKas: input.mutasiKas || [],
        },
      },
      force
    );
  },

  // Ringkasan status untuk indikator header
  getSyncSummary(): {
    status: 'ok' | 'pending' | 'error';
    pendingCount: number;
    syncedCount: number;
    failedCount: number;
    isOffline: boolean;
  } {
    const outbox = this.getOutbox();
    const pending = outbox.filter((i) => i.terkirim_pada === null);
    const failed = pending.filter((i) => i.error_terakhir !== null);
    const synced = outbox.filter((i) => i.terkirim_pada !== null);
    const isOffline = this.isOfflineMode();

    let status: 'ok' | 'pending' | 'error' = 'ok';
    if (failed.length > 0) {
      status = 'error';
    } else if (pending.length > 0 || isOffline) {
      status = 'pending';
    }

    return {
      status,
      pendingCount: pending.length,
      syncedCount: synced.length,
      failedCount: failed.length,
      isOffline,
    };
  },
};

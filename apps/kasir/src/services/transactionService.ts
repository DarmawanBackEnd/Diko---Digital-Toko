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
} from '@kasir-pintar/core';
import { warehouseService } from './warehouseService';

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
    if (!isBrowser()) return `${DEVICE_CODE}-000005`;
    const raw = localStorage.getItem(STORAGE_KEY_COUNTER);
    const current = raw ? parseInt(raw, 10) : INITIAL_TRANSACTIONS.length;
    const next = (Number.isNaN(current) ? INITIAL_TRANSACTIONS.length : current) + 1;
    localStorage.setItem(STORAGE_KEY_COUNTER, String(next));
    return `${DEVICE_CODE}-${String(next).padStart(6, '0')}`;
  },

  // === TRANSAKSI ===
  getTransactions(): StoredTransaction[] {
    if (!isBrowser()) return INITIAL_TRANSACTIONS;
    const stored = localStorage.getItem(STORAGE_KEY_TRANSACTIONS);
    if (!stored) {
      localStorage.setItem(STORAGE_KEY_TRANSACTIONS, JSON.stringify(INITIAL_TRANSACTIONS));
      if (!localStorage.getItem(STORAGE_KEY_COUNTER)) {
        localStorage.setItem(STORAGE_KEY_COUNTER, String(INITIAL_TRANSACTIONS.length));
      }
      return INITIAL_TRANSACTIONS;
    }
    try {
      return JSON.parse(stored) as StoredTransaction[];
    } catch {
      return INITIAL_TRANSACTIONS;
    }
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
    const isOffline = this.isOfflineMode();
    const updatedTxItem: StoredTransaction = {
      ...target,
      status: 'void',
      void_alasan: input.alasan.trim() || 'Dibatalkan oleh Owner',
      void_oleh: input.oleh,
      void_pada: now,
      sync_status: isOffline ? 'pending' : 'synced',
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

    // Catat ke outbox untuk audit server
    const voidOutbox: LocalOutboxItem = {
      id: generateId(),
      tabel: 'transaksi',
      record_id: target.id,
      nomor_referensi: `VOID-${target.nomor_struk}`,
      ringkasan: `Void oleh ${input.oleh} • ${updatedTxItem.void_alasan}`,
      nominal: -target.total,
      payload: JSON.stringify(updatedTxItem),
      percobaan: isOffline ? 0 : 1,
      error_terakhir: null,
      dibuat_pada: now,
      terkirim_pada: isOffline ? null : now,
    };

    const allOutbox = this.getOutbox();
    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_OUTBOX, JSON.stringify([voidOutbox, ...allOutbox]));
    }

    return { transaction: updatedTxItem, restoredCount: restored.length };
  },

  // === OUTBOX & SYNC WORKER ===
  getOutbox(): LocalOutboxItem[] {
    if (!isBrowser()) return INITIAL_OUTBOX;
    const stored = localStorage.getItem(STORAGE_KEY_OUTBOX);
    if (!stored) {
      localStorage.setItem(STORAGE_KEY_OUTBOX, JSON.stringify(INITIAL_OUTBOX));
      return INITIAL_OUTBOX;
    }
    try {
      return JSON.parse(stored) as LocalOutboxItem[];
    } catch {
      return INITIAL_OUTBOX;
    }
  },

  getPendingOutbox(): LocalOutboxItem[] {
    return this.getOutbox().filter((item) => item.terkirim_pada === null);
  },

  getFailedOutbox(): LocalOutboxItem[] {
    return this.getOutbox().filter((item) => item.terkirim_pada === null && item.error_terakhir !== null);
  },

  // Flush seluruh antrean outbox pending (idempoten berdasarkan UUIDv7)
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
    if (!isBrowser()) return INITIAL_SHIFTS;
    const stored = localStorage.getItem(STORAGE_KEY_SHIFTS);
    if (!stored) {
      localStorage.setItem(STORAGE_KEY_SHIFTS, JSON.stringify(INITIAL_SHIFTS));
      return INITIAL_SHIFTS;
    }
    try {
      return JSON.parse(stored) as ClosedShiftRecord[];
    } catch {
      return INITIAL_SHIFTS;
    }
  },

  recordClosedShift(record: Omit<ClosedShiftRecord, 'device_kode' | 'sync_status'>): ClosedShiftRecord {
    const now = new Date().toISOString();
    const isOffline = this.isOfflineMode();
    const fullRecord: ClosedShiftRecord = {
      ...record,
      device_kode: DEVICE_CODE,
      sync_status: isOffline ? 'pending' : 'synced',
    };

    const existing = this.getShiftHistory();
    const updated = [fullRecord, ...existing];
    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_SHIFTS, JSON.stringify(updated));
    }

    // Masukkan ke outbox
    const outboxEntry: LocalOutboxItem = {
      id: generateId(),
      tabel: 'shift',
      record_id: fullRecord.id,
      nomor_referensi: `SHIFT-${fullRecord.id.slice(-6).toUpperCase()}`,
      ringkasan: `Tutup Shift ${fullRecord.kasir_nama} • Selisih Rp ${fullRecord.selisih.toLocaleString('id-ID')}`,
      nominal: fullRecord.kas_akhir,
      payload: JSON.stringify(fullRecord),
      percobaan: isOffline ? 0 : 1,
      error_terakhir: null,
      dibuat_pada: now,
      terkirim_pada: isOffline ? null : now,
    };

    const allOutbox = this.getOutbox();
    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_OUTBOX, JSON.stringify([outboxEntry, ...allOutbox]));
    }

    return fullRecord;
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

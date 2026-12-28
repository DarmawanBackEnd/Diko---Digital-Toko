// Service Transaksi & Audit Shift Backoffice Diko (Digital Toko)
// Mendukung persistensi lokal (localStorage) dan siap disambungkan ke Supabase Postgres + RLS

import {
  generateId,
  type ItemKeranjang,
  type MetodeBayar,
  type StatusTransaksi,
  type MutasiKasShift,
} from '@kasir-pintar/core';
import { getSupabaseClient, DEFAULT_MERCHANT_UUID, isSupabaseConfigured } from './supabaseClient';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveBackofficeMerchantUuid(): string {
  if (typeof window === 'undefined') return DEFAULT_MERCHANT_UUID;
  try {
    const raw = localStorage.getItem('diko_merchant_profile_v1');
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, string>;
      const id = parsed.id || parsed.merchantId || '';
      if (UUID_REGEX.test(id)) return id;
    }
  } catch {
    // fallback
  }
  return DEFAULT_MERCHANT_UUID;
}

export interface BackofficeTransaction {
  id: string; // UUIDv7 dari perangkat kasir
  device_kode: string;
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
  void_alasan?: string;
  void_oleh?: string;
  void_pada?: string;
  waktu_client: string;
  waktu_server: string;
  sync_status: 'synced' | 'pending';
}

export interface BackofficeShiftRecord {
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
}

const STORAGE_KEY_BO_TRANSACTIONS = 'diko_bo_transactions_v1';
const STORAGE_KEY_BO_SHIFTS = 'diko_bo_shifts_v1';

const isBrowser = () => typeof window !== 'undefined';

function minutesAgoIso(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - hours * 3_600_000).toISOString();
}

const INITIAL_TRANSACTIONS: BackofficeTransaction[] = [
  {
    id: '019b0a10-2000-7000-8000-000000000008',
    device_kode: 'D1',
    shift_id: '019b0a00-0000-7000-8000-000000000003',
    nomor_struk: 'D1-000008',
    kasir_nama: 'Desia',
    items: [
      { produk_id: 'p3', varian_id: 'v5', nama_produk: 'Kopi Susu Diko (Reguler (Dingin))', harga_satuan: 22000, qty: 2, diskon: 0 },
      { produk_id: 'p9', varian_id: null, nama_produk: 'Kentang Goreng Krispi', harga_satuan: 18000, qty: 1, diskon: 0 },
    ],
    subtotal: 62000,
    diskon_transaksi: 5000,
    total: 57000,
    metode_bayar: 'tunai',
    dibayar: 60000,
    kembalian: 3000,
    status: 'selesai',
    waktu_client: minutesAgoIso(12),
    waktu_server: minutesAgoIso(12),
    sync_status: 'synced',
  },
  {
    id: '019b0a10-2000-7000-8000-000000000007',
    device_kode: 'D1',
    shift_id: '019b0a00-0000-7000-8000-000000000003',
    nomor_struk: 'D1-000007',
    kasir_nama: 'Desia',
    items: [
      { produk_id: 'p5', varian_id: 'v8', nama_produk: 'Matcha Latte (Dingin (Iced))', harga_satuan: 27000, qty: 2, diskon: 0 },
      { produk_id: 'p10', varian_id: null, nama_produk: 'Roti Bakar Cokelat Keju', harga_satuan: 20000, qty: 1, diskon: 0 },
    ],
    subtotal: 74000,
    diskon_transaksi: 0,
    total: 74000,
    metode_bayar: 'qris',
    dibayar: 74000,
    kembalian: 0,
    status: 'selesai',
    waktu_client: minutesAgoIso(28),
    waktu_server: minutesAgoIso(28),
    sync_status: 'synced',
  },
  {
    id: '019b0a10-2000-7000-8000-000000000006',
    device_kode: 'D1',
    shift_id: '019b0a00-0000-7000-8000-000000000003',
    nomor_struk: 'D1-000006',
    kasir_nama: 'Desia',
    items: [
      { produk_id: 'p7', varian_id: null, nama_produk: 'Nasi Goreng Kampung Diko', harga_satuan: 32000, qty: 2, diskon: 0 },
      { produk_id: 'p2', varian_id: 'v4', nama_produk: 'Americano (Dingin (Iced))', harga_satuan: 20000, qty: 1, diskon: 0 },
    ],
    subtotal: 84000,
    diskon_transaksi: 0,
    total: 84000,
    metode_bayar: 'tunai',
    dibayar: 100000,
    kembalian: 16000,
    status: 'selesai',
    waktu_client: minutesAgoIso(52),
    waktu_server: minutesAgoIso(51),
    sync_status: 'synced',
  },
  {
    id: '019b0a10-2000-7000-8000-000000000005',
    device_kode: 'D1',
    shift_id: '019b0a00-0000-7000-8000-000000000003',
    nomor_struk: 'D1-000005',
    kasir_nama: 'Budi',
    items: [
      { produk_id: 'p8', varian_id: null, nama_produk: 'Rice Bowl Chicken Teriyaki', harga_satuan: 35000, qty: 2, diskon: 0 },
      { produk_id: 'p6', varian_id: null, nama_produk: 'Chocolate Signature', harga_satuan: 24000, qty: 2, diskon: 0 },
    ],
    subtotal: 118000,
    diskon_transaksi: 10000,
    total: 108000,
    metode_bayar: 'qris',
    dibayar: 108000,
    kembalian: 0,
    status: 'selesai',
    waktu_client: minutesAgoIso(95),
    waktu_server: minutesAgoIso(95),
    sync_status: 'synced',
  },
  {
    id: '019b0a10-2000-7000-8000-000000000004',
    device_kode: 'D1',
    shift_id: '019b0a00-0000-7000-8000-000000000003',
    nomor_struk: 'D1-000004',
    kasir_nama: 'Desia',
    items: [
      { produk_id: 'p4', varian_id: null, nama_produk: 'Caramel Macchiato', harga_satuan: 26000, qty: 1, diskon: 0 },
      { produk_id: 'p1', varian_id: 'v2', nama_produk: 'Espresso (Double Shot)', harga_satuan: 20000, qty: 1, diskon: 0 },
    ],
    subtotal: 46000,
    diskon_transaksi: 0,
    total: 46000,
    metode_bayar: 'tunai',
    dibayar: 50000,
    kembalian: 4000,
    status: 'selesai',
    waktu_client: minutesAgoIso(135),
    waktu_server: minutesAgoIso(135),
    sync_status: 'synced',
  },
  {
    id: '019b0a10-2000-7000-8000-000000000003',
    device_kode: 'D1',
    shift_id: '019b0a00-0000-7000-8000-000000000003',
    nomor_struk: 'D1-000003',
    kasir_nama: 'Desia',
    items: [
      { produk_id: 'p3', varian_id: 'v6', nama_produk: 'Kopi Susu Diko (Large (Dingin))', harga_satuan: 27000, qty: 3, diskon: 0 },
    ],
    subtotal: 81000,
    diskon_transaksi: 0,
    total: 81000,
    metode_bayar: 'qris',
    dibayar: 81000,
    kembalian: 0,
    status: 'selesai',
    waktu_client: minutesAgoIso(178),
    waktu_server: minutesAgoIso(178),
    sync_status: 'synced',
  },
];

const INITIAL_SHIFTS: BackofficeShiftRecord[] = [
  {
    id: '019b0950-0000-7000-8000-000000000002',
    kasir_nama: 'Desia',
    device_kode: 'D1',
    dibuka_pada: hoursAgoIso(22),
    ditutup_pada: hoursAgoIso(14),
    kas_awal: 150000,
    total_tunai: 520000,
    total_qris: 385000,
    total_ekspektasi: 670000,
    kas_akhir: 670000,
    selisih: 0,
    jumlah_transaksi: 24,
  },
  {
    id: '019b0850-0000-7000-8000-000000000001',
    kasir_nama: 'Ahmad',
    device_kode: 'D1',
    dibuka_pada: hoursAgoIso(46),
    ditutup_pada: hoursAgoIso(38),
    kas_awal: 150000,
    total_tunai: 410000,
    total_qris: 295000,
    total_ekspektasi: 560000,
    kas_akhir: 555000,
    selisih: -5000,
    jumlah_transaksi: 19,
  },
];

function isDemoMerchant(): boolean {
  return resolveBackofficeMerchantUuid() === DEFAULT_MERCHANT_UUID;
}

export const backofficeTransactionService = {
  getTransactions(): BackofficeTransaction[] {
    if (!isBrowser()) return isDemoMerchant() ? INITIAL_TRANSACTIONS : [];
    const raw = localStorage.getItem(STORAGE_KEY_BO_TRANSACTIONS);
    if (!raw) {
      if (isDemoMerchant()) {
        localStorage.setItem(STORAGE_KEY_BO_TRANSACTIONS, JSON.stringify(INITIAL_TRANSACTIONS));
        return INITIAL_TRANSACTIONS;
      }
      return [];
    }
    try {
      return JSON.parse(raw) as BackofficeTransaction[];
    } catch {
      return isDemoMerchant() ? INITIAL_TRANSACTIONS : [];
    }
  },

  // Simulasikan penerimaan batch sync baru dari perangkat kasir (untuk demo live di Backoffice)
  simulateIncomingSync(): BackofficeTransaction {
    const existing = this.getTransactions();
    const nextNum = existing.length + 3;
    const now = new Date().toISOString();
    const isQris = nextNum % 2 === 0;
    const items: ItemKeranjang[] = [
      {
        produk_id: 'p3',
        varian_id: 'v5',
        nama_produk: 'Kopi Susu Diko (Reguler (Dingin))',
        harga_satuan: 22000,
        qty: 2,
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
    ];
    const subtotal = 64000;
    const total = 64000;

    const newTx: BackofficeTransaction = {
      id: generateId(), // UUIDv7 dari perangkat kasir
      device_kode: 'D1',
      shift_id: '019b0a00-0000-7000-8000-000000000003',
      nomor_struk: `D1-${String(nextNum).padStart(6, '0')}`,
      kasir_nama: 'Desia',
      items,
      subtotal,
      diskon_transaksi: 0,
      total,
      metode_bayar: isQris ? 'qris' : 'tunai',
      dibayar: isQris ? total : 70000,
      kembalian: isQris ? 0 : 6000,
      status: 'selesai',
      waktu_client: now,
      waktu_server: now,
      sync_status: 'synced',
    };

    const updated = [newTx, ...existing];
    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_BO_TRANSACTIONS, JSON.stringify(updated));
    }
    return newTx;
  },

  getShifts(): BackofficeShiftRecord[] {
    if (!isBrowser()) return isDemoMerchant() ? INITIAL_SHIFTS : [];
    const raw = localStorage.getItem(STORAGE_KEY_BO_SHIFTS);
    if (!raw) {
      if (isDemoMerchant()) {
        localStorage.setItem(STORAGE_KEY_BO_SHIFTS, JSON.stringify(INITIAL_SHIFTS));
        return INITIAL_SHIFTS;
      }
      return [];
    }
    try {
      return JSON.parse(raw) as BackofficeShiftRecord[];
    } catch {
      return isDemoMerchant() ? INITIAL_SHIFTS : [];
    }
  },

  isCloudEnabled(): boolean {
    return isSupabaseConfigured();
  },

  // Tarik transaksi nyata dari Supabase Postgres + gabungkan dengan cache tanpa duplikasi (berdasarkan UUIDv7)
  async fetchTransactionsFromSupabase(force = false): Promise<{
    transactions: BackofficeTransaction[];
    cloudCount: number;
    connected: boolean;
  }> {
    const supabase = getSupabaseClient();
    const localList = this.getTransactions();
    if (!supabase) {
      return { transactions: localList, cloudCount: 0, connected: false };
    }

    const merchantId = resolveBackofficeMerchantUuid();
    if (
      !force &&
      txLastMerchantId === merchantId &&
      Date.now() - txLastFetchAt < TX_FETCH_TTL_MS
    ) {
      return { transactions: localList, cloudCount: localList.length, connected: true };
    }

    if (inFlightTxFetch && !force) {
      return inFlightTxFetch;
    }

    const task = (async () => {
      try {
        const { data, error } = await supabase
          .from('transaksi')
          .select(
            'id, device_kode, shift_id, nomor_struk, kasir_nama, subtotal, diskon, total, metode_bayar, dibayar, kembalian, status, void_alasan, void_oleh, void_pada, waktu_client, waktu_server, transaksi_item(produk_id, varian_id, nama_produk, harga_satuan, qty, diskon, catatan)'
          )
          .eq('merchant_id', merchantId)
          .order('waktu_client', { ascending: false })
          .limit(200);

        if (error || !data) {
          return { transactions: localList, cloudCount: 0, connected: false };
        }

        interface SupabaseTxRow {
          id: string;
          device_kode: string;
          shift_id: string | null;
          nomor_struk: string;
          kasir_nama: string;
          subtotal: number;
          diskon: number;
          total: number;
          metode_bayar: string;
          dibayar: number;
          kembalian: number;
          status: string;
          void_alasan: string | null;
          void_oleh: string | null;
          void_pada: string | null;
          waktu_client: string;
          waktu_server: string;
          transaksi_item?: Array<{
            produk_id: string;
            varian_id: string | null;
            nama_produk: string;
            harga_satuan: number;
            qty: number;
            diskon: number;
            catatan: string | null;
          }>;
        }

        const cloudTx: BackofficeTransaction[] = (data as unknown as SupabaseTxRow[]).map((row) => ({
          id: row.id,
          device_kode: row.device_kode || 'D1',
          shift_id: row.shift_id || 'shift-cloud',
          nomor_struk: row.nomor_struk,
          kasir_nama: row.kasir_nama,
          items: (row.transaksi_item || []).map((it) => ({
            produk_id: it.produk_id,
            varian_id: it.varian_id,
            nama_produk: it.nama_produk,
            harga_satuan: Number(it.harga_satuan),
            qty: Number(it.qty),
            diskon: Number(it.diskon || 0),
            catatan: it.catatan || undefined,
          })),
          subtotal: Number(row.subtotal),
          diskon_transaksi: Number(row.diskon || 0),
          total: Number(row.total),
          metode_bayar: (row.metode_bayar === 'qris' ? 'qris' : 'tunai') as MetodeBayar,
          dibayar: Number(row.dibayar),
          kembalian: Number(row.kembalian || 0),
          status: (row.status === 'void' ? 'void' : 'selesai') as StatusTransaksi,
          void_alasan: row.void_alasan || undefined,
          void_oleh: row.void_oleh || undefined,
          void_pada: row.void_pada || undefined,
          waktu_client: row.waktu_client,
          waktu_server: row.waktu_server || row.waktu_client,
          sync_status: 'synced',
        }));

        // Untuk merchant nyata, ganti daftar lokal dengan data cloud agar data demo tidak pernah tercampur
        const merged = isDemoMerchant()
          ? (() => {
              const cloudIds = new Set(cloudTx.map((t) => t.id));
              return [...cloudTx, ...localList.filter((t) => !cloudIds.has(t.id))];
            })()
          : [...cloudTx];
        merged.sort((a, b) => new Date(b.waktu_client).getTime() - new Date(a.waktu_client).getTime());

        if (isBrowser()) {
          localStorage.setItem(STORAGE_KEY_BO_TRANSACTIONS, JSON.stringify(merged));
        }

        txLastMerchantId = merchantId;
        txLastFetchAt = Date.now();
        return { transactions: merged, cloudCount: cloudTx.length, connected: true };
      } finally {
        inFlightTxFetch = null;
      }
    })();

    inFlightTxFetch = task;
    return task;
  },

  // Tarik riwayat audit shift dari Supabase
  async fetchShiftsFromSupabase(force = false): Promise<BackofficeShiftRecord[]> {
    const supabase = getSupabaseClient();
    const localShifts = this.getShifts();
    if (!supabase) return localShifts;

    const merchantId = resolveBackofficeMerchantUuid();
    if (
      !force &&
      shiftLastMerchantId === merchantId &&
      Date.now() - shiftLastFetchAt < TX_FETCH_TTL_MS
    ) {
      return localShifts;
    }

    if (inFlightShiftFetch && !force) {
      return inFlightShiftFetch;
    }

    const task = (async () => {
      try {
        const { data, error } = await supabase
          .from('shift')
          .select(
            'id, kasir_nama, device_kode, dibuka_pada, ditutup_pada, kas_awal, total_tunai, total_qris, total_kas_masuk, total_kas_keluar, mutasi_kas, total_transaksi, kas_ekspektasi, kas_akhir, selisih'
          )
          .eq('merchant_id', merchantId)
          .order('dibuka_pada', { ascending: false })
          .limit(50);

        if (error || !data) return localShifts;

        const cloudShifts: BackofficeShiftRecord[] = data.map((row) => {
          const rawMutasi = row.mutasi_kas;
          const mutasiKas: MutasiKasShift[] = Array.isArray(rawMutasi)
            ? rawMutasi.filter(
                (m): m is MutasiKasShift =>
                  Boolean(m) &&
                  typeof m === 'object' &&
                  typeof (m as Record<string, unknown>).nominal === 'number'
              )
            : [];

          return {
            id: String(row.id),
            kasir_nama: String(row.kasir_nama),
            device_kode: String(row.device_kode || 'D1'),
            dibuka_pada: String(row.dibuka_pada),
            ditutup_pada: String(row.ditutup_pada || row.dibuka_pada),
            kas_awal: Number(row.kas_awal || 0),
            total_tunai: Number(row.total_tunai || 0),
            total_qris: Number(row.total_qris || 0),
            total_kas_masuk: Number(row.total_kas_masuk || 0),
            total_kas_keluar: Number(row.total_kas_keluar || 0),
            mutasi_kas: mutasiKas,
            total_ekspektasi: Number(row.kas_ekspektasi || 0),
            kas_akhir: Number(row.kas_akhir || 0),
            selisih: Number(row.selisih || 0),
            jumlah_transaksi: Number(row.total_transaksi || 0),
          };
        });

        const merged = isDemoMerchant()
          ? (() => {
              const cloudIds = new Set(cloudShifts.map((s) => s.id));
              return [...cloudShifts, ...localShifts.filter((s) => !cloudIds.has(s.id))];
            })()
          : [...cloudShifts];
        if (isBrowser()) {
          localStorage.setItem(STORAGE_KEY_BO_SHIFTS, JSON.stringify(merged));
        }

        shiftLastMerchantId = merchantId;
        shiftLastFetchAt = Date.now();
        return merged;
      } finally {
        inFlightShiftFetch = null;
      }
    })();

    inFlightShiftFetch = task;
    return task;
  },

  // Dengarkan perubahan Realtime (transaksi & shift masuk langsung dari tablet kasir)
  subscribeToRealtime(onIncoming: (eventInfo: { table: string; nomorStruk?: string; total?: number }) => void): () => void {
    const supabase = getSupabaseClient();
    if (!supabase) return () => {};

    const merchantId = resolveBackofficeMerchantUuid();
    const channel = supabase
      .channel(`diko-bo-live-${merchantId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'transaksi', filter: `merchant_id=eq.${merchantId}` },
        (payload) => {
          const rec = (payload.new || {}) as Record<string, unknown>;
          onIncoming({
            table: 'transaksi',
            nomorStruk: typeof rec.nomor_struk === 'string' ? rec.nomor_struk : undefined,
            total: typeof rec.total === 'number' ? rec.total : undefined,
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'shift', filter: `merchant_id=eq.${merchantId}` },
        () => {
          onIncoming({ table: 'shift' });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  },
};

const TX_FETCH_TTL_MS = 20_000;
let txLastFetchAt = 0;
let txLastMerchantId: string | null = null;
let inFlightTxFetch: Promise<{
  transactions: BackofficeTransaction[];
  cloudCount: number;
  connected: boolean;
}> | null = null;

let shiftLastFetchAt = 0;
let shiftLastMerchantId: string | null = null;
let inFlightShiftFetch: Promise<BackofficeShiftRecord[]> | null = null;

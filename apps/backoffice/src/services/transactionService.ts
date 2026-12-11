// Service Transaksi & Audit Shift Backoffice Diko (Digital Toko)
// Mendukung persistensi lokal (localStorage) dan siap disambungkan ke Supabase Postgres + RLS

import {
  generateId,
  type ItemKeranjang,
  type MetodeBayar,
  type StatusTransaksi,
} from '@kasir-pintar/core';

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

export const backofficeTransactionService = {
  getTransactions(): BackofficeTransaction[] {
    if (!isBrowser()) return INITIAL_TRANSACTIONS;
    const raw = localStorage.getItem(STORAGE_KEY_BO_TRANSACTIONS);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY_BO_TRANSACTIONS, JSON.stringify(INITIAL_TRANSACTIONS));
      return INITIAL_TRANSACTIONS;
    }
    try {
      return JSON.parse(raw) as BackofficeTransaction[];
    } catch {
      return INITIAL_TRANSACTIONS;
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
    if (!isBrowser()) return INITIAL_SHIFTS;
    const raw = localStorage.getItem(STORAGE_KEY_BO_SHIFTS);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY_BO_SHIFTS, JSON.stringify(INITIAL_SHIFTS));
      return INITIAL_SHIFTS;
    }
    try {
      return JSON.parse(raw) as BackofficeShiftRecord[];
    } catch {
      return INITIAL_SHIFTS;
    }
  },
};

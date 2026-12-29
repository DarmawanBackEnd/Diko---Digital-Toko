// Store Shift Kasir & Status Sinkronisasi Outbox Diko
// Menggunakan UUIDv7 untuk shiftId dan sinkron dengan transactionService

import { create } from 'zustand';
import { generateId, type MutasiKasShift } from '@kasir-pintar/core';
import { transactionService } from '../services/transactionService';

const STORAGE_KEY_ACTIVE_SHIFT = 'diko_active_shift_v1';

interface PersistedShift {
  isShiftOpen: boolean;
  shiftId: string | null;
  kasAwal: number;
  dibukaPada: string | null;
  dibukaPadaIso: string | null;
  totalTunai: number;
  totalQris: number;
  jumlahTransaksi: number;
  mutasiKas: MutasiKasShift[];
}

function loadInitialShift(): PersistedShift {
  if (typeof window !== 'undefined') {
    const raw = localStorage.getItem(STORAGE_KEY_ACTIVE_SHIFT);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<PersistedShift>;
        return {
          isShiftOpen: Boolean(parsed.isShiftOpen),
          shiftId: parsed.shiftId ?? null,
          kasAwal: Number(parsed.kasAwal || 0),
          dibukaPada: parsed.dibukaPada ?? null,
          dibukaPadaIso: parsed.dibukaPadaIso ?? null,
          totalTunai: Number(parsed.totalTunai || 0),
          totalQris: Number(parsed.totalQris || 0),
          jumlahTransaksi: Number(parsed.jumlahTransaksi || 0),
          mutasiKas: Array.isArray(parsed.mutasiKas) ? parsed.mutasiKas : [],
        };
      } catch {
        // Fallback ke default
      }
    }
  }

  // Hitung ringkasan dari transaksi seeded saat pertama kali dijalankan
  const seededTx = transactionService.getTransactions();
  const totalTunai = seededTx
    .filter((t) => t.metode_bayar === 'tunai' && t.status === 'selesai')
    .reduce((sum, t) => sum + t.total, 0);
  const totalQris = seededTx
    .filter((t) => t.metode_bayar === 'qris' && t.status === 'selesai')
    .reduce((sum, t) => sum + t.total, 0);

  const now = new Date();
  const initial: PersistedShift = {
    isShiftOpen: true,
    shiftId: generateId(),
    kasAwal: 150000,
    dibukaPada: now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    dibukaPadaIso: now.toISOString(),
    totalTunai,
    totalQris,
    jumlahTransaksi: seededTx.length,
    mutasiKas: [],
  };

  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY_ACTIVE_SHIFT, JSON.stringify(initial));
  }
  return initial;
}

function persistShift(data: PersistedShift): void {
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY_ACTIVE_SHIFT, JSON.stringify(data));
  }
}

export interface ClosedShiftSummary {
  shiftId: string;
  kasirNama: string;
  dibukaPadaIso: string;
  ditutupPadaIso: string;
  kasAwal: number;
  totalTunai: number;
  totalQris: number;
  totalKasMasuk: number;
  totalKasKeluar: number;
  mutasiKas: MutasiKasShift[];
  totalEkspektasi: number;
  kasAkhir: number;
  selisih: number;
  jumlahTransaksi: number;
}

export interface ShiftState {
  isShiftOpen: boolean;
  shiftId: string | null;
  kasAwal: number;
  dibukaPada: string | null;
  dibukaPadaIso: string | null;
  totalTunai: number;
  totalQris: number;
  jumlahTransaksi: number;
  mutasiKas: MutasiKasShift[];

  // Status koneksi & outbox sync (sumber: transactionService)
  syncStatus: 'ok' | 'pending' | 'error';
  pendingOutboxCount: number;
  isOfflineMode: boolean;

  // Actions
  openShift: (kasAwal: number) => void;
  addCashMovement: (
    tipe: 'masuk' | 'keluar',
    nominal: number,
    keterangan: string,
    kasirNama: string
  ) => void;
  removeCashMovement: (id: string) => void;
  closeShift: (kasAkhir: number, kasirNama?: string) => ClosedShiftSummary;
  recordTransaction: (total: number, metode: 'tunai' | 'qris') => void;
  setSyncStatus: (status: 'ok' | 'pending' | 'error', count?: number) => void;
  refreshSyncStatus: () => void;
}

const initialShift = loadInitialShift();
const initialSync = transactionService.getSyncSummary();

export const useShiftStore = create<ShiftState>((set, get) => ({
  ...initialShift,
  syncStatus: initialSync.status,
  pendingOutboxCount: initialSync.pendingCount,
  isOfflineMode: initialSync.isOffline,

  openShift: (kasAwal) => {
    const now = new Date();
    const nextShift: PersistedShift = {
      isShiftOpen: true,
      shiftId: generateId(), // UUIDv7 client
      kasAwal: Math.max(0, Math.round(kasAwal)),
      dibukaPada: now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      dibukaPadaIso: now.toISOString(),
      totalTunai: 0,
      totalQris: 0,
      jumlahTransaksi: 0,
      mutasiKas: [],
    };
    persistShift(nextShift);
    set(nextShift);
  },

  addCashMovement: (tipe, nominal, keterangan, kasirNama) => {
    const state = get();
    const cleanNominal = Math.round(nominal);
    if (!state.isShiftOpen || cleanNominal <= 0) return;

    const movement: MutasiKasShift = {
      id: generateId(), // UUIDv7 client-side
      tipe,
      nominal: cleanNominal,
      keterangan: keterangan.trim() || (tipe === 'masuk' ? 'Kas Masuk' : 'Kas Keluar'),
      waktu: new Date().toISOString(),
      kasir_nama: kasirNama || 'Kasir',
    };

    const nextShift: PersistedShift = {
      isShiftOpen: state.isShiftOpen,
      shiftId: state.shiftId,
      kasAwal: state.kasAwal,
      dibukaPada: state.dibukaPada,
      dibukaPadaIso: state.dibukaPadaIso,
      totalTunai: state.totalTunai,
      totalQris: state.totalQris,
      jumlahTransaksi: state.jumlahTransaksi,
      mutasiKas: [movement, ...state.mutasiKas],
    };
    persistShift(nextShift);
    set(nextShift);
  },

  removeCashMovement: (id) => {
    const state = get();
    const nextShift: PersistedShift = {
      isShiftOpen: state.isShiftOpen,
      shiftId: state.shiftId,
      kasAwal: state.kasAwal,
      dibukaPada: state.dibukaPada,
      dibukaPadaIso: state.dibukaPadaIso,
      totalTunai: state.totalTunai,
      totalQris: state.totalQris,
      jumlahTransaksi: state.jumlahTransaksi,
      mutasiKas: state.mutasiKas.filter((m) => m.id !== id),
    };
    persistShift(nextShift);
    set(nextShift);
  },

  closeShift: (kasAkhir, kasirNama = 'Kasir') => {
    const {
      shiftId,
      kasAwal,
      dibukaPadaIso,
      totalTunai,
      totalQris,
      jumlahTransaksi,
      mutasiKas,
    } = get();
    const totalKasMasuk = mutasiKas
      .filter((m) => m.tipe === 'masuk')
      .reduce((s, m) => s + m.nominal, 0);
    const totalKasKeluar = mutasiKas
      .filter((m) => m.tipe === 'keluar')
      .reduce((s, m) => s + m.nominal, 0);
    const totalEkspektasi = kasAwal + totalTunai + totalKasMasuk - totalKasKeluar;
    const cleanKasAkhir = Math.max(0, Math.round(kasAkhir));
    const selisih = cleanKasAkhir - totalEkspektasi;
    const nowIso = new Date().toISOString();
    const safeDibukaIso = dibukaPadaIso || nowIso;
    const resolvedShiftId = shiftId || generateId();

    // Simpan ke riwayat shift lokal & outbox untuk audit pemilik (sinkron, zero await fetch)
    transactionService.recordClosedShift({
      id: resolvedShiftId,
      kasir_nama: kasirNama,
      dibuka_pada: safeDibukaIso,
      ditutup_pada: nowIso,
      kas_awal: kasAwal,
      total_tunai: totalTunai,
      total_qris: totalQris,
      total_kas_masuk: totalKasMasuk,
      total_kas_keluar: totalKasKeluar,
      mutasi_kas: mutasiKas,
      total_ekspektasi: totalEkspektasi,
      kas_akhir: cleanKasAkhir,
      selisih,
      jumlah_transaksi: jumlahTransaksi,
    });

    const closedState: PersistedShift = {
      isShiftOpen: false,
      shiftId: null,
      kasAwal,
      dibukaPada: null,
      dibukaPadaIso: null,
      totalTunai,
      totalQris,
      jumlahTransaksi,
      mutasiKas: [],
    };
    persistShift(closedState);

    const syncSummary = transactionService.getSyncSummary();
    set({
      ...closedState,
      syncStatus: syncSummary.status,
      pendingOutboxCount: syncSummary.pendingCount,
      isOfflineMode: syncSummary.isOffline,
    });

    return {
      shiftId: resolvedShiftId,
      kasirNama,
      dibukaPadaIso: safeDibukaIso,
      ditutupPadaIso: nowIso,
      kasAwal,
      totalTunai,
      totalQris,
      totalKasMasuk,
      totalKasKeluar,
      mutasiKas,
      totalEkspektasi,
      kasAkhir: cleanKasAkhir,
      selisih,
      jumlahTransaksi,
    };
  },

  recordTransaction: (total, metode) => {
    const state = get();
    const nextShift: PersistedShift = {
      isShiftOpen: state.isShiftOpen,
      shiftId: state.shiftId,
      kasAwal: state.kasAwal,
      dibukaPada: state.dibukaPada,
      dibukaPadaIso: state.dibukaPadaIso,
      totalTunai: metode === 'tunai' ? state.totalTunai + total : state.totalTunai,
      totalQris: metode === 'qris' ? state.totalQris + total : state.totalQris,
      jumlahTransaksi: state.jumlahTransaksi + 1,
      mutasiKas: state.mutasiKas,
    };
    persistShift(nextShift);

    const syncSummary = transactionService.getSyncSummary();
    set({
      ...nextShift,
      syncStatus: syncSummary.status,
      pendingOutboxCount: syncSummary.pendingCount,
      isOfflineMode: syncSummary.isOffline,
    });
  },

  setSyncStatus: (status, count = 0) =>
    set({
      syncStatus: status,
      pendingOutboxCount: count,
    }),

  refreshSyncStatus: () => {
    const syncSummary = transactionService.getSyncSummary();
    set({
      syncStatus: syncSummary.status,
      pendingOutboxCount: syncSummary.pendingCount,
      isOfflineMode: syncSummary.isOffline,
    });
  },
}));

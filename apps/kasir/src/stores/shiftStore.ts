// Store Shift Kasir & Status Sinkronisasi Outbox Diko
// Menggunakan UUIDv7 untuk shiftId dan sinkron dengan transactionService

import { create } from 'zustand';
import { generateId } from '@kasir-pintar/core';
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
}

function loadInitialShift(): PersistedShift {
  if (typeof window !== 'undefined') {
    const raw = localStorage.getItem(STORAGE_KEY_ACTIVE_SHIFT);
    if (raw) {
      try {
        return JSON.parse(raw) as PersistedShift;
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

export interface ShiftState {
  isShiftOpen: boolean;
  shiftId: string | null;
  kasAwal: number;
  dibukaPada: string | null;
  dibukaPadaIso: string | null;
  totalTunai: number;
  totalQris: number;
  jumlahTransaksi: number;

  // Status koneksi & outbox sync (sumber: transactionService)
  syncStatus: 'ok' | 'pending' | 'error';
  pendingOutboxCount: number;
  isOfflineMode: boolean;

  // Actions
  openShift: (kasAwal: number) => void;
  closeShift: (
    kasAkhir: number,
    kasirNama?: string
  ) => {
    kasAwal: number;
    totalTunai: number;
    totalQris: number;
    totalEkspektasi: number;
    kasAkhir: number;
    selisih: number;
    jumlahTransaksi: number;
  };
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
      kasAwal,
      dibukaPada: now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      dibukaPadaIso: now.toISOString(),
      totalTunai: 0,
      totalQris: 0,
      jumlahTransaksi: 0,
    };
    persistShift(nextShift);
    set(nextShift);
  },

  closeShift: (kasAkhir, kasirNama = 'Kasir') => {
    const { shiftId, kasAwal, dibukaPadaIso, totalTunai, totalQris, jumlahTransaksi } = get();
    const totalEkspektasi = kasAwal + totalTunai;
    const selisih = kasAkhir - totalEkspektasi;
    const nowIso = new Date().toISOString();

    // Simpan ke riwayat shift lokal & outbox untuk audit pemilik
    transactionService.recordClosedShift({
      id: shiftId || generateId(),
      kasir_nama: kasirNama,
      dibuka_pada: dibukaPadaIso || nowIso,
      ditutup_pada: nowIso,
      kas_awal: kasAwal,
      total_tunai: totalTunai,
      total_qris: totalQris,
      total_ekspektasi: totalEkspektasi,
      kas_akhir: kasAkhir,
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
      kasAwal,
      totalTunai,
      totalQris,
      totalEkspektasi,
      kasAkhir,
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

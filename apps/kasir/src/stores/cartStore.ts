// Store keranjang belanja — state management kasir Diko
// Mendukung tipe pesanan (Dine-in / Takeaway), catatan & diskon per item, serta Tahan Pesanan (Hold Bill)
// Menggunakan kalkulasi terpusat dari @kasir-pintar/core

import { create } from 'zustand';
import {
  generateId,
  calculateItemSubtotal,
  calculateTransaction,
  type ItemKeranjang,
} from '@kasir-pintar/core';

export type TipePesanan = 'dine_in' | 'takeaway';

export interface HeldOrder {
  id: string;
  label: string;
  tipePesanan: TipePesanan;
  namaMeja: string;
  items: ItemKeranjang[];
  diskonTransaksi: number;
  total: number;
  ditahanPada: string;
}

const STORAGE_KEY_HELD_ORDERS = 'diko_held_orders_v1';

function loadHeldOrders(): HeldOrder[] {
  if (typeof window === 'undefined') return [];
  const raw = localStorage.getItem(STORAGE_KEY_HELD_ORDERS);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as HeldOrder[];
  } catch {
    return [];
  }
}

function saveHeldOrders(orders: HeldOrder[]): void {
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY_HELD_ORDERS, JSON.stringify(orders));
  }
}

interface CartState {
  items: ItemKeranjang[];
  diskonTransaksi: number;
  tipePesanan: TipePesanan;
  namaMeja: string;
  heldOrders: HeldOrder[];

  // Aksi keranjang
  addItem: (item: Omit<ItemKeranjang, 'qty' | 'diskon'>, initialQty?: number) => void;
  removeItem: (produkId: string, varianId: string | null) => void;
  updateQty: (produkId: string, varianId: string | null, qty: number) => void;
  updateItemDiskon: (produkId: string, varianId: string | null, diskon: number) => void;
  updateItemNote: (produkId: string, varianId: string | null, catatan: string) => void;
  setDiskonTransaksi: (diskon: number) => void;
  setTipePesanan: (tipe: TipePesanan) => void;
  setNamaMeja: (namaMeja: string) => void;
  clearCart: () => void;

  // Aksi Tahan Pesanan (Hold Bill)
  holdCurrentOrder: (customLabel?: string) => HeldOrder | null;
  resumeHeldOrder: (heldId: string) => void;
  deleteHeldOrder: (heldId: string) => void;

  // Computed
  getSubtotal: () => number;
  getTotal: () => number;
  getItemCount: () => number;
}

export const useCartStore = create<CartState>((set, get) => ({
  items: [],
  diskonTransaksi: 0,
  tipePesanan: 'dine_in',
  namaMeja: '',
  heldOrders: loadHeldOrders(),

  addItem: (item, initialQty = 1) =>
    set((state) => {
      const existingIndex = state.items.findIndex(
        (i) => i.produk_id === item.produk_id && i.varian_id === item.varian_id
      );

      if (existingIndex >= 0) {
        const newItems = [...state.items];
        const existing = newItems[existingIndex];
        if (existing) {
          newItems[existingIndex] = {
            ...existing,
            qty: existing.qty + initialQty,
            catatan: item.catatan || existing.catatan,
          };
        }
        return { items: newItems };
      }

      return {
        items: [
          ...state.items,
          { ...item, qty: initialQty, diskon: 0 },
        ],
      };
    }),

  removeItem: (produkId, varianId) =>
    set((state) => ({
      items: state.items.filter(
        (i) => !(i.produk_id === produkId && i.varian_id === varianId)
      ),
    })),

  updateQty: (produkId, varianId, qty) =>
    set((state) => {
      if (qty <= 0) {
        return {
          items: state.items.filter(
            (i) => !(i.produk_id === produkId && i.varian_id === varianId)
          ),
        };
      }

      return {
        items: state.items.map((i) =>
          i.produk_id === produkId && i.varian_id === varianId
            ? { ...i, qty }
            : i
        ),
      };
    }),

  updateItemDiskon: (produkId, varianId, diskon) =>
    set((state) => ({
      items: state.items.map((i) =>
        i.produk_id === produkId && i.varian_id === varianId
          ? { ...i, diskon: Math.max(0, diskon) }
          : i
      ),
    })),

  updateItemNote: (produkId, varianId, catatan) =>
    set((state) => ({
      items: state.items.map((i) =>
        i.produk_id === produkId && i.varian_id === varianId
          ? { ...i, catatan: catatan.trim() || undefined }
          : i
      ),
    })),

  setDiskonTransaksi: (diskon) => set({ diskonTransaksi: Math.max(0, diskon) }),

  setTipePesanan: (tipePesanan) => set({ tipePesanan }),

  setNamaMeja: (namaMeja) => set({ namaMeja }),

  clearCart: () =>
    set({
      items: [],
      diskonTransaksi: 0,
      tipePesanan: 'dine_in',
      namaMeja: '',
    }),

  holdCurrentOrder: (customLabel) => {
    const state = get();
    if (state.items.length === 0) return null;

    const total = state.getTotal();
    const label =
      customLabel?.trim() ||
      state.namaMeja.trim() ||
      `${state.tipePesanan === 'dine_in' ? 'Dine-in' : 'Takeaway'} #${state.heldOrders.length + 1}`;

    const newHeld: HeldOrder = {
      id: generateId(),
      label,
      tipePesanan: state.tipePesanan,
      namaMeja: state.namaMeja,
      items: state.items.map((i) => ({ ...i })),
      diskonTransaksi: state.diskonTransaksi,
      total,
      ditahanPada: new Date().toISOString(),
    };

    const nextHeld = [newHeld, ...state.heldOrders];
    saveHeldOrders(nextHeld);

    set({
      heldOrders: nextHeld,
      items: [],
      diskonTransaksi: 0,
      tipePesanan: 'dine_in',
      namaMeja: '',
    });

    return newHeld;
  },

  resumeHeldOrder: (heldId) => {
    const state = get();
    const target = state.heldOrders.find((h) => h.id === heldId);
    if (!target) return;

    let remaining = state.heldOrders.filter((h) => h.id !== heldId);

    // Jika keranjang aktif sedang terisi, tahan otomatis agar tidak hilang
    if (state.items.length > 0) {
      const parkedCurrent: HeldOrder = {
        id: generateId(),
        label:
          state.namaMeja.trim() ||
          `${state.tipePesanan === 'dine_in' ? 'Dine-in' : 'Takeaway'} (Ditukar)`,
        tipePesanan: state.tipePesanan,
        namaMeja: state.namaMeja,
        items: state.items.map((i) => ({ ...i })),
        diskonTransaksi: state.diskonTransaksi,
        total: state.getTotal(),
        ditahanPada: new Date().toISOString(),
      };
      remaining = [parkedCurrent, ...remaining];
    }

    saveHeldOrders(remaining);

    set({
      heldOrders: remaining,
      items: target.items.map((i) => ({ ...i })),
      diskonTransaksi: target.diskonTransaksi,
      tipePesanan: target.tipePesanan,
      namaMeja: target.namaMeja,
    });
  },

  deleteHeldOrder: (heldId) => {
    const remaining = get().heldOrders.filter((h) => h.id !== heldId);
    saveHeldOrders(remaining);
    set({ heldOrders: remaining });
  },

  getSubtotal: () => {
    const { items } = get();
    return items.reduce((sum, item) => sum + calculateItemSubtotal(item), 0);
  },

  getTotal: () => {
    const { items, diskonTransaksi } = get();
    const result = calculateTransaction({
      items,
      diskon_transaksi: diskonTransaksi,
      metode_bayar: 'tunai',
      dibayar: 0,
    });
    return result.total;
  },

  getItemCount: () => {
    const { items } = get();
    return items.reduce((sum, item) => sum + item.qty, 0);
  },
}));

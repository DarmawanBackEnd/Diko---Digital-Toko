// Store autentikasi kasir — login via PIN dengan 3 peran:
// - kasir   : POS, Shift, Riwayat Transaksi, & Stok Masuk (tercatat di ledger)
// - manager : Semua akses Kasir + Kelola Menu, Stok Opname, & Master Gudang (Kepala Toko)
// - owner   : Akses penuh termasuk Laporan Omzet, Audit Shift, & Otorisasi Void

import { create } from 'zustand';
import type { PeranPengguna } from '@kasir-pintar/core';

export interface RolePermissions {
  canManageMenu: boolean;
  canViewReports: boolean;
  canAccessWarehouse: boolean;
  canRestock: boolean;
  canAdjustStockAndWarehouse: boolean;
  canVoid: boolean;
  canManageStaff: boolean;
  roleLabel: string;
  roleBadge: string;
}

export function getRolePermissions(peran?: PeranPengguna): RolePermissions {
  if (peran === 'owner') {
    return {
      canManageMenu: true,
      canViewReports: true,
      canAccessWarehouse: true,
      canRestock: true,
      canAdjustStockAndWarehouse: true,
      canVoid: true,
      canManageStaff: true,
      roleLabel: 'Owner / Pemilik',
      roleBadge: 'Owner',
    };
  }
  if (peran === 'manager') {
    return {
      canManageMenu: true,
      canViewReports: false,
      canAccessWarehouse: true,
      canRestock: true,
      canAdjustStockAndWarehouse: true,
      canVoid: false,
      canManageStaff: false,
      roleLabel: 'Kepala Toko',
      roleBadge: 'Kepala Toko',
    };
  }
  return {
    canManageMenu: false,
    canViewReports: false,
    canAccessWarehouse: true,
    canRestock: true,
    canAdjustStockAndWarehouse: false,
    canVoid: false,
    canManageStaff: false,
    roleLabel: 'Kasir Toko',
    roleBadge: 'Kasir',
  };
}

interface AuthState {
  isLoggedIn: boolean;
  currentUser: {
    id: string;
    nama: string;
    peran: PeranPengguna;
  } | null;
  merchantId: string | null;
  deviceKode: string;
  login: (user: { id: string; nama: string; peran: PeranPengguna }, merchantId: string) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  isLoggedIn: false,
  currentUser: null,
  merchantId: null,
  deviceKode: 'D1',

  login: (user, merchantId) =>
    set({
      isLoggedIn: true,
      currentUser: user,
      merchantId,
    }),

  logout: () =>
    set({
      isLoggedIn: false,
      currentUser: null,
      merchantId: null,
    }),
}));

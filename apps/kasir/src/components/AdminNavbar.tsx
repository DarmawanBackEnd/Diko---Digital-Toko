// Komponen Navigasi Header untuk Halaman Manajemen, Transaksi & Laporan di Kasir SPA
// Menerapkan kontrol akses 3 peran: Kasir, Kepala Toko (Manager), dan Owner

import { useNavigate, useLocation } from 'react-router-dom';
import {
  ShoppingCart,
  UtensilsCrossed,
  Package,
  ArrowLeft,
  User,
  Receipt,
  BarChart3,
  Users,
  LogOut,
} from 'lucide-react';
import { useAuthStore, getRolePermissions } from '../stores/authStore';

export function AdminNavbar({ title }: { title: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const currentUser = useAuthStore((state) => state.currentUser);
  const logout = useAuthStore((state) => state.logout);
  const perms = getRolePermissions(currentUser?.peran);

  const navTabs = [
    { path: '/', label: 'Kasir POS', icon: ShoppingCart, visible: true },
    { path: '/transaksi', label: 'Transaksi', icon: Receipt, visible: true },
    { path: '/warehouse', label: perms.canAdjustStockAndWarehouse ? 'Gudang & Stok' : 'Stok Masuk', icon: Package, visible: perms.canAccessWarehouse },
    { path: '/produk', label: 'Kelola Menu', icon: UtensilsCrossed, visible: perms.canManageMenu },
    { path: '/laporan', label: 'Laporan', icon: BarChart3, visible: perms.canViewReports },
    { path: '/staf', label: 'Staf & PIN', icon: Users, visible: perms.canManageStaff },
  ].filter((tab) => tab.visible);

  const badgeColors =
    currentUser?.peran === 'owner'
      ? { bg: 'var(--color-enamel-900)', text: '#FFFFFF' }
      : currentUser?.peran === 'manager'
      ? { bg: 'var(--color-enamel-600)', text: '#FFFFFF' }
      : { bg: 'var(--color-latar-2)', text: 'var(--color-teks-2)' };

  return (
    <header
      className="bo-header"
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 10,
        background: 'var(--color-kertas)',
        borderBottom: '1px solid var(--color-garis)',
        padding: '0 20px',
        minHeight: '60px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        flexWrap: 'wrap',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="bo-btn bo-btn-secondary"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontWeight: 600,
            padding: '8px 14px',
            borderRadius: 'var(--radius-md)',
            background: 'var(--color-latar)',
            border: '1px solid var(--color-garis)',
            color: 'var(--color-enamel-900)',
          }}
          title="Kembali ke Layar Kasir POS"
        >
          <ArrowLeft size={16} />
          <span>Kasir</span>
        </button>

        <div style={{ width: 1, height: 24, background: 'var(--color-garis)' }} />

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div
            style={{
              width: 32,
              height: 32,
              background: 'var(--color-enamel-600)',
              borderRadius: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              fontWeight: 800,
              fontSize: 16,
            }}
          >
            D
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--color-enamel-900)', lineHeight: 1.2 }}>
              Diko <span style={{ fontWeight: 500, fontSize: 12, color: 'var(--color-teks-2)' }}>Toko</span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--color-teks-2)', fontWeight: 600 }}>{title}</div>
          </div>
        </div>
      </div>

      {/* Tab Navigasi Tengah */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          background: 'var(--color-latar)',
          padding: 4,
          borderRadius: 'var(--radius-md)',
          border: '1px solid var(--color-garis)',
          overflowX: 'auto',
        }}
      >
        {navTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = location.pathname === tab.path;
          return (
            <button
              key={tab.path}
              type="button"
              onClick={() => navigate(tab.path)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 12px',
                borderRadius: 'var(--radius-sm)',
                border: 'none',
                background: isActive ? 'var(--color-kertas)' : 'transparent',
                color: isActive ? 'var(--color-enamel-600)' : 'var(--color-teks-2)',
                fontWeight: isActive ? 700 : 600,
                fontSize: 13,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                boxShadow: isActive ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Profil Akun & Ganti Pengguna */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '4px 10px',
            background: 'var(--color-latar)',
            borderRadius: 'var(--radius-full)',
            border: '1px solid var(--color-garis)',
          }}
        >
          <div
            style={{
              width: 24,
              height: 24,
              borderRadius: '50%',
              background: 'var(--color-enamel-100)',
              color: 'var(--color-enamel-900)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            {currentUser?.nama ? currentUser.nama.charAt(0).toUpperCase() : <User size={12} />}
          </div>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-enamel-900)' }}>
            {currentUser?.nama || 'Kasir'}
          </span>
          <span
            style={{
              fontSize: 10,
              fontWeight: 700,
              padding: '2px 7px',
              borderRadius: 999,
              background: badgeColors.bg,
              color: badgeColors.text,
              textTransform: 'uppercase',
            }}
          >
            {perms.roleBadge}
          </span>
        </div>

        <button
          type="button"
          onClick={logout}
          title="Ganti Akun / Logout"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '6px 10px',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--color-garis)',
            background: 'var(--color-kertas)',
            color: 'var(--color-teks-2)',
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <LogOut size={14} />
          <span>Ganti Akun</span>
        </button>
      </div>
    </header>
  );
}

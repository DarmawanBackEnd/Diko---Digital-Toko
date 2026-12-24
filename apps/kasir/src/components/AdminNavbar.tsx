// Komponen Navigasi Sidebar + Topbar untuk Halaman Manajemen, Transaksi & Laporan di Kasir SPA
// Desain seragam dengan Sidebar Backoffice (Enamel 900) dan kontrol akses 3 peran

import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  ShoppingCart,
  UtensilsCrossed,
  Warehouse,
  ArrowLeft,
  User,
  Receipt,
  BarChart3,
  Users,
  LogOut,
  Store,
  Menu,
  X,
  Printer,
} from 'lucide-react';
import { useAuthStore, getRolePermissions } from '../stores/authStore';
import { kasirStaffService } from '../services/staffService';

export function AdminNavbar({ title }: { title: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const currentUser = useAuthStore((state) => state.currentUser);
  const logout = useAuthStore((state) => state.logout);
  const perms = getRolePermissions(currentUser?.peran);
  const device = kasirStaffService.getDeviceProfile();
  const [mobileOpen, setMobileOpen] = useState(false);

  const operationalItems = [
    { path: '/', label: 'Kasir POS', icon: ShoppingCart, visible: true },
    { path: '/transaksi', label: 'Transaksi', icon: Receipt, visible: true },
    {
      path: '/warehouse',
      label: perms.canAdjustStockAndWarehouse ? 'Warehouse & Stok' : 'Stok Masuk',
      icon: Warehouse,
      visible: perms.canAccessWarehouse,
    },
    { path: '/produk', label: 'Manajemen Menu', icon: UtensilsCrossed, visible: perms.canManageMenu },
    { path: '/printer', label: 'Printer 58mm', icon: Printer, visible: true },
  ].filter((item) => item.visible);

  const auditItems = [
    { path: '/laporan', label: 'Laporan Penjualan', icon: BarChart3, visible: perms.canViewReports },
    { path: '/staf', label: 'Staf & Akses PIN', icon: Users, visible: perms.canManageStaff },
  ].filter((item) => item.visible);

  const badgeColors =
    currentUser?.peran === 'owner'
      ? { bg: 'var(--color-enamel-900)', text: '#FFFFFF' }
      : currentUser?.peran === 'manager'
      ? { bg: 'var(--color-enamel-600)', text: '#FFFFFF' }
      : { bg: 'var(--color-latar-2)', text: 'var(--color-teks-2)' };

  const handleGo = (path: string) => {
    setMobileOpen(false);
    navigate(path);
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="kasir-bo-backdrop"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Kiri Enamel 900 (seragam dengan Backoffice) */}
      <aside
        className={`kasir-bo-sidebar ${mobileOpen ? 'open' : ''}`}
        aria-label="Navigasi Kasir Diko"
      >
        <div className="kasir-bo-sidebar-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
            <div className="kasir-bo-sidebar-logo" title="Diko POS">
              D
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15, color: '#FFFFFF', lineHeight: 1.2 }}>
                Diko POS
              </div>
              <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.52)', marginTop: 2 }}>
                Digital Toko • Kasir
              </div>
            </div>
          </div>

          <button
            type="button"
            className="kasir-bo-close-btn"
            onClick={() => setMobileOpen(false)}
            aria-label="Tutup menu navigasi"
          >
            <X size={16} />
          </button>
        </div>

        <nav className="kasir-bo-sidebar-nav">
          <span className="kasir-bo-nav-section" style={{ paddingTop: 6 }}>
            Operasional
          </span>

          {operationalItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => handleGo(item.path)}
                className={`kasir-bo-nav-link ${isActive ? 'active' : ''}`}
              >
                <Icon size={16} strokeWidth={2} />
                <span>{item.label}</span>
              </button>
            );
          })}

          {auditItems.length > 0 && (
            <>
              <span className="kasir-bo-nav-section">Audit &amp; Pengaturan</span>
              {auditItems.map((item) => {
                const Icon = item.icon;
                const isActive = location.pathname === item.path;
                return (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => handleGo(item.path)}
                    className={`kasir-bo-nav-link ${isActive ? 'active' : ''}`}
                  >
                    <Icon size={16} strokeWidth={2} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </>
          )}
        </nav>

        {/* Footer Info Toko + Ganti Akun */}
        <div
          style={{
            padding: '14px 16px',
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                background: 'rgba(255, 255, 255, 0.1)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#FFFFFF',
                flexShrink: 0,
              }}
            >
              <Store size={16} />
            </div>
            <div style={{ overflow: 'hidden', flex: 1 }}>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#FFFFFF',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {device.namaToko}
              </div>
              <div
                style={{
                  fontSize: 10,
                  color: 'rgba(255, 255, 255, 0.55)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {device.namaPerangkat} ({device.kodePerangkat})
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={logout}
            style={{
              width: '100%',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              padding: '7px 10px',
              borderRadius: 8,
              border: '1px solid rgba(255, 255, 255, 0.14)',
              background: 'rgba(255, 255, 255, 0.06)',
              color: 'rgba(255, 255, 255, 0.88)',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
            title="Ganti Akun / Logout ke Layar PIN"
          >
            <LogOut size={13} />
            <span>Ganti Akun</span>
          </button>
        </div>
      </aside>

      {/* Topbar Sticky Putih */}
      <header className="kasir-bo-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <button
            type="button"
            className="kasir-bo-menu-btn"
            onClick={() => setMobileOpen(true)}
            aria-label="Buka menu navigasi"
          >
            <Menu size={18} />
          </button>
          <div
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: '1.0625rem',
              fontWeight: 700,
              color: 'var(--color-enamel-900)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {title}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => handleGo('/')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              height: 36,
              padding: '0 12px',
              borderRadius: 8,
              background: 'var(--color-latar)',
              border: '1px solid var(--color-garis)',
              color: 'var(--color-enamel-900)',
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
            title="Kembali ke Layar Kasir POS"
          >
            <ArrowLeft size={14} />
            <span>Kasir POS</span>
          </button>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              height: 36,
              padding: '0 10px',
              background: 'var(--color-latar)',
              borderRadius: 'var(--radius-full)',
              border: '1px solid var(--color-garis)',
            }}
          >
            <div
              style={{
                width: 22,
                height: 22,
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
        </div>
      </header>
    </>
  );
}

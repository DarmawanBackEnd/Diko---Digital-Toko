'use client';

// Navigasi Sidebar universal Backoffice Diko (Digital Toko)
// Menggunakan icon murni lucide-react (Bebas Emoji)

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  UtensilsCrossed,
  Warehouse,
  Receipt,
  BarChart3,
  Users,
  CreditCard,
  Settings,
  Store,
  LogOut,
  PlusCircle,
} from 'lucide-react';
import { backofficeStaffService } from '../services/staffService';
import { authService, type BackofficeSessionMode } from '../services/authService';
import { isProPlan } from '../lib/subscriptionPlans';

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [storeName, setStoreName] = useState('Diko Coffee & Eatery');
  const [ownerSubtitle, setOwnerSubtitle] = useState('Outlet Utama (D1)');
  const [sessionMode, setSessionMode] = useState<BackofficeSessionMode>('demo');
  const [isPro, setIsPro] = useState(false);

  useEffect(() => {
    const m = backofficeStaffService.getMerchant();
    const mode = authService.getSessionMode();
    setStoreName(m.nama_toko);
    setSessionMode(mode);
    setIsPro(isProPlan(m.plan_tier));
    setOwnerSubtitle(
      mode === 'demo'
        ? `Mode Demo • ${m.kode_perangkat}`
        : m.email_owner || `Outlet ${m.kode_perangkat}`
    );
  }, [pathname]);

  const handleLogout = async () => {
    await authService.signOut();
    router.replace('/masuk');
  };

  const navItems = [
    {
      label: 'Dashboard',
      href: '/',
      icon: LayoutDashboard,
      active: pathname === '/',
    },
    {
      label: 'Manajemen Menu',
      href: '/produk',
      icon: UtensilsCrossed,
      active: pathname.startsWith('/produk'),
    },
    {
      label: 'Warehouse & Stok',
      href: '/warehouse',
      icon: Warehouse,
      active: pathname.startsWith('/warehouse'),
    },
    {
      label: 'Transaksi',
      href: '/transaksi',
      icon: Receipt,
      active: pathname.startsWith('/transaksi'),
    },
    {
      label: 'Laporan Penjualan',
      href: '/laporan',
      icon: BarChart3,
      active: pathname.startsWith('/laporan'),
    },
    {
      label: 'Staf & Akses PIN',
      href: '/staf',
      icon: Users,
      active: pathname.startsWith('/staf'),
    },
    {
      label: 'Langganan & Tagihan',
      href: '/langganan',
      icon: CreditCard,
      active: pathname.startsWith('/langganan'),
    },
    {
      label: 'Pengaturan Toko',
      href: '/pengaturan',
      icon: Settings,
      active: pathname.startsWith('/pengaturan'),
    },
  ];

  return (
    <aside className="bo-sidebar" aria-label="Navigasi Utama Backoffice">
      <div className="bo-sidebar-header">
        <div className="bo-sidebar-logo" title="Diko Backoffice">
          D
        </div>
        <div>
          <div className="bo-sidebar-brand">Diko Backoffice</div>
          <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.5)' }}>Digital Toko • Admin</div>
        </div>
      </div>

      <nav className="bo-sidebar-nav">
        <span className="bo-nav-section">Katalog &amp; Operasional</span>

        {navItems.slice(0, 3).map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`bo-nav-link ${item.active ? 'active' : ''}`}
            >
              <Icon size={16} strokeWidth={2} />
              <span>{item.label}</span>
            </Link>
          );
        })}

        <span className="bo-nav-section">Audit &amp; Pengaturan</span>

        {navItems.slice(3).map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`bo-nav-link ${item.active ? 'active' : ''}`}
            >
              <Icon size={16} strokeWidth={2} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Info Toko Kasir Aktif & Tombol Keluar */}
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
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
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
                {storeName}
              </div>
              <span
                style={{
                  fontSize: 9.5,
                  fontWeight: 800,
                  letterSpacing: '0.04em',
                  padding: '1px 6px',
                  borderRadius: 999,
                  background: isPro ? 'var(--color-enamel-400)' : 'rgba(255, 255, 255, 0.14)',
                  color: isPro ? '#16343A' : 'rgba(255, 255, 255, 0.8)',
                  flexShrink: 0,
                }}
              >
                {isPro ? 'PRO' : 'FREE'}
              </span>
            </div>
            <div
              style={{
                fontSize: 10,
                color: sessionMode === 'demo' ? '#FBBF24' : 'rgba(255, 255, 255, 0.55)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {ownerSubtitle}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {sessionMode === 'demo' && (
            <Link
              href="/daftar"
              style={{
                flex: 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                padding: '6px 8px',
                borderRadius: 8,
                background: 'var(--color-enamel-600)',
                color: '#FFFFFF',
                fontSize: 11,
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              <PlusCircle size={13} />
              <span>Daftar Toko Asli</span>
            </Link>
          )}
          <button
            type="button"
            onClick={handleLogout}
            style={{
              flex: sessionMode === 'demo' ? 0 : 1,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              padding: '6px 10px',
              borderRadius: 8,
              border: '1px solid rgba(255, 255, 255, 0.14)',
              background: 'rgba(255, 255, 255, 0.06)',
              color: 'rgba(255, 255, 255, 0.85)',
              fontSize: 11.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
            title="Keluar dari sesi Backoffice"
          >
            <LogOut size={13} />
            <span>{sessionMode === 'demo' ? 'Keluar' : 'Keluar Akun'}</span>
          </button>
        </div>
      </div>
    </aside>
  );
}

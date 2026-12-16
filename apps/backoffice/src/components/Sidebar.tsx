'use client';

// Navigasi Sidebar universal Backoffice Diko (Digital Toko)
// Menggunakan icon murni lucide-react (Bebas Emoji)

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  UtensilsCrossed,
  Warehouse,
  Receipt,
  BarChart3,
  Users,
  Store,
} from 'lucide-react';
import { backofficeStaffService } from '../services/staffService';

export function Sidebar() {
  const pathname = usePathname();
  const [storeName, setStoreName] = useState('Diko Coffee & Eatery');
  const [deviceLabel, setDeviceLabel] = useState('Outlet Utama (D1)');

  useEffect(() => {
    const m = backofficeStaffService.getMerchant();
    setStoreName(m.nama_toko);
    setDeviceLabel(`${m.nama_perangkat.includes(m.kode_perangkat) ? m.nama_perangkat : `${m.nama_perangkat} (${m.kode_perangkat})`}`);
  }, [pathname]);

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

      {/* Info Toko Kasir Aktif */}
      <Link
        href="/daftar"
        title="Daftar Toko Baru (Simulasi Onboarding Owner)"
        style={{
          padding: '16px',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          textDecoration: 'none',
        }}
      >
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
        <div style={{ overflow: 'hidden' }}>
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
          <div style={{ fontSize: 10, color: 'rgba(255, 255, 255, 0.5)' }}>{deviceLabel}</div>
        </div>
      </Link>
    </aside>
  );
}

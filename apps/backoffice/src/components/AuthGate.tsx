'use client';

// Penjaga Sesi Backoffice Diko — mengarahkan pengguna tanpa sesi ke halaman /masuk
// Halaman publik (/masuk dan /daftar) tetap dapat diakses langsung tanpa login.

import { useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { authService } from '../services/authService';

const PUBLIC_PATHS = ['/masuk', '/daftar'];

export function AuthGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [status, setStatus] = useState<'checking' | 'allowed'>('checking');

  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  useEffect(() => {
    let active = true;

    if (isPublic) {
      setStatus('allowed');
      return () => {
        active = false;
      };
    }

    setStatus('checking');
    void authService.checkSessionAsync().then((mode) => {
      if (!active) return;
      if (mode === 'none') {
        router.replace('/masuk');
      } else {
        setStatus('allowed');
      }
    });

    return () => {
      active = false;
    };
  }, [pathname, isPublic, router]);

  if (isPublic) {
    return <>{children}</>;
  }

  if (status === 'checking') {
    return (
      <div
        style={{
          minHeight: '100vh',
          background: 'var(--color-latar)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 14,
          color: 'var(--color-enamel-900)',
        }}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            background: 'var(--color-enamel-900)',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
            fontSize: 20,
          }}
        >
          D
        </div>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-muted-foreground)' }}>
          Memuat sesi toko Diko Backoffice...
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

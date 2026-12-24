import type { ReactNode } from 'react';
import { BrowserRouter, HashRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import type { PeranPengguna } from '@kasir-pintar/core';
import { ShieldAlert, ArrowLeft, LogOut } from 'lucide-react';
import { LoginPage } from './pages/LoginPage';
import { CashierPage } from './pages/CashierPage';
import { MenuPage } from './pages/MenuPage';
import { WarehousePage } from './pages/WarehousePage';
import { TransactionsPage } from './pages/TransactionsPage';
import { ReportsPage } from './pages/ReportsPage';
import { StaffPage } from './pages/StaffPage';
import { PrinterPage } from './pages/PrinterPage';
import { useAuthStore, getRolePermissions } from './stores/authStore';

function RoleGuard({
  allowedRoles,
  featureLabel,
  requiredLabel,
  children,
}: {
  allowedRoles: PeranPengguna[];
  featureLabel: string;
  requiredLabel: string;
  children: ReactNode;
}) {
  const currentUser = useAuthStore((state) => state.currentUser);
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();

  if (currentUser && allowedRoles.includes(currentUser.peran)) {
    return <>{children}</>;
  }

  const perms = getRolePermissions(currentUser?.peran);

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--color-latar)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
      }}
    >
      <div
        style={{
          maxWidth: 440,
          width: '100%',
          background: 'var(--color-kertas)',
          border: '1px solid var(--color-garis)',
          borderRadius: 16,
          padding: 28,
          textAlign: 'center',
          boxShadow: '0 8px 24px rgba(22, 52, 58, 0.08)',
        }}
      >
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: 14,
            background: 'rgba(160, 106, 27, 0.12)',
            color: 'var(--color-status-menunggu)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 14px',
          }}
        >
          <ShieldAlert size={26} />
        </div>
        <h2 style={{ fontSize: 18, fontWeight: 800, color: 'var(--color-enamel-900)' }}>
          Akses Terbatas ({requiredLabel})
        </h2>
        <p style={{ fontSize: 13, color: 'var(--color-teks-2)', marginTop: 8, lineHeight: 1.5 }}>
          Akun <strong>{currentUser?.nama || 'Kasir'}</strong> masuk sebagai{' '}
          <strong>{perms.roleLabel}</strong>. Halaman <strong>{featureLabel}</strong> hanya dapat
          diakses oleh <strong>{requiredLabel}</strong> demi keamanan data & keuangan toko.
        </p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 20 }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate('/')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0 14px', minHeight: 42 }}
          >
            <ArrowLeft size={15} />
            <span>Kembali ke Kasir</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={logout}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0 14px', minHeight: 42 }}
          >
            <LogOut size={15} />
            <span>Ganti Akun</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function App() {
  const isLoggedIn = useAuthStore((state) => state.isLoggedIn);
  const Router = Capacitor.isNativePlatform() ? HashRouter : BrowserRouter;

  return (
    <Router>
      <Routes>
        <Route
          path="/login"
          element={isLoggedIn ? <Navigate to="/" replace /> : <LoginPage />}
        />
        <Route
          path="/"
          element={isLoggedIn ? <CashierPage /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/transaksi"
          element={isLoggedIn ? <TransactionsPage /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/warehouse"
          element={isLoggedIn ? <WarehousePage /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/printer"
          element={isLoggedIn ? <PrinterPage /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/produk"
          element={
            isLoggedIn ? (
              <RoleGuard
                allowedRoles={['owner', 'manager']}
                featureLabel="Kelola Menu & Harga"
                requiredLabel="Kepala Toko / Owner"
              >
                <MenuPage />
              </RoleGuard>
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        <Route
          path="/laporan"
          element={
            isLoggedIn ? (
              <RoleGuard
                allowedRoles={['owner']}
                featureLabel="Laporan Omzet & Audit Shift"
                requiredLabel="Owner / Pemilik"
              >
                <ReportsPage />
              </RoleGuard>
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        <Route
          path="/staf"
          element={
            isLoggedIn ? (
              <RoleGuard
                allowedRoles={['owner']}
                featureLabel="Kelola Staf & Akses PIN"
                requiredLabel="Owner / Pemilik"
              >
                <StaffPage />
              </RoleGuard>
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        {/* Fallback route */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  );
}

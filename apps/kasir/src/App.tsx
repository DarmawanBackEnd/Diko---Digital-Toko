import type { ReactNode } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { ShieldAlert, ArrowLeft, LogOut } from 'lucide-react';
import { LoginPage } from './pages/LoginPage';
import { CashierPage } from './pages/CashierPage';
import { MenuPage } from './pages/MenuPage';
import { WarehousePage } from './pages/WarehousePage';
import { TransactionsPage } from './pages/TransactionsPage';
import { ReportsPage } from './pages/ReportsPage';
import { useAuthStore } from './stores/authStore';

function OwnerGuard({ children }: { children: ReactNode }) {
  const currentUser = useAuthStore((state) => state.currentUser);
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();

  if (currentUser?.peran === 'owner') {
    return <>{children}</>;
  }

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
          maxWidth: 420,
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
          Akses Khusus Owner / Pemilik
        </h2>
        <p style={{ fontSize: 13, color: 'var(--color-teks-2)', marginTop: 8, lineHeight: 1.5 }}>
          Akun <strong>{currentUser?.nama || 'Kasir'}</strong> memiliki peran <strong>Kasir</strong>.
          Pengelolaan menu, gudang, dan laporan keuangan hanya dapat diakses oleh <strong>Budi (Owner)</strong> demi keamanan toko.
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
            <span>Masuk sebagai Owner</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function App() {
  const isLoggedIn = useAuthStore((state) => state.isLoggedIn);

  return (
    <BrowserRouter>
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
          path="/laporan"
          element={
            isLoggedIn ? (
              <OwnerGuard>
                <ReportsPage />
              </OwnerGuard>
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        <Route
          path="/produk"
          element={
            isLoggedIn ? (
              <OwnerGuard>
                <MenuPage />
              </OwnerGuard>
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        <Route
          path="/warehouse"
          element={
            isLoggedIn ? (
              <OwnerGuard>
                <WarehousePage />
              </OwnerGuard>
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        {/* Fallback route */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

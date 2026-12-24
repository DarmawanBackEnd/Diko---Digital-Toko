'use client';

// Halaman Masuk (Login Pemilik Toko) Backoffice Diko
// Mendukung Login Email + Kata Sandi Supabase Auth, verifikasi email, dan Mode Demo

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  Store,
  Tablet,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Mail,
  LogIn,
  PlayCircle,
} from 'lucide-react';
import { authService } from '../../services/authService';

export default function MasukPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [unconfirmedEmail, setUnconfirmedEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const verified = params.get('verified') === '1';

    void authService.checkSessionAsync().then((mode) => {
      if (mode === 'auth') {
        if (verified) {
          setNotice('Email terverifikasi! Mengarahkan ke Dashboard...');
          setTimeout(() => {
            router.replace('/');
          }, 800);
        } else {
          router.replace('/');
        }
      } else if (verified) {
        setNotice('Email Anda berhasil diverifikasi! Silakan masuk menggunakan email & kata sandi.');
      }
    });
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setUnconfirmedEmail('');
    setIsSubmitting(true);

    try {
      const res = await authService.signInOwner(email, password);
      if (!res.ok) {
        setError(res.error);
        if (res.unconfirmedEmail) {
          setUnconfirmedEmail(res.unconfirmedEmail);
        }
        return;
      }
      router.replace('/');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (!unconfirmedEmail) return;
    setIsResending(true);
    setError('');
    const res = await authService.resendVerificationEmail(unconfirmedEmail);
    setIsResending(false);
    if (!res.ok) {
      setError(res.error || 'Gagal mengirim ulang email verifikasi.');
    } else {
      setNotice(`Email verifikasi baru telah dikirim ke ${unconfirmedEmail}. Cek kotak masuk / spam.`);
    }
  };

  const handleEnterDemo = () => {
    authService.enterDemoMode();
    router.push('/');
  };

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
      <div className="bo-onboarding-card">
        {/* Sisi Kiri: Panel Brand Enamel 900 */}
        <div
          style={{
            background: 'var(--color-enamel-900)',
            color: '#FFFFFF',
            padding: '40px 36px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 28,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 10,
                background: 'var(--color-enamel-600)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: 20,
              }}
            >
              D
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 18, lineHeight: 1.2 }}>Diko</div>
              <div style={{ fontSize: 12, color: '#9FBFC4', marginTop: 2 }}>
                Digital Toko • POS UMKM
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h1 style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.3, color: '#FFFFFF' }}>
              Kelola toko &amp; pantau omzet kasir dari mana saja.
            </h1>
            <p style={{ fontSize: 13, color: '#C9DDE0', lineHeight: 1.55 }}>
              Masuk ke Backoffice Pemilik untuk mengatur menu, stok gudang, akses PIN staf, dan
              memantau transaksi kasir secara real-time.
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              style={{
                background: '#1D4047',
                borderRadius: 10,
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: 'var(--color-enamel-600)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Store size={16} color="#FFFFFF" />
              </div>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>Data Toko Terisolasi Aman</div>
                <div style={{ fontSize: 11, color: '#9FBFC4', marginTop: 2 }}>
                  Setiap pemilik toko memiliki katalog, staf, dan laporan terpisah.
                </div>
              </div>
            </div>

            <div
              style={{
                background: '#1D4047',
                borderRadius: 10,
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: 'var(--color-enamel-600)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Tablet size={16} color="#FFFFFF" />
              </div>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>Sinkron 1-Arah ke Kasir</div>
                <div style={{ fontSize: 11, color: '#9FBFC4', marginTop: 2 }}>
                  Menu dan PIN baru otomatis turun ke tablet kasir offline-first.
                </div>
              </div>
            </div>

            <div
              style={{
                background: '#1D4047',
                borderRadius: 10,
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: 'var(--color-enamel-600)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <ShieldCheck size={16} color="#FFFFFF" />
              </div>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>Tanpa KTP / NPWP di Awal</div>
                <div style={{ fontSize: 11, color: '#9FBFC4', marginTop: 2 }}>
                  Cocok untuk UMKM tunai &amp; QRIS statis — langsung jualan dalam 2 menit.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Sisi Kanan: Form Masuk Backoffice */}
        <form
          onSubmit={handleSubmit}
          style={{
            padding: '40px 48px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 18,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <h2 style={{ fontSize: 22, fontWeight: 700, color: 'var(--color-enamel-900)' }}>
              Masuk Backoffice Pemilik
            </h2>
            <p style={{ fontSize: 13, color: 'var(--color-muted-foreground)' }}>
              Gunakan akun email yang Anda daftarkan untuk mengelola toko Anda.
            </p>
          </div>

          {notice && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '10px 14px',
                borderRadius: 8,
                background: 'var(--color-enamel-50)',
                border: '1px solid var(--color-enamel-100)',
                color: 'var(--color-enamel-900)',
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              <CheckCircle2 size={16} color="var(--color-enamel-600)" style={{ flexShrink: 0 }} />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                padding: '10px 14px',
                borderRadius: 8,
                background: 'rgba(184, 80, 75, 0.1)',
                border: '1px solid rgba(184, 80, 75, 0.3)',
                color: 'var(--color-status-gagal)',
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertCircle size={15} style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </div>
              {unconfirmedEmail && (
                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={isResending}
                  className="bo-btn bo-btn-secondary"
                  style={{
                    alignSelf: 'flex-start',
                    padding: '5px 12px',
                    fontSize: 12,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Mail size={13} />
                  <span>{isResending ? 'Mengirim ulang...' : 'Kirim Ulang Email Verifikasi'}</span>
                </button>
              )}
            </div>
          )}

          <div className="bo-form-group" style={{ marginBottom: 0, gap: 6 }}>
            <label className="bo-form-label" htmlFor="login-email">
              Email Pemilik
            </label>
            <input
              id="login-email"
              type="email"
              className="bo-form-input"
              style={{ height: 44 }}
              placeholder="nama@tokoanda.id"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="bo-form-group" style={{ marginBottom: 0, gap: 6 }}>
            <label className="bo-form-label" htmlFor="login-pass">
              Kata Sandi
            </label>
            <input
              id="login-pass"
              type="password"
              className="bo-form-input"
              style={{ height: 44 }}
              placeholder="Masukkan kata sandi"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="bo-btn bo-btn-primary"
            style={{
              height: 48,
              borderRadius: 10,
              justifyContent: 'center',
              fontSize: 14,
              fontWeight: 700,
              gap: 8,
              opacity: isSubmitting ? 0.7 : 1,
            }}
          >
            <LogIn size={16} />
            <span>{isSubmitting ? 'Memeriksa Akun & Memuat Toko...' : 'Masuk ke Backoffice'}</span>
          </button>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              color: 'var(--color-muted-foreground)',
              fontSize: 11.5,
            }}
          >
            <div style={{ flex: 1, height: 1, background: 'var(--color-border)' }} />
            <span>atau</span>
            <div style={{ flex: 1, height: 1, background: 'var(--color-border)' }} />
          </div>

          <button
            type="button"
            onClick={handleEnterDemo}
            className="bo-btn bo-btn-secondary"
            style={{
              height: 44,
              borderRadius: 10,
              justifyContent: 'center',
              fontSize: 13,
              fontWeight: 600,
              gap: 8,
            }}
          >
            <PlayCircle size={16} color="var(--color-enamel-600)" />
            <span>Coba Mode Demo (Diko Coffee &amp; Eatery)</span>
          </button>

          <div
            style={{
              marginTop: 6,
              padding: '12px 14px',
              borderRadius: 10,
              background: 'var(--color-latar)',
              border: '1px solid var(--color-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              fontSize: 12.5,
            }}
          >
            <span style={{ color: 'var(--color-muted-foreground)' }}>Belum punya toko di Diko?</span>
            <Link
              href="/daftar"
              style={{
                color: 'var(--color-enamel-600)',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <span>Daftar Toko Baru (Gratis)</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}

'use client';

// Halaman Registrasi & Onboarding Toko Baru Diko — Disamakan 1:1 dengan desain FigCraft
// Menggunakan Supabase Auth sungguhan + membuat Merchant, Owner PIN 4-digit, & kategori awal

import { useState, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  UserPlus,
  Tablet,
  ArrowRight,
  AlertCircle,
  Mail,
  CheckCircle2,
  KeyRound,
} from 'lucide-react';
import { authService } from '../../services/authService';
import type { MerchantProfile, StaffMember } from '../../services/staffService';

export default function DaftarTokoPage() {
  const router = useRouter();
  const [namaPemilik, setNamaPemilik] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [namaToko, setNamaToko] = useState('');
  const [alamatToko, setAlamatToko] = useState('');
  const [jenisUsaha, setJenisUsaha] = useState<'fnb' | 'retail'>('fnb');
  const [pinDigits, setPinDigits] = useState<[string, string, string, string]>(['', '', '', '']);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendInfo, setResendInfo] = useState('');
  const [pendingVerification, setPendingVerification] = useState<{
    merchant: MerchantProfile;
    owner: StaffMember;
  } | null>(null);

  const pinRefs = useRef<Array<HTMLInputElement | null>>([null, null, null, null]);

  const handlePinDigitChange = (index: number, raw: string) => {
    const digit = raw.replace(/\D/g, '').slice(-1);
    const next: [string, string, string, string] = [...pinDigits] as [string, string, string, string];
    next[index] = digit;
    setPinDigits(next);
    if (digit && index < 3) {
      pinRefs.current[index + 1]?.focus();
    }
  };

  const handlePinKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !pinDigits[index] && index > 0) {
      pinRefs.current[index - 1]?.focus();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setResendInfo('');
    if (password.trim().length < 6) {
      setError('Kata sandi minimal 6 karakter.');
      return;
    }

    const pinOwner = pinDigits.join('');
    setIsSubmitting(true);
    try {
      const res = await authService.signUpOwnerWithMerchant({
        namaPemilik,
        email,
        password,
        namaToko,
        jenisUsaha,
        alamat: alamatToko,
        pinOwner,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      if (res.needsEmailVerification) {
        setPendingVerification({ merchant: res.merchant, owner: res.owner });
        return;
      }

      router.push('/?onboarding=success');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendEmail = async () => {
    if (!pendingVerification) return;
    setIsResending(true);
    setResendInfo('');
    const res = await authService.resendVerificationEmail(pendingVerification.merchant.email_owner);
    setIsResending(false);
    if (res.ok) {
      setResendInfo(`Tautan verifikasi baru dikirim ke ${pendingVerification.merchant.email_owner}.`);
    } else {
      setResendInfo(res.error || 'Gagal mengirim ulang email verifikasi.');
    }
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
        {/* Sisi Kiri (420px): Panel Brand & 3 Tahap Onboarding */}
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
              Mulai kasir offline-first dalam 2 menit.
            </h1>
            <p style={{ fontSize: 13, color: '#C9DDE0', lineHeight: 1.55 }}>
              Akun pertama otomatis menjadi Owner (Pemilik Toko), lalu Anda tinggal tambahkan PIN
              Kepala Toko &amp; Kasir kapan saja.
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
                <ShieldCheck size={16} color="#FFFFFF" />
              </div>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>1. Otomatis Menjadi Owner</div>
                <div style={{ fontSize: 11, color: '#9FBFC4', marginTop: 2 }}>
                  Kendali penuh menu, gudang, laporan &amp; PIN Void.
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
                <UserPlus size={16} color="#FFFFFF" />
              </div>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>2. Tambah Kepala Toko &amp; Kasir</div>
                <div style={{ fontSize: 11, color: '#9FBFC4', marginTop: 2 }}>
                  Staf cukup pakai PIN 4 digit, tidak perlu bikin email.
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
                <div style={{ fontSize: 13, fontWeight: 600 }}>3. Hubungkan Tablet Kasir (D1)</div>
                <div style={{ fontSize: 11, color: '#9FBFC4', marginTop: 2 }}>
                  Pairing sekali, jualan lancar walau internet mati.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Sisi Kanan: Konfirmasi Verifikasi Email atau Form Daftar Toko Baru */}
        {pendingVerification ? (
          <div
            style={{
              padding: '40px 48px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              gap: 18,
            }}
          >
            <div
              style={{
                width: 54,
                height: 54,
                borderRadius: 14,
                background: 'var(--color-enamel-50)',
                border: '1px solid var(--color-enamel-100)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Mail size={26} color="var(--color-enamel-600)" />
            </div>

            <div>
              <h2 style={{ fontSize: 22, fontWeight: 700, color: 'var(--color-enamel-900)' }}>
                Cek Email Anda untuk Verifikasi
              </h2>
              <p style={{ fontSize: 13, color: 'var(--color-muted-foreground)', marginTop: 6, lineHeight: 1.55 }}>
                Toko <strong>{pendingVerification.merchant.nama_toko}</strong> sudah tercatat. Kami
                telah mengirim tautan konfirmasi ke{' '}
                <strong>{pendingVerification.merchant.email_owner}</strong>. Klik tautan tersebut
                lalu masuk ke Backoffice.
              </p>
            </div>

            <div
              style={{
                padding: '14px 16px',
                borderRadius: 12,
                background: 'var(--color-latar)',
                border: '1px solid var(--color-border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                fontSize: 12.5,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--color-muted-foreground)' }}>Nama Toko</span>
                <strong style={{ color: 'var(--color-enamel-900)' }}>
                  {pendingVerification.merchant.nama_toko}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--color-muted-foreground)' }}>Kode Pairing Kasir</span>
                <strong
                  style={{
                    fontFamily: 'var(--font-mono)',
                    color: 'var(--color-enamel-600)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <KeyRound size={13} />
                  {pendingVerification.merchant.kode_pairing}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--color-muted-foreground)' }}>PIN Kasir Owner</span>
                <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--color-enamel-900)' }}>
                  {pendingVerification.owner.pin}
                </strong>
              </div>
            </div>

            {resendInfo && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '9px 12px',
                  borderRadius: 8,
                  background: 'var(--color-enamel-50)',
                  border: '1px solid var(--color-enamel-100)',
                  color: 'var(--color-enamel-900)',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                <CheckCircle2 size={15} color="var(--color-enamel-600)" />
                <span>{resendInfo}</span>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Link
                href="/masuk"
                className="bo-btn bo-btn-primary"
                style={{
                  height: 46,
                  borderRadius: 10,
                  justifyContent: 'center',
                  fontSize: 13.5,
                  fontWeight: 700,
                  textDecoration: 'none',
                  gap: 8,
                }}
              >
                <span>Sudah Verifikasi? Masuk ke Backoffice</span>
                <ArrowRight size={15} />
              </Link>

              <button
                type="button"
                onClick={handleResendEmail}
                disabled={isResending}
                className="bo-btn bo-btn-secondary"
                style={{
                  height: 42,
                  borderRadius: 10,
                  justifyContent: 'center',
                  fontSize: 13,
                  fontWeight: 600,
                  gap: 6,
                }}
              >
                <Mail size={14} />
                <span>{isResending ? 'Mengirim ulang...' : 'Kirim Ulang Email Verifikasi'}</span>
              </button>
            </div>
          </div>
        ) : (
        <form
          onSubmit={handleSubmit}
          style={{
            padding: '36px 48px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 16,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <h2 style={{ fontSize: 22, fontWeight: 700, color: 'var(--color-enamel-900)' }}>
              Daftar Toko Baru
            </h2>
            <p style={{ fontSize: 13, color: 'var(--color-muted-foreground)' }}>
              Lengkapi profil pemilik &amp; toko untuk memulai operasional kasir.
            </p>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 14px',
              borderRadius: 10,
              background: 'var(--color-enamel-50)',
              border: '1px solid var(--color-enamel-100)',
              color: 'var(--color-enamel-900)',
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            <ShieldCheck size={16} color="var(--color-enamel-600)" />
            <span>Peran Akun Otomatis: OWNER (Pemilik Toko) • Kode Perangkat Awal: D1</span>
          </div>

          {error && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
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
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          <div className="bo-form-group" style={{ marginBottom: 0, gap: 6 }}>
            <label className="bo-form-label" htmlFor="owner-name">
              Nama Pemilik (Owner)
            </label>
            <input
              id="owner-name"
              type="text"
              className="bo-form-input"
              style={{ height: 42 }}
              placeholder="Budi Santoso"
              value={namaPemilik}
              onChange={(e) => setNamaPemilik(e.target.value)}
              required
            />
          </div>

          <div className="bo-form-row" style={{ gap: 14 }}>
            <div className="bo-form-group" style={{ marginBottom: 0, gap: 6 }}>
              <label className="bo-form-label" htmlFor="owner-email">
                Email Pemilik
              </label>
              <input
                id="owner-email"
                type="email"
                className="bo-form-input"
                style={{ height: 42 }}
                placeholder="budi@dikokopi.id"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="bo-form-group" style={{ marginBottom: 0, gap: 6 }}>
              <label className="bo-form-label" htmlFor="owner-pass">
                Kata Sandi Backoffice
              </label>
              <input
                id="owner-pass"
                type="password"
                className="bo-form-input"
                style={{ height: 42 }}
                placeholder="Minimal 6 karakter"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="bo-form-row" style={{ gap: 14 }}>
            <div className="bo-form-group" style={{ marginBottom: 0, gap: 6 }}>
              <label className="bo-form-label" htmlFor="store-name">
                Nama Toko / Outlet
              </label>
              <input
                id="store-name"
                type="text"
                className="bo-form-input"
                style={{ height: 42 }}
                placeholder="Diko Coffee & Eatery"
                value={namaToko}
                onChange={(e) => setNamaToko(e.target.value)}
                required
              />
            </div>

            <div className="bo-form-group" style={{ marginBottom: 0, gap: 6 }}>
              <label className="bo-form-label">Jenis Usaha</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setJenisUsaha('fnb')}
                  style={{
                    height: 42,
                    borderRadius: 8,
                    border:
                      jenisUsaha === 'fnb'
                        ? '1.5px solid var(--color-enamel-900)'
                        : '1px solid var(--color-border)',
                    background: jenisUsaha === 'fnb' ? 'var(--color-enamel-900)' : 'var(--color-latar)',
                    color: jenisUsaha === 'fnb' ? '#FFFFFF' : 'var(--color-muted-foreground)',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  F&amp;B / Kopi
                </button>
                <button
                  type="button"
                  onClick={() => setJenisUsaha('retail')}
                  style={{
                    height: 42,
                    borderRadius: 8,
                    border:
                      jenisUsaha === 'retail'
                        ? '1.5px solid var(--color-enamel-900)'
                        : '1px solid var(--color-border)',
                    background:
                      jenisUsaha === 'retail' ? 'var(--color-enamel-900)' : 'var(--color-latar)',
                    color: jenisUsaha === 'retail' ? '#FFFFFF' : 'var(--color-muted-foreground)',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Retail / Toko
                </button>
              </div>
            </div>
          </div>

          <div className="bo-form-group" style={{ marginBottom: 0, gap: 6 }}>
            <label className="bo-form-label" htmlFor="store-address">
              Alamat Toko (Opsional — tampil di header struk)
            </label>
            <input
              id="store-address"
              type="text"
              className="bo-form-input"
              style={{ height: 40 }}
              placeholder="Contoh: Jl. Merdeka No. 18, Bandung"
              value={alamatToko}
              onChange={(e) => setAlamatToko(e.target.value)}
            />
          </div>

          {/* 4 Kotak PIN Owner (Sesuai FigCraft 1:1) */}
          <div className="bo-form-group" style={{ marginBottom: 0, gap: 6 }}>
            <label className="bo-form-label" htmlFor="owner-pin-0">
              Buat PIN Owner (4 Digit — untuk Kasir &amp; Otorisasi Void)
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {pinDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    id={`owner-pin-${idx}`}
                    ref={(el) => {
                      pinRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    placeholder={String(idx + 5)}
                    value={digit}
                    onChange={(e) => handlePinDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handlePinKeyDown(idx, e)}
                    className={`bo-pin-otp-box ${digit ? 'filled' : ''}`}
                    aria-label={`Digit PIN Owner ${idx + 1}`}
                    required
                  />
                ))}
              </div>
              <span
                style={{
                  fontSize: 11,
                  color: 'var(--color-muted-foreground)',
                  lineHeight: 1.45,
                  flex: 1,
                  minWidth: 180,
                }}
              >
                PIN ini langsung aktif di layar kasir &amp; dapat diubah kapan saja.
              </span>
            </div>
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
            <span>{isSubmitting ? 'Mendaftarkan Toko...' : 'Buat Toko & Masuk sebagai Owner'}</span>
            <ArrowRight size={16} />
          </button>

          <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--color-muted-foreground)' }}>
            Sudah punya akun toko?{' '}
            <Link href="/masuk" style={{ color: 'var(--color-enamel-600)', fontWeight: 600 }}>
              Masuk ke Backoffice
            </Link>
          </div>
        </form>
        )}
      </div>
    </div>
  );
}

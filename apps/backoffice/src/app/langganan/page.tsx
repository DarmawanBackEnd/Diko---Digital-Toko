'use client';

// Halaman Langganan & Tagihan (Mayar.id) — Backoffice Diko
// Menampilkan 3 paket final hasil riset kompetitor (Moka, majoo, Qasir):
// - DIKO Starter (Rp 0 — riwayat laporan 30 hari)
// - DIKO Pro Bulanan (Normal Rp 79.000 -> Promo Perintis Rp 49.000/bln)
// - DIKO Pro Tahunan (Normal Rp 790.000 -> Promo Perintis Rp 490.000/thn)
// Mendukung Mode Simulasi Checkout Mayar.id (demo investor) dan mode live via MAYAR_API_KEY.

import { useState, useEffect } from 'react';
import {
  CreditCard,
  CheckCircle2,
  Crown,
  ShieldCheck,
  QrCode,
  Building2,
  Wallet,
  Clock,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  RotateCcw,
  Receipt,
  X,
} from 'lucide-react';
import { formatRupiahFull } from '@kasir-pintar/core';
import { Sidebar } from '../../components/Sidebar';
import { backofficeStaffService } from '../../services/staffService';
import {
  billingService,
  type OwnerInvoiceRecord,
} from '../../services/billingService';
import {
  SUBSCRIPTION_PLANS,
  getPlanById,
  isProPlan,
  type PaidPlanTier,
  type PlanTier,
} from '../../lib/subscriptionPlans';
import type { MayarProviderInfo } from '../../lib/mayarBilling';

const SIMULATED_METHODS = [
  { id: 'QRIS', label: 'QRIS (Semua E-Wallet & M-Banking)', icon: QrCode },
  { id: 'VA BCA', label: 'Virtual Account BCA', icon: Building2 },
  { id: 'VA BRI', label: 'Virtual Account BRI', icon: Building2 },
  { id: 'GoPay / OVO / DANA', label: 'E-Wallet (GoPay / OVO / DANA)', icon: Wallet },
];

function formatDateId(iso?: string | null): string {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

function formatDateTimeId(iso?: string | null): string {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export default function LanggananPage() {
  const [merchantId, setMerchantId] = useState('');
  const [storeName, setStoreName] = useState('Toko Diko');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [currentTier, setCurrentTier] = useState<PlanTier>('starter');
  const [activeUntil, setActiveUntil] = useState<string | null>(null);
  const [providerInfo, setProviderInfo] = useState<MayarProviderInfo | null>(null);
  const [invoices, setInvoices] = useState<OwnerInvoiceRecord[]>([]);

  // UI & Checkout Modal states
  const [creatingTier, setCreatingTier] = useState<PaidPlanTier | null>(null);
  const [activeCheckout, setActiveCheckout] = useState<OwnerInvoiceRecord | null>(null);
  const [selectedMethod, setSelectedMethod] = useState('QRIS');
  const [isPaying, setIsPaying] = useState(false);
  const [isDowngrading, setIsDowngrading] = useState(false);
  const [showEnvGuide, setShowEnvGuide] = useState(false);
  const [toast, setToast] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  useEffect(() => {
    const m = backofficeStaffService.getMerchant();
    setMerchantId(m.id);
    setStoreName(m.nama_toko);
    setOwnerEmail(m.email_owner || '');
    setOwnerPhone(m.wa_owner_phone || m.telepon || '');
    setCurrentTier(m.plan_tier || 'starter');
    setActiveUntil(m.plan_active_until || null);

    void billingService.getProviderStatusAsync().then(setProviderInfo);
    void billingService.fetchInvoicesAsync(m.id).then(setInvoices);

    void backofficeStaffService
      .fetchFromSupabaseAsync({ includeQrisImage: false, force: true })
      .then((res) => {
        if (res.connected) {
          setMerchantId(res.merchant.id);
          setStoreName(res.merchant.nama_toko);
          setOwnerEmail(res.merchant.email_owner || '');
          setOwnerPhone(res.merchant.wa_owner_phone || res.merchant.telepon || '');
          setCurrentTier(res.merchant.plan_tier || 'starter');
          setActiveUntil(res.merchant.plan_active_until || null);
          void billingService.fetchInvoicesAsync(res.merchant.id).then(setInvoices);
        }
      });
  }, []);

  const currentPlan = getPlanById(currentTier);
  const isPro = isProPlan(currentTier);

  const handleSelectPlan = async (planTier: PaidPlanTier) => {
    setErrorMsg('');
    setCreatingTier(planTier);
    const res = await billingService.createCheckoutAsync({
      merchantId,
      planTier,
      namaToko: storeName,
      emailOwner: ownerEmail,
      telepon: ownerPhone,
    });
    setCreatingTier(null);

    if (!res.ok || !res.invoice) {
      setErrorMsg(res.error || 'Gagal membuat tagihan Mayar.id.');
      return;
    }

    setInvoices((prev) => [res.invoice!, ...prev.filter((i) => i.id !== res.invoice!.id)]);

    if (res.invoice.provider === 'mayar_live' && res.invoice.payment_url) {
      window.open(res.invoice.payment_url, '_blank', 'noopener,noreferrer');
      showToast('Tautan pembayaran Mayar.id dibuka di tab baru.');
      return;
    }

    setSelectedMethod('QRIS');
    setActiveCheckout(res.invoice);
  };

  const handleConfirmSimulatedPay = async () => {
    if (!activeCheckout) return;
    setErrorMsg('');
    setIsPaying(true);
    const res = await billingService.confirmSimulatedPaymentAsync({
      merchantId,
      invoiceId: activeCheckout.id,
      planTier: activeCheckout.plan_tier,
      paymentMethod: selectedMethod,
    });
    setIsPaying(false);

    if (!res.ok || !res.subscription) {
      setErrorMsg(res.error || 'Gagal memproses simulasi pembayaran.');
      return;
    }

    setCurrentTier(res.subscription.plan_tier);
    setActiveUntil(res.subscription.plan_active_until);
    setActiveCheckout(null);
    const updatedInvoices = await billingService.fetchInvoicesAsync(merchantId);
    setInvoices(updatedInvoices);
    const nextPlan = getPlanById(res.subscription.plan_tier);
    showToast(`Pembayaran simulasi Mayar.id berhasil! ${nextPlan.name} kini aktif.`);
  };

  const handleDowngradeForDemo = async () => {
    setErrorMsg('');
    setIsDowngrading(true);
    const res = await billingService.downgradeToStarterAsync(merchantId);
    setIsDowngrading(false);

    if (!res.ok || !res.subscription) {
      setErrorMsg(res.error || 'Gagal mereset paket ke Starter.');
      return;
    }

    setCurrentTier('starter');
    setActiveUntil(null);
    showToast('Paket dikembalikan ke DIKO Starter (siap untuk demo upgrade ulang).');
  };

  return (
    <div className="bo-layout">
      <Sidebar />

      <main className="bo-main">
        <header className="bo-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1 className="bo-header-title">Langganan &amp; Tagihan</h1>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 10px',
                borderRadius: 999,
                fontSize: 11.5,
                fontWeight: 700,
                background: providerInfo?.isLive
                  ? 'var(--color-enamel-100)'
                  : 'rgba(160, 106, 27, 0.12)',
                color: providerInfo?.isLive ? 'var(--color-enamel-900)' : '#A06A1B',
                border: `1px solid ${
                  providerInfo?.isLive ? 'var(--color-enamel-400)' : 'rgba(160, 106, 27, 0.35)'
                }`,
              }}
            >
              <CreditCard size={12} />
              <span>{providerInfo?.label || 'Mode Simulasi Mayar.id'}</span>
            </span>
          </div>
        </header>

        <div className="bo-content">
          {toast && (
            <div
              style={{
                marginBottom: 16,
                padding: '10px 14px',
                borderRadius: 8,
                background: 'var(--color-enamel-50)',
                border: '1px solid var(--color-enamel-100)',
                color: 'var(--color-enamel-900)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              <CheckCircle2 size={16} color="var(--color-enamel-600)" />
              <span>{toast}</span>
            </div>
          )}

          {errorMsg && (
            <div
              style={{
                marginBottom: 16,
                padding: '10px 14px',
                borderRadius: 8,
                background: 'rgba(184, 80, 75, 0.1)',
                border: '1px solid rgba(184, 80, 75, 0.35)',
                color: '#B8504B',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              <AlertCircle size={16} />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Kartu Status Paket Aktif */}
          <div
            style={{
              background: '#FFFFFF',
              border: `1px solid ${isPro ? 'var(--color-enamel-400)' : 'var(--color-border)'}`,
              borderRadius: 12,
              padding: 20,
              marginBottom: 24,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 10,
                  background: isPro ? 'var(--color-enamel-900)' : 'var(--color-latar-2)',
                  color: isPro ? '#FFFFFF' : 'var(--color-enamel-900)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {isPro ? <Crown size={22} /> : <ShieldCheck size={22} />}
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-enamel-900)' }}>
                    Paket Aktif: {currentPlan.name}
                  </span>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: 999,
                      background: isPro ? 'var(--color-enamel-100)' : 'var(--color-latar-2)',
                      color: 'var(--color-enamel-900)',
                    }}
                  >
                    {isPro ? 'PRO AKTIF' : 'GRATIS'}
                  </span>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--color-muted-foreground)', marginTop: 3 }}>
                  {isPro
                    ? `Berlaku hingga ${formatDateId(activeUntil)} • Laporan tanpa batas & WA Otomatis Owner aktif.`
                    : 'Aktif selamanya • Riwayat laporan 30 hari terakhir. Upgrade ke Pro untuk WA otomatis ke Owner & laporan laba HPP penuh.'}
                </div>
              </div>
            </div>

            {isPro && !providerInfo?.isLive && (
              <button
                type="button"
                className="bo-btn bo-btn-secondary"
                disabled={isDowngrading}
                onClick={() => void handleDowngradeForDemo()}
                style={{ height: 36, fontSize: 12, gap: 6 }}
              >
                <RotateCcw size={13} />
                <span>{isDowngrading ? 'Mereset...' : 'Reset ke Starter (Untuk Demo)'}</span>
              </button>
            )}
          </div>

          {/* Info Keunggulan Posisi Harga */}
          <div style={{ marginBottom: 16 }}>
            <h2 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--color-enamel-900)' }}>
              Pilih Paket Sesuai Skala Usaha Anda
            </h2>
            <p style={{ fontSize: 13, color: 'var(--color-muted-foreground)', marginTop: 4 }}>
              Arsitektur <strong>Offline-First</strong> &amp; <strong>QRIS Nominal Otomatis (0% biaya gateway)</strong> sudah termasuk sejak Rp 0. Pembayaran langganan diproses melalui <strong>Mayar.id</strong>.
            </p>
          </div>

          {/* Grid 3 Kartu Paket */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
              gap: 18,
              marginBottom: 24,
              alignItems: 'stretch',
            }}
          >
            {SUBSCRIPTION_PLANS.map((plan) => {
              const isCurrent = currentTier === plan.id;
              const isPaid = plan.id !== 'starter';
              const isCreatingThis = creatingTier === plan.id;

              return (
                <div
                  key={plan.id}
                  style={{
                    background: '#FFFFFF',
                    border: plan.highlight
                      ? '2px solid var(--color-enamel-600)'
                      : '1px solid var(--color-border)',
                    borderRadius: 14,
                    padding: 22,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 14,
                    position: 'relative',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '3px 9px',
                        borderRadius: 999,
                        background: plan.highlight ? 'var(--color-enamel-100)' : 'var(--color-latar-2)',
                        color: 'var(--color-enamel-900)',
                      }}
                    >
                      {plan.badge}
                    </span>
                    {isCurrent && (
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: 'var(--color-enamel-600)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <CheckCircle2 size={13} />
                        <span>Aktif</span>
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--color-enamel-900)' }}>
                      {plan.name}
                    </h3>
                    <p style={{ fontSize: 12.5, color: 'var(--color-muted-foreground)', marginTop: 4, minHeight: 36 }}>
                      {plan.tagline}
                    </p>
                  </div>

                  <div
                    style={{
                      padding: '12px 0',
                      borderTop: '1px solid var(--color-border)',
                      borderBottom: '1px solid var(--color-border)',
                    }}
                  >
                    {plan.priceNormal > plan.pricePromo && (
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--color-muted-foreground)',
                          textDecoration: 'line-through',
                          fontFamily: 'var(--font-mono)',
                          marginBottom: 2,
                        }}
                      >
                        Normal {formatRupiahFull(plan.priceNormal)}
                      </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                      <span
                        style={{
                          fontSize: '1.65rem',
                          fontWeight: 800,
                          color: 'var(--color-enamel-900)',
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        {plan.pricePromo === 0 ? 'Rp 0' : formatRupiahFull(plan.pricePromo)}
                      </span>
                      <span style={{ fontSize: 12.5, color: 'var(--color-muted-foreground)' }}>
                        {plan.periodLabel}
                      </span>
                    </div>
                    {plan.effectiveMonthly && (
                      <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--color-enamel-600)', marginTop: 4 }}>
                        Setara {formatRupiahFull(plan.effectiveMonthly)} / bulan
                      </div>
                    )}
                  </div>

                  <ul
                    style={{
                      listStyle: 'none',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      flex: 1,
                      fontSize: 12.5,
                      color: 'var(--color-enamel-900)',
                    }}
                  >
                    {plan.features.map((feat) => (
                      <li key={feat} style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                        <CheckCircle2
                          size={15}
                          color="var(--color-enamel-600)"
                          style={{ flexShrink: 0, marginTop: 2 }}
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                    {plan.limitations?.map((lim) => (
                      <li
                        key={lim}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 8,
                          color: 'var(--color-muted-foreground)',
                        }}
                      >
                        <Clock size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                        <span>{lim}</span>
                      </li>
                    ))}
                  </ul>

                  {isPaid ? (
                    <button
                      type="button"
                      disabled={isCurrent || creatingTier !== null}
                      onClick={() => void handleSelectPlan(plan.id as PaidPlanTier)}
                      className={`bo-btn ${plan.highlight ? 'bo-btn-primary' : 'bo-btn-secondary'}`}
                      style={{
                        height: 44,
                        width: '100%',
                        justifyContent: 'center',
                        fontWeight: 700,
                        gap: 6,
                      }}
                    >
                      {isCurrent ? (
                        <>
                          <CheckCircle2 size={15} />
                          <span>Paket Aktif Saat Ini</span>
                        </>
                      ) : isCreatingThis ? (
                        <span>Menyiapkan Invoice...</span>
                      ) : (
                        <>
                          <CreditCard size={15} />
                          <span>
                            {plan.id === 'pro_yearly' ? 'Pilih Pro Tahunan' : 'Pilih Pro Bulanan'}
                          </span>
                        </>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="bo-btn bo-btn-secondary"
                      style={{
                        height: 44,
                        width: '100%',
                        justifyContent: 'center',
                        opacity: 0.75,
                        cursor: 'default',
                      }}
                    >
                      {isCurrent ? 'Paket Aktif Saat Ini' : 'Paket Dasar Gratis'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Panduan Aktivasi Mayar.id Live */}
          <div
            style={{
              background: '#FFFFFF',
              border: '1px solid var(--color-border)',
              borderRadius: 12,
              marginBottom: 24,
              overflow: 'hidden',
            }}
          >
            <button
              type="button"
              onClick={() => setShowEnvGuide((v) => !v)}
              style={{
                width: '100%',
                padding: '12px 18px',
                border: 'none',
                background: 'transparent',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                cursor: 'pointer',
                fontSize: 13,
                fontWeight: 700,
                color: 'var(--color-enamel-900)',
              }}
            >
              <span>Panduan Aktivasi Pembayaran Live Mayar.id (Environment Variables)</span>
              {showEnvGuide ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
            {showEnvGuide && (
              <div
                style={{
                  padding: '12px 18px 16px 18px',
                  borderTop: '1px solid var(--color-border)',
                  fontSize: 12.5,
                  color: 'var(--color-muted-foreground)',
                  lineHeight: 1.55,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div>
                  Saat <code>MAYAR_API_KEY</code> belum diisi, halaman ini berjalan dalam <strong>Mode Simulasi Mayar.id</strong> agar alur upgrade dan aktivasi Pro bisa didemokan langsung tanpa transaksi uang sungguhan.
                </div>
                <div
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    background: 'var(--color-latar)',
                    border: '1px solid var(--color-border)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11.5,
                    color: 'var(--color-enamel-900)',
                  }}
                >
                  <div>MAYAR_API_KEY=api_key_dari_dashboard_mayar</div>
                  <div>MAYAR_WEBHOOK_SECRET=token_rahasia_webhook_opsional</div>
                  <div style={{ marginTop: 6 }}>Webhook URL: https://diko-digital-toko-backoffice.vercel.app/api/billing/webhook</div>
                </div>
                <div>
                  Setelah ditambahkan di Vercel dan di-redeploy, tombol <strong>Pilih Pro</strong> otomatis membuat tautan pembayaran resmi Mayar.id dan mengaktifkan paket Pro begitu webhook <code>payment.received</code> masuk.
                </div>
              </div>
            )}
          </div>

          {/* Tabel Riwayat Tagihan & Invoice */}
          <h2
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: '1rem',
              fontWeight: 700,
              marginBottom: 12,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Receipt size={17} color="var(--color-enamel-600)" />
            <span>Riwayat Tagihan &amp; Invoice</span>
          </h2>

          <div className="bo-table-wrapper">
            <table className="bo-table">
              <thead>
                <tr>
                  <th>No. Invoice</th>
                  <th>Paket</th>
                  <th style={{ textAlign: 'right' }}>Nominal</th>
                  <th>Metode</th>
                  <th>Tanggal</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {invoices.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      style={{
                        textAlign: 'center',
                        padding: 28,
                        color: 'var(--color-muted-foreground)',
                        fontSize: 13,
                      }}
                    >
                      Belum ada riwayat tagihan. Pilih salah satu paket Pro di atas untuk membuat invoice langganan.
                    </td>
                  </tr>
                ) : (
                  invoices.map((inv) => {
                    const plan = getPlanById(inv.plan_tier);
                    return (
                      <tr key={inv.id}>
                        <td>
                          <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                            {inv.invoice_number}
                          </div>
                          {inv.mayar_transaction_id && (
                            <div style={{ fontSize: 10.5, fontFamily: 'var(--font-mono)', color: 'var(--color-muted-foreground)' }}>
                              {inv.mayar_transaction_id}
                            </div>
                          )}
                        </td>
                        <td style={{ fontWeight: 600 }}>{plan.name}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                          {formatRupiahFull(inv.amount)}
                        </td>
                        <td>{inv.payment_method || '-'}</td>
                        <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                          {formatDateTimeId(inv.paid_at || inv.created_at)}
                        </td>
                        <td>
                          {inv.status === 'paid' ? (
                            <span className="bo-badge bo-badge--success">Lunas</span>
                          ) : inv.status === 'pending' ? (
                            <span className="bo-badge bo-badge--warning">Menunggu</span>
                          ) : (
                            <span className="bo-badge bo-badge--neutral">{inv.status}</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {inv.status === 'pending' && inv.provider === 'mayar_simulation' ? (
                            <button
                              type="button"
                              className="bo-btn bo-btn-secondary"
                              style={{ height: 30, fontSize: 11.5, padding: '0 10px' }}
                              onClick={() => setActiveCheckout(inv)}
                            >
                              Bayar (Simulasi)
                            </button>
                          ) : inv.status === 'pending' && inv.payment_url ? (
                            <a
                              href={inv.payment_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="bo-btn bo-btn-secondary"
                              style={{ height: 30, fontSize: 11.5, padding: '0 10px', gap: 4, textDecoration: 'none' }}
                            >
                              <span>Buka Mayar</span>
                              <ExternalLink size={12} />
                            </a>
                          ) : (
                            <span style={{ fontSize: 12, color: 'var(--color-muted-foreground)' }}>-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* Modal Simulasi Checkout Mayar.id */}
      {activeCheckout && (() => {
        const plan = getPlanById(activeCheckout.plan_tier);
        const discount = Math.max(0, plan.priceNormal - activeCheckout.amount);

        return (
          <div className="bo-modal-overlay" onClick={() => setActiveCheckout(null)}>
            <div className="bo-modal" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
              <div className="bo-modal-header">
                <div>
                  <h2 className="bo-modal-title">Checkout Simulasi Mayar.id</h2>
                  <div style={{ fontSize: 11.5, fontFamily: 'var(--font-mono)', color: 'var(--color-muted-foreground)', marginTop: 2 }}>
                    {activeCheckout.invoice_number}
                  </div>
                </div>
                <button
                  type="button"
                  className="bo-modal-close"
                  onClick={() => setActiveCheckout(null)}
                >
                  <X size={18} />
                </button>
              </div>

              <div className="bo-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div
                  style={{
                    padding: 14,
                    borderRadius: 10,
                    background: 'var(--color-latar)',
                    border: '1px solid var(--color-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    fontSize: 13,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--color-muted-foreground)' }}>Paket</span>
                    <span style={{ fontWeight: 700 }}>{plan.name}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--color-muted-foreground)' }}>Harga Normal</span>
                    <span style={{ fontFamily: 'var(--font-mono)' }}>{formatRupiahFull(plan.priceNormal)}</span>
                  </div>
                  {discount > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-enamel-600)' }}>
                      <span>Promo Perintis (50 Toko)</span>
                      <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                        -{formatRupiahFull(discount)}
                      </span>
                    </div>
                  )}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      borderTop: '1px solid var(--color-border)',
                      paddingTop: 8,
                      fontSize: 15,
                      fontWeight: 800,
                      color: 'var(--color-enamel-900)',
                    }}
                  >
                    <span>Total Tagihan</span>
                    <span style={{ fontFamily: 'var(--font-mono)' }}>
                      {formatRupiahFull(activeCheckout.amount)}
                    </span>
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 8, color: 'var(--color-enamel-900)' }}>
                    Pilih Metode Pembayaran (Simulasi)
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {SIMULATED_METHODS.map((method) => {
                      const Icon = method.icon;
                      const isActive = selectedMethod === method.id;
                      return (
                        <button
                          key={method.id}
                          type="button"
                          onClick={() => setSelectedMethod(method.id)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            padding: '10px 12px',
                            borderRadius: 8,
                            border: `1.5px solid ${isActive ? 'var(--color-enamel-600)' : 'var(--color-border)'}`,
                            background: isActive ? 'var(--color-enamel-50)' : '#FFFFFF',
                            color: 'var(--color-enamel-900)',
                            fontSize: 12.5,
                            fontWeight: isActive ? 700 : 500,
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                        >
                          <Icon size={16} color={isActive ? 'var(--color-enamel-600)' : 'var(--color-muted-foreground)'} />
                          <span>{method.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div
                  style={{
                    fontSize: 11.5,
                    color: '#A06A1B',
                    background: 'rgba(160, 106, 27, 0.08)',
                    border: '1px solid rgba(160, 106, 27, 0.3)',
                    borderRadius: 8,
                    padding: '8px 10px',
                    lineHeight: 1.45,
                  }}
                >
                  Mode simulasi aktif — tidak ada penarikan uang sungguhan. Menekan tombol di bawah langsung menandai invoice lunas dan mengaktifkan paket Pro di Supabase.
                </div>
              </div>

              <div className="bo-modal-footer">
                <button
                  type="button"
                  className="bo-btn bo-btn-secondary"
                  onClick={() => setActiveCheckout(null)}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="bo-btn bo-btn-primary"
                  disabled={isPaying}
                  onClick={() => void handleConfirmSimulatedPay()}
                  style={{ gap: 6 }}
                >
                  <CheckCircle2 size={15} />
                  <span>
                    {isPaying ? 'Memproses...' : 'Simulasikan Pembayaran Berhasil'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

'use client';

// Halaman utama Backoffice Diko — Dashboard Dinamis
// Menampilkan ringkasan penjualan, metode bayar, peringatan stok, dan transaksi terbaru

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  TrendingUp,
  Receipt,
  UtensilsCrossed,
  AlertTriangle,
  ArrowRight,
  RefreshCw,
  CheckCircle2,
  Banknote,
  QrCode,
  KeyRound,
  Tablet,
  Users,
} from 'lucide-react';
import { formatRupiahFull } from '@kasir-pintar/core';
import { Sidebar } from '../components/Sidebar';
import { catalogService, type ProductWithDetails } from '../services/catalogService';
import { warehouseService } from '../services/warehouseService';
import { backofficeStaffService } from '../services/staffService';
import { authService } from '../services/authService';
import {
  backofficeTransactionService,
  type BackofficeTransaction,
} from '../services/transactionService';

export default function DashboardPage() {
  const [transactions, setTransactions] = useState<BackofficeTransaction[]>([]);
  const [products, setProducts] = useState<ProductWithDetails[]>([]);
  const [activeProductCount, setActiveProductCount] = useState<number>(0);
  const [lowStockCount, setLowStockCount] = useState<number>(0);
  const [pairingCode, setPairingCode] = useState<string>('DKO-8492');
  const [staffCount, setStaffCount] = useState<number>(1);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [syncNotice, setSyncNotice] = useState<string>('');
  const [cloudLive, setCloudLive] = useState<boolean>(false);

  const loadDashboard = () => {
    setTransactions(backofficeTransactionService.getTransactions());
    const localProds = catalogService.getProducts();
    setProducts(localProds);
    setActiveProductCount(localProds.length);
    const stockSummary = warehouseService.getStokRingkasan();
    setLowStockCount(stockSummary.filter((s) => s.status !== 'aman').length);
    const merchant = backofficeStaffService.getMerchant();
    setPairingCode(merchant.kode_pairing);
    setStaffCount(backofficeStaffService.getStaffList().filter((s) => s.aktif).length);
    setIsDemoMode(authService.getSessionMode() === 'demo');
  };

  const syncCloudAll = async (force = false) => {
    const [txRes, catRes, staffRes] = await Promise.all([
      backofficeTransactionService.fetchTransactionsFromSupabase(force),
      catalogService.fetchCatalogFromSupabaseAsync(force),
      backofficeStaffService.fetchFromSupabaseAsync({ includeQrisImage: false, force }),
      warehouseService.fetchStockMovementsFromSupabaseAsync(force),
    ]);
    setTransactions(txRes.transactions);
    setProducts(catRes.products);
    setActiveProductCount(catRes.products.length);
    setPairingCode(staffRes.merchant.kode_pairing);
    setStaffCount(staffRes.staff.filter((s) => s.aktif).length);
    const stockSummary = warehouseService.getStokRingkasan();
    setLowStockCount(stockSummary.filter((s) => s.status !== 'aman').length);
    setCloudLive(txRes.connected || catRes.connected || staffRes.connected);
  };

  useEffect(() => {
    loadDashboard();
    const params = new URLSearchParams(window.location.search);
    if (params.get('onboarding') === 'success') {
      setSyncNotice('Selamat datang di Diko! Toko Anda aktif — ikuti 3 langkah di bawah untuk mulai transaksi pertama.');
    }

    void syncCloudAll(false);

    const unsubscribe = backofficeTransactionService.subscribeToRealtime((info) => {
      void syncCloudAll(true);
      if (info.table === 'transaksi' && info.nomorStruk) {
        const nom = info.total ? ` (${formatRupiahFull(info.total)})` : '';
        setSyncNotice(`Live Sync Supabase: Transaksi ${info.nomorStruk}${nom} baru masuk dari Kasir!`);
        setTimeout(() => setSyncNotice(''), 5000);
      }
    });
    return () => unsubscribe();
  }, []);

  const stats = useMemo(() => {
    const valid = transactions.filter((t) => t.status === 'selesai');
    const omzet = valid.reduce((sum, t) => sum + t.total, 0);
    const tunai = valid
      .filter((t) => t.metode_bayar === 'tunai')
      .reduce((sum, t) => sum + t.total, 0);
    const qris = valid
      .filter((t) => t.metode_bayar === 'qris')
      .reduce((sum, t) => sum + t.total, 0);
    const avg = valid.length > 0 ? Math.round(omzet / valid.length) : 0;
    const tunaiPct = omzet > 0 ? Math.round((tunai / omzet) * 100) : 0;
    const qrisPct = omzet > 0 ? 100 - tunaiPct : 0;

    const costMap = new Map(
      products.map((p) => [p.id, Math.max(0, Math.round(Number(p.harga_modal) || 0))])
    );
    let totalModal = 0;
    let omzetTracked = 0;
    let trackedQty = 0;
    let totalQty = 0;
    for (const tx of valid) {
      for (const item of tx.items) {
        const unitModal = costMap.get(item.produk_id) || 0;
        const itemNet = Math.max(0, item.harga_satuan * item.qty - (item.diskon || 0) * item.qty);
        totalQty += item.qty;
        if (unitModal > 0) {
          trackedQty += item.qty;
          totalModal += unitModal * item.qty;
          omzetTracked += itemNet;
        }
      }
    }
    let estimasiLaba: number | null = null;
    let marginPct: number | null = null;
    if (trackedQty > 0) {
      const baseOmzet = trackedQty === totalQty ? omzet : omzetTracked;
      estimasiLaba = baseOmzet - totalModal;
      marginPct = baseOmzet > 0 ? Math.round((estimasiLaba / baseOmzet) * 100) : 0;
    }

    return { count: valid.length, omzet, tunai, qris, avg, tunaiPct, qrisPct, estimasiLaba, marginPct };
  }, [transactions, products]);

  const handlePullSyncDemo = () => {
    const incoming = backofficeTransactionService.simulateIncomingSync();
    loadDashboard();
    setSyncNotice(`Transaksi baru ${incoming.nomor_struk} (${formatRupiahFull(incoming.total)}) diterima dari perangkat D1.`);
    setTimeout(() => setSyncNotice(''), 4000);
  };

  const handleRefreshCloud = async () => {
    setIsRefreshing(true);
    await syncCloudAll(true);
    setIsRefreshing(false);
    setSyncNotice('Data toko, katalog, staf, dan transaksi terbaru berhasil disegarkan dari Supabase.');
    setTimeout(() => setSyncNotice(''), 3500);
  };

  const formatTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  return (
    <div className="bo-layout">
      <Sidebar />

      <main className="bo-main">
        <header className="bo-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h1 className="bo-header-title">Dashboard Pemilik</h1>
            {cloudLive && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: 'rgba(5, 150, 105, 0.1)',
                  color: '#059669',
                }}
              >
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#059669' }} />
                Supabase Live
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {isDemoMode ? (
              <button
                type="button"
                className="bo-btn bo-btn-secondary"
                onClick={handlePullSyncDemo}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <RefreshCw size={14} />
                <span>Simulasi Sync Masuk (D1)</span>
              </button>
            ) : (
              <button
                type="button"
                className="bo-btn bo-btn-secondary"
                onClick={handleRefreshCloud}
                disabled={isRefreshing}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <RefreshCw size={14} />
                <span>{isRefreshing ? 'Menyegarkan...' : 'Segarkan Data Cloud'}</span>
              </button>
            )}
            <Link href="/laporan" className="bo-btn bo-btn-primary" style={{ textDecoration: 'none' }}>
              <span>Lihat Laporan Lengkap</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </header>

        <div className="bo-content">
          {syncNotice && (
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
              <span>{syncNotice}</span>
            </div>
          )}

          {/* Checklist Mulai Operasional untuk Toko Baru */}
          {(activeProductCount === 0 || transactions.length === 0) && (
            <div
              style={{
                background: '#FFFFFF',
                border: '1px solid var(--color-enamel-400)',
                borderRadius: 'var(--radius-lg)',
                padding: '18px 20px',
                marginBottom: 'var(--space-lg)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  marginBottom: 14,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <h2 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--color-enamel-900)' }}>
                    Checklist Mulai Operasional Toko
                  </h2>
                  <p style={{ fontSize: 12.5, color: 'var(--color-muted-foreground)', marginTop: 2 }}>
                    Selesaikan 3 langkah singkat berikut hingga transaksi pertama tercatat dari Aplikasi Kasir.
                  </p>
                </div>
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 12,
                    fontWeight: 700,
                    padding: '4px 10px',
                    borderRadius: 999,
                    background: 'var(--color-enamel-50)',
                    color: 'var(--color-enamel-600)',
                    border: '1px solid var(--color-enamel-100)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <KeyRound size={13} />
                  <span>Kode Pairing: {pairingCode}</span>
                </span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 12,
                }}
              >
                <Link
                  href="/produk"
                  style={{
                    textDecoration: 'none',
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: '1px solid var(--color-border)',
                    background: activeProductCount > 0 ? 'var(--color-enamel-50)' : 'var(--color-latar)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--color-enamel-900)' }}>
                      1. Tambah Menu Pertama
                    </span>
                    {activeProductCount > 0 ? (
                      <CheckCircle2 size={16} color="#059669" />
                    ) : (
                      <UtensilsCrossed size={15} color="var(--color-enamel-600)" />
                    )}
                  </div>
                  <span style={{ fontSize: 11.5, color: 'var(--color-muted-foreground)' }}>
                    {activeProductCount > 0
                      ? `${activeProductCount} menu sudah siap dikirim ke tablet kasir.`
                      : 'Input produk & harga jual di Manajemen Menu.'}
                  </span>
                </Link>

                <Link
                  href="/staf"
                  style={{
                    textDecoration: 'none',
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: '1px solid var(--color-border)',
                    background: staffCount > 1 ? 'var(--color-enamel-50)' : 'var(--color-latar)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--color-enamel-900)' }}>
                      2. Catat Pairing &amp; Staf
                    </span>
                    <Users size={15} color="var(--color-enamel-600)" />
                  </div>
                  <span style={{ fontSize: 11.5, color: 'var(--color-muted-foreground)' }}>
                    Kode <strong>{pairingCode}</strong> aktif ({staffCount} staf terdaftar). Tambah PIN Kasir bila perlu.
                  </span>
                </Link>

                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: '1px solid var(--color-border)',
                    background: transactions.length > 0 ? 'var(--color-enamel-50)' : 'var(--color-latar)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--color-enamel-900)' }}>
                      3. Pairing Kasir &amp; Transaksi #1
                    </span>
                    {transactions.length > 0 ? (
                      <CheckCircle2 size={16} color="#059669" />
                    ) : (
                      <Tablet size={15} color="var(--color-enamel-600)" />
                    )}
                  </div>
                  <span style={{ fontSize: 11.5, color: 'var(--color-muted-foreground)' }}>
                    Buka App Kasir → klik <strong>Pairing Perangkat</strong> → masukkan <strong>{pairingCode}</strong>, lalu buat transaksi pertama.
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Stats Grid */}
          <div className="bo-stats-grid">
            <div className="bo-stat-card">
              <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <TrendingUp size={14} color="var(--color-enamel-600)" />
                <span>Penjualan Hari Ini</span>
              </div>
              <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
                {formatRupiahFull(stats.omzet)}
              </div>
              <div className="bo-stat-change bo-stat-change--up">
                Tunai {stats.tunaiPct}% • QRIS {stats.qrisPct}%
              </div>
              {stats.estimasiLaba !== null && (
                <div
                  style={{
                    fontSize: 11.5,
                    fontWeight: 600,
                    marginTop: 4,
                    color: stats.estimasiLaba >= 0 ? 'var(--color-enamel-600)' : '#B8504B',
                  }}
                >
                  Est. Laba Kotor: {formatRupiahFull(stats.estimasiLaba)} ({stats.marginPct}%)
                </div>
              )}
            </div>

            <div className="bo-stat-card">
              <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Receipt size={14} color="var(--color-enamel-600)" />
                <span>Total Transaksi</span>
              </div>
              <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
                {stats.count}
              </div>
              <div className="bo-stat-change" style={{ color: 'var(--color-muted-foreground)' }}>
                Rata-rata {formatRupiahFull(stats.avg)}
              </div>
            </div>

            <div className="bo-stat-card">
              <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <UtensilsCrossed size={14} color="var(--color-enamel-600)" />
                <span>Menu Aktif</span>
              </div>
              <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
                {activeProductCount}
              </div>
              <div className="bo-stat-change">
                <Link href="/produk" style={{ fontSize: 12, fontWeight: 600 }}>
                  Kelola katalog &rarr;
                </Link>
              </div>
            </div>

            <div className="bo-stat-card">
              <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <AlertTriangle size={14} color={lowStockCount > 0 ? 'var(--color-status-menunggu)' : 'var(--color-enamel-600)'} />
                <span>Stok Perlu Perhatian</span>
              </div>
              <div
                className="bo-stat-value"
                style={{
                  fontFamily: 'var(--font-mono)',
                  color: lowStockCount > 0 ? 'var(--color-status-menunggu)' : 'var(--color-enamel-900)',
                }}
              >
                {lowStockCount}
              </div>
              <div className="bo-stat-change">
                <Link href="/warehouse" style={{ fontSize: 12, fontWeight: 600 }}>
                  Buka ledger stok &rarr;
                </Link>
              </div>
            </div>
          </div>

          {/* Ringkasan Pembayaran */}
          <div
            style={{
              background: 'var(--color-card)',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-lg)',
              padding: 'var(--space-lg)',
              marginBottom: 'var(--space-xl)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h2 style={{ fontSize: '0.95rem', fontWeight: 700 }}>Ringkasan Pembayaran Hari Ini</h2>
              <div style={{ display: 'flex', gap: 16, fontSize: 12, fontWeight: 600 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Banknote size={14} color="var(--color-enamel-600)" />
                  Tunai: <strong style={{ fontFamily: 'var(--font-mono)' }}>{formatRupiahFull(stats.tunai)}</strong>
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <QrCode size={14} color="var(--color-enamel-400)" />
                  QRIS: <strong style={{ fontFamily: 'var(--font-mono)' }}>{formatRupiahFull(stats.qris)}</strong>
                </span>
              </div>
            </div>
            <div
              style={{
                height: 12,
                borderRadius: 999,
                overflow: 'hidden',
                display: 'flex',
                background: 'var(--color-latar-2)',
              }}
            >
              <div style={{ width: `${stats.tunaiPct}%`, background: 'var(--color-enamel-600)' }} />
              <div style={{ width: `${stats.qrisPct}%`, background: 'var(--color-enamel-400)' }} />
            </div>
          </div>

          {/* Transaksi Terakhir */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-md)' }}>
            <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', fontWeight: 600 }}>
              Transaksi Terakhir (Sinkron dari Perangkat Kasir)
            </h2>
            <Link href="/transaksi" style={{ fontSize: 13, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span>Lihat Semua Transaksi</span>
              <ArrowRight size={14} />
            </Link>
          </div>

          <div className="bo-table-wrapper">
            <table className="bo-table">
              <thead>
                <tr>
                  <th>No. Struk</th>
                  <th>Waktu</th>
                  <th>Kasir</th>
                  <th>Menu</th>
                  <th style={{ textAlign: 'right' }}>Total</th>
                  <th>Metode</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {transactions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      style={{
                        textAlign: 'center',
                        padding: '32px 16px',
                        color: 'var(--color-muted-foreground)',
                        fontSize: 13,
                      }}
                    >
                      Belum ada transaksi masuk dari perangkat kasir. Hubungkan Aplikasi Kasir dengan
                      kode <strong>{pairingCode}</strong> untuk melakukan transaksi pertama.
                    </td>
                  </tr>
                ) : (
                  transactions.slice(0, 6).map((tx) => {
                    const first = tx.items[0]?.nama_produk || 'Menu';
                    const extra = tx.items.length - 1;
                    return (
                      <tr key={tx.id}>
                        <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>{tx.nomor_struk}</td>
                        <td>{formatTime(tx.waktu_client)}</td>
                        <td>{tx.kasir_nama}</td>
                        <td>
                          {first}
                          {extra > 0 && (
                            <span style={{ color: 'var(--color-muted-foreground)' }}> +{extra} lainnya</span>
                          )}
                        </td>
                        <td
                          style={{
                            textAlign: 'right',
                            fontFamily: 'var(--font-mono)',
                            fontWeight: 700,
                            textDecoration: tx.status === 'void' ? 'line-through' : 'none',
                            color: tx.status === 'void' ? 'var(--color-muted-foreground)' : 'inherit',
                          }}
                        >
                          {formatRupiahFull(tx.total)}
                        </td>
                        <td>
                          <span className={`bo-badge ${tx.metode_bayar === 'tunai' ? 'bo-badge--success' : 'bo-badge--neutral'}`}>
                            {tx.metode_bayar === 'tunai' ? 'Tunai' : 'QRIS'}
                          </span>
                        </td>
                        <td>
                          {tx.status === 'void' ? (
                            <span className="bo-badge bo-badge--error">VOID</span>
                          ) : (
                            <span className="bo-badge bo-badge--success">Selesai</span>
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
    </div>
  );
}

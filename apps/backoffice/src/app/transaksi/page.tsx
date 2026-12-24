'use client';

// Halaman Daftar Transaksi & Audit Struk Backoffice Diko
// Menampilkan snapshot item transaksi, UUIDv7, waktu_client vs waktu_server, dan pratinjau struk 58mm

import { useState, useEffect, useMemo } from 'react';
import {
  Search,
  Receipt,
  Eye,
  X,
  RefreshCw,
  CheckCircle2,
  Banknote,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import { formatRupiahFull } from '@kasir-pintar/core';
import { Sidebar } from '../../components/Sidebar';
import {
  backofficeTransactionService,
  type BackofficeTransaction,
} from '../../services/transactionService';
import { authService } from '../../services/authService';
import {
  DATE_PERIOD_OPTIONS,
  isIsoInDatePeriod,
  type DatePeriodPreset,
} from '../../services/dateFilter';

export default function TransaksiPage() {
  const [transactions, setTransactions] = useState<BackofficeTransaction[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | 'tunai' | 'qris'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'selesai' | 'void'>('all');
  const [periodPreset, setPeriodPreset] = useState<DatePeriodPreset>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [selectedTx, setSelectedTx] = useState<BackofficeTransaction | null>(null);
  const [toast, setToast] = useState('');
  const [cloudLive, setCloudLive] = useState(false);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadData = () => {
    setTransactions(backofficeTransactionService.getTransactions());
    setIsDemoMode(authService.getSessionMode() === 'demo');
  };

  useEffect(() => {
    loadData();
    const syncCloud = async () => {
      const res = await backofficeTransactionService.fetchTransactionsFromSupabase();
      setTransactions(res.transactions);
      setCloudLive(res.connected);
    };
    void syncCloud();

    const unsubscribe = backofficeTransactionService.subscribeToRealtime((info) => {
      void syncCloud();
      if (info.table === 'transaksi' && info.nomorStruk) {
        setToast(`Live Sync Supabase: ${info.nomorStruk} diterima secara real-time!`);
        setTimeout(() => setToast(''), 4500);
      }
    });
    return () => unsubscribe();
  }, []);

  const filtered = useMemo(() => {
    return transactions.filter((tx) => {
      const matchPeriod = isIsoInDatePeriod(tx.waktu_client, periodPreset, customStart, customEnd);
      const matchMethod = methodFilter === 'all' || tx.metode_bayar === methodFilter;
      const matchStatus = statusFilter === 'all' || tx.status === statusFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        tx.nomor_struk.toLowerCase().includes(q) ||
        tx.kasir_nama.toLowerCase().includes(q) ||
        tx.id.toLowerCase().includes(q) ||
        tx.items.some((item) => item.nama_produk.toLowerCase().includes(q));
      return matchPeriod && matchMethod && matchStatus && matchSearch;
    });
  }, [transactions, periodPreset, customStart, customEnd, methodFilter, statusFilter, searchQuery]);

  const summary = useMemo(() => {
    const valid = filtered.filter((t) => t.status === 'selesai');
    const voided = filtered.filter((t) => t.status === 'void');
    const omzet = valid.reduce((s, t) => s + t.total, 0);
    const tunai = valid
      .filter((t) => t.metode_bayar === 'tunai')
      .reduce((s, t) => s + t.total, 0);
    const qris = valid
      .filter((t) => t.metode_bayar === 'qris')
      .reduce((s, t) => s + t.total, 0);
    return { count: valid.length, voidCount: voided.length, omzet, tunai, qris };
  }, [filtered]);

  const handleSimulateSync = () => {
    const incoming = backofficeTransactionService.simulateIncomingSync();
    loadData();
    setToast(`Batch sync masuk: ${incoming.nomor_struk} (${formatRupiahFull(incoming.total)})`);
    setTimeout(() => setToast(''), 3500);
  };

  const handleRefreshCloud = async () => {
    setIsRefreshing(true);
    const res = await backofficeTransactionService.fetchTransactionsFromSupabase();
    setTransactions(res.transactions);
    setCloudLive(res.connected);
    setIsRefreshing(false);
    setToast('Daftar transaksi disegarkan dari Supabase.');
    setTimeout(() => setToast(''), 3000);
  };

  const formatDateTime = (iso: string) => {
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
  };

  return (
    <div className="bo-layout">
      <Sidebar />

      <main className="bo-main">
        <header className="bo-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h1 className="bo-header-title">Daftar Transaksi</h1>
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
          {isDemoMode ? (
            <button
              type="button"
              className="bo-btn bo-btn-secondary"
              onClick={handleSimulateSync}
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
              <span>{isRefreshing ? 'Menyegarkan...' : 'Segarkan Data'}</span>
            </button>
          )}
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

          {/* KPI Strip */}
          <div className="bo-stats-grid">
            <div className="bo-stat-card">
              <div className="bo-stat-label">Total Nilai Transaksi</div>
              <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
                {formatRupiahFull(summary.omzet)}
              </div>
              <div className="bo-stat-change" style={{ color: 'var(--color-muted-foreground)' }}>
                {summary.count} transaksi sah{summary.voidCount > 0 ? ` • ${summary.voidCount} VOID` : ''}
              </div>
            </div>
            <div className="bo-stat-card">
              <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <Banknote size={14} color="var(--color-enamel-600)" />
                <span>Tunai</span>
              </div>
              <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
                {formatRupiahFull(summary.tunai)}
              </div>
            </div>
            <div className="bo-stat-card">
              <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <QrCode size={14} color="var(--color-enamel-600)" />
                <span>QRIS</span>
              </div>
              <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
                {formatRupiahFull(summary.qris)}
              </div>
            </div>
            <div className="bo-stat-card">
              <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <ShieldCheck size={14} color="var(--color-enamel-600)" />
                <span>Idempotensi</span>
              </div>
              <div className="bo-stat-value" style={{ fontSize: '1.15rem', color: 'var(--color-enamel-600)' }}>
                UUIDv7 Aktif
              </div>
              <div className="bo-stat-change" style={{ color: 'var(--color-muted-foreground)' }}>
                Bebas duplikasi retry
              </div>
            </div>
          </div>

          {/* Period Filter Bar */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            {DATE_PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`bo-btn ${periodPreset === opt.value ? 'bo-btn-primary' : 'bo-btn-secondary'}`}
                style={{ padding: '5px 12px', borderRadius: 999, fontSize: 12 }}
                onClick={() => setPeriodPreset(opt.value)}
              >
                {opt.label}
              </button>
            ))}
            {periodPreset === 'custom' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <input
                  type="date"
                  className="bo-form-input"
                  style={{ height: 34, width: 'auto', fontSize: 12 }}
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                />
                <span style={{ fontSize: 12, color: 'var(--color-muted-foreground)' }}>s/d</span>
                <input
                  type="date"
                  className="bo-form-input"
                  style={{ height: 34, width: 'auto', fontSize: 12 }}
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                />
              </div>
            )}
          </div>

          {/* Search & Filter */}
          <div className="bo-action-bar">
            <div className="bo-search-box" style={{ flex: 1, maxWidth: 380 }}>
              <Search size={15} color="var(--color-muted-foreground)" />
              <input
                type="text"
                placeholder="Cari no. struk (D1-...), kasir, UUIDv7, atau menu..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <select
              className="bo-select"
              style={{ width: 'auto', minWidth: 160 }}
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value as 'all' | 'tunai' | 'qris')}
              aria-label="Filter Metode Pembayaran"
            >
              <option value="all">Semua Metode Bayar</option>
              <option value="tunai">Tunai</option>
              <option value="qris">QRIS</option>
            </select>

            <select
              className="bo-select"
              style={{ width: 'auto', minWidth: 150 }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'selesai' | 'void')}
              aria-label="Filter Status Transaksi"
            >
              <option value="all">Semua Status</option>
              <option value="selesai">Selesai</option>
              <option value="void">VOID (Dibatalkan)</option>
            </select>
          </div>

          {/* Table */}
          <div className="bo-table-wrapper">
            <table className="bo-table">
              <thead>
                <tr>
                  <th>No. Struk & UUIDv7</th>
                  <th>Waktu Kasir</th>
                  <th>Kasir</th>
                  <th>Item Pesanan (Snapshot)</th>
                  <th>Metode</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Total</th>
                  <th style={{ textAlign: 'right' }}>Detail</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: 36, color: 'var(--color-muted-foreground)' }}>
                      <Receipt size={26} style={{ opacity: 0.4, marginBottom: 6 }} />
                      <div>Tidak ada transaksi yang sesuai filter.</div>
                    </td>
                  </tr>
                ) : (
                  filtered.map((tx) => {
                    const totalQty = tx.items.reduce((s, i) => s + i.qty, 0);
                    const isVoid = tx.status === 'void';
                    return (
                      <tr key={tx.id} style={{ opacity: isVoid ? 0.72 : 1 }}>
                        <td>
                          <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                            {tx.nomor_struk}
                          </div>
                          <div
                            title={tx.id}
                            style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--color-muted-foreground)' }}
                          >
                            {tx.id.slice(0, 14)}...
                          </div>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(tx.waktu_client)}</td>
                        <td style={{ fontWeight: 600 }}>{tx.kasir_nama}</td>
                        <td>
                          <div style={{ fontWeight: 600 }}>
                            {tx.items[0]?.nama_produk}
                            {tx.items.length > 1 && (
                              <span style={{ color: 'var(--color-muted-foreground)', fontWeight: 500 }}>
                                {' '}
                                +{tx.items.length - 1} menu lain
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--color-muted-foreground)' }}>
                            {totalQty} item{tx.diskon_transaksi > 0 ? ` • Diskon ${formatRupiahFull(tx.diskon_transaksi)}` : ''}
                          </div>
                        </td>
                        <td>
                          <span
                            className={`bo-badge ${
                              tx.metode_bayar === 'tunai' ? 'bo-badge--success' : 'bo-badge--neutral'
                            }`}
                          >
                            {tx.metode_bayar === 'tunai' ? 'Tunai' : 'QRIS'}
                          </span>
                        </td>
                        <td>
                          {isVoid ? (
                            <span className="bo-badge bo-badge--error">VOID</span>
                          ) : (
                            <span className="bo-badge bo-badge--success">Selesai</span>
                          )}
                        </td>
                        <td
                          style={{
                            textAlign: 'right',
                            fontFamily: 'var(--font-mono)',
                            fontWeight: 700,
                            textDecoration: isVoid ? 'line-through' : 'none',
                            color: isVoid ? 'var(--color-muted-foreground)' : 'inherit',
                          }}
                        >
                          {formatRupiahFull(tx.total)}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            type="button"
                            className="bo-btn bo-btn-secondary"
                            onClick={() => setSelectedTx(tx)}
                            style={{ padding: '5px 10px', fontSize: 12 }}
                          >
                            <Eye size={13} />
                            <span>Detail</span>
                          </button>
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

      {/* Modal Detail Transaksi & Snapshot Struk */}
      {selectedTx && (
        <div className="bo-modal-overlay" role="dialog" aria-modal="true" onClick={() => setSelectedTx(null)}>
          <div className="bo-modal" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <div className="bo-modal-header">
              <div>
                <h2 className="bo-modal-title">Detail Struk {selectedTx.nomor_struk}</h2>
                <div style={{ fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--color-muted-foreground)', marginTop: 2 }}>
                  UUIDv7: {selectedTx.id}
                </div>
              </div>
              <button type="button" className="bo-btn bo-btn-ghost" onClick={() => setSelectedTx(null)} aria-label="Tutup">
                <X size={18} />
              </button>
            </div>

            <div className="bo-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 10,
                  padding: 12,
                  borderRadius: 8,
                  background: 'var(--color-latar)',
                  border: '1px solid var(--color-border)',
                  fontSize: 12,
                }}
              >
                <div>
                  <div style={{ color: 'var(--color-muted-foreground)' }}>Kasir / Device</div>
                  <div style={{ fontWeight: 700, marginTop: 2 }}>
                    {selectedTx.kasir_nama} ({selectedTx.device_kode})
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--color-muted-foreground)' }}>Metode Pembayaran</div>
                  <div style={{ fontWeight: 700, marginTop: 2, textTransform: 'uppercase' }}>
                    {selectedTx.metode_bayar}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--color-muted-foreground)' }}>Waktu Client (Kasir)</div>
                  <div style={{ fontWeight: 600, marginTop: 2 }}>{formatDateTime(selectedTx.waktu_client)}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--color-muted-foreground)' }}>Waktu Server (Audit)</div>
                  <div style={{ fontWeight: 600, marginTop: 2 }}>{formatDateTime(selectedTx.waktu_server)}</div>
                </div>
              </div>

              {selectedTx.status === 'void' && (
                <div
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    background: 'rgba(184, 80, 75, 0.08)',
                    border: '1px solid rgba(184, 80, 75, 0.3)',
                    color: 'var(--color-status-gagal)',
                    fontSize: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ fontWeight: 700 }}>TRANSAKSI DIBATALKAN (VOID)</div>
                  <div>
                    <strong>Alasan:</strong> {selectedTx.void_alasan || 'Dibatalkan oleh Owner'}
                  </div>
                  <div>
                    <strong>Disetujui Oleh:</strong> {selectedTx.void_oleh || 'Owner'}
                    {selectedTx.void_pada ? ` • ${formatDateTime(selectedTx.void_pada)}` : ''}
                  </div>
                </div>
              )}

              <div>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>
                  Rincian Item (Snapshot Harga Saat Transaksi)
                </div>
                <div style={{ border: '1px solid var(--color-border)', borderRadius: 8, overflow: 'hidden' }}>
                  {selectedTx.items.map((item, idx) => (
                    <div
                      key={`${item.produk_id}-${idx}`}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '10px 12px',
                        borderBottom: idx < selectedTx.items.length - 1 ? '1px solid var(--color-border)' : 'none',
                        fontSize: 13,
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600 }}>{item.nama_produk}</div>
                        <div style={{ fontSize: 11, color: 'var(--color-muted-foreground)', fontFamily: 'var(--font-mono)' }}>
                          {item.qty} x {formatRupiahFull(item.harga_satuan)}
                        </div>
                      </div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                        {formatRupiahFull(item.qty * item.harga_satuan - item.diskon)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div
                style={{
                  borderTop: '1px solid var(--color-border)',
                  paddingTop: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  fontSize: 13,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--color-muted-foreground)' }}>Subtotal</span>
                  <span style={{ fontFamily: 'var(--font-mono)' }}>{formatRupiahFull(selectedTx.subtotal)}</span>
                </div>
                {selectedTx.diskon_transaksi > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-status-gagal)' }}>
                    <span>Diskon Transaksi</span>
                    <span style={{ fontFamily: 'var(--font-mono)' }}>-{formatRupiahFull(selectedTx.diskon_transaksi)}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 15, paddingTop: 4 }}>
                  <span>Total Akhir</span>
                  <span style={{ fontFamily: 'var(--font-mono)' }}>{formatRupiahFull(selectedTx.total)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--color-muted-foreground)' }}>
                  <span>Dibayar ({selectedTx.metode_bayar.toUpperCase()})</span>
                  <span style={{ fontFamily: 'var(--font-mono)' }}>{formatRupiahFull(selectedTx.dibayar)}</span>
                </div>
                {selectedTx.metode_bayar === 'tunai' && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--color-muted-foreground)' }}>
                    <span>Kembalian</span>
                    <span style={{ fontFamily: 'var(--font-mono)' }}>{formatRupiahFull(selectedTx.kembalian)}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="bo-modal-footer">
              <button type="button" className="bo-btn bo-btn-primary" onClick={() => setSelectedTx(null)}>
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

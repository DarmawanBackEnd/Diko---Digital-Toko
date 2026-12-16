// Halaman Riwayat Transaksi, Cetak Ulang Struk & Void Ber-PIN Owner di Aplikasi Kasir Diko
// Menampilkan seluruh transaksi lokal dengan UUIDv7, status sinkronisasi Outbox,
// cetak ulang struk thermal 58mm, dan pembatalan (Void) dengan pengembalian stok ledger.

import { useState, useEffect, useMemo } from 'react';
import {
  Search,
  Receipt,
  Printer,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Banknote,
  QrCode,
  RefreshCw,
  Ban,
  ShieldAlert,
  X,
} from 'lucide-react';
import { formatRupiahFull } from '@kasir-pintar/core';
import { AdminNavbar } from '../components/AdminNavbar';
import { ReceiptModal, type ReceiptData } from '../components/ReceiptModal';
import { transactionService, type StoredTransaction } from '../services/transactionService';
import { kasirStaffService } from '../services/staffService';
import { useShiftStore } from '../stores/shiftStore';

const VOID_REASONS = [
  'Salah input menu / qty',
  'Pelanggan membatalkan pesanan',
  'Salah pilih metode bayar',
  'Duplikasi input kasir',
];

export function TransactionsPage() {
  const [transactions, setTransactions] = useState<StoredTransaction[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | 'tunai' | 'qris'>('all');
  const [syncFilter, setSyncFilter] = useState<'all' | 'synced' | 'pending' | 'failed'>('all');
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptData | null>(null);

  // Modal Void ber-PIN Owner
  const [voidTarget, setVoidTarget] = useState<StoredTransaction | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [ownerPinInput, setOwnerPinInput] = useState('');
  const [voidError, setVoidError] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  const refreshSyncStatus = useShiftStore((state) => state.refreshSyncStatus);

  const loadData = () => {
    setTransactions(transactionService.getTransactions());
    refreshSyncStatus();
  };

  useEffect(() => {
    loadData();
  }, []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3500);
  };

  const filteredTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      const matchMethod = methodFilter === 'all' || tx.metode_bayar === methodFilter;
      const matchSync = syncFilter === 'all' || tx.sync_status === syncFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        tx.nomor_struk.toLowerCase().includes(q) ||
        tx.kasir_nama.toLowerCase().includes(q) ||
        tx.id.toLowerCase().includes(q) ||
        (tx.nomor_meja && tx.nomor_meja.toLowerCase().includes(q)) ||
        tx.items.some((item) => item.nama_produk.toLowerCase().includes(q));
      return matchMethod && matchSync && matchSearch;
    });
  }, [transactions, methodFilter, syncFilter, searchQuery]);

  const stats = useMemo(() => {
    const valid = filteredTransactions.filter((t) => t.status === 'selesai');
    const voided = filteredTransactions.filter((t) => t.status === 'void').length;
    const omzet = valid.reduce((sum, t) => sum + t.total, 0);
    const tunai = valid
      .filter((t) => t.metode_bayar === 'tunai')
      .reduce((sum, t) => sum + t.total, 0);
    const qris = valid
      .filter((t) => t.metode_bayar === 'qris')
      .reduce((sum, t) => sum + t.total, 0);
    const pending = filteredTransactions.filter((t) => t.sync_status !== 'synced').length;
    return { count: valid.length, voided, omzet, tunai, qris, pending };
  }, [filteredTransactions]);

  const handleOpenReceipt = (tx: StoredTransaction) => {
    setSelectedReceipt({
      nomorStruk: tx.nomor_struk,
      waktu: new Date(tx.waktu_client).toLocaleString('id-ID', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      kasirNama: tx.kasir_nama,
      items: tx.items,
      subtotal: tx.subtotal,
      diskonTransaksi: tx.diskon_transaksi,
      total: tx.total,
      metodeBayar: tx.metode_bayar,
      dibayar: tx.dibayar,
      kembalian: tx.kembalian,
      tipePesanan: tx.tipe_pesanan,
      nomorMeja: tx.nomor_meja,
    });
  };

  const handleOpenVoidModal = (tx: StoredTransaction) => {
    setVoidTarget(tx);
    setVoidReason('');
    setOwnerPinInput('');
    setVoidError('');
  };

  const handleConfirmVoid = () => {
    if (!voidTarget) return;
    if (!voidReason.trim()) {
      setVoidError('Masukkan alasan pembatalan transaksi untuk catatan audit.');
      return;
    }
    const verifiedOwner = kasirStaffService.verifyOwnerPin(ownerPinInput);
    if (!verifiedOwner) {
      setVoidError('PIN Owner salah. Otorisasi Void memerlukan PIN akun Owner aktif.');
      return;
    }

    const res = transactionService.voidTransaction({
      id: voidTarget.id,
      alasan: voidReason.trim(),
      oleh: `${verifiedOwner.nama} (Owner)`,
    });

    setVoidTarget(null);
    loadData();
    showToast(
      `Transaksi ${voidTarget.nomor_struk} di-VOID.${
        res.restoredCount > 0 ? ` ${res.restoredCount} produk dikembalikan ke ledger stok.` : ''
      }`
    );
  };

  const formatDateTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  return (
    <div className="bo-page-container">
      <AdminNavbar title="Riwayat Transaksi & Struk" />

      {toastMsg && (
        <div
          style={{
            position: 'fixed',
            bottom: 24,
            right: 24,
            background: 'var(--color-enamel-900)',
            color: '#FFFFFF',
            padding: '12px 18px',
            borderRadius: 10,
            boxShadow: '0 8px 24px rgba(22, 52, 58, 0.25)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            zIndex: 2100,
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={17} color="#4ADE80" />
          <span>{toastMsg}</span>
        </div>
      )}

      <main style={{ flex: 1, padding: '24px 32px', maxWidth: 1200, width: '100%', margin: '0 auto' }}>
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 20,
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <h1
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: '1.5rem',
                fontWeight: 700,
                color: 'var(--color-enamel-900)',
              }}
            >
              Riwayat Transaksi Kasir
            </h1>
            <p style={{ fontSize: '0.875rem', color: 'var(--color-teks-2)', marginTop: 4 }}>
              Tersimpan lokal dengan UUIDv7 — mendukung cetak ulang struk & Void ber-otorisasi PIN Owner
            </p>
          </div>

          <button
            type="button"
            className="bo-btn bo-btn-secondary"
            onClick={loadData}
            style={{
              background: 'var(--color-kertas)',
              border: '1px solid var(--color-garis)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <RefreshCw size={15} />
            <span>Segarkan Data</span>
          </button>
        </div>

        {/* KPI Cards */}
        <div className="bo-stats-grid" style={{ marginBottom: 20 }}>
          <div className="bo-stat-card">
            <div className="bo-stat-label">Total Omzet Bersih</div>
            <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
              {formatRupiahFull(stats.omzet)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-teks-2)', marginTop: 4 }}>
              {stats.count} selesai{stats.voided > 0 ? ` • ${stats.voided} void` : ''}
            </div>
          </div>

          <div className="bo-stat-card">
            <div className="bo-stat-label">Pembayaran Tunai</div>
            <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
              {formatRupiahFull(stats.tunai)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-teks-2)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
              <Banknote size={13} />
              <span>Masuk laci kas</span>
            </div>
          </div>

          <div className="bo-stat-card">
            <div className="bo-stat-label">Pembayaran QRIS</div>
            <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
              {formatRupiahFull(stats.qris)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-teks-2)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
              <QrCode size={13} />
              <span>Non-tunai statis</span>
            </div>
          </div>

          <div className="bo-stat-card">
            <div className="bo-stat-label">Menunggu Sync Outbox</div>
            <div
              className="bo-stat-value"
              style={{
                fontFamily: 'var(--font-mono)',
                color: stats.pending > 0 ? 'var(--color-status-menunggu)' : 'var(--color-enamel-600)',
              }}
            >
              {stats.pending}
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-teks-2)', marginTop: 4 }}>
              {stats.pending > 0 ? 'Tersimpan aman di perangkat' : 'Semua data tersinkron'}
            </div>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="bo-action-bar">
          <div className="bo-search-box" style={{ flex: 1, maxWidth: 380 }}>
            <Search size={16} color="var(--color-teks-2)" />
            <input
              type="text"
              placeholder="Cari no. struk (D1-...), meja, kasir, atau menu..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <select
              className="bo-select"
              style={{ width: 'auto', minWidth: 140 }}
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value as 'all' | 'tunai' | 'qris')}
              aria-label="Filter Metode Bayar"
            >
              <option value="all">Semua Metode</option>
              <option value="tunai">Tunai</option>
              <option value="qris">QRIS</option>
            </select>

            <select
              className="bo-select"
              style={{ width: 'auto', minWidth: 155 }}
              value={syncFilter}
              onChange={(e) =>
                setSyncFilter(e.target.value as 'all' | 'synced' | 'pending' | 'failed')
              }
              aria-label="Filter Status Sync"
            >
              <option value="all">Semua Status Sync</option>
              <option value="synced">Tersimpan Server</option>
              <option value="pending">Menunggu Kirim</option>
              <option value="failed">Gagal / Retry</option>
            </select>
          </div>
        </div>

        {/* Tabel Transaksi */}
        <div className="bo-table-wrapper">
          <table className="bo-table">
            <thead>
              <tr>
                <th>No. Struk & UUIDv7</th>
                <th>Waktu</th>
                <th>Kasir & Pesanan</th>
                <th>Rincian Menu</th>
                <th>Metode</th>
                <th style={{ textAlign: 'right' }}>Total</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 40, color: 'var(--color-teks-2)' }}>
                    <Receipt size={28} style={{ opacity: 0.35, marginBottom: 8 }} />
                    <div>Tidak ada transaksi yang cocok dengan filter pencarian.</div>
                  </td>
                </tr>
              ) : (
                filteredTransactions.map((tx) => {
                  const isVoid = tx.status === 'void';
                  const totalQty = tx.items.reduce((sum, i) => sum + i.qty, 0);
                  const firstItem = tx.items[0]?.nama_produk || 'Menu';
                  const otherCount = tx.items.length - 1;
                  return (
                    <tr key={tx.id} style={{ opacity: isVoid ? 0.72 : 1 }}>
                      <td>
                        <div
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontWeight: 700,
                            color: isVoid ? 'var(--color-status-gagal)' : 'var(--color-enamel-900)',
                            textDecoration: isVoid ? 'line-through' : 'none',
                          }}
                        >
                          {tx.nomor_struk}
                        </div>
                        <div
                          title={tx.id}
                          style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--color-teks-2)' }}
                        >
                          {tx.id.slice(0, 13)}...
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(tx.waktu_client)}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{tx.kasir_nama}</div>
                        <div style={{ fontSize: 11, color: 'var(--color-teks-2)' }}>
                          {tx.tipe_pesanan === 'takeaway' ? 'Takeaway' : 'Dine-in'}
                          {tx.nomor_meja ? ` • ${tx.nomor_meja}` : ''}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--color-enamel-900)' }}>
                          {firstItem}
                          {otherCount > 0 && (
                            <span style={{ fontWeight: 500, color: 'var(--color-teks-2)' }}>
                              {' '}
                              +{otherCount} menu lain
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--color-teks-2)' }}>
                          {totalQty} item{tx.diskon_transaksi > 0 ? ` • Diskon ${formatRupiahFull(tx.diskon_transaksi)}` : ''}
                        </div>
                        {isVoid && tx.void_alasan && (
                          <div style={{ fontSize: 11, color: 'var(--color-status-gagal)', fontWeight: 600, marginTop: 2 }}>
                            Void ({tx.void_oleh}): {tx.void_alasan}
                          </div>
                        )}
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
                      <td
                        style={{
                          textAlign: 'right',
                          fontFamily: 'var(--font-mono)',
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          textDecoration: isVoid ? 'line-through' : 'none',
                          color: isVoid ? 'var(--color-teks-2)' : 'var(--color-enamel-900)',
                        }}
                      >
                        {formatRupiahFull(tx.total)}
                      </td>
                      <td>
                        {isVoid ? (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: 'rgba(184, 80, 75, 0.12)',
                              color: 'var(--color-status-gagal)',
                              fontSize: 11,
                              fontWeight: 700,
                            }}
                          >
                            <Ban size={12} />
                            <span>VOID</span>
                          </span>
                        ) : tx.sync_status === 'synced' ? (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 12,
                              fontWeight: 600,
                              color: 'var(--color-teks-2)',
                            }}
                          >
                            <CheckCircle2 size={14} />
                            <span>Tersimpan</span>
                          </span>
                        ) : tx.sync_status === 'failed' ? (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 12,
                              fontWeight: 700,
                              color: 'var(--color-status-gagal)',
                            }}
                          >
                            <AlertTriangle size={14} />
                            <span>Retry Outbox</span>
                          </span>
                        ) : (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 12,
                              fontWeight: 700,
                              color: 'var(--color-status-menunggu)',
                            }}
                          >
                            <Clock size={14} />
                            <span>Menunggu Sync</span>
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button
                            type="button"
                            className="bo-btn bo-btn-secondary"
                            onClick={() => handleOpenReceipt(tx)}
                            style={{
                              padding: '6px 10px',
                              fontSize: 12,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              background: 'var(--color-kertas)',
                              border: '1px solid var(--color-garis)',
                            }}
                          >
                            <Printer size={13} />
                            <span>Struk</span>
                          </button>

                          {!isVoid && (
                            <button
                              type="button"
                              className="bo-btn bo-btn-secondary"
                              onClick={() => handleOpenVoidModal(tx)}
                              title="Batalkan Transaksi (Perlu PIN Owner)"
                              style={{
                                padding: '6px 9px',
                                fontSize: 12,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                background: 'rgba(184, 80, 75, 0.08)',
                                border: '1px solid rgba(184, 80, 75, 0.28)',
                                color: 'var(--color-status-gagal)',
                              }}
                            >
                              <Ban size={13} />
                              <span>Void</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </main>

      {/* Modal Preview & Cetak Ulang Struk */}
      {selectedReceipt && (
        <ReceiptModal
          data={selectedReceipt}
          onClose={() => setSelectedReceipt(null)}
          onNewTransaction={() => setSelectedReceipt(null)}
        />
      )}

      {/* Modal Void Transaksi dengan Otorisasi PIN Owner */}
      {voidTarget && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Otorisasi Void Transaksi"
          onClick={() => setVoidTarget(null)}
        >
          <div className="modal" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9,
                    background: 'rgba(184, 80, 75, 0.12)',
                    color: 'var(--color-status-gagal)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <ShieldAlert size={18} />
                </div>
                <div>
                  <h3 className="modal-title" style={{ margin: 0 }}>
                    Void Transaksi {voidTarget.nomor_struk}
                  </h3>
                  <p style={{ fontSize: 12, color: 'var(--color-teks-2)', marginTop: 2 }}>
                    Nominal: {formatRupiahFull(voidTarget.total)} • Stok otomatis dikembalikan ke ledger
                  </p>
                </div>
              </div>
              <button type="button" className="modal-close" onClick={() => setVoidTarget(null)}>
                <X size={16} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-group">
                <label className="form-label" style={{ fontWeight: 700, fontSize: 12 }}>
                  Alasan Pembatalan (Wajib untuk Audit)
                </label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                  {VOID_REASONS.map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => {
                        setVoidReason(reason);
                        setVoidError('');
                      }}
                      style={{
                        padding: '4px 9px',
                        borderRadius: 999,
                        border:
                          voidReason === reason
                            ? '1px solid var(--color-enamel-600)'
                            : '1px solid var(--color-border)',
                        background:
                          voidReason === reason ? 'var(--color-enamel-50)' : 'var(--color-latar)',
                        color: 'var(--color-enamel-900)',
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {reason}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Tulis alasan pembatalan..."
                  value={voidReason}
                  onChange={(e) => {
                    setVoidReason(e.target.value);
                    setVoidError('');
                  }}
                />
              </div>

              <div className="form-group">
                <label className="form-label" style={{ fontWeight: 700, fontSize: 12 }}>
                  PIN Otorisasi Owner (Demo Budi: 5678)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  className="form-input"
                  placeholder="Masukkan 4 digit PIN Owner"
                  value={ownerPinInput}
                  onChange={(e) => {
                    setOwnerPinInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                    setVoidError('');
                  }}
                  style={{ fontFamily: 'var(--font-mono)', fontSize: 18, letterSpacing: 6, fontWeight: 700 }}
                />
              </div>

              {voidError && (
                <div
                  style={{
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: 'rgba(184, 80, 75, 0.1)',
                    color: 'var(--color-status-gagal)',
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  {voidError}
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={() => setVoidTarget(null)}>
                Batal
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirmVoid}
                style={{ background: 'var(--color-status-gagal)', borderColor: 'var(--color-status-gagal)' }}
              >
                Konfirmasi Void
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

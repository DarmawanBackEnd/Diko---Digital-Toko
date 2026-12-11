// Halaman Laporan Penjualan & Audit Shift di Aplikasi Kasir Diko (Khusus Owner)
// Menghitung omzet harian, porsi Tunai vs QRIS, menu terlaris, dan rekap selisih kas shift
// secara real-time dari transaksi yang tersimpan.

import { useState, useEffect, useMemo } from 'react';
import {
  Download,
  TrendingUp,
  Receipt,
  Banknote,
  QrCode,
  ShieldCheck,
  AlertTriangle,
  Award,
  Clock,
} from 'lucide-react';
import { formatRupiahFull } from '@kasir-pintar/core';
import { AdminNavbar } from '../components/AdminNavbar';
import {
  transactionService,
  type StoredTransaction,
  type ClosedShiftRecord,
} from '../services/transactionService';

export function ReportsPage() {
  const [transactions, setTransactions] = useState<StoredTransaction[]>([]);
  const [shiftHistory, setShiftHistory] = useState<ClosedShiftRecord[]>([]);

  useEffect(() => {
    setTransactions(transactionService.getTransactions());
    setShiftHistory(transactionService.getShiftHistory());
  }, []);

  const report = useMemo(() => {
    const valid = transactions.filter((t) => t.status === 'selesai');
    const totalOmzet = valid.reduce((sum, t) => sum + t.total, 0);
    const totalDiskon = valid.reduce((sum, t) => sum + t.diskon_transaksi, 0);
    const totalTunai = valid
      .filter((t) => t.metode_bayar === 'tunai')
      .reduce((sum, t) => sum + t.total, 0);
    const totalQris = valid
      .filter((t) => t.metode_bayar === 'qris')
      .reduce((sum, t) => sum + t.total, 0);
    const avgOrder = valid.length > 0 ? Math.round(totalOmzet / valid.length) : 0;

    // Hitung menu terlaris
    const menuMap = new Map<string, { nama: string; qty: number; omzet: number }>();
    for (const tx of valid) {
      for (const item of tx.items) {
        const key = item.nama_produk;
        const prev = menuMap.get(key) || { nama: key, qty: 0, omzet: 0 };
        prev.qty += item.qty;
        prev.omzet += item.harga_satuan * item.qty - item.diskon;
        menuMap.set(key, prev);
      }
    }

    const topMenus = Array.from(menuMap.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 6);

    const tunaiPct = totalOmzet > 0 ? Math.round((totalTunai / totalOmzet) * 100) : 0;
    const qrisPct = totalOmzet > 0 ? 100 - tunaiPct : 0;

    return {
      count: valid.length,
      totalOmzet,
      totalDiskon,
      totalTunai,
      totalQris,
      avgOrder,
      topMenus,
      tunaiPct,
      qrisPct,
    };
  }, [transactions]);

  const handleExportCsv = () => {
    const header = [
      'Nomor Struk',
      'UUIDv7',
      'Waktu',
      'Kasir',
      'Metode Bayar',
      'Subtotal',
      'Diskon',
      'Total',
      'Status Sync',
    ];
    const rows = transactions.map((tx) => [
      tx.nomor_struk,
      tx.id,
      tx.waktu_client,
      tx.kasir_nama,
      tx.metode_bayar.toUpperCase(),
      String(tx.subtotal),
      String(tx.diskon_transaksi),
      String(tx.total),
      tx.sync_status,
    ]);
    const csv = [header, ...rows].map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `laporan-penjualan-diko-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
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

  const maxTopQty = report.topMenus[0]?.qty || 1;

  return (
    <div className="bo-page-container">
      <AdminNavbar title="Laporan Penjualan & Audit Shift" />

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
              Laporan Penjualan & Audit Kas
            </h1>
            <p style={{ fontSize: '0.875rem', color: 'var(--color-teks-2)', marginTop: 4 }}>
              Ringkasan omzet real-time, menu terlaris, dan transparansi selisih kas per shift
            </p>
          </div>

          <button
            type="button"
            className="bo-btn bo-btn-primary"
            onClick={handleExportCsv}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
          >
            <Download size={16} />
            <span>Export Laporan CSV</span>
          </button>
        </div>

        {/* KPI Cards */}
        <div className="bo-stats-grid" style={{ marginBottom: 24 }}>
          <div className="bo-stat-card">
            <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <TrendingUp size={14} color="var(--color-enamel-600)" />
              <span>Total Penjualan</span>
            </div>
            <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
              {formatRupiahFull(report.totalOmzet)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-teks-2)', marginTop: 4 }}>
              Diskon diberikan: {formatRupiahFull(report.totalDiskon)}
            </div>
          </div>

          <div className="bo-stat-card">
            <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Receipt size={14} color="var(--color-enamel-600)" />
              <span>Jumlah Transaksi</span>
            </div>
            <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
              {report.count}
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-teks-2)', marginTop: 4 }}>
              Rata-rata: {formatRupiahFull(report.avgOrder)} / struk
            </div>
          </div>

          <div className="bo-stat-card">
            <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Banknote size={14} color="var(--color-enamel-600)" />
              <span>Omzet Tunai ({report.tunaiPct}%)</span>
            </div>
            <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
              {formatRupiahFull(report.totalTunai)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-teks-2)', marginTop: 4 }}>
              Wajib cocok dengan laci kas
            </div>
          </div>

          <div className="bo-stat-card">
            <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <QrCode size={14} color="var(--color-enamel-600)" />
              <span>Omzet QRIS ({report.qrisPct}%)</span>
            </div>
            <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
              {formatRupiahFull(report.totalQris)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-teks-2)', marginTop: 4 }}>
              Pencatatan QRIS statis merchant
            </div>
          </div>
        </div>

        {/* Grid 2 Kolom: Komposisi Pembayaran + Menu Terlaris */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: 20,
            marginBottom: 24,
          }}
        >
          {/* Komposisi Pembayaran */}
          <div
            style={{
              background: 'var(--color-kertas)',
              border: '1px solid var(--color-garis)',
              borderRadius: 12,
              padding: 20,
            }}
          >
            <h2 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--color-enamel-900)', marginBottom: 14 }}>
              Komposisi Metode Pembayaran
            </h2>

            <div
              style={{
                height: 16,
                borderRadius: 999,
                overflow: 'hidden',
                display: 'flex',
                background: 'var(--color-latar-2)',
                marginBottom: 16,
              }}
            >
              <div
                style={{
                  width: `${report.tunaiPct}%`,
                  background: 'var(--color-enamel-600)',
                  transition: 'width 250ms ease',
                }}
              />
              <div
                style={{
                  width: `${report.qrisPct}%`,
                  background: 'var(--color-enamel-400)',
                  transition: 'width 250ms ease',
                }}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--color-enamel-600)' }} />
                  <span style={{ fontWeight: 600 }}>Tunai (Cash)</span>
                </div>
                <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                  {formatRupiahFull(report.totalTunai)} ({report.tunaiPct}%)
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--color-enamel-400)' }} />
                  <span style={{ fontWeight: 600 }}>QRIS Statis</span>
                </div>
                <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                  {formatRupiahFull(report.totalQris)} ({report.qrisPct}%)
                </div>
              </div>
            </div>
          </div>

          {/* Menu Terlaris */}
          <div
            style={{
              background: 'var(--color-kertas)',
              border: '1px solid var(--color-garis)',
              borderRadius: 12,
              padding: 20,
            }}
          >
            <h2
              style={{
                fontSize: '1rem',
                fontWeight: 700,
                color: 'var(--color-enamel-900)',
                marginBottom: 14,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Award size={17} color="var(--color-enamel-600)" />
              <span>Menu Terlaris</span>
            </h2>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {report.topMenus.map((menu) => (
                <div key={menu.nama}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                    <span style={{ fontWeight: 600, color: 'var(--color-enamel-900)' }}>{menu.nama}</span>
                    <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--color-teks-2)' }}>
                      {menu.qty} terjual • {formatRupiahFull(menu.omzet)}
                    </span>
                  </div>
                  <div style={{ height: 7, borderRadius: 999, background: 'var(--color-latar-2)', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${Math.max(8, Math.round((menu.qty / maxTopQty) * 100))}%`,
                        height: '100%',
                        background: 'var(--color-enamel-600)',
                        borderRadius: 999,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Audit Riwayat Shift Kasir */}
        <div>
          <h2
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: '1.125rem',
              fontWeight: 700,
              color: 'var(--color-enamel-900)',
              marginBottom: 12,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Clock size={18} color="var(--color-enamel-600)" />
            <span>Audit Riwayat Tutup Shift (Anti-Selisih Kas)</span>
          </h2>

          <div className="bo-table-wrapper">
            <table className="bo-table">
              <thead>
                <tr>
                  <th>Kasir & Device</th>
                  <th>Waktu Tutup</th>
                  <th style={{ textAlign: 'right' }}>Kas Awal</th>
                  <th style={{ textAlign: 'right' }}>Tunai</th>
                  <th style={{ textAlign: 'right' }}>QRIS</th>
                  <th style={{ textAlign: 'right' }}>Ekspektasi Laci</th>
                  <th style={{ textAlign: 'right' }}>Hitung Fisik</th>
                  <th style={{ textAlign: 'right' }}>Selisih</th>
                </tr>
              </thead>
              <tbody>
                {shiftHistory.map((shift) => (
                  <tr key={shift.id}>
                    <td>
                      <div style={{ fontWeight: 700, color: 'var(--color-enamel-900)' }}>{shift.kasir_nama}</div>
                      <div style={{ fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--color-teks-2)' }}>
                        {shift.device_kode} • {shift.jumlah_transaksi} trx
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(shift.ditutup_pada)}</td>
                    <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>
                      {formatRupiahFull(shift.kas_awal)}
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>
                      {formatRupiahFull(shift.total_tunai)}
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>
                      {formatRupiahFull(shift.total_qris)}
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                      {formatRupiahFull(shift.total_ekspektasi)}
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                      {formatRupiahFull(shift.kas_akhir)}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {shift.selisih === 0 ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            color: 'var(--color-enamel-600)',
                            fontWeight: 700,
                            fontSize: 12,
                          }}
                        >
                          <ShieldCheck size={14} />
                          <span>Pas (Rp 0)</span>
                        </span>
                      ) : shift.selisih < 0 ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            color: 'var(--color-status-gagal)',
                            fontWeight: 700,
                            fontSize: 12,
                            fontFamily: 'var(--font-mono)',
                          }}
                        >
                          <AlertTriangle size={14} />
                          <span>-{formatRupiahFull(Math.abs(shift.selisih))}</span>
                        </span>
                      ) : (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            color: 'var(--color-status-menunggu)',
                            fontWeight: 700,
                            fontSize: 12,
                            fontFamily: 'var(--font-mono)',
                          }}
                        >
                          <span>+{formatRupiahFull(shift.selisih)}</span>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
}

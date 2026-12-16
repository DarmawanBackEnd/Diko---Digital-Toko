'use client';

// Halaman Laporan Penjualan Harian & Audit Shift Backoffice Diko
// Menampilkan rekap omzet, metode pembayaran, menu terlaris, audit selisih kas shift, dan Export CSV

import { useState, useEffect, useMemo } from 'react';
import {
  Download,
  TrendingUp,
  Receipt,
  Banknote,
  QrCode,
  Award,
  Clock,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { formatRupiahFull } from '@kasir-pintar/core';
import { Sidebar } from '../../components/Sidebar';
import {
  backofficeTransactionService,
  type BackofficeTransaction,
  type BackofficeShiftRecord,
} from '../../services/transactionService';

export default function LaporanPage() {
  const [transactions, setTransactions] = useState<BackofficeTransaction[]>([]);
  const [shifts, setShifts] = useState<BackofficeShiftRecord[]>([]);

  useEffect(() => {
    setTransactions(backofficeTransactionService.getTransactions());
    setShifts(backofficeTransactionService.getShifts());

    const syncCloud = async () => {
      const [txRes, shiftRes] = await Promise.all([
        backofficeTransactionService.fetchTransactionsFromSupabase(),
        backofficeTransactionService.fetchShiftsFromSupabase(),
      ]);
      setTransactions(txRes.transactions);
      setShifts(shiftRes);
    };
    void syncCloud();

    const unsubscribe = backofficeTransactionService.subscribeToRealtime(() => {
      void syncCloud();
    });
    return () => unsubscribe();
  }, []);

  const report = useMemo(() => {
    const valid = transactions.filter((t) => t.status === 'selesai');
    const omzet = valid.reduce((sum, t) => sum + t.total, 0);
    const totalDiskon = valid.reduce((sum, t) => sum + t.diskon_transaksi, 0);
    const tunai = valid
      .filter((t) => t.metode_bayar === 'tunai')
      .reduce((sum, t) => sum + t.total, 0);
    const qris = valid
      .filter((t) => t.metode_bayar === 'qris')
      .reduce((sum, t) => sum + t.total, 0);
    const avg = valid.length > 0 ? Math.round(omzet / valid.length) : 0;
    const tunaiPct = omzet > 0 ? Math.round((tunai / omzet) * 100) : 0;
    const qrisPct = omzet > 0 ? 100 - tunaiPct : 0;

    const menuMap = new Map<string, { nama: string; qty: number; omzet: number }>();
    for (const tx of valid) {
      for (const item of tx.items) {
        const prev = menuMap.get(item.nama_produk) || { nama: item.nama_produk, qty: 0, omzet: 0 };
        prev.qty += item.qty;
        prev.omzet += item.harga_satuan * item.qty - item.diskon;
        menuMap.set(item.nama_produk, prev);
      }
    }

    const topMenus = Array.from(menuMap.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 6);

    return { count: valid.length, omzet, totalDiskon, tunai, qris, avg, tunaiPct, qrisPct, topMenus };
  }, [transactions]);

  const handleExportCsv = () => {
    const headers = [
      'No Struk',
      'UUIDv7',
      'Device',
      'Waktu Client',
      'Kasir',
      'Metode Bayar',
      'Subtotal',
      'Diskon',
      'Total',
    ];
    const rows = transactions.map((tx) => [
      tx.nomor_struk,
      tx.id,
      tx.device_kode,
      tx.waktu_client,
      tx.kasir_nama,
      tx.metode_bayar.toUpperCase(),
      String(tx.subtotal),
      String(tx.diskon_transaksi),
      String(tx.total),
    ]);
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `diko-laporan-penjualan-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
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

  const maxQty = report.topMenus[0]?.qty || 1;

  return (
    <div className="bo-layout">
      <Sidebar />

      <main className="bo-main">
        <header className="bo-header">
          <h1 className="bo-header-title">Laporan Penjualan & Audit Shift</h1>
          <button
            type="button"
            className="bo-btn bo-btn-primary"
            onClick={handleExportCsv}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Download size={15} />
            <span>Export CSV</span>
          </button>
        </header>

        <div className="bo-content">
          {/* KPI Cards */}
          <div className="bo-stats-grid">
            <div className="bo-stat-card">
              <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <TrendingUp size={14} color="var(--color-enamel-600)" />
                <span>Total Omzet</span>
              </div>
              <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
                {formatRupiahFull(report.omzet)}
              </div>
              <div className="bo-stat-change" style={{ color: 'var(--color-muted-foreground)' }}>
                Diskon total: {formatRupiahFull(report.totalDiskon)}
              </div>
            </div>

            <div className="bo-stat-card">
              <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Receipt size={14} color="var(--color-enamel-600)" />
                <span>Total Transaksi</span>
              </div>
              <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
                {report.count}
              </div>
              <div className="bo-stat-change" style={{ color: 'var(--color-muted-foreground)' }}>
                Rata-rata {formatRupiahFull(report.avg)}
              </div>
            </div>

            <div className="bo-stat-card">
              <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Banknote size={14} color="var(--color-enamel-600)" />
                <span>Tunai ({report.tunaiPct}%)</span>
              </div>
              <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
                {formatRupiahFull(report.tunai)}
              </div>
            </div>

            <div className="bo-stat-card">
              <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <QrCode size={14} color="var(--color-enamel-600)" />
                <span>QRIS ({report.qrisPct}%)</span>
              </div>
              <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)' }}>
                {formatRupiahFull(report.qris)}
              </div>
            </div>
          </div>

          {/* 2-column Analytics */}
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
                background: 'var(--color-card)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-lg)',
                padding: 'var(--space-lg)',
              }}
            >
              <h2 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: 14 }}>
                Porsi Metode Pembayaran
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
                <div style={{ width: `${report.tunaiPct}%`, background: 'var(--color-enamel-600)' }} />
                <div style={{ width: `${report.qrisPct}%`, background: 'var(--color-enamel-400)' }} />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--color-enamel-600)' }} />
                    Tunai (Cash)
                  </span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                    {formatRupiahFull(report.tunai)} ({report.tunaiPct}%)
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--color-enamel-400)' }} />
                    QRIS Statis
                  </span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                    {formatRupiahFull(report.qris)} ({report.qrisPct}%)
                  </span>
                </div>
              </div>
            </div>

            {/* Menu Terlaris */}
            <div
              style={{
                background: 'var(--color-card)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-lg)',
                padding: 'var(--space-lg)',
              }}
            >
              <h2 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Award size={16} color="var(--color-enamel-600)" />
                <span>Menu Terlaris</span>
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {report.topMenus.map((menu) => (
                  <div key={menu.nama}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 4 }}>
                      <span style={{ fontWeight: 600 }}>{menu.nama}</span>
                      <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--color-muted-foreground)' }}>
                        {menu.qty} terjual • {formatRupiahFull(menu.omzet)}
                      </span>
                    </div>
                    <div style={{ height: 7, borderRadius: 999, background: 'var(--color-latar-2)', overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${Math.max(10, Math.round((menu.qty / maxQty) * 100))}%`,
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

          {/* Audit Shift Kasir */}
          <h2
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: '1rem',
              fontWeight: 700,
              marginBottom: 'var(--space-md)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Clock size={17} color="var(--color-enamel-600)" />
            <span>Audit Riwayat Tutup Shift Kasir</span>
          </h2>

          <div className="bo-table-wrapper">
            <table className="bo-table">
              <thead>
                <tr>
                  <th>Kasir</th>
                  <th>Waktu Shift</th>
                  <th style={{ textAlign: 'right' }}>Kas Awal</th>
                  <th style={{ textAlign: 'right' }}>Tunai</th>
                  <th style={{ textAlign: 'right' }}>QRIS</th>
                  <th style={{ textAlign: 'right' }}>Ekspektasi</th>
                  <th style={{ textAlign: 'right' }}>Kas Fisik</th>
                  <th style={{ textAlign: 'right' }}>Selisih Audit</th>
                </tr>
              </thead>
              <tbody>
                {shifts.map((shift) => (
                  <tr key={shift.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{shift.kasir_nama}</div>
                      <div style={{ fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--color-muted-foreground)' }}>
                        {shift.device_kode} • {shift.jumlah_transaksi} trx
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                      {formatDateTime(shift.dibuka_pada)} &rarr; {formatDateTime(shift.ditutup_pada)}
                    </td>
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
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--color-enamel-600)', fontWeight: 700, fontSize: 12 }}>
                          <ShieldCheck size={14} />
                          <span>Pas (Rp 0)</span>
                        </span>
                      ) : shift.selisih < 0 ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--color-status-gagal)', fontWeight: 700, fontSize: 12, fontFamily: 'var(--font-mono)' }}>
                          <AlertTriangle size={14} />
                          <span>-{formatRupiahFull(Math.abs(shift.selisih))}</span>
                        </span>
                      ) : (
                        <span style={{ color: 'var(--color-status-menunggu)', fontWeight: 700, fontSize: 12, fontFamily: 'var(--font-mono)' }}>
                          +{formatRupiahFull(shift.selisih)}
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

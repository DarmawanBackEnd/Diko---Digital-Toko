'use client';

// Halaman Laporan Penjualan Harian, Estimasi Laba Kotor (HPP Sederhana) & Audit Shift Backoffice Diko
// Menampilkan rekap omzet, laba & margin per menu, metode pembayaran, menu terlaris, audit kas laci shift, dan Export CSV

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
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
  Wallet,
} from 'lucide-react';
import { formatRupiahFull } from '@kasir-pintar/core';
import { Sidebar } from '../../components/Sidebar';
import {
  backofficeTransactionService,
  type BackofficeTransaction,
  type BackofficeShiftRecord,
} from '../../services/transactionService';
import { catalogService, type ProductWithDetails } from '../../services/catalogService';
import {
  DATE_PERIOD_OPTIONS,
  isIsoInDatePeriod,
  type DatePeriodPreset,
} from '../../services/dateFilter';

export default function LaporanPage() {
  const [transactions, setTransactions] = useState<BackofficeTransaction[]>([]);
  const [shifts, setShifts] = useState<BackofficeShiftRecord[]>([]);
  const [products, setProducts] = useState<ProductWithDetails[]>([]);
  const [periodPreset, setPeriodPreset] = useState<DatePeriodPreset>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  useEffect(() => {
    setTransactions(backofficeTransactionService.getTransactions());
    setShifts(backofficeTransactionService.getShifts());
    setProducts(catalogService.getProducts());

    const syncCloud = async () => {
      const [txRes, shiftRes, catRes] = await Promise.all([
        backofficeTransactionService.fetchTransactionsFromSupabase(),
        backofficeTransactionService.fetchShiftsFromSupabase(),
        catalogService.fetchCatalogFromSupabaseAsync(),
      ]);
      setTransactions(txRes.transactions);
      setShifts(shiftRes);
      setProducts(catRes.products);
    };
    void syncCloud();

    const unsubscribe = backofficeTransactionService.subscribeToRealtime(() => {
      void syncCloud();
    });
    return () => unsubscribe();
  }, []);

  const costByProductId = useMemo(() => {
    return new Map(products.map((p) => [p.id, Math.max(0, Math.round(Number(p.harga_modal) || 0))]));
  }, [products]);

  const filteredTransactions = useMemo(() => {
    return transactions.filter((t) =>
      isIsoInDatePeriod(t.waktu_client, periodPreset, customStart, customEnd)
    );
  }, [transactions, periodPreset, customStart, customEnd]);

  const filteredShifts = useMemo(() => {
    return shifts.filter((s) =>
      isIsoInDatePeriod(s.dibuka_pada, periodPreset, customStart, customEnd)
    );
  }, [shifts, periodPreset, customStart, customEnd]);

  const report = useMemo(() => {
    const valid = filteredTransactions.filter((t) => t.status === 'selesai');
    const voided = filteredTransactions.filter((t) => t.status === 'void');
    const voidTotal = voided.reduce((sum, t) => sum + t.total, 0);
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

    let totalModal = 0;
    let omzetTracked = 0;
    let trackedItemQty = 0;
    let totalItemQty = 0;

    const menuMap = new Map<
      string,
      { nama: string; qty: number; omzet: number; modal: number; trackedQty: number }
    >();

    for (const tx of valid) {
      for (const item of tx.items) {
        const unitModal = costByProductId.get(item.produk_id) || 0;
        const itemNet = Math.max(0, item.harga_satuan * item.qty - (item.diskon || 0) * item.qty);
        totalItemQty += item.qty;

        if (unitModal > 0) {
          trackedItemQty += item.qty;
          totalModal += unitModal * item.qty;
          omzetTracked += itemNet;
        }

        const prev = menuMap.get(item.nama_produk) || {
          nama: item.nama_produk,
          qty: 0,
          omzet: 0,
          modal: 0,
          trackedQty: 0,
        };
        prev.qty += item.qty;
        prev.omzet += itemNet;
        if (unitModal > 0) {
          prev.modal += unitModal * item.qty;
          prev.trackedQty += item.qty;
        }
        menuMap.set(item.nama_produk, prev);
      }
    }

    let estimasiLaba: number | null = null;
    let marginPct: number | null = null;
    let hasPartialModal = false;

    if (trackedItemQty > 0) {
      if (trackedItemQty === totalItemQty) {
        estimasiLaba = omzet - totalModal;
        marginPct = omzet > 0 ? Math.round((estimasiLaba / omzet) * 100) : 0;
      } else {
        estimasiLaba = omzetTracked - totalModal;
        marginPct = omzetTracked > 0 ? Math.round((estimasiLaba / omzetTracked) * 100) : 0;
        hasPartialModal = true;
      }
    }

    const topMenus = Array.from(menuMap.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 6);

    return {
      count: valid.length,
      voidCount: voided.length,
      voidTotal,
      omzet,
      totalDiskon,
      tunai,
      qris,
      avg,
      tunaiPct,
      qrisPct,
      topMenus,
      totalModal,
      estimasiLaba,
      marginPct,
      trackedItemQty,
      totalItemQty,
      hasPartialModal,
    };
  }, [filteredTransactions, costByProductId]);

  const handleExportCsv = () => {
    const headers = [
      'No Struk',
      'UUIDv7',
      'Device',
      'Waktu Client',
      'Kasir',
      'Status',
      'Metode Bayar',
      'Subtotal',
      'Diskon',
      'Total',
      'Estimasi Modal',
      'Estimasi Laba',
      'Void Oleh',
      'Alasan Void',
    ];
    const rows = filteredTransactions.map((tx) => {
      let txModal = 0;
      let hasCost = false;
      if (tx.status === 'selesai') {
        for (const item of tx.items) {
          const unitModal = costByProductId.get(item.produk_id) || 0;
          if (unitModal > 0) {
            hasCost = true;
            txModal += unitModal * item.qty;
          }
        }
      }
      const txLaba = tx.status === 'selesai' && hasCost ? tx.total - txModal : 0;
      return [
        tx.nomor_struk,
        tx.id,
        tx.device_kode,
        tx.waktu_client,
        tx.kasir_nama,
        tx.status.toUpperCase(),
        tx.metode_bayar.toUpperCase(),
        String(tx.subtotal),
        String(tx.diskon_transaksi),
        String(tx.total),
        String(txModal),
        String(txLaba),
        tx.void_oleh || '',
        tx.void_alasan || '',
      ];
    });
    const csv = [headers, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `diko-laporan-${periodPreset}-${new Date().toISOString().slice(0, 10)}.csv`;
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
          {/* Period Filter Bar */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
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
                <Wallet size={14} color="var(--color-enamel-600)" />
                <span>Estimasi Laba Kotor</span>
              </div>
              {report.estimasiLaba !== null ? (
                <>
                  <div
                    className="bo-stat-value"
                    style={{
                      fontFamily: 'var(--font-mono)',
                      color: report.estimasiLaba >= 0 ? 'var(--color-enamel-900)' : '#B8504B',
                    }}
                  >
                    {formatRupiahFull(report.estimasiLaba)}
                  </div>
                  <div className="bo-stat-change" style={{ color: 'var(--color-enamel-600)', fontWeight: 600 }}>
                    Margin {report.marginPct}% • Modal {formatRupiahFull(report.totalModal)}
                    {report.hasPartialModal && (
                      <span style={{ color: 'var(--color-muted-foreground)', fontWeight: 500, display: 'block', marginTop: 2 }}>
                        ({report.trackedItemQty}/{report.totalItemQty} item sudah ada harga modal)
                      </span>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="bo-stat-value" style={{ fontSize: '1.1rem', color: 'var(--color-muted-foreground)' }}>
                    Belum diatur
                  </div>
                  <div className="bo-stat-change">
                    <Link href="/produk" style={{ fontSize: 12, fontWeight: 600 }}>
                      Isi Harga Modal di Menu &rarr;
                    </Link>
                  </div>
                </>
              )}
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
                {report.voidCount > 0 && (
                  <span style={{ color: 'var(--color-status-gagal)', marginLeft: 6, fontWeight: 700 }}>
                    • {report.voidCount} VOID ({formatRupiahFull(report.voidTotal)})
                  </span>
                )}
              </div>
            </div>

            <div className="bo-stat-card">
              <div className="bo-stat-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Banknote size={14} color="var(--color-enamel-600)" />
                <span>Tunai / QRIS</span>
              </div>
              <div className="bo-stat-value" style={{ fontFamily: 'var(--font-mono)', fontSize: '1.2rem' }}>
                {report.tunaiPct}% / {report.qrisPct}%
              </div>
              <div className="bo-stat-change" style={{ color: 'var(--color-muted-foreground)', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <span>Tunai {formatRupiahFull(report.tunai)}</span>
                <span>• QRIS {formatRupiahFull(report.qris)}</span>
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
                    <Banknote size={14} color="var(--color-enamel-600)" />
                    Tunai (Cash)
                  </span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                    {formatRupiahFull(report.tunai)} ({report.tunaiPct}%)
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--color-enamel-400)' }} />
                    <QrCode size={14} color="var(--color-enamel-600)" />
                    QRIS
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
                <span>Menu Terlaris & Estimasi Margin</span>
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {report.topMenus.map((menu) => {
                  const hasModal = menu.modal > 0;
                  const menuLaba = hasModal ? menu.omzet - menu.modal : 0;
                  const menuMargin = hasModal && menu.omzet > 0 ? Math.round((menuLaba / menu.omzet) * 100) : 0;
                  return (
                    <div key={menu.nama}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12.5, marginBottom: 4, flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 600 }}>{menu.nama}</span>
                        <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--color-muted-foreground)', fontSize: 11.5 }}>
                          {menu.qty} terjual • {formatRupiahFull(menu.omzet)}
                          {hasModal && (
                            <span
                              style={{
                                marginLeft: 6,
                                fontWeight: 700,
                                color: menuLaba >= 0 ? 'var(--color-enamel-600)' : '#B8504B',
                              }}
                            >
                              • Laba {formatRupiahFull(menuLaba)} ({menuMargin}%)
                            </span>
                          )}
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
                  );
                })}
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
                  <th style={{ textAlign: 'right' }}>Kas Laci</th>
                  <th style={{ textAlign: 'right' }}>Ekspektasi</th>
                  <th style={{ textAlign: 'right' }}>Kas Fisik</th>
                  <th style={{ textAlign: 'right' }}>Selisih Audit</th>
                </tr>
              </thead>
              <tbody>
                {filteredShifts.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: 28, color: 'var(--color-muted-foreground)', fontSize: 13 }}>
                      Tidak ada riwayat tutup shift pada periode ini.
                    </td>
                  </tr>
                ) : (
                  filteredShifts.map((shift) => {
                    const kasMasuk = shift.total_kas_masuk || 0;
                    const kasKeluar = shift.total_kas_keluar || 0;
                    const mutasiList = shift.mutasi_kas || [];
                    const hasPetty = kasMasuk > 0 || kasKeluar > 0;
                    return (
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
                        <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>
                          {!hasPetty ? (
                            <span style={{ color: 'var(--color-muted-foreground)' }}>-</span>
                          ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                              {kasMasuk > 0 && (
                                <span style={{ color: 'var(--color-enamel-600)', fontWeight: 600 }}>
                                  +{formatRupiahFull(kasMasuk)}
                                </span>
                              )}
                              {kasKeluar > 0 && (
                                <span style={{ color: '#B8504B', fontWeight: 600 }}>
                                  -{formatRupiahFull(kasKeluar)}
                                </span>
                              )}
                              {mutasiList.length > 0 && (
                                <span
                                  style={{
                                    fontFamily: 'var(--font-sans)',
                                    fontSize: 10.5,
                                    color: 'var(--color-muted-foreground)',
                                    maxWidth: 150,
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  }}
                                  title={mutasiList.map((m) => `${m.tipe === 'masuk' ? '+' : '-'}${formatRupiahFull(m.nominal)} ${m.keterangan}`).join('\n')}
                                >
                                  {mutasiList.map((m) => m.keterangan).join(', ')}
                                </span>
                              )}
                            </div>
                          )}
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

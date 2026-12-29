// Modal Manajemen Shift Kasir Diko — Buka Shift, Petty Cash Laci & Tutup Shift
// Menghitung ekspektasi uang kas fisik (Kas Awal + Tunai + Kas Masuk - Kas Keluar),
// menyediakan Cetak Struk Tutup Shift 58mm (ESC/POS + PDF), dan status WA Owner otomatis via Fonnte
// langsung di dalam pop-up tanpa redirect ke aplikasi WhatsApp.
// Menggunakan icon murni dari lucide-react (Bebas Emoticon) dan 100% sinkron lokal (Rule 2.2).

import { useState, useMemo, useEffect, useCallback } from 'react';
import {
  X,
  CheckCircle2,
  ArrowDownCircle,
  ArrowUpCircle,
  Plus,
  Trash2,
  Printer,
  FileText,
  MessageCircle,
  Copy,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { formatRupiah, type DataStrukShift } from '@kasir-pintar/core';
import { useShiftStore, type ClosedShiftSummary } from '../stores/shiftStore';
import { useAuthStore } from '../stores/authStore';
import { kasirStaffService } from '../services/staffService';
import { printerService } from '../services/printerService';
import { transactionService } from '../services/transactionService';

interface ShiftModalProps {
  onClose: () => void;
}

const QUICK_REASONS_KELUAR = [
  'Beli Es Batu',
  'Beli Galon / Bahan',
  'Plastik / Kemasan',
  'Operasional',
];

const QUICK_REASONS_MASUK = ['Tambah Uang Pecahan', 'Setor Modal Tambahan'];

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function formatDateTimeShort(iso: string): string {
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
}

export function ShiftModal({ onClose }: ShiftModalProps) {
  const currentUser = useAuthStore((state) => state.currentUser);
  const device = useMemo(() => kasirStaffService.getDeviceProfile(), []);

  const isShiftOpen = useShiftStore((state) => state.isShiftOpen);
  const kasAwal = useShiftStore((state) => state.kasAwal);
  const dibukaPada = useShiftStore((state) => state.dibukaPada);
  const totalTunai = useShiftStore((state) => state.totalTunai);
  const totalQris = useShiftStore((state) => state.totalQris);
  const jumlahTransaksi = useShiftStore((state) => state.jumlahTransaksi);
  const mutasiKas = useShiftStore((state) => state.mutasiKas);

  const openShift = useShiftStore((state) => state.openShift);
  const addCashMovement = useShiftStore((state) => state.addCashMovement);
  const removeCashMovement = useShiftStore((state) => state.removeCashMovement);
  const closeShift = useShiftStore((state) => state.closeShift);

  // Form states
  const [modalAwalInput, setModalAwalInput] = useState('150000');
  const [kasFisikInput, setKasFisikInput] = useState('');
  const [shiftSummary, setShiftSummary] = useState<ClosedShiftSummary | null>(null);

  // Petty Cash states
  const [showPettyCash, setShowPettyCash] = useState(false);
  const [mutasiTipe, setMutasiTipe] = useState<'keluar' | 'masuk'>('keluar');
  const [mutasiNominalInput, setMutasiNominalInput] = useState('');
  const [mutasiKeterangan, setMutasiKeterangan] = useState('');
  const [mutasiFeedback, setMutasiFeedback] = useState('');

  // Print / Copy feedback & WA Owner auto-status inside pop-up
  const [actionFeedback, setActionFeedback] = useState<{
    kind: 'ok' | 'warn';
    text: string;
  } | null>(null);
  const [waStatus, setWaStatus] = useState<{
    state: 'idle' | 'sending' | 'sent' | 'simulated' | 'skipped' | 'offline' | 'failed';
    message: string;
  }>({ state: 'idle', message: '' });

  const totalKasMasuk = useMemo(
    () => mutasiKas.filter((m) => m.tipe === 'masuk').reduce((s, m) => s + m.nominal, 0),
    [mutasiKas]
  );
  const totalKasKeluar = useMemo(
    () => mutasiKas.filter((m) => m.tipe === 'keluar').reduce((s, m) => s + m.nominal, 0),
    [mutasiKas]
  );

  const totalEkspektasi = kasAwal + totalTunai + totalKasMasuk - totalKasKeluar;
  const kasFisikNum = Math.max(0, Math.round(Number(kasFisikInput) || 0));
  const selisih = kasFisikNum - totalEkspektasi;

  const handleOpenShift = () => {
    const nominal = Math.max(0, Math.round(Number(modalAwalInput) || 0));
    openShift(nominal);
    onClose();
  };

  const handleAddMutasi = () => {
    const nominal = Math.round(Number(mutasiNominalInput) || 0);
    if (nominal <= 0) return;
    addCashMovement(
      mutasiTipe,
      nominal,
      mutasiKeterangan,
      currentUser?.nama || 'Kasir'
    );
    setMutasiNominalInput('');
    setMutasiKeterangan('');
    setMutasiFeedback(
      `${mutasiTipe === 'masuk' ? 'Kas Masuk' : 'Kas Keluar'} Rp ${formatRupiah(nominal)} tercatat.`
    );
    setTimeout(() => setMutasiFeedback(''), 2500);
  };

  const handleCloseShift = () => {
    const summary = closeShift(kasFisikNum, currentUser?.nama || 'Kasir');
    setShiftSummary(summary);
  };

  const buildShiftReceiptData = (summary: ClosedShiftSummary): DataStrukShift => ({
    nama_merchant: device.namaToko,
    alamat_merchant: device.alamat || `${device.namaPerangkat} (${device.kodePerangkat})`,
    device_kode: device.kodePerangkat,
    nama_kasir: summary.kasirNama,
    dibuka_pada: formatDateTimeShort(summary.dibukaPadaIso),
    ditutup_pada: formatDateTimeShort(summary.ditutupPadaIso),
    kas_awal: summary.kasAwal,
    total_tunai: summary.totalTunai,
    total_qris: summary.totalQris,
    total_kas_masuk: summary.totalKasMasuk,
    total_kas_keluar: summary.totalKasKeluar,
    total_ekspektasi: summary.totalEkspektasi,
    kas_akhir: summary.kasAkhir,
    selisih: summary.selisih,
    jumlah_transaksi: summary.jumlahTransaksi,
    mutasi_kas: summary.mutasiKas,
  });

  const buildWhatsAppShiftText = (summary: ClosedShiftSummary): string => {
    const lines: string[] = [
      `*LAPORAN TUTUP SHIFT — ${device.namaToko}*`,
      `Perangkat: ${device.kodePerangkat} | Kasir: ${summary.kasirNama}`,
      `Waktu: ${formatDateTimeShort(summary.dibukaPadaIso)} - ${formatDateTimeShort(summary.ditutupPadaIso)}`,
      '----------------------------',
      `Total Omzet: *Rp ${formatRupiah(summary.totalTunai + summary.totalQris)}* (${summary.jumlahTransaksi} trx)`,
      `- Tunai: Rp ${formatRupiah(summary.totalTunai)}`,
      `- QRIS: Rp ${formatRupiah(summary.totalQris)}`,
      '----------------------------',
      `Kas Awal Modal: Rp ${formatRupiah(summary.kasAwal)}`,
    ];

    if (summary.totalKasMasuk > 0) {
      lines.push(`Kas Masuk Laci: +Rp ${formatRupiah(summary.totalKasMasuk)}`);
    }
    if (summary.totalKasKeluar > 0) {
      lines.push(`Kas Keluar Laci: -Rp ${formatRupiah(summary.totalKasKeluar)}`);
    }

    if (summary.mutasiKas.length > 0) {
      lines.push('', '*Rincian Mutasi Kas Laci:*');
      for (const m of summary.mutasiKas) {
        const sign = m.tipe === 'masuk' ? '+' : '-';
        lines.push(`${sign}Rp ${formatRupiah(m.nominal)} — ${m.keterangan} (${formatShortTime(m.waktu)})`);
      }
    }

    const selisihLabel =
      summary.selisih === 0
        ? 'Pas (Rp 0)'
        : summary.selisih > 0
        ? `Lebih +Rp ${formatRupiah(summary.selisih)}`
        : `Kurang -Rp ${formatRupiah(Math.abs(summary.selisih))}`;

    lines.push(
      '----------------------------',
      `Ekspektasi Kas: Rp ${formatRupiah(summary.totalEkspektasi)}`,
      `Kas Fisik Dihitung: *Rp ${formatRupiah(summary.kasAkhir)}*`,
      `Selisih Kas: *${selisihLabel}*`,
      '----------------------------',
      '_Dikirim dari Diko POS_'
    );

    return lines.join('\n');
  };

  const handlePrintShift = (overrideMode?: 'browser_pdf') => {
    if (!shiftSummary) return;
    const data = buildShiftReceiptData(shiftSummary);
    const res = printerService.printShiftReport(data, overrideMode);
    if (res.ok) {
      setActionFeedback({
        kind: 'ok',
        text:
          overrideMode === 'browser_pdf'
            ? 'Dialog cetak PDF 58mm dibuka.'
            : `Struk tutup shift terkirim ke ${res.job.printerName} (${res.job.byteLength} bytes).`,
      });
    } else {
      setActionFeedback({
        kind: 'warn',
        text: res.error || 'Printer belum siap. Gunakan PDF 58mm atau Kirim WA Owner.',
      });
    }
  };

  const sendOwnerWaReport = useCallback(
    (summary: ClosedShiftSummary, force = false) => {
      if (transactionService.isOfflineMode()) {
        setWaStatus({
          state: 'offline',
          message:
            'Mode Offline — Rekap tersimpan di Outbox dan akan otomatis dikirim ke WA Owner saat online.',
        });
        return;
      }

      setWaStatus({
        state: 'sending',
        message: 'Mengirim rekap tutup shift ke WA Owner via Fonnte...',
      });

      void transactionService
        .notifyOwnerShiftCloseAsync(
          {
            shiftId: summary.shiftId,
            deviceKode: device.kodePerangkat,
            kasirNama: summary.kasirNama,
            dibukaPada: summary.dibukaPadaIso,
            ditutupPada: summary.ditutupPadaIso,
            kasAwal: summary.kasAwal,
            totalTunai: summary.totalTunai,
            totalQris: summary.totalQris,
            totalKasMasuk: summary.totalKasMasuk,
            totalKasKeluar: summary.totalKasKeluar,
            totalEkspektasi: summary.totalEkspektasi,
            kasAkhir: summary.kasAkhir,
            selisih: summary.selisih,
            jumlahTransaksi: summary.jumlahTransaksi,
            mutasiKas: summary.mutasiKas,
          },
          force
        )
        .then((res) => {
          setWaStatus({ state: res.status, message: res.message });
        });
    },
    [device.kodePerangkat]
  );

  // Tampilkan status pengiriman WA Owner otomatis di dalam pop-up saat tutup shift selesai
  useEffect(() => {
    if (!shiftSummary) {
      setWaStatus({ state: 'idle', message: '' });
      return;
    }
    sendOwnerWaReport(shiftSummary, false);
  }, [shiftSummary, sendOwnerWaReport]);

  const handleSendWaOwner = () => {
    if (!shiftSummary) return;
    sendOwnerWaReport(shiftSummary, true);
  };

  const handleCopyReport = async () => {
    if (!shiftSummary) return;
    try {
      await navigator.clipboard.writeText(buildWhatsAppShiftText(shiftSummary));
      setActionFeedback({ kind: 'ok', text: 'Rekap shift tersalin ke clipboard.' });
    } catch {
      setActionFeedback({ kind: 'warn', text: 'Gagal menyalin otomatis. Izinkan akses clipboard browser.' });
    }
  };

  const activeReasons = mutasiTipe === 'keluar' ? QUICK_REASONS_KELUAR : QUICK_REASONS_MASUK;

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Manajemen Shift Kasir">
      <div className="modal" style={{ maxWidth: 500 }}>
        <div className="modal-header">
          <div>
            <h3 className="modal-title">
              {shiftSummary
                ? 'Ringkasan Tutup Shift'
                : isShiftOpen
                ? 'Tutup Shift Kasir'
                : 'Buka Shift Baru'}
            </h3>
            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-muted-foreground)', marginTop: 2 }}>
              Kasir: {currentUser?.nama || 'Kasir'} • Device: {device.kodePerangkat}
            </p>
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {/* Tampilan Ringkasan Selesai Tutup Shift */}
          {shiftSummary ? (
            <div>
              <div
                style={{
                  textAlign: 'center',
                  padding: 'var(--space-md)',
                  background: 'var(--color-enamel-50)',
                  border: '1px solid var(--color-enamel-100)',
                  borderRadius: 'var(--radius-lg)',
                  marginBottom: 'var(--space-md)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <div
                  style={{
                    color: 'var(--color-enamel-900)',
                    fontWeight: 700,
                    fontSize: 'var(--text-md)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <CheckCircle2 size={18} color="var(--color-enamel-600)" />
                  <span>Shift Berhasil Ditutup</span>
                </div>
                <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-teks-2)' }}>
                  Data shift telah dicatat di Outbox lokal untuk audit pemilik
                </div>
              </div>

              <div className="shift-card">
                <div className="shift-data-row">
                  <span style={{ color: 'var(--color-muted-foreground)' }}>Kas Awal Modal</span>
                  <span style={{ fontWeight: 600, fontFamily: 'var(--font-mono)' }}>
                    {formatRupiah(shiftSummary.kasAwal)}
                  </span>
                </div>
                <div className="shift-data-row">
                  <span style={{ color: 'var(--color-muted-foreground)' }}>Total Penjualan Tunai</span>
                  <span style={{ fontWeight: 600, fontFamily: 'var(--font-mono)' }}>
                    +{formatRupiah(shiftSummary.totalTunai)}
                  </span>
                </div>
                <div className="shift-data-row">
                  <span style={{ color: 'var(--color-muted-foreground)' }}>Total Penjualan QRIS</span>
                  <span style={{ fontWeight: 600, fontFamily: 'var(--font-mono)' }}>
                    {formatRupiah(shiftSummary.totalQris)}
                  </span>
                </div>
                {shiftSummary.totalKasMasuk > 0 && (
                  <div className="shift-data-row">
                    <span style={{ color: 'var(--color-muted-foreground)' }}>Kas Masuk Laci</span>
                    <span style={{ fontWeight: 600, fontFamily: 'var(--font-mono)', color: 'var(--color-enamel-600)' }}>
                      +{formatRupiah(shiftSummary.totalKasMasuk)}
                    </span>
                  </div>
                )}
                {shiftSummary.totalKasKeluar > 0 && (
                  <div className="shift-data-row">
                    <span style={{ color: 'var(--color-muted-foreground)' }}>Kas Keluar Laci</span>
                    <span style={{ fontWeight: 600, fontFamily: 'var(--font-mono)', color: '#B8504B' }}>
                      -{formatRupiah(shiftSummary.totalKasKeluar)}
                    </span>
                  </div>
                )}
                {shiftSummary.mutasiKas.length > 0 && (
                  <div
                    style={{
                      borderTop: '1px dashed var(--color-border)',
                      paddingTop: 6,
                      marginTop: 4,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    {shiftSummary.mutasiKas.map((m) => (
                      <div
                        key={m.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: '11.5px',
                          color: 'var(--color-teks-2)',
                        }}
                      >
                        <span>
                          {m.tipe === 'masuk' ? 'Masuk' : 'Keluar'}: {m.keterangan}
                        </span>
                        <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                          {m.tipe === 'masuk' ? '+' : '-'}
                          {formatRupiah(m.nominal)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="shift-data-row">
                  <span style={{ color: 'var(--color-muted-foreground)' }}>Total Transaksi</span>
                  <span style={{ fontWeight: 600 }}>{shiftSummary.jumlahTransaksi} transaksi</span>
                </div>
                <div className="shift-data-row" style={{ borderTop: '1px solid var(--color-border)', paddingTop: 8 }}>
                  <span style={{ fontWeight: 700 }}>Ekspektasi Kas Fisik</span>
                  <span style={{ fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                    {formatRupiah(shiftSummary.totalEkspektasi)}
                  </span>
                </div>
                <div className="shift-data-row">
                  <span style={{ fontWeight: 700 }}>Uang Fisik Dihitung</span>
                  <span style={{ fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                    {formatRupiah(shiftSummary.kasAkhir)}
                  </span>
                </div>
                <div className="shift-data-row">
                  <span style={{ fontWeight: 700 }}>Selisih Kas</span>
                  <span
                    className={`shift-diff-badge ${
                      shiftSummary.selisih === 0
                        ? 'shift-diff-badge--zero'
                        : shiftSummary.selisih < 0
                        ? 'shift-diff-badge--neg'
                        : 'shift-diff-badge--pos'
                    }`}
                  >
                    {shiftSummary.selisih === 0
                      ? 'Pas (Rp 0)'
                      : shiftSummary.selisih > 0
                      ? `Lebih ${formatRupiah(shiftSummary.selisih)}`
                      : `Kurang ${formatRupiah(Math.abs(shiftSummary.selisih))}`}
                  </span>
                </div>
              </div>

              {waStatus.state !== 'idle' && (
                <div
                  style={{
                    marginTop: 10,
                    padding: '9px 12px',
                    borderRadius: 'var(--radius-md)',
                    fontSize: 'var(--text-xs)',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    background:
                      waStatus.state === 'sent'
                        ? 'var(--color-enamel-50)'
                        : waStatus.state === 'failed'
                        ? 'rgba(184, 80, 75, 0.1)'
                        : waStatus.state === 'sending'
                        ? 'var(--color-latar)'
                        : 'rgba(160, 106, 27, 0.1)',
                    color:
                      waStatus.state === 'sent'
                        ? 'var(--color-enamel-900)'
                        : waStatus.state === 'failed'
                        ? '#B8504B'
                        : waStatus.state === 'sending'
                        ? 'var(--color-enamel-900)'
                        : '#A06A1B',
                    border: `1px solid ${
                      waStatus.state === 'sent'
                        ? 'var(--color-enamel-400)'
                        : waStatus.state === 'failed'
                        ? 'rgba(184, 80, 75, 0.35)'
                        : waStatus.state === 'sending'
                        ? 'var(--color-garis)'
                        : 'rgba(160, 106, 27, 0.35)'
                    }`,
                  }}
                >
                  {waStatus.state === 'sending' ? (
                    <Loader2 size={14} style={{ flexShrink: 0 }} />
                  ) : waStatus.state === 'sent' ? (
                    <CheckCircle2 size={14} color="var(--color-enamel-600)" style={{ flexShrink: 0 }} />
                  ) : (
                    <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                  )}
                  <span>{waStatus.message}</span>
                </div>
              )}

              {actionFeedback && (
                <div
                  style={{
                    marginTop: 10,
                    padding: '8px 12px',
                    borderRadius: 'var(--radius-md)',
                    fontSize: 'var(--text-xs)',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    background:
                      actionFeedback.kind === 'ok'
                        ? 'var(--color-enamel-50)'
                        : 'rgba(160, 106, 27, 0.1)',
                    color:
                      actionFeedback.kind === 'ok'
                        ? 'var(--color-enamel-900)'
                        : '#A06A1B',
                    border: `1px solid ${
                      actionFeedback.kind === 'ok'
                        ? 'var(--color-enamel-100)'
                        : 'rgba(160, 106, 27, 0.35)'
                    }`,
                  }}
                >
                  {actionFeedback.kind === 'ok' ? (
                    <CheckCircle2 size={14} />
                  ) : (
                    <AlertTriangle size={14} />
                  )}
                  <span>{actionFeedback.text}</span>
                </div>
              )}

              {/* Aksi Cetak Z-Report 58mm & Kirim Rekap WA Owner */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 8,
                  marginTop: 12,
                }}
              >
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ minHeight: 42, fontSize: '12px', fontWeight: 700, gap: 6 }}
                  onClick={() => handlePrintShift()}
                >
                  <Printer size={15} />
                  <span>Cetak Struk 58mm</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ minHeight: 42, fontSize: '12px', fontWeight: 700, gap: 6 }}
                  onClick={() => handlePrintShift('browser_pdf')}
                >
                  <FileText size={15} />
                  <span>PDF 58mm</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={waStatus.state === 'sending'}
                  style={{
                    minHeight: 42,
                    fontSize: '12px',
                    fontWeight: 700,
                    gap: 6,
                    borderColor: 'var(--color-enamel-400)',
                    color: 'var(--color-enamel-900)',
                  }}
                  onClick={handleSendWaOwner}
                >
                  <MessageCircle size={15} color="var(--color-enamel-600)" />
                  <span>
                    {waStatus.state === 'sending'
                      ? 'Mengirim WA...'
                      : waStatus.state === 'sent' || waStatus.state === 'failed'
                      ? 'Kirim Ulang WA Owner'
                      : 'Kirim WA Owner'}
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ minHeight: 42, fontSize: '12px', fontWeight: 700, gap: 6 }}
                  onClick={() => void handleCopyReport()}
                >
                  <Copy size={15} />
                  <span>Salin Rekap</span>
                </button>
              </div>
            </div>
          ) : isShiftOpen ? (
            /* Formulir Tutup Shift Aktif + Petty Cash */
            <div>
              <div className="shift-card">
                <div className="shift-data-row">
                  <span style={{ color: 'var(--color-muted-foreground)' }}>Dibuka Sejak</span>
                  <span style={{ fontWeight: 600 }}>{dibukaPada || 'Hari ini'}</span>
                </div>
                <div className="shift-data-row">
                  <span style={{ color: 'var(--color-muted-foreground)' }}>Modal Kas Awal</span>
                  <span style={{ fontWeight: 600, fontFamily: 'var(--font-mono)' }}>
                    {formatRupiah(kasAwal)}
                  </span>
                </div>
                <div className="shift-data-row">
                  <span style={{ color: 'var(--color-muted-foreground)' }}>
                    Penjualan Tunai ({jumlahTransaksi} Trx)
                  </span>
                  <span style={{ fontWeight: 600, fontFamily: 'var(--font-mono)', color: 'var(--color-enamel-600)' }}>
                    +{formatRupiah(totalTunai)}
                  </span>
                </div>
                <div className="shift-data-row">
                  <span style={{ color: 'var(--color-muted-foreground)' }}>Penjualan QRIS</span>
                  <span style={{ fontWeight: 600, fontFamily: 'var(--font-mono)' }}>
                    {formatRupiah(totalQris)}
                  </span>
                </div>
                {totalKasMasuk > 0 && (
                  <div className="shift-data-row">
                    <span style={{ color: 'var(--color-muted-foreground)' }}>Kas Masuk Laci</span>
                    <span style={{ fontWeight: 600, fontFamily: 'var(--font-mono)', color: 'var(--color-enamel-600)' }}>
                      +{formatRupiah(totalKasMasuk)}
                    </span>
                  </div>
                )}
                {totalKasKeluar > 0 && (
                  <div className="shift-data-row">
                    <span style={{ color: 'var(--color-muted-foreground)' }}>Kas Keluar Laci</span>
                    <span style={{ fontWeight: 600, fontFamily: 'var(--font-mono)', color: '#B8504B' }}>
                      -{formatRupiah(totalKasKeluar)}
                    </span>
                  </div>
                )}
                <div className="shift-data-row" style={{ borderTop: '1px solid var(--color-border)', paddingTop: 8 }}>
                  <span style={{ fontWeight: 700 }}>Ekspektasi Uang di Laci</span>
                  <span
                    style={{
                      fontWeight: 800,
                      fontSize: 'var(--text-lg)',
                      fontFamily: 'var(--font-mono)',
                      color: 'var(--color-enamel-900)',
                    }}
                  >
                    {formatRupiah(totalEkspektasi)}
                  </span>
                </div>
              </div>

              {/* Collapsible Petty Cash: Kas Keluar / Masuk Laci */}
              <div
                style={{
                  border: '1px solid var(--color-garis)',
                  borderRadius: 'var(--radius-md)',
                  background: '#FFFFFF',
                  marginBottom: 'var(--space-md)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowPettyCash((v) => !v)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 12px',
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    color: 'var(--color-enamel-900)',
                    fontSize: '12.5px',
                    fontWeight: 700,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <ArrowUpCircle size={15} color="#B8504B" />
                    <span>Kas Keluar / Masuk Laci (Petty Cash)</span>
                    {mutasiKas.length > 0 && (
                      <span
                        style={{
                          fontSize: '10.5px',
                          fontWeight: 700,
                          padding: '2px 7px',
                          borderRadius: 999,
                          background: 'var(--color-enamel-100)',
                          color: 'var(--color-enamel-900)',
                        }}
                      >
                        {mutasiKas.length} catatan
                      </span>
                    )}
                  </span>
                  {showPettyCash ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>

                {showPettyCash && (
                  <div
                    style={{
                      padding: '10px 12px 12px 12px',
                      borderTop: '1px solid var(--color-garis)',
                    }}
                  >
                    {/* Toggle Keluar / Masuk */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
                      <button
                        type="button"
                        onClick={() => setMutasiTipe('keluar')}
                        style={{
                          minHeight: 38,
                          borderRadius: 'var(--radius-sm)',
                          border: `1.5px solid ${mutasiTipe === 'keluar' ? '#B8504B' : 'var(--color-garis)'}`,
                          background: mutasiTipe === 'keluar' ? 'rgba(184, 80, 75, 0.08)' : '#FFFFFF',
                          color: mutasiTipe === 'keluar' ? '#B8504B' : 'var(--color-teks-2)',
                          fontSize: '12px',
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 5,
                          cursor: 'pointer',
                        }}
                      >
                        <ArrowUpCircle size={14} />
                        <span>Kas Keluar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setMutasiTipe('masuk')}
                        style={{
                          minHeight: 38,
                          borderRadius: 'var(--radius-sm)',
                          border: `1.5px solid ${
                            mutasiTipe === 'masuk' ? 'var(--color-enamel-600)' : 'var(--color-garis)'
                          }`,
                          background: mutasiTipe === 'masuk' ? 'var(--color-enamel-50)' : '#FFFFFF',
                          color: mutasiTipe === 'masuk' ? 'var(--color-enamel-900)' : 'var(--color-teks-2)',
                          fontSize: '12px',
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 5,
                          cursor: 'pointer',
                        }}
                      >
                        <ArrowDownCircle size={14} />
                        <span>Kas Masuk</span>
                      </button>
                    </div>

                    {/* Quick reason chips */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 8 }}>
                      {activeReasons.map((reason) => (
                        <button
                          key={reason}
                          type="button"
                          onClick={() => setMutasiKeterangan(reason)}
                          style={{
                            fontSize: '11px',
                            padding: '4px 8px',
                            borderRadius: 999,
                            border: '1px solid var(--color-garis)',
                            background:
                              mutasiKeterangan === reason ? 'var(--color-enamel-100)' : 'var(--color-latar)',
                            color: 'var(--color-enamel-900)',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          {reason}
                        </button>
                      ))}
                    </div>

                    {/* Input Nominal & Keterangan */}
                    <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: 6, marginBottom: 8 }}>
                      <input
                        type="number"
                        className="form-input"
                        min="1"
                        step="1"
                        placeholder="Nominal (Rp)"
                        value={mutasiNominalInput}
                        onChange={(e) => setMutasiNominalInput(e.target.value)}
                        style={{ height: 40, fontFamily: 'var(--font-mono)', fontWeight: 700 }}
                      />
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Keterangan (mis. Beli es batu)"
                        value={mutasiKeterangan}
                        onChange={(e) => setMutasiKeterangan(e.target.value)}
                        style={{ height: 40 }}
                      />
                    </div>

                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{
                        width: '100%',
                        minHeight: 38,
                        fontSize: '12px',
                        fontWeight: 700,
                        gap: 5,
                        background: 'var(--color-enamel-900)',
                        color: '#FFFFFF',
                        borderColor: 'var(--color-enamel-900)',
                      }}
                      disabled={!mutasiNominalInput || Math.round(Number(mutasiNominalInput) || 0) <= 0}
                      onClick={handleAddMutasi}
                    >
                      <Plus size={14} />
                      <span>Catat {mutasiTipe === 'masuk' ? 'Kas Masuk' : 'Kas Keluar'}</span>
                    </button>

                    {mutasiFeedback && (
                      <div
                        style={{
                          marginTop: 6,
                          fontSize: '11.5px',
                          fontWeight: 600,
                          color: 'var(--color-enamel-600)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <CheckCircle2 size={13} />
                        <span>{mutasiFeedback}</span>
                      </div>
                    )}

                    {/* Daftar Mutasi Kas Tercatat */}
                    {mutasiKas.length > 0 && (
                      <div
                        style={{
                          marginTop: 10,
                          borderTop: '1px solid var(--color-garis)',
                          paddingTop: 8,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        {mutasiKas.map((m) => (
                          <div
                            key={m.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                              padding: '6px 8px',
                              borderRadius: 'var(--radius-sm)',
                              background: 'var(--color-latar)',
                              fontSize: '11.5px',
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 700, color: 'var(--color-enamel-900)' }}>
                                {m.keterangan}
                              </div>
                              <div style={{ fontSize: '10.5px', color: 'var(--color-teks-2)' }}>
                                {m.tipe === 'masuk' ? 'Kas Masuk' : 'Kas Keluar'} • {formatShortTime(m.waktu)}
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                              <span
                                style={{
                                  fontFamily: 'var(--font-mono)',
                                  fontWeight: 700,
                                  color: m.tipe === 'masuk' ? 'var(--color-enamel-600)' : '#B8504B',
                                }}
                              >
                                {m.tipe === 'masuk' ? '+' : '-'}
                                {formatRupiah(m.nominal)}
                              </span>
                              <button
                                type="button"
                                onClick={() => removeCashMovement(m.id)}
                                aria-label="Hapus catatan kas"
                                style={{
                                  border: 'none',
                                  background: 'transparent',
                                  color: 'var(--color-teks-2)',
                                  cursor: 'pointer',
                                  padding: 4,
                                  display: 'inline-flex',
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="form-group" style={{ marginBottom: 'var(--space-md)' }}>
                <label className="form-label" style={{ fontWeight: 600, fontSize: 'var(--text-xs)' }}>
                  Hitung Uang Fisik di Laci Kasir (Rp):
                </label>
                <div style={{ display: 'flex', gap: 'var(--space-sm)' }}>
                  <input
                    type="number"
                    className="form-input"
                    min="0"
                    step="1"
                    style={{
                      height: 44,
                      fontSize: 'var(--text-lg)',
                      fontFamily: 'var(--font-mono)',
                      fontWeight: 700,
                      flex: 1,
                    }}
                    placeholder="Contoh: 350000"
                    value={kasFisikInput}
                    onChange={(e) => setKasFisikInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ minHeight: 44, fontSize: 'var(--text-xs)', padding: '0 12px' }}
                    onClick={() => setKasFisikInput(Math.max(0, totalEkspektasi).toString())}
                  >
                    Uang Sesuai
                  </button>
                </div>
              </div>

              {kasFisikInput.trim() !== '' && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    background: 'var(--color-card)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-md)',
                  }}
                >
                  <span style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>Perhitungan Selisih:</span>
                  <span
                    className={`shift-diff-badge ${
                      selisih === 0
                        ? 'shift-diff-badge--zero'
                        : selisih < 0
                        ? 'shift-diff-badge--neg'
                        : 'shift-diff-badge--pos'
                    }`}
                  >
                    {selisih === 0
                      ? 'Pas (Tidak ada selisih)'
                      : selisih > 0
                      ? `Lebih +${formatRupiah(selisih)}`
                      : `Kurang -${formatRupiah(Math.abs(selisih))}`}
                  </span>
                </div>
              )}
            </div>
          ) : (
            /* Formulir Buka Shift Baru */
            <div>
              <div style={{ marginBottom: 'var(--space-lg)' }}>
                <p
                  style={{
                    fontSize: 'var(--text-xs)',
                    color: 'var(--color-muted-foreground)',
                    marginBottom: 'var(--space-md)',
                  }}
                >
                  Masukkan modal kas kecil awal yang tersedia di laci uang sebelum mulai melayani pelanggan hari ini.
                </p>
                <div className="form-group">
                  <label className="form-label" style={{ fontWeight: 600, fontSize: 'var(--text-xs)' }}>
                    Modal Kas Awal (Rp):
                  </label>
                  <input
                    type="number"
                    className="form-input"
                    min="0"
                    step="1"
                    style={{
                      height: 44,
                      fontSize: 'var(--text-lg)',
                      fontFamily: 'var(--font-mono)',
                      fontWeight: 700,
                    }}
                    value={modalAwalInput}
                    onChange={(e) => setModalAwalInput(e.target.value)}
                  />
                </div>
              </div>

              {/* Quick denominations for modal awal */}
              <div style={{ display: 'flex', gap: 'var(--space-sm)' }}>
                {[100000, 150000, 200000, 300000].map((nominal) => (
                  <button
                    key={nominal}
                    type="button"
                    className="btn btn-secondary"
                    style={{ flex: 1, padding: 'var(--space-sm)', fontSize: 'var(--text-xs)' }}
                    onClick={() => setModalAwalInput(nominal.toString())}
                  >
                    {formatRupiah(nominal)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer" style={{ padding: '12px 20px' }}>
          {shiftSummary ? (
            <button
              type="button"
              className="btn btn-primary"
              style={{ background: 'var(--color-enamel-600)', width: '100%', minHeight: 44 }}
              onClick={onClose}
            >
              Selesai
            </button>
          ) : isShiftOpen ? (
            <>
              <button type="button" className="btn btn-secondary" style={{ minHeight: 44 }} onClick={onClose}>
                Kembali ke Kasir
              </button>
              <button
                type="button"
                className="btn btn-danger"
                style={{ minHeight: 44, padding: '0 var(--space-lg)' }}
                onClick={handleCloseShift}
                disabled={kasFisikInput.trim() === ''}
              >
                Konfirmasi Tutup Shift
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-secondary" style={{ minHeight: 44 }} onClick={onClose}>
                Batal
              </button>
              <button
                type="button"
                className="btn btn-pay-confirm"
                style={{ minHeight: 46, padding: '0 var(--space-xl)', fontSize: 'var(--text-sm)', fontWeight: 800 }}
                onClick={handleOpenShift}
              >
                <CheckCircle2 size={16} strokeWidth={2.5} />
                <span>Mulai Shift</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

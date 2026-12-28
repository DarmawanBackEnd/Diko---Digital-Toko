// Halaman Pengaturan & Simulator Printer Thermal 58mm (ESC/POS + Browser/PDF 58mm)
// Memungkinkan pengujian koneksi Bluetooth virtual, simulasi error (Rule 2.8),
// cetak PDF 58mm, inspeksi output 32 kolom asli & hex dump dari @kasir-pintar/core.

import { useState, useEffect } from 'react';
import {
  Printer,
  Bluetooth,
  BluetoothConnected,
  BluetoothOff,
  FileText,
  Download,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Trash2,
  Terminal,
  Play,
  Archive,
} from 'lucide-react';
import { AdminNavbar } from '../components/AdminNavbar';
import {
  printerService,
  base64ToBytes,
  downloadEscPosBin,
  type PrinterConfig,
  type PrintJobLog,
  type SimulatedPrinterState,
  type VirtualPrinterDevice,
} from '../services/printerService';

function getJobTypeLabel(tipe: PrintJobLog['tipe']): string {
  switch (tipe) {
    case 'customer':
      return 'Struk Kasir';
    case 'kitchen':
      return 'Tiket Dapur';
    case 'both':
      return '2 Struk';
    case 'test':
      return 'Tes Cetak';
    case 'drawer':
      return 'Buka Laci';
    case 'shift':
      return 'Tutup Shift';
  }
}

export function PrinterPage() {
  const [config, setConfig] = useState<PrinterConfig>(() => printerService.getConfig());
  const [jobs, setJobs] = useState<PrintJobLog[]>(() => printerService.getJobs());
  const [selectedJobId, setSelectedJobId] = useState<string | null>(() => {
    const initial = printerService.getJobs();
    return initial[0]?.id ?? null;
  });
  const [inspectorTab, setInspectorTab] = useState<'preview' | 'hex'>('preview');
  const [discovered, setDiscovered] = useState<VirtualPrinterDevice[]>(() =>
    printerService.scanVirtualDevices()
  );
  const [isScanning, setIsScanning] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 4000);
    return () => clearTimeout(timer);
  }, [feedback]);

  const activeJob = jobs.find((j) => j.id === selectedJobId) ?? jobs[0] ?? null;

  const updateConfig = (next: PrinterConfig) => {
    const saved = printerService.saveConfig(next);
    setConfig(saved);
  };

  const handleScanDevices = () => {
    setIsScanning(true);
    setTimeout(() => {
      setDiscovered(printerService.scanVirtualDevices());
      setIsScanning(false);
      setFeedback({
        kind: 'success',
        text: 'Ditemukan 3 printer thermal Bluetooth 58mm virtual di sekitar perangkat.',
      });
    }, 400);
  };

  const handleConnect = (device: VirtualPrinterDevice) => {
    const saved = printerService.connectVirtualDevice(device.id);
    setConfig(saved);
    setFeedback({
      kind: 'success',
      text: `Terhubung ke ${device.name} (${device.address}).`,
    });
  };

  const handleDisconnect = () => {
    const saved = printerService.disconnectVirtualDevice();
    setConfig(saved);
    setFeedback({
      kind: 'success',
      text: 'Koneksi printer Bluetooth virtual diputuskan.',
    });
  };

  const handleSimulatedState = (state: SimulatedPrinterState) => {
    updateConfig({ ...config, simulatedState: state });
  };

  const handleRunTestPrint = (overrideMode?: 'virtual_bt' | 'browser_pdf') => {
    const res = printerService.testPrint(overrideMode);
    const updatedJobs = printerService.getJobs();
    setJobs(updatedJobs);
    setSelectedJobId(res.job.id);
    if (res.ok) {
      setFeedback({
        kind: 'success',
        text: `Tes cetak dikirim ke ${res.job.printerName} (${res.job.byteLength} bytes ESC/POS 58mm).`,
      });
    } else {
      setFeedback({
        kind: 'error',
        text: res.error || 'Gagal menjalankan tes cetak.',
      });
    }
  };

  const handleTestDrawer = () => {
    const res = printerService.testOpenDrawer();
    const updatedJobs = printerService.getJobs();
    setJobs(updatedJobs);
    setSelectedJobId(res.job.id);
    if (res.ok) {
      setFeedback({
        kind: 'success',
        text: `Sinyal buka laci kas terkirim (${res.job.byteLength} bytes ESC p).`,
      });
    } else {
      setFeedback({
        kind: 'error',
        text: res.error || 'Gagal mengirim sinyal buka laci kas.',
      });
    }
  };

  const handleDownloadBin = (job: PrintJobLog) => {
    const bytes = base64ToBytes(job.rawBase64);
    downloadEscPosBin(bytes, `diko-${job.nomorStruk}-${job.tipe}.bin`);
    setFeedback({
      kind: 'success',
      text: `File raw ESC/POS (${job.byteLength} bytes) berhasil diunduh.`,
    });
  };

  const handleClearJobs = () => {
    printerService.clearJobs();
    setJobs([]);
    setSelectedJobId(null);
    setFeedback({ kind: 'success', text: 'Riwayat antrean cetak telah dibersihkan.' });
  };

  const statusSummary = (() => {
    if (config.mode === 'browser_pdf') {
      return {
        title: 'Mode Cetak Browser / PDF 58mm',
        desc: 'Setiap cetak akan membuka dialog print 58mm (bisa Simpan sebagai PDF atau cetak ke printer USB).',
        tone: 'ok' as const,
      };
    }
    if (!config.connectedDevice || config.simulatedState === 'disconnected') {
      return {
        title: config.connectedDevice ? `${config.connectedDevice.name} • Terputus` : 'Tidak Ada Printer Terhubung',
        desc: 'Simulasi kondisi error aktif — transaksi kasir tetap tersimpan lokal sesuai Aturan 2.8.',
        tone: 'error' as const,
      };
    }
    if (config.simulatedState === 'paper_out') {
      return {
        title: `${config.connectedDevice.name} • Kertas Habis`,
        desc: 'Simulasi kertas thermal habis — kasir akan melihat peringatan dan fallback PDF/WhatsApp.',
        tone: 'warning' as const,
      };
    }
    return {
      title: `${config.connectedDevice.name} • Siap Cetak`,
      desc: `MAC ${config.connectedDevice.address} • Thermal 58mm (32 karakter/baris)`,
      tone: 'ok' as const,
    };
  })();

  const statusStyle =
    statusSummary.tone === 'ok'
      ? {
          bg: 'var(--color-kertas)',
          border: 'var(--color-garis)',
          iconBg: 'var(--color-enamel-100)',
          iconColor: 'var(--color-enamel-900)',
        }
      : statusSummary.tone === 'warning'
      ? {
          bg: 'rgba(160, 106, 27, 0.08)',
          border: 'rgba(160, 106, 27, 0.35)',
          iconBg: 'rgba(160, 106, 27, 0.16)',
          iconColor: 'var(--color-status-menunggu)',
        }
      : {
          bg: 'rgba(184, 80, 75, 0.08)',
          border: 'rgba(184, 80, 75, 0.35)',
          iconBg: 'rgba(184, 80, 75, 0.16)',
          iconColor: 'var(--color-status-gagal)',
        };

  return (
    <div className="bo-page-container">
      <AdminNavbar title="Pengaturan & Simulator Printer 58mm" />

      <main
        style={{
          flex: 1,
          padding: '24px 32px',
          maxWidth: 1240,
          width: '100%',
          margin: '0 auto',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 20,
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
              Simulator Printer Thermal 58mm
            </h1>
            <p style={{ fontSize: '0.875rem', color: 'var(--color-teks-2)', marginTop: 4 }}>
              Uji pairing Bluetooth SPP, cetak PDF 58mm, toleransi error (Rule 2.8), dan byte ESC/POS asli tanpa perangkat fisik.
            </p>
          </div>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            role="status"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '12px 16px',
              borderRadius: 10,
              marginBottom: 18,
              border: `1px solid ${
                feedback.kind === 'success' ? 'var(--color-garis)' : 'var(--color-status-gagal)'
              }`,
              background:
                feedback.kind === 'success' ? 'var(--color-enamel-100)' : 'rgba(184, 80, 75, 0.1)',
              color:
                feedback.kind === 'success'
                  ? 'var(--color-enamel-900)'
                  : 'var(--color-status-gagal)',
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            {feedback.kind === 'success' ? (
              <CheckCircle2 size={17} />
            ) : (
              <AlertTriangle size={17} />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Active Status Banner */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '16px 18px',
            borderRadius: 14,
            background: statusStyle.bg,
            border: `1px solid ${statusStyle.border}`,
            marginBottom: 20,
            flexWrap: 'wrap',
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: statusStyle.iconBg,
              color: statusStyle.iconColor,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {config.mode === 'browser_pdf' ? (
              <FileText size={22} />
            ) : statusSummary.tone === 'error' ? (
              <BluetoothOff size={22} />
            ) : (
              <BluetoothConnected size={22} />
            )}
          </div>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--color-enamel-900)' }}>
              {statusSummary.title}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--color-teks-2)', marginTop: 2 }}>
              {statusSummary.desc}
            </div>
          </div>
          <button
            type="button"
            className="bo-btn bo-btn-primary"
            onClick={() => handleRunTestPrint()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              minHeight: 44,
              padding: '0 16px',
            }}
          >
            <Play size={15} />
            <span>Tes Cetak 58mm</span>
          </button>
        </div>

        {/* 2-Column Main Layout */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
            gap: 20,
            alignItems: 'start',
          }}
        >
          {/* Left Column: Mode, Bluetooth Pairing & Fault Simulation */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* Mode Selector */}
            <section className="bo-stat-card" style={{ padding: 20 }}>
              <h2
                style={{
                  fontSize: 14.5,
                  fontWeight: 700,
                  color: 'var(--color-enamel-900)',
                  marginBottom: 12,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <Printer size={17} />
                <span>Mode Output Cetak</span>
              </h2>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => updateConfig({ ...config, mode: 'virtual_bt' })}
                  style={{
                    textAlign: 'left',
                    padding: '12px 14px',
                    borderRadius: 10,
                    minHeight: 68,
                    cursor: 'pointer',
                    border: `1.5px solid ${
                      config.mode === 'virtual_bt'
                        ? 'var(--color-enamel-600)'
                        : 'var(--color-garis)'
                    }`,
                    background:
                      config.mode === 'virtual_bt'
                        ? 'var(--color-enamel-100)'
                        : 'var(--color-latar)',
                    transition: 'all 0.15s ease-out',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      fontWeight: 700,
                      fontSize: 13,
                      color: 'var(--color-enamel-900)',
                    }}
                  >
                    <Bluetooth size={15} />
                    <span>Simulator BT 58mm</span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--color-teks-2)', marginTop: 4 }}>
                    Pairing virtual, ESC/POS & simulasi error
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => updateConfig({ ...config, mode: 'browser_pdf' })}
                  style={{
                    textAlign: 'left',
                    padding: '12px 14px',
                    borderRadius: 10,
                    minHeight: 68,
                    cursor: 'pointer',
                    border: `1.5px solid ${
                      config.mode === 'browser_pdf'
                        ? 'var(--color-enamel-600)'
                        : 'var(--color-garis)'
                    }`,
                    background:
                      config.mode === 'browser_pdf'
                        ? 'var(--color-enamel-100)'
                        : 'var(--color-latar)',
                    transition: 'all 0.15s ease-out',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      fontWeight: 700,
                      fontSize: 13,
                      color: 'var(--color-enamel-900)',
                    }}
                  >
                    <FileText size={15} />
                    <span>Cetak PDF 58mm</span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--color-teks-2)', marginTop: 4 }}>
                    Dialog print browser / simpan PDF 58mm
                  </div>
                </button>
              </div>
            </section>

            {/* Virtual Bluetooth Scanner & Pairing */}
            <section
              className="bo-stat-card"
              style={{
                padding: 20,
                opacity: config.mode === 'virtual_bt' ? 1 : 0.65,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  marginBottom: 14,
                  flexWrap: 'wrap',
                }}
              >
                <h2
                  style={{
                    fontSize: 14.5,
                    fontWeight: 700,
                    color: 'var(--color-enamel-900)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <Bluetooth size={17} />
                  <span>Perangkat Bluetooth Virtual</span>
                </h2>
                <button
                  type="button"
                  className="bo-btn bo-btn-secondary"
                  onClick={handleScanDevices}
                  disabled={isScanning}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    minHeight: 38,
                    background: 'var(--color-kertas)',
                    border: '1px solid var(--color-garis)',
                  }}
                >
                  <RefreshCw size={14} className={isScanning ? 'spin' : ''} />
                  <span>{isScanning ? 'Memindai...' : 'Pindai Ulang'}</span>
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {discovered.map((device) => {
                  const isConnected = config.connectedDevice?.id === device.id;
                  return (
                    <div
                      key={device.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '12px 14px',
                        borderRadius: 10,
                        border: `1px solid ${
                          isConnected ? 'var(--color-enamel-600)' : 'var(--color-garis)'
                        }`,
                        background: isConnected
                          ? 'var(--color-enamel-100)'
                          : 'var(--color-latar)',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ minWidth: 160 }}>
                        <div
                          style={{
                            fontSize: 13.5,
                            fontWeight: 700,
                            color: 'var(--color-enamel-900)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          {isConnected ? (
                            <BluetoothConnected size={15} color="var(--color-enamel-600)" />
                          ) : (
                            <Bluetooth size={15} color="var(--color-teks-2)" />
                          )}
                          <span>{device.name}</span>
                        </div>
                        <div
                          style={{
                            fontSize: 11.5,
                            color: 'var(--color-teks-2)',
                            fontFamily: 'var(--font-mono)',
                            marginTop: 2,
                          }}
                        >
                          {device.address} • {device.model}
                        </div>
                      </div>

                      {isConnected ? (
                        <button
                          type="button"
                          onClick={handleDisconnect}
                          style={{
                            minHeight: 38,
                            padding: '0 12px',
                            borderRadius: 8,
                            border: '1px solid var(--color-status-gagal)',
                            background: 'var(--color-kertas)',
                            color: 'var(--color-status-gagal)',
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Putuskan
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleConnect(device)}
                          style={{
                            minHeight: 38,
                            padding: '0 12px',
                            borderRadius: 8,
                            border: 'none',
                            background: 'var(--color-enamel-600)',
                            color: '#FFFFFF',
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Hubungkan
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  marginTop: 14,
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'var(--color-latar)',
                  border: '1px solid var(--color-garis)',
                  fontSize: 12.5,
                  color: 'var(--color-enamel-900)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={config.autoOpenDrawer}
                  onChange={(e) =>
                    updateConfig({ ...config, autoOpenDrawer: e.target.checked })
                  }
                  style={{ width: 17, height: 17, accentColor: 'var(--color-enamel-600)' }}
                />
                <span>Otomatis kirim sinyal buka laci kas (ESC p) saat cetak struk pelanggan</span>
              </label>
            </section>

            {/* Fault Injection Simulator (Rule 2.8) */}
            <section className="bo-stat-card" style={{ padding: 20 }}>
              <h2
                style={{
                  fontSize: 14.5,
                  fontWeight: 700,
                  color: 'var(--color-enamel-900)',
                  marginBottom: 6,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <AlertTriangle size={17} color="var(--color-status-menunggu)" />
                <span>Simulasi Kondisi Printer (Uji Rule 2.8)</span>
              </h2>
              <p
                style={{
                  fontSize: 12.5,
                  color: 'var(--color-teks-2)',
                  marginBottom: 14,
                  lineHeight: 1.5,
                }}
              >
                Ubah kondisi ke <strong>Kertas Habis</strong> atau <strong>Terputus</strong> lalu lakukan transaksi di Kasir untuk membuktikan transaksi tetap tersimpan aman meskipun printer bermasalah.
              </p>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: 8,
                }}
              >
                {(
                  [
                    { id: 'ready', label: 'Normal (Siap)', tone: 'ok' },
                    { id: 'paper_out', label: 'Kertas Habis', tone: 'warning' },
                    { id: 'disconnected', label: 'Terputus / Mati', tone: 'error' },
                  ] as const
                ).map((opt) => {
                  const active = config.simulatedState === opt.id;
                  const borderColor = active
                    ? opt.tone === 'ok'
                      ? 'var(--color-enamel-600)'
                      : opt.tone === 'warning'
                      ? 'var(--color-status-menunggu)'
                      : 'var(--color-status-gagal)'
                    : 'var(--color-garis)';
                  const bgColor = active
                    ? opt.tone === 'ok'
                      ? 'var(--color-enamel-100)'
                      : opt.tone === 'warning'
                      ? 'rgba(160, 106, 27, 0.14)'
                      : 'rgba(184, 80, 75, 0.14)'
                    : 'var(--color-latar)';
                  const textColor = active
                    ? opt.tone === 'ok'
                      ? 'var(--color-enamel-900)'
                      : opt.tone === 'warning'
                      ? 'var(--color-status-menunggu)'
                      : 'var(--color-status-gagal)'
                    : 'var(--color-teks-2)';

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSimulatedState(opt.id)}
                      style={{
                        minHeight: 48,
                        padding: '8px 10px',
                        borderRadius: 10,
                        border: `1.5px solid ${borderColor}`,
                        background: bgColor,
                        color: textColor,
                        fontSize: 12.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                        transition: 'all 0.15s ease-out',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* Quick Test Actions */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 10,
                  marginTop: 14,
                  paddingTop: 14,
                  borderTop: '1px solid var(--color-garis)',
                }}
              >
                <button
                  type="button"
                  onClick={() => handleRunTestPrint('browser_pdf')}
                  style={{
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 8,
                    border: '1px solid var(--color-garis)',
                    background: 'var(--color-kertas)',
                    color: 'var(--color-enamel-900)',
                    fontSize: 12.5,
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    cursor: 'pointer',
                  }}
                >
                  <FileText size={15} />
                  <span>Tes Cetak PDF 58mm</span>
                </button>

                <button
                  type="button"
                  onClick={handleTestDrawer}
                  style={{
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 8,
                    border: '1px solid var(--color-garis)',
                    background: 'var(--color-kertas)',
                    color: 'var(--color-enamel-900)',
                    fontSize: 12.5,
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    cursor: 'pointer',
                  }}
                >
                  <Archive size={15} />
                  <span>Tes Buka Laci Kas</span>
                </button>
              </div>
            </section>
          </div>

          {/* Right Column: ESC/POS 32-Col Inspector & Print Job Log */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <section className="bo-stat-card" style={{ padding: 20 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  marginBottom: 14,
                  flexWrap: 'wrap',
                }}
              >
                <h2
                  style={{
                    fontSize: 14.5,
                    fontWeight: 700,
                    color: 'var(--color-enamel-900)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <Terminal size={17} />
                  <span>Inspektor ESC/POS 58mm (32 Kolom)</span>
                </h2>

                {activeJob && (
                  <button
                    type="button"
                    onClick={() => handleDownloadBin(activeJob)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      minHeight: 36,
                      padding: '0 12px',
                      borderRadius: 8,
                      border: '1px solid var(--color-garis)',
                      background: 'var(--color-kertas)',
                      color: 'var(--color-enamel-900)',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <Download size={14} />
                    <span>Unduh Raw .bin</span>
                  </button>
                )}
              </div>

              {!activeJob ? (
                <div
                  style={{
                    padding: '36px 20px',
                    textAlign: 'center',
                    borderRadius: 10,
                    border: '1px dashed var(--color-garis)',
                    background: 'var(--color-latar)',
                  }}
                >
                  <Printer
                    size={28}
                    color="var(--color-teks-2)"
                    style={{ margin: '0 auto 10px' }}
                  />
                  <div
                    style={{
                      fontSize: 13.5,
                      fontWeight: 700,
                      color: 'var(--color-enamel-900)',
                    }}
                  >
                    Belum Ada Riwayat Cetakan
                  </div>
                  <p
                    style={{
                      fontSize: 12.5,
                      color: 'var(--color-teks-2)',
                      marginTop: 4,
                      marginBottom: 14,
                    }}
                  >
                    Jalankan tes cetak untuk memeriksa output kertas 32 kolom dan byte ESC/POS asli.
                  </p>
                  <button
                    type="button"
                    className="bo-btn bo-btn-primary"
                    onClick={() => handleRunTestPrint()}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 42 }}
                  >
                    <Play size={14} />
                    <span>Jalankan Tes Cetak Pertama</span>
                  </button>
                </div>
              ) : (
                <>
                  {/* Job Meta */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'var(--color-latar)',
                      border: '1px solid var(--color-garis)',
                      marginBottom: 12,
                      flexWrap: 'wrap',
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ color: 'var(--color-enamel-900)' }}>
                        {activeJob.nomorStruk}
                      </strong>
                      <span style={{ color: 'var(--color-teks-2)' }}>
                        {getJobTypeLabel(activeJob.tipe)}
                      </span>
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          color: 'var(--color-teks-2)',
                        }}
                      >
                        {activeJob.byteLength} bytes
                      </span>
                    </div>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontWeight: 700,
                        color:
                          activeJob.status === 'berhasil'
                            ? 'var(--color-teks-2)'
                            : 'var(--color-status-gagal)',
                      }}
                    >
                      {activeJob.status === 'berhasil' ? (
                        <CheckCircle2 size={14} />
                      ) : (
                        <AlertTriangle size={14} />
                      )}
                      <span>{activeJob.status === 'berhasil' ? 'Terkirim' : 'Gagal'}</span>
                    </span>
                  </div>

                  {activeJob.pesanError && (
                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: 8,
                        background: 'rgba(184, 80, 75, 0.1)',
                        border: '1px solid rgba(184, 80, 75, 0.35)',
                        color: 'var(--color-status-gagal)',
                        fontSize: 12,
                        marginBottom: 12,
                      }}
                    >
                      {activeJob.pesanError}
                    </div>
                  )}

                  {/* Inspector Tabs */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: 6,
                      background: 'var(--color-latar)',
                      padding: 4,
                      borderRadius: 8,
                      border: '1px solid var(--color-garis)',
                      marginBottom: 12,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setInspectorTab('preview')}
                      style={{
                        minHeight: 36,
                        borderRadius: 6,
                        border: 'none',
                        fontSize: 12.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                        background:
                          inspectorTab === 'preview' ? 'var(--color-enamel-900)' : 'transparent',
                        color: inspectorTab === 'preview' ? '#FFFFFF' : 'var(--color-teks-2)',
                      }}
                    >
                      Preview Kertas 58mm
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectorTab('hex')}
                      style={{
                        minHeight: 36,
                        borderRadius: 6,
                        border: 'none',
                        fontSize: 12.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                        background:
                          inspectorTab === 'hex' ? 'var(--color-enamel-900)' : 'transparent',
                        color: inspectorTab === 'hex' ? '#FFFFFF' : 'var(--color-teks-2)',
                      }}
                    >
                      Hex Dump ESC/POS
                    </button>
                  </div>

                  {inspectorTab === 'preview' ? (
                    <div
                      style={{
                        background: '#EFECE6',
                        borderRadius: 10,
                        padding: 16,
                        display: 'flex',
                        justifyContent: 'center',
                        overflowX: 'auto',
                      }}
                    >
                      <pre
                        style={{
                          margin: 0,
                          width: '32ch',
                          minWidth: '32ch',
                          padding: '18px 14px',
                          background: '#FFFDF9',
                          color: '#1A1A1A',
                          fontFamily: '"Courier New", Courier, monospace',
                          fontSize: 12,
                          lineHeight: 1.4,
                          whiteSpace: 'pre',
                          boxShadow: '0 4px 14px rgba(22, 52, 58, 0.1)',
                          borderTop: '2px dashed #C7C2B8',
                          borderBottom: '2px dashed #C7C2B8',
                        }}
                      >
                        {activeJob.renderedPreview}
                      </pre>
                    </div>
                  ) : (
                    <pre
                      style={{
                        margin: 0,
                        padding: 14,
                        borderRadius: 10,
                        background: '#16343A',
                        color: '#D9E7E9',
                        fontFamily: 'var(--font-mono)',
                        fontSize: 11,
                        lineHeight: 1.5,
                        overflowX: 'auto',
                        maxHeight: 340,
                      }}
                    >
                      {activeJob.hexPreview}
                    </pre>
                  )}
                </>
              )}
            </section>

            {/* Print Job History */}
            <section className="bo-stat-card" style={{ padding: 20 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 12,
                  gap: 10,
                }}
              >
                <h2 style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--color-enamel-900)' }}>
                  Riwayat Antrean Cetak ({jobs.length}/15)
                </h2>
                {jobs.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearJobs}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '5px 10px',
                      borderRadius: 6,
                      border: '1px solid var(--color-garis)',
                      background: 'var(--color-kertas)',
                      color: 'var(--color-teks-2)',
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <Trash2 size={13} />
                    <span>Bersihkan</span>
                  </button>
                )}
              </div>

              {jobs.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--color-teks-2)' }}>
                  Log cetak dari halaman Kasir maupun tes cetak akan muncul di sini.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {jobs.map((job) => {
                    const isSelected = activeJob?.id === job.id;
                    return (
                      <button
                        key={job.id}
                        type="button"
                        onClick={() => setSelectedJobId(job.id)}
                        style={{
                          textAlign: 'left',
                          width: '100%',
                          padding: '10px 12px',
                          borderRadius: 8,
                          border: `1px solid ${
                            isSelected ? 'var(--color-enamel-600)' : 'var(--color-garis)'
                          }`,
                          background: isSelected
                            ? 'var(--color-enamel-100)'
                            : 'var(--color-latar)',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: 12.5,
                              fontWeight: 700,
                              color: 'var(--color-enamel-900)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                            }}
                          >
                            <span>{job.nomorStruk}</span>
                            <span style={{ fontWeight: 500, color: 'var(--color-teks-2)' }}>
                              • {getJobTypeLabel(job.tipe)}
                            </span>
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--color-teks-2)', marginTop: 2 }}>
                            {job.waktu} • {job.printerName} • {job.byteLength} B
                          </div>
                        </div>

                        <span
                          style={{
                            flexShrink: 0,
                            fontSize: 11,
                            fontWeight: 700,
                            color:
                              job.status === 'berhasil'
                                ? 'var(--color-teks-2)'
                                : 'var(--color-status-gagal)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          {job.status === 'berhasil' ? (
                            <CheckCircle2 size={13} />
                          ) : (
                            <AlertTriangle size={13} />
                          )}
                          <span>{job.status === 'berhasil' ? 'OK' : 'Gagal'}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}

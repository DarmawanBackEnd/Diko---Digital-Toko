// Drawer / Modal Inspektor Outbox & Sinkronisasi Offline-First Diko
// Menampilkan antrean transaksi lokal (UUIDv7), toggle Mode Offline demo,
// tombol Sync Sekarang, dan simulasi ketahanan retry saat jaringan gagal.

import { useState, useEffect, useCallback } from 'react';
import {
  X,
  Wifi,
  WifiOff,
  RefreshCw,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Database,
  ShieldCheck,
  Receipt,
  Package,
  ClipboardCheck,
} from 'lucide-react';
import { formatRupiahFull } from '@kasir-pintar/core';
import { transactionService, type LocalOutboxItem } from '../services/transactionService';
import { useShiftStore } from '../stores/shiftStore';

interface OutboxDrawerProps {
  onClose: () => void;
}

export function OutboxDrawer({ onClose }: OutboxDrawerProps) {
  const [outboxItems, setOutboxItems] = useState<LocalOutboxItem[]>([]);
  const [isOfflineSim, setIsOfflineSim] = useState<boolean>(false);
  const [browserOffline, setBrowserOffline] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  const refreshSyncStatus = useShiftStore((state) => state.refreshSyncStatus);

  const loadOutbox = useCallback(() => {
    setOutboxItems(transactionService.getOutbox());
    setIsOfflineSim(transactionService.isSimulatedOffline());
    setBrowserOffline(typeof navigator !== 'undefined' ? !navigator.onLine : false);
    refreshSyncStatus();
  }, [refreshSyncStatus]);

  useEffect(() => {
    loadOutbox();
    const onNetChange = () => loadOutbox();
    window.addEventListener('online', onNetChange);
    window.addEventListener('offline', onNetChange);
    return () => {
      window.removeEventListener('online', onNetChange);
      window.removeEventListener('offline', onNetChange);
    };
  }, [loadOutbox]);

  const effectiveOffline = isOfflineSim || browserOffline;
  const pendingItems = outboxItems.filter((i) => i.terkirim_pada === null);
  const syncedItems = outboxItems.filter((i) => i.terkirim_pada !== null);
  const failedItems = pendingItems.filter((i) => i.error_terakhir !== null);

  const handleToggleOffline = () => {
    const next = !isOfflineSim;
    transactionService.setSimulatedOffline(next);
    setIsOfflineSim(next);
    refreshSyncStatus();

    if (next) {
      setFeedback({
        type: 'warn',
        text: 'Mode Offline aktif. Transaksi tetap berjalan < 1 detik dan masuk antrean Outbox lokal.',
      });
    } else {
      setFeedback({
        type: 'ok',
        text: 'Koneksi kembali aktif. Klik "Sync Sekarang" atau tunggu sinkronisasi otomatis.',
      });
    }
  };

  const handleSyncNow = async () => {
    if (effectiveOffline) {
      setFeedback({
        type: 'warn',
        text: 'Perangkat sedang offline. Matikan Mode Offline atau aktifkan internet untuk sinkronisasi.',
      });
      return;
    }

    if (pendingItems.length === 0) {
      setFeedback({ type: 'ok', text: 'Seluruh data lokal sudah tersinkron dengan server Supabase.' });
      return;
    }

    setIsSyncing(true);
    setFeedback(null);

    // Kirim batch idempoten nyata ke Supabase Postgres (ON CONFLICT DO NOTHING)
    const res = await transactionService.flushOutboxAsync();
    setIsSyncing(false);
    loadOutbox();
    if (res.lastError) {
      setFeedback({
        type: 'err',
        text: `Sebagian data gagal kirim (${res.lastError}). Data tetap aman di Outbox lokal untuk retry.`,
      });
    } else {
      setFeedback({
        type: 'ok',
        text: `${res.syncedCount} record outbox berhasil disinkronkan ke ${
          res.cloudConnected ? 'Supabase Cloud' : 'server'
        } secara idempoten (ON CONFLICT DO NOTHING).`,
      });
    }
  };

  const handleSimulateFailure = () => {
    if (pendingItems.length === 0) {
      setFeedback({
        type: 'warn',
        text: 'Aktifkan Mode Offline lalu lakukan 1 transaksi dulu untuk menguji skenario gagal kirim.',
      });
      return;
    }
    const affected = transactionService.simulateSyncFailure();
    loadOutbox();
    setFeedback({
      type: 'err',
      text: `Simulasi timeout pada ${affected} record. Data TIDAK dihapus dan siap retry saat jaringan stabil.`,
    });
  };

  const getTableIcon = (tabel: LocalOutboxItem['tabel']) => {
    if (tabel === 'transaksi') return <Receipt size={14} />;
    if (tabel === 'pergerakan_stok') return <Package size={14} />;
    return <ClipboardCheck size={14} />;
  };

  const formatTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Status Sinkronisasi Outbox"
      onClick={onClose}
    >
      <div
        className="modal"
        style={{ maxWidth: 640, width: '94vw', maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="modal-header" style={{ borderBottom: '1px solid var(--color-garis)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: effectiveOffline
                  ? 'rgba(160, 106, 27, 0.12)'
                  : failedItems.length > 0
                  ? 'rgba(184, 80, 75, 0.12)'
                  : 'var(--color-enamel-100)',
                color: effectiveOffline
                  ? 'var(--color-status-menunggu)'
                  : failedItems.length > 0
                  ? 'var(--color-status-gagal)'
                  : 'var(--color-enamel-600)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {effectiveOffline ? <WifiOff size={18} /> : <Database size={18} />}
            </div>
            <div>
              <h3 className="modal-title" style={{ margin: 0 }}>
                Outbox & Sinkronisasi Offline-First
              </h3>
              <p style={{ fontSize: 12, color: 'var(--color-teks-2)', marginTop: 2 }}>
                Arsitektur Zero-Wait Checkout • ID UUIDv7 Client • Idempoten Server
              </p>
            </div>
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="modal-body" style={{ overflowY: 'auto', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Panel Kontrol Koneksi & Aksi */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 12,
              padding: 14,
              borderRadius: 12,
              background: effectiveOffline ? 'rgba(160, 106, 27, 0.08)' : 'var(--color-enamel-50)',
              border: `1px solid ${effectiveOffline ? 'rgba(160, 106, 27, 0.3)' : 'var(--color-enamel-100)'}`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {effectiveOffline ? (
                <WifiOff size={20} color="var(--color-status-menunggu)" />
              ) : (
                <Wifi size={20} color="var(--color-enamel-600)" />
              )}
              <div>
                <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--color-enamel-900)' }}>
                  {browserOffline
                    ? 'Internet Perangkat Terputus (Offline Nyata)'
                    : isOfflineSim
                    ? 'Mode Simulasi Offline Aktif'
                    : 'Perangkat Online & Siap Sinkronisasi'}
                </div>
                <div style={{ fontSize: 12, color: 'var(--color-teks-2)' }}>
                  {effectiveOffline
                    ? 'Kasir tetap bisa transaksi normal; seluruh data ditampung aman di Outbox.'
                    : 'Setiap transaksi ditulis lokal dulu (<1 detik), lalu dikirim worker di background.'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleToggleOffline}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 14px',
                borderRadius: 8,
                border: '1px solid var(--color-garis)',
                background: isOfflineSim ? 'var(--color-enamel-600)' : '#FFFFFF',
                color: isOfflineSim ? '#FFFFFF' : 'var(--color-enamel-900)',
                fontWeight: 700,
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              {isOfflineSim ? <Wifi size={14} /> : <WifiOff size={14} />}
              <span>{isOfflineSim ? 'Aktifkan Online' : 'Uji Mode Offline'}</span>
            </button>
          </div>

          {/* Ringkasan Angka */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
            <div style={{ padding: 12, borderRadius: 10, background: 'var(--color-kertas)', border: '1px solid var(--color-garis)' }}>
              <div style={{ fontSize: 11, color: 'var(--color-teks-2)', fontWeight: 600 }}>Menunggu Kirim</div>
              <div
                style={{
                  fontSize: 22,
                  fontWeight: 800,
                  fontFamily: 'var(--font-mono)',
                  color: pendingItems.length > 0 ? 'var(--color-status-menunggu)' : 'var(--color-enamel-900)',
                  marginTop: 2,
                }}
              >
                {pendingItems.length}
              </div>
            </div>
            <div style={{ padding: 12, borderRadius: 10, background: 'var(--color-kertas)', border: '1px solid var(--color-garis)' }}>
              <div style={{ fontSize: 11, color: 'var(--color-teks-2)', fontWeight: 600 }}>Tersinkron</div>
              <div
                style={{
                  fontSize: 22,
                  fontWeight: 800,
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--color-enamel-600)',
                  marginTop: 2,
                }}
              >
                {syncedItems.length}
              </div>
            </div>
            <div style={{ padding: 12, borderRadius: 10, background: 'var(--color-kertas)', border: '1px solid var(--color-garis)' }}>
              <div style={{ fontSize: 11, color: 'var(--color-teks-2)', fontWeight: 600 }}>Perlu Retry</div>
              <div
                style={{
                  fontSize: 22,
                  fontWeight: 800,
                  fontFamily: 'var(--font-mono)',
                  color: failedItems.length > 0 ? 'var(--color-status-gagal)' : 'var(--color-teks-2)',
                  marginTop: 2,
                }}
              >
                {failedItems.length}
              </div>
            </div>
          </div>

          {/* Feedback Banner */}
          {feedback && (
            <div
              style={{
                padding: '10px 14px',
                borderRadius: 10,
                fontSize: 12,
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                background:
                  feedback.type === 'ok'
                    ? 'rgba(32, 92, 104, 0.08)'
                    : feedback.type === 'warn'
                    ? 'rgba(160, 106, 27, 0.1)'
                    : 'rgba(184, 80, 75, 0.1)',
                color:
                  feedback.type === 'ok'
                    ? 'var(--color-enamel-900)'
                    : feedback.type === 'warn'
                    ? 'var(--color-status-menunggu)'
                    : 'var(--color-status-gagal)',
              }}
            >
              {feedback.type === 'ok' ? (
                <ShieldCheck size={16} />
              ) : (
                <AlertTriangle size={16} />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Tombol Aksi Worker */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleSyncNow}
              disabled={isSyncing}
              className="btn btn-primary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                minHeight: 40,
                padding: '0 16px',
                fontSize: 13,
                fontWeight: 700,
                opacity: isSyncing ? 0.7 : 1,
              }}
            >
              <RefreshCw size={15} className={isSyncing ? 'spin' : ''} />
              <span>{isSyncing ? 'Mengirim Batch...' : `Sync Sekarang (${pendingItems.length})`}</span>
            </button>

            <button
              type="button"
              onClick={handleSimulateFailure}
              className="btn btn-secondary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                minHeight: 40,
                padding: '0 14px',
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              <AlertTriangle size={14} />
              <span>Simulasi Gangguan Jaringan</span>
            </button>
          </div>

          {/* Daftar Record Outbox */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-enamel-900)', marginBottom: 8 }}>
              Antrean & Log Outbox Lokal ({outboxItems.length} record terbaru)
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {outboxItems.slice(0, 15).map((item) => {
                const isSynced = item.terkirim_pada !== null;
                const isFailed = !isSynced && item.error_terakhir !== null;
                return (
                  <div
                    key={item.id}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: 'var(--color-kertas)',
                      border: `1px solid ${
                        isFailed
                          ? 'rgba(184, 80, 75, 0.35)'
                          : !isSynced
                          ? 'rgba(160, 106, 27, 0.3)'
                          : 'var(--color-garis)'
                      }`,
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: 11,
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: 6,
                            background: 'var(--color-latar-2)',
                            color: 'var(--color-enamel-900)',
                            textTransform: 'uppercase',
                          }}
                        >
                          {getTableIcon(item.tabel)}
                          <span>{item.tabel}</span>
                        </span>
                        <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: 12, color: 'var(--color-enamel-900)' }}>
                          {item.nomor_referensi}
                        </span>
                        <span
                          title={`UUIDv7: ${item.record_id}`}
                          style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--color-teks-2)' }}
                        >
                          ID: {item.record_id.slice(0, 13)}...
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--color-teks-2)', marginTop: 4 }}>
                        {item.ringkasan} • {formatTime(item.dibuat_pada)}
                      </div>
                      {item.error_terakhir && (
                        <div style={{ fontSize: 11, color: 'var(--color-status-gagal)', marginTop: 4, fontWeight: 600 }}>
                          Percobaan #{item.percobaan}: {item.error_terakhir}
                        </div>
                      )}
                    </div>

                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      {item.nominal !== null && (
                        <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: 13, color: 'var(--color-enamel-900)' }}>
                          {formatRupiahFull(item.nominal)}
                        </div>
                      )}
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 11,
                          fontWeight: 700,
                          marginTop: 4,
                          color: isSynced
                            ? 'var(--color-teks-2)'
                            : isFailed
                            ? 'var(--color-status-gagal)'
                            : 'var(--color-status-menunggu)',
                        }}
                      >
                        {isSynced ? (
                          <>
                            <CheckCircle2 size={12} />
                            <span>Tersimpan</span>
                          </>
                        ) : isFailed ? (
                          <>
                            <AlertTriangle size={12} />
                            <span>Gagal • Retry</span>
                          </>
                        ) : (
                          <>
                            <Clock size={12} />
                            <span>Menunggu Sync</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Modal pembayaran Diko — Quick Tender Tunai & QRIS Statis
// Mencakup pemilihan Dine-in / Takeaway yang lega, Diskon Transaksi inline (Rp / %),
// pecahan cepat unik, dan validasi sinkron tanpa await fetch (Rule 2.2)
// Menggunakan icon murni dari lucide-react (Bebas Emoticon)

import { useState, useCallback, useEffect } from 'react';
import {
  Banknote,
  QrCode,
  X,
  Delete,
  CheckCircle2,
  Utensils,
  ShoppingBag,
  Tag,
  ChevronDown,
  ChevronUp,
  Hash,
  User,
} from 'lucide-react';
import {
  formatRupiah,
  calculateTransaction,
  validatePayment,
  buildDynamicQris,
  validateQrisPayload,
} from '@kasir-pintar/core';
import type { MetodeBayar } from '@kasir-pintar/core';
import QRCode from 'qrcode';
import { useCartStore } from '../stores/cartStore';
import { useShiftStore } from '../stores/shiftStore';
import { useAuthStore } from '../stores/authStore';
import { transactionService } from '../services/transactionService';
import { kasirStaffService } from '../services/staffService';
import type { ReceiptData } from './ReceiptModal';

interface PaymentModalProps {
  total: number;
  onClose: () => void;
  onSuccess: (receiptData: ReceiptData) => void;
}

const COMMON_DENOMINATIONS = [10000, 20000, 50000, 100000];
const QUICK_DISCOUNT_NOMINALS = [2000, 5000, 10000, 20000];
const QUICK_DISCOUNT_PERCENTS = [5, 10, 15, 20];

export function PaymentModal({ total, onClose, onSuccess }: PaymentModalProps) {
  const items = useCartStore((state) => state.items);
  const diskonTransaksi = useCartStore((state) => state.diskonTransaksi);
  const setDiskonTransaksi = useCartStore((state) => state.setDiskonTransaksi);
  const tipePesanan = useCartStore((state) => state.tipePesanan);
  const namaMeja = useCartStore((state) => state.namaMeja);
  const setTipePesanan = useCartStore((state) => state.setTipePesanan);
  const setNamaMeja = useCartStore((state) => state.setNamaMeja);
  const getSubtotal = useCartStore((state) => state.getSubtotal);
  const clearCart = useCartStore((state) => state.clearCart);

  const [metodeBayar, setMetodeBayar] = useState<MetodeBayar>('tunai');
  const [dibayar, setDibayar] = useState<string>(total.toString());
  const [showDiscount, setShowDiscount] = useState<boolean>(diskonTransaksi > 0);
  const [discountMode, setDiscountMode] = useState<'nominal' | 'percent'>('nominal');
  const [discountInput, setDiscountInput] = useState<string>(
    diskonTransaksi > 0 ? formatRupiah(diskonTransaksi) : ''
  );
  const [discountNote, setDiscountNote] = useState<string | null>(null);
  const [dynamicQrDataUrl, setDynamicQrDataUrl] = useState<string | null>(null);
  const [dynamicQrMeta, setDynamicQrMeta] = useState<{
    merchantName: string;
    merchantCity: string;
    amount: number;
  } | null>(null);
  const [showStaticFallback, setShowStaticFallback] = useState<boolean>(false);

  const currentUser = useAuthStore((state) => state.currentUser);
  const shiftId = useShiftStore((state) => state.shiftId);
  const recordTransaction = useShiftStore((state) => state.recordTransaction);
  const refreshSyncStatus = useShiftStore((state) => state.refreshSyncStatus);
  const device = kasirStaffService.getDeviceProfile();

  const dibayarNum = parseInt(dibayar, 10) || 0;

  const result = calculateTransaction({
    items,
    diskon_transaksi: diskonTransaksi,
    metode_bayar: metodeBayar,
    dibayar: dibayarNum,
  });

  // Hitung subtotal secara defensif agar tidak pernah bernilai 0 palsu
  const itemsSubtotal = items.reduce(
    (sum, item) =>
      sum +
      Math.max(
        0,
        (Number(item.harga_satuan) || 0) * (Number(item.qty) || 0) - (Number(item.diskon) || 0)
      ),
    0
  );
  const subtotal =
    result.subtotal > 0
      ? result.subtotal
      : itemsSubtotal > 0
      ? itemsSubtotal
      : Math.max(0, (Number(total) || 0) + diskonTransaksi);

  // Sumber kebenaran tunggal untuk seluruh tampilan & validasi tagihan di dalam modal
  const effectiveTotal = Math.max(0, subtotal - diskonTransaksi);
  const validation = validatePayment(effectiveTotal, dibayarNum, metodeBayar);

  const hasValidQrisPayload = Boolean(
    device.qrisPayload && validateQrisPayload(device.qrisPayload).valid
  );

  // Bangkitkan QRIS Nominal Otomatis secara 100% lokal / offline (Tag 54 + CRC-16, ZERO network)
  useEffect(() => {
    let cancelled = false;
    if (
      metodeBayar !== 'qris' ||
      !device.qrisPayload ||
      !hasValidQrisPayload ||
      effectiveTotal <= 0
    ) {
      setDynamicQrDataUrl(null);
      setDynamicQrMeta(null);
      return;
    }

    try {
      const dynamic = buildDynamicQris(device.qrisPayload, effectiveTotal);
      setDynamicQrMeta({
        merchantName: dynamic.merchantName,
        merchantCity: dynamic.merchantCity,
        amount: dynamic.amount,
      });
      void QRCode.toDataURL(dynamic.payload, {
        width: 220,
        margin: 2,
        errorCorrectionLevel: 'M',
      })
        .then((url) => {
          if (!cancelled) setDynamicQrDataUrl(url);
        })
        .catch(() => {
          if (!cancelled) {
            setDynamicQrDataUrl(null);
            setDynamicQrMeta(null);
          }
        });
    } catch {
      setDynamicQrDataUrl(null);
      setDynamicQrMeta(null);
    }

    return () => {
      cancelled = true;
    };
  }, [metodeBayar, device.qrisPayload, hasValidQrisPayload, effectiveTotal]);

  const kembalian =
    metodeBayar === 'tunai' ? Math.max(0, dibayarNum - effectiveTotal) : 0;

  // Bangun daftar pecahan cepat unik (hindari duplikasi mis. 50.000 muncul dua kali)
  const extraRoundUp =
    effectiveTotal > 10000 ? Math.ceil(effectiveTotal / 50000) * 50000 : null;
  const quickDenominations = Array.from(
    new Set([
      ...COMMON_DENOMINATIONS,
      ...(extraRoundUp && extraRoundUp > effectiveTotal ? [extraRoundUp] : []),
    ])
  );

  const applyDiscountAmount = useCallback(
    (rawRp: number) => {
      const clamped = Math.min(subtotal, Math.max(0, Math.round(rawRp)));
      const prevEffectiveTotal = effectiveTotal;
      setDiskonTransaksi(clamped);
      const nextTotal = Math.max(0, subtotal - clamped);
      if (dibayarNum === prevEffectiveTotal || metodeBayar === 'qris') {
        setDibayar(nextTotal.toString());
      }
    },
    [subtotal, effectiveTotal, setDiskonTransaksi, dibayarNum, metodeBayar]
  );

  const handleDiscountInputChange = (rawVal: string) => {
    const digitsOnly = rawVal.replace(/\D/g, '');
    if (!digitsOnly) {
      setDiscountInput('');
      setDiscountNote(null);
      applyDiscountAmount(0);
      return;
    }

    const parsed = parseInt(digitsOnly, 10);
    if (Number.isNaN(parsed) || parsed <= 0) {
      setDiscountInput('');
      setDiscountNote(null);
      applyDiscountAmount(0);
      return;
    }

    if (discountMode === 'percent') {
      const pct = Math.min(100, Math.max(0, parsed));
      setDiscountInput(String(pct));
      setDiscountNote(parsed > 100 ? 'Maksimal diskon 100%.' : null);
      applyDiscountAmount((subtotal * pct) / 100);
    } else {
      const capped = Math.min(subtotal, parsed);
      setDiscountInput(formatRupiah(capped));
      setDiscountNote(
        parsed > subtotal
          ? `Maksimal diskon sebesar subtotal (${formatRupiah(subtotal)}).`
          : null
      );
      applyDiscountAmount(capped);
    }
  };

  const handleSwitchDiscountMode = (nextMode: 'nominal' | 'percent') => {
    if (nextMode === discountMode) return;
    setDiscountMode(nextMode);
    setDiscountNote(null);
    if (diskonTransaksi <= 0 || subtotal <= 0) {
      setDiscountInput('');
      return;
    }
    if (nextMode === 'percent') {
      const pct = Math.round((diskonTransaksi / subtotal) * 100);
      setDiscountInput(pct > 0 ? String(pct) : '');
    } else {
      setDiscountInput(formatRupiah(diskonTransaksi));
    }
  };

  const handleClearDiscount = () => {
    setDiscountInput('');
    setDiscountNote(null);
    applyDiscountAmount(0);
  };

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'Enter' && !isInput) {
        if (validation.valid) {
          handlePay();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const handlePay = useCallback(() => {
    if (!validation.valid) return;

    const currentSubtotal = getSubtotal();
    const dibayarFinal = metodeBayar === 'qris' ? effectiveTotal : dibayarNum;

    // Rule 2.2: Simpan SINKRON ke penyimpanan lokal + Outbox + Ledger Stok (tanpa await fetch!)
    const { transaction } = transactionService.createTransaction({
      shift_id: shiftId || 'no-shift',
      kasir_nama: currentUser?.nama || 'Kasir',
      items: [...items],
      subtotal: currentSubtotal,
      diskon_transaksi: diskonTransaksi,
      total: effectiveTotal,
      metode_bayar: metodeBayar,
      dibayar: dibayarFinal,
      kembalian,
      tipe_pesanan: tipePesanan,
      nomor_meja: namaMeja,
    });

    recordTransaction(effectiveTotal, metodeBayar);

    // Worker background non-blocking: jika online, kirim outbox ke Supabase secara asinkron (Rule 2.2)
    if (!transactionService.isOfflineMode()) {
      setTimeout(() => {
        void transactionService.flushOutboxAsync().then(() => {
          refreshSyncStatus();
        });
      }, 350);
    }

    const receiptData: ReceiptData = {
      nomorStruk: transaction.nomor_struk,
      waktu: new Date(transaction.waktu_client).toLocaleString('id-ID', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      kasirNama: transaction.kasir_nama,
      items: [...items],
      subtotal: currentSubtotal,
      diskonTransaksi,
      total: effectiveTotal,
      metodeBayar,
      dibayar: dibayarFinal,
      kembalian,
      tipePesanan,
      nomorMeja: namaMeja.trim() || undefined,
    };

    clearCart();
    onSuccess(receiptData);
  }, [
    validation.valid,
    shiftId,
    recordTransaction,
    refreshSyncStatus,
    effectiveTotal,
    metodeBayar,
    currentUser,
    items,
    getSubtotal,
    diskonTransaksi,
    tipePesanan,
    namaMeja,
    dibayarNum,
    kembalian,
    clearCart,
    onSuccess,
  ]);

  const handleNumpadClick = (val: string) => {
    if (val === 'C') {
      setDibayar('0');
    } else if (val === 'DEL') {
      setDibayar((prev) => (prev.length > 1 ? prev.slice(0, -1) : '0'));
    } else if (val === '000') {
      setDibayar((prev) => (prev === '0' ? '0' : prev + '000'));
    } else {
      setDibayar((prev) => (prev === '0' ? val : prev + val));
    }
  };

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Pembayaran Transaksi"
      onClick={onClose}
    >
      <div
        className="modal"
        style={{
          maxWidth: 468,
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header" style={{ flexShrink: 0 }}>
          <div>
            <h2 className="modal-title">Pembayaran</h2>
            <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-muted-foreground)' }}>
              Selesaikan transaksi penjualan
            </span>
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Tutup modal">
            <X size={18} />
          </button>
        </div>

        <div
          className="modal-body"
          style={{
            overflowY: 'auto',
            flex: 1,
            minHeight: 0,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Box Total Tagihan (Enamel 900) */}
          <div
            style={{
              background: 'var(--color-primary)',
              color: 'var(--color-on-primary)',
              borderRadius: 'var(--radius-lg)',
              padding: '14px 18px',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                fontSize: 'var(--text-xs)',
                opacity: 0.8,
                textTransform: 'uppercase',
                letterSpacing: 1,
              }}
            >
              Total Tagihan
            </div>
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontVariantNumeric: 'tabular-nums',
                fontSize: '28px',
                fontWeight: 800,
                marginTop: 2,
                lineHeight: 1.15,
              }}
            >
              {formatRupiah(effectiveTotal)}
            </div>
            {diskonTransaksi > 0 && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  marginTop: 6,
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: 'rgba(255, 255, 255, 0.14)',
                  fontSize: 11.5,
                  fontFamily: 'var(--font-mono)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span style={{ textDecoration: 'line-through', opacity: 0.72 }}>
                  {formatRupiah(subtotal)}
                </span>
                <span style={{ color: '#FCA5A5', fontWeight: 700 }}>
                  Diskon -{formatRupiah(diskonTransaksi)}
                </span>
              </div>
            )}
          </div>

          {/* Pilihan Tipe Pesanan (Dine-in / Takeaway) — Segmented Cards 2 Kolom + Input Penuh */}
          <div
            style={{
              background: 'var(--color-latar)',
              border: '1px solid var(--color-border)',
              borderRadius: 12,
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                type="button"
                onClick={() => setTipePesanan('dine_in')}
                aria-pressed={tipePesanan === 'dine_in'}
                style={{
                  minHeight: 54,
                  padding: '8px 12px',
                  borderRadius: 10,
                  border:
                    tipePesanan === 'dine_in'
                      ? '1.5px solid var(--color-enamel-600)'
                      : '1px solid var(--color-border)',
                  background:
                    tipePesanan === 'dine_in'
                      ? 'var(--color-enamel-100)'
                      : 'var(--color-kertas)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.15s ease-out',
                }}
              >
                <span
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9,
                    background:
                      tipePesanan === 'dine_in'
                        ? 'var(--color-enamel-600)'
                        : 'var(--color-latar)',
                    color:
                      tipePesanan === 'dine_in' ? '#FFFFFF' : 'var(--color-teks-2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Utensils size={17} strokeWidth={2} />
                </span>
                <span style={{ minWidth: 0 }}>
                  <span
                    style={{
                      display: 'block',
                      fontSize: 13,
                      fontWeight: 700,
                      color:
                        tipePesanan === 'dine_in'
                          ? 'var(--color-enamel-900)'
                          : 'var(--color-teks-2)',
                      lineHeight: 1.2,
                    }}
                  >
                    Dine-in
                  </span>
                  <span
                    style={{
                      display: 'block',
                      fontSize: 11,
                      color: 'var(--color-teks-2)',
                      marginTop: 2,
                      lineHeight: 1.2,
                    }}
                  >
                    Makan di tempat
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => setTipePesanan('takeaway')}
                aria-pressed={tipePesanan === 'takeaway'}
                style={{
                  minHeight: 54,
                  padding: '8px 12px',
                  borderRadius: 10,
                  border:
                    tipePesanan === 'takeaway'
                      ? '1.5px solid var(--color-enamel-600)'
                      : '1px solid var(--color-border)',
                  background:
                    tipePesanan === 'takeaway'
                      ? 'var(--color-enamel-100)'
                      : 'var(--color-kertas)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.15s ease-out',
                }}
              >
                <span
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9,
                    background:
                      tipePesanan === 'takeaway'
                        ? 'var(--color-enamel-600)'
                        : 'var(--color-latar)',
                    color:
                      tipePesanan === 'takeaway' ? '#FFFFFF' : 'var(--color-teks-2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <ShoppingBag size={17} strokeWidth={2} />
                </span>
                <span style={{ minWidth: 0 }}>
                  <span
                    style={{
                      display: 'block',
                      fontSize: 13,
                      fontWeight: 700,
                      color:
                        tipePesanan === 'takeaway'
                          ? 'var(--color-enamel-900)'
                          : 'var(--color-teks-2)',
                      lineHeight: 1.2,
                    }}
                  >
                    Takeaway
                  </span>
                  <span
                    style={{
                      display: 'block',
                      fontSize: 11,
                      color: 'var(--color-teks-2)',
                      marginTop: 2,
                      lineHeight: 1.2,
                    }}
                  >
                    Bawa pulang
                  </span>
                </span>
              </button>
            </div>

            <div
              style={{
                height: 40,
                borderRadius: 8,
                border: '1px solid var(--color-border)',
                background: 'var(--color-kertas)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '0 10px',
              }}
            >
              {tipePesanan === 'dine_in' ? (
                <Hash size={15} color="var(--color-teks-2)" style={{ flexShrink: 0 }} />
              ) : (
                <User size={15} color="var(--color-teks-2)" style={{ flexShrink: 0 }} />
              )}
              <input
                type="text"
                value={namaMeja}
                onChange={(e) => setNamaMeja(e.target.value)}
                placeholder={
                  tipePesanan === 'dine_in'
                    ? 'No. Meja atau Nama Pelanggan (opsional)'
                    : 'Atas Nama Pelanggan (opsional)'
                }
                aria-label="Nomor meja atau nama pelanggan"
                style={{
                  flex: 1,
                  minWidth: 0,
                  border: 'none',
                  background: 'transparent',
                  fontSize: 12.5,
                  color: 'var(--color-enamel-900)',
                  outline: 'none',
                }}
              />
              {namaMeja && (
                <button
                  type="button"
                  onClick={() => setNamaMeja('')}
                  aria-label="Hapus nomor meja atau nama"
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    border: 'none',
                    background: 'var(--color-latar)',
                    color: 'var(--color-teks-2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          {/* Kartu Diskon Transaksi — Bisa Disembunyikan / Dimunculkan */}
          {!showDiscount ? (
            <button
              type="button"
              onClick={() => setShowDiscount(true)}
              aria-expanded={false}
              style={{
                minHeight: 42,
                width: '100%',
                border:
                  diskonTransaksi > 0
                    ? '1px solid rgba(184, 80, 75, 0.35)'
                    : '1px dashed var(--color-enamel-400)',
                background: 'var(--color-latar)',
                borderRadius: 10,
                padding: '0 12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                <Tag
                  size={15}
                  color={
                    diskonTransaksi > 0
                      ? 'var(--color-status-gagal)'
                      : 'var(--color-enamel-600)'
                  }
                  style={{ flexShrink: 0 }}
                />
                <span
                  style={{
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: 'var(--color-enamel-900)',
                  }}
                >
                  {diskonTransaksi > 0 ? 'Diskon Transaksi' : 'Tambah Diskon Transaksi'}
                </span>
                {diskonTransaksi > 0 && (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      fontFamily: 'var(--font-mono)',
                      fontVariantNumeric: 'tabular-nums',
                      color: 'var(--color-status-gagal)',
                      background: 'rgba(184, 80, 75, 0.1)',
                      padding: '2px 7px',
                      borderRadius: 999,
                    }}
                  >
                    -{formatRupiah(diskonTransaksi)}
                  </span>
                )}
              </span>

              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--color-enamel-600)',
                  flexShrink: 0,
                }}
              >
                <span>Buka</span>
                <ChevronDown size={15} />
              </span>
            </button>
          ) : (
          <div
            style={{
              background: 'var(--color-latar)',
              border: `1px solid ${
                diskonTransaksi > 0 ? 'rgba(184, 80, 75, 0.35)' : 'var(--color-border)'
              }`,
              borderRadius: 12,
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 9,
              flexShrink: 0,
            }}
          >
            {/* Baris Header Kartu: Judul + Toggle Rp/% + Tombol Hapus + Sembunyikan */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                <Tag
                  size={15}
                  color={
                    diskonTransaksi > 0
                      ? 'var(--color-status-gagal)'
                      : 'var(--color-enamel-600)'
                  }
                  style={{ flexShrink: 0 }}
                />
                <span
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: 'var(--color-enamel-900)',
                  }}
                >
                  Diskon Transaksi
                </span>
                {diskonTransaksi > 0 && (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      fontFamily: 'var(--font-mono)',
                      fontVariantNumeric: 'tabular-nums',
                      color: 'var(--color-status-gagal)',
                      background: 'rgba(184, 80, 75, 0.1)',
                      padding: '2px 7px',
                      borderRadius: 999,
                    }}
                  >
                    -{formatRupiah(diskonTransaksi)}
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                {diskonTransaksi > 0 && (
                  <button
                    type="button"
                    onClick={handleClearDiscount}
                    style={{
                      height: 28,
                      padding: '0 8px',
                      borderRadius: 6,
                      border: '1px solid rgba(184, 80, 75, 0.3)',
                      background: 'var(--color-kertas)',
                      color: 'var(--color-status-gagal)',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Hapus
                  </button>
                )}

                <div
                  style={{
                    display: 'inline-flex',
                    background: 'var(--color-kertas)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 7,
                    padding: 2,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => handleSwitchDiscountMode('nominal')}
                    style={{
                      minWidth: 34,
                      height: 24,
                      padding: '0 7px',
                      borderRadius: 5,
                      border: 'none',
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                      background:
                        discountMode === 'nominal'
                          ? 'var(--color-enamel-600)'
                          : 'transparent',
                      color:
                        discountMode === 'nominal' ? '#FFFFFF' : 'var(--color-teks-2)',
                    }}
                  >
                    Rp
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchDiscountMode('percent')}
                    style={{
                      minWidth: 30,
                      height: 24,
                      padding: '0 7px',
                      borderRadius: 5,
                      border: 'none',
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                      background:
                        discountMode === 'percent'
                          ? 'var(--color-enamel-600)'
                          : 'transparent',
                      color:
                        discountMode === 'percent' ? '#FFFFFF' : 'var(--color-teks-2)',
                    }}
                  >
                    %
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowDiscount(false)}
                  aria-expanded={true}
                  aria-label="Sembunyikan panel diskon"
                  style={{
                    height: 28,
                    padding: '0 7px',
                    borderRadius: 6,
                    border: '1px solid var(--color-border)',
                    background: 'var(--color-kertas)',
                    color: 'var(--color-teks-2)',
                    fontSize: 11,
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    cursor: 'pointer',
                  }}
                >
                  <span>Tutup</span>
                  <ChevronUp size={13} />
                </button>
              </div>
            </div>

            {/* Baris Input Diskon Langsung Terlihat */}
            <div
              style={{
                height: 40,
                borderRadius: 8,
                border: '1px solid var(--color-border)',
                background: 'var(--color-kertas)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '0 10px',
              }}
            >
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--color-teks-2)',
                  flexShrink: 0,
                }}
              >
                {discountMode === 'percent' ? '%' : 'Rp'}
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={discountInput}
                onChange={(e) => handleDiscountInputChange(e.target.value)}
                disabled={subtotal <= 0}
                placeholder={
                  subtotal <= 0
                    ? 'Subtotal Rp 0'
                    : discountMode === 'percent'
                    ? 'Ketik persen diskon (0 - 100)'
                    : `Ketik nominal diskon (maks ${formatRupiah(subtotal)})`
                }
                aria-label="Nominal atau persen diskon transaksi"
                style={{
                  flex: 1,
                  minWidth: 0,
                  border: 'none',
                  background: 'transparent',
                  fontSize: 13,
                  fontWeight: 600,
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--color-enamel-900)',
                  outline: 'none',
                }}
              />
              {discountInput && (
                <button
                  type="button"
                  onClick={handleClearDiscount}
                  aria-label="Reset diskon transaksi"
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    border: 'none',
                    background: 'var(--color-latar)',
                    color: 'var(--color-teks-2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {subtotal <= 0 ? (
              <div style={{ fontSize: 11, color: 'var(--color-status-menunggu)', fontWeight: 600 }}>
                Subtotal Rp 0 — tidak ada tagihan yang bisa didiskon.
              </div>
            ) : (
              discountNote && (
                <div style={{ fontSize: 11, color: 'var(--color-status-menunggu)', fontWeight: 600 }}>
                  {discountNote}
                </div>
              )
            )}

            {/* Tombol Cepat 4 Kolom */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                gap: 6,
              }}
            >
              {discountMode === 'nominal'
                ? QUICK_DISCOUNT_NOMINALS.map((amt) => {
                    const applied = subtotal > 0 ? Math.min(subtotal, amt) : 0;
                    const isActive =
                      subtotal > 0 && diskonTransaksi > 0 && diskonTransaksi === applied;
                    const isDisabled = subtotal <= 0;
                    return (
                      <button
                        key={amt}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => {
                          if (subtotal <= 0) return;
                          setDiscountInput(formatRupiah(applied));
                          setDiscountNote(
                            amt > subtotal
                              ? `Maksimal diskon sebesar subtotal (${formatRupiah(subtotal)}).`
                              : null
                          );
                          applyDiscountAmount(applied);
                        }}
                        style={{
                          minHeight: 34,
                          padding: '0 4px',
                          borderRadius: 7,
                          border: `1px solid ${
                            isActive
                              ? 'var(--color-enamel-600)'
                              : 'var(--color-border)'
                          }`,
                          background: isActive
                            ? 'var(--color-enamel-100)'
                            : 'var(--color-kertas)',
                          color: isActive
                            ? 'var(--color-enamel-900)'
                            : 'var(--color-teks-2)',
                          opacity: isDisabled ? 0.45 : 1,
                          fontSize: 11.5,
                          fontWeight: 700,
                          fontFamily: 'var(--font-mono)',
                          cursor: isDisabled ? 'not-allowed' : 'pointer',
                        }}
                      >
                        {amt.toLocaleString('id-ID')}
                      </button>
                    );
                  })
                : QUICK_DISCOUNT_PERCENTS.map((pct) => {
                    const computed = Math.round((subtotal * pct) / 100);
                    const isActive =
                      subtotal > 0 && diskonTransaksi > 0 && diskonTransaksi === computed;
                    const isDisabled = subtotal <= 0;
                    return (
                      <button
                        key={pct}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => {
                          if (subtotal <= 0) return;
                          setDiscountInput(String(pct));
                          setDiscountNote(null);
                          applyDiscountAmount(computed);
                        }}
                        style={{
                          minHeight: 34,
                          padding: '0 4px',
                          borderRadius: 7,
                          border: `1px solid ${
                            isActive
                              ? 'var(--color-enamel-600)'
                              : 'var(--color-border)'
                          }`,
                          background: isActive
                            ? 'var(--color-enamel-100)'
                            : 'var(--color-kertas)',
                          color: isActive
                            ? 'var(--color-enamel-900)'
                            : 'var(--color-teks-2)',
                          opacity: isDisabled ? 0.45 : 1,
                          fontSize: 12,
                          fontWeight: 700,
                          fontFamily: 'var(--font-mono)',
                          cursor: isDisabled ? 'not-allowed' : 'pointer',
                        }}
                      >
                        {pct}%
                      </button>
                    );
                  })}
            </div>
          </div>
          )}

          {/* Toggle Metode Pembayaran — Lucide Icons */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-md)' }}>
            <button
              type="button"
              className={`btn ${metodeBayar === 'tunai' ? 'btn-primary' : 'btn-secondary'}`}
              style={{
                minHeight: 46,
                background: metodeBayar === 'tunai' ? 'var(--color-primary)' : undefined,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
              onClick={() => {
                setMetodeBayar('tunai');
                setDibayar(effectiveTotal.toString());
              }}
            >
              <Banknote size={18} />
              <span>Uang Tunai</span>
            </button>
            <button
              type="button"
              className={`btn ${metodeBayar === 'qris' ? 'btn-primary' : 'btn-secondary'}`}
              style={{
                minHeight: 46,
                background: metodeBayar === 'qris' ? 'var(--color-accent)' : undefined,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
              onClick={() => {
                setMetodeBayar('qris');
                setDibayar(effectiveTotal.toString());
              }}
            >
              <QrCode size={18} />
              <span>{hasValidQrisPayload ? 'QRIS Otomatis' : 'QRIS Statis'}</span>
            </button>
          </div>

          {/* Konten Tab Tunai */}
          {metodeBayar === 'tunai' && (
            <div>
              {/* Tombol Pecahan Cepat (Unik) */}
              <div
                style={{
                  fontSize: 'var(--text-xs)',
                  fontWeight: 600,
                  color: 'var(--color-muted-foreground)',
                  marginBottom: 6,
                }}
              >
                Pecahan Cepat:
              </div>
              <div className="quick-amounts-grid" style={{ marginBottom: 'var(--space-sm)' }}>
                <button
                  type="button"
                  className={`quick-amount-btn quick-amount-btn--exact ${
                    dibayarNum === effectiveTotal ? 'active' : ''
                  }`}
                  onClick={() => setDibayar(effectiveTotal.toString())}
                >
                  Uang Pas
                </button>
                {quickDenominations.map((amount) => (
                  <button
                    key={amount}
                    type="button"
                    className={`quick-amount-btn ${dibayarNum === amount ? 'active' : ''}`}
                    onClick={() => setDibayar(amount.toString())}
                  >
                    {formatRupiah(amount)}
                  </button>
                ))}
              </div>

              {/* Display Uang Diterima */}
              <div className="form-group" style={{ marginBottom: 8 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 'var(--text-xs)',
                    fontWeight: 600,
                  }}
                >
                  <span>Uang Diterima:</span>
                  <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--color-accent)' }}>
                    {formatRupiah(dibayarNum)}
                  </span>
                </div>
                <input
                  type="number"
                  min={0}
                  step={1}
                  className="form-input"
                  style={{
                    height: 46,
                    fontSize: 'var(--text-xl)',
                    fontFamily: 'var(--font-mono)',
                    fontWeight: 700,
                    textAlign: 'right',
                  }}
                  value={dibayar}
                  onChange={(e) => setDibayar(e.target.value)}
                  autoFocus
                />
              </div>

              {/* Virtual Numpad Touchscreen */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: 6,
                  marginBottom: 8,
                }}
              >
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'DEL'].map((k) => (
                  <button
                    key={k}
                    type="button"
                    style={{
                      height: 42,
                      border: '1px solid var(--color-border)',
                      borderRadius: 'var(--radius-md)',
                      background:
                        k === 'C' ? 'rgba(220, 38, 38, 0.08)' : 'var(--color-card)',
                      color:
                        k === 'C'
                          ? 'var(--color-destructive)'
                          : 'var(--color-foreground)',
                      fontFamily: 'var(--font-heading)',
                      fontWeight: 700,
                      fontSize: 'var(--text-md)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    onClick={() => handleNumpadClick(k)}
                  >
                    {k === 'DEL' ? <Delete size={18} /> : k}
                  </button>
                ))}
              </div>

              {/* Kembalian Banner */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 14px',
                  background:
                    dibayarNum < effectiveTotal
                      ? 'rgba(220, 38, 38, 0.08)'
                      : 'rgba(5, 150, 105, 0.08)',
                  borderRadius: 'var(--radius-md)',
                  border: `1px solid ${
                    dibayarNum < effectiveTotal
                      ? 'var(--color-destructive)'
                      : 'var(--color-success)'
                  }`,
                }}
              >
                <span
                  style={{
                    fontWeight: 600,
                    fontSize: 'var(--text-xs)',
                    color:
                      dibayarNum < effectiveTotal
                        ? 'var(--color-destructive)'
                        : 'var(--color-success)',
                  }}
                >
                  {dibayarNum < effectiveTotal ? 'Kurang Bayar:' : 'Kembalian:'}
                </span>
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontVariantNumeric: 'tabular-nums',
                    fontSize: 'var(--text-lg)',
                    fontWeight: 800,
                    color:
                      dibayarNum < effectiveTotal
                        ? 'var(--color-destructive)'
                        : 'var(--color-success)',
                  }}
                >
                  {formatRupiah(
                    dibayarNum < effectiveTotal ? effectiveTotal - dibayarNum : kembalian
                  )}
                </span>
              </div>
            </div>
          )}

          {/* Konten Tab QRIS */}
          {metodeBayar === 'qris' && (
            <div>
              <div className="qris-container" style={{ padding: 'var(--space-md)' }}>
                {dynamicQrDataUrl && !showStaticFallback ? (
                  <div
                    style={{
                      background: '#FFFFFF',
                      padding: 12,
                      borderRadius: 12,
                      border: '1.5px solid var(--color-enamel-600)',
                      display: 'inline-flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <div
                      className="qris-badge"
                      style={{
                        background: 'var(--color-enamel-900)',
                        color: '#FFFFFF',
                      }}
                    >
                      QRIS NOMINAL OTOMATIS • OFFLINE
                    </div>
                    <img
                      src={dynamicQrDataUrl}
                      alt={`QRIS Nominal Otomatis ${dynamicQrMeta?.merchantName || device.namaToko}`}
                      style={{
                        width: 210,
                        height: 210,
                        display: 'block',
                      }}
                    />
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: '#0F172A' }}>
                      {(dynamicQrMeta?.merchantName || device.namaToko).toUpperCase()}
                      {dynamicQrMeta?.merchantCity ? ` • ${dynamicQrMeta.merchantCity}` : ''}
                    </div>
                    <div
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontVariantNumeric: 'tabular-nums',
                        fontSize: 16,
                        fontWeight: 800,
                        color: 'var(--color-enamel-900)',
                      }}
                    >
                      Rp {formatRupiah(effectiveTotal)}
                    </div>
                  </div>
                ) : device.qrisImageUrl ? (
                  <div
                    style={{
                      background: '#FFFFFF',
                      padding: 10,
                      borderRadius: 12,
                      border: '1px solid var(--color-border)',
                      display: 'inline-flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <div className="qris-badge">QRIS STATIS</div>
                    <img
                      src={device.qrisImageUrl}
                      alt={`QRIS ${device.namaToko}`}
                      style={{
                        width: 190,
                        height: 190,
                        objectFit: 'contain',
                        display: 'block',
                      }}
                    />
                    <div style={{ fontSize: 10, fontWeight: 700, color: '#0F172A' }}>
                      {device.namaToko.toUpperCase()}
                    </div>
                  </div>
                ) : (
                  <div className="qris-image-mock" style={{ width: 150, height: 150 }}>
                    <div className="qris-badge">QRIS STATIS</div>
                    <QrCode size={80} style={{ color: '#0F172A' }} />
                    <div style={{ fontSize: 9, fontWeight: 700, marginTop: 4 }}>
                      {device.namaToko.toUpperCase()}
                    </div>
                  </div>
                )}

                <div
                  style={{
                    fontSize: 'var(--text-sm)',
                    fontWeight: 700,
                    color: 'var(--color-foreground)',
                    marginTop: 4,
                  }}
                >
                  {dynamicQrDataUrl && !showStaticFallback
                    ? 'Scan untuk Bayar Nominal Otomatis'
                    : 'Tunjukkan QRIS Outlet ke Pelanggan'}
                </div>
                <div
                  style={{
                    fontSize: 'var(--text-xs)',
                    color: 'var(--color-muted-foreground)',
                    marginTop: 2,
                  }}
                >
                  {dynamicQrDataUrl && !showStaticFallback ? (
                    <>Nominal terisi otomatis saat pelanggan scan • 0% biaya gateway</>
                  ) : (
                    <>
                      Pastikan pelanggan membayar tepat{' '}
                      <strong style={{ color: 'var(--color-foreground)' }}>
                        {formatRupiah(effectiveTotal)}
                      </strong>
                    </>
                  )}
                </div>

                {dynamicQrDataUrl && device.qrisImageUrl && (
                  <button
                    type="button"
                    onClick={() => setShowStaticFallback((prev) => !prev)}
                    style={{
                      marginTop: 6,
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--color-enamel-600)',
                      fontSize: 11.5,
                      fontWeight: 700,
                      textDecoration: 'underline',
                      cursor: 'pointer',
                    }}
                  >
                    {showStaticFallback
                      ? 'Kembali ke QR Nominal Otomatis'
                      : 'Tampilkan QRIS Statis'}
                  </button>
                )}

                {!dynamicQrDataUrl && device.qrisImageUrl && (
                  <div
                    style={{
                      fontSize: 11,
                      color: 'var(--color-muted-foreground)',
                      marginTop: 6,
                      maxWidth: 320,
                      lineHeight: 1.4,
                    }}
                  >
                    Mode QRIS Statis — ingin nominal otomatis terisi? Aktifkan Payload QRIS EMVCo di Backoffice → Pengaturan Toko.
                  </div>
                )}

                {!dynamicQrDataUrl && !device.qrisImageUrl && (
                  <div
                    style={{
                      fontSize: 11,
                      color: 'var(--color-muted-foreground)',
                      marginTop: 4,
                    }}
                  >
                    Unggah gambar atau payload QRIS di Backoffice → Pengaturan Toko.
                  </div>
                )}
              </div>
            </div>
          )}
          </div>
        </div>

        <div
          className="modal-footer"
          style={{ justifyContent: 'space-between', padding: '12px 20px', flexShrink: 0 }}
        >
          <button
            type="button"
            className="btn btn-secondary"
            style={{ minHeight: 46 }}
            onClick={onClose}
          >
            Batal
          </button>
          <button
            type="button"
            className="btn btn-pay-confirm"
            onClick={handlePay}
            disabled={!validation.valid}
          >
            <CheckCircle2 size={18} strokeWidth={2.5} />
            <span>{metodeBayar === 'tunai' ? 'Selesaikan Tunai' : 'Konfirmasi QRIS'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

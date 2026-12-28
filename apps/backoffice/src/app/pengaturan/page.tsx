'use client';

// Halaman Pengaturan Profil Toko, Tampilan Struk & Upload Gambar QRIS Statis — Backoffice Diko
// Data tersinkron ke Supabase dan otomatis turun ke tablet Kasir agar tampil offline saat checkout & cetak struk.

import { useState, useEffect, useRef } from 'react';
import {
  Store,
  QrCode,
  Upload,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Save,
  Receipt,
  Coffee,
  ShoppingBag,
  Sparkles,
  WifiOff,
  MessageCircle,
  Send,
  Clock,
  ChevronDown,
  ChevronUp,
  RefreshCw,
} from 'lucide-react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {
  validateQrisPayload,
  buildDynamicQris,
  buildSampleStaticQris,
  formatRupiahFull,
} from '@kasir-pintar/core';
import { Sidebar } from '../../components/Sidebar';
import { backofficeStaffService } from '../../services/staffService';
import { whatsappService, type OwnerWaLogItem } from '../../services/whatsappService';
import type { WhatsappProviderInfo } from '../../lib/whatsappOwner';

const MAX_QRIS_BYTES = 250 * 1024;

async function compressQrisToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar QRIS.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung. Gunakan PNG atau JPG.'));
      img.onload = () => {
        const maxSide = 520;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser tidak mendukung pemrosesan gambar.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        if (dataUrl.length > MAX_QRIS_BYTES * 1.37) {
          reject(new Error('Ukuran gambar QRIS terlalu besar setelah kompresi. Gunakan gambar lebih kecil (< 250KB).'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function PengaturanPage() {
  const [namaToko, setNamaToko] = useState('');
  const [jenisUsaha, setJenisUsaha] = useState<'fnb' | 'retail'>('fnb');
  const [alamat, setAlamat] = useState('');
  const [telepon, setTelepon] = useState('');
  const [footerStruk, setFooterStruk] = useState('');
  const [qrisImageUrl, setQrisImageUrl] = useState<string>('');
  const [qrisPayload, setQrisPayload] = useState<string>('');
  const [testAmountInput, setTestAmountInput] = useState<string>('15000');
  const [dynamicPreviewUrl, setDynamicPreviewUrl] = useState<string>('');
  const [decodeInfo, setDecodeInfo] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingPayload, setIsSavingPayload] = useState(false);
  const [isDetectingPayload, setIsDetectingPayload] = useState(false);
  const [toast, setToast] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // WhatsApp Owner Auto-Notify states
  const [waOwnerPhone, setWaOwnerPhone] = useState('');
  const [waNotifyShift, setWaNotifyShift] = useState(false);
  const [waNotifyVoid, setWaNotifyVoid] = useState(false);
  const [waProviderInfo, setWaProviderInfo] = useState<WhatsappProviderInfo | null>(null);
  const [waLogs, setWaLogs] = useState<OwnerWaLogItem[]>([]);
  const [waSaving, setWaSaving] = useState(false);
  const [waTesting, setWaTesting] = useState(false);
  const [waPreviewMessage, setWaPreviewMessage] = useState('');
  const [showWaEnvGuide, setShowWaEnvGuide] = useState(false);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  const [retryingLogId, setRetryingLogId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const payloadValidation = qrisPayload.trim()
    ? validateQrisPayload(qrisPayload)
    : null;
  const parsedTestAmount = parseInt(testAmountInput.replace(/\D/g, ''), 10) || 0;

  // Generate live preview QRIS Nominal Otomatis secara lokal (100% offline via EMVCo + CRC-16)
  useEffect(() => {
    let cancelled = false;
    if (!payloadValidation?.valid || parsedTestAmount <= 0) {
      setDynamicPreviewUrl('');
      return;
    }

    try {
      const dynamic = buildDynamicQris(qrisPayload, parsedTestAmount);
      void QRCode.toDataURL(dynamic.payload, {
        width: 210,
        margin: 2,
        errorCorrectionLevel: 'M',
      })
        .then((url) => {
          if (!cancelled) setDynamicPreviewUrl(url);
        })
        .catch(() => {
          if (!cancelled) setDynamicPreviewUrl('');
        });
    } catch {
      setDynamicPreviewUrl('');
    }

    return () => {
      cancelled = true;
    };
  }, [qrisPayload, payloadValidation?.valid, parsedTestAmount]);

  const decodeQrisFromImageSource = async (src: string): Promise<string | null> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onerror = () => resolve(null);
      img.onload = async () => {
        try {
          const drawScaled = (
            maxSide: number,
            crop?: { sx: number; sy: number; sw: number; sh: number }
          ): HTMLCanvasElement | null => {
            const srcW = crop ? crop.sw : img.width;
            const srcH = crop ? crop.sh : img.height;
            const scale = Math.min(2, maxSide / Math.max(srcW, srcH, 1));
            const width = Math.max(1, Math.round(srcW * scale));
            const height = Math.max(1, Math.round(srcH * scale));
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) return null;
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, width, height);
            if (crop) {
              ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height);
            } else {
              ctx.drawImage(img, 0, 0, width, height);
            }
            return canvas;
          };

          const runJsQr = (canvas: HTMLCanvasElement, threshold?: number): string | null => {
            const ctx = canvas.getContext('2d');
            if (!ctx) return null;
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            if (threshold !== undefined) {
              const d = imageData.data;
              for (let i = 0; i < d.length; i += 4) {
                const lum = 0.299 * (d[i] ?? 0) + 0.587 * (d[i + 1] ?? 0) + 0.114 * (d[i + 2] ?? 0);
                const bw = lum < threshold ? 0 : 255;
                d[i] = bw;
                d[i + 1] = bw;
                d[i + 2] = bw;
              }
            }
            const code = jsQR(imageData.data, canvas.width, canvas.height, {
              inversionAttempts: 'attemptBoth',
            });
            return code?.data?.trim() || null;
          };

          // Pass 1: Browser native BarcodeDetector (sangat akurat untuk poster QRIS penuh di Chrome/Edge)
          type BarcodeDetectorCtor = new (opts: { formats: string[] }) => {
            detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>;
          };
          const win = window as unknown as { BarcodeDetector?: BarcodeDetectorCtor };
          if (win.BarcodeDetector) {
            try {
              const detector = new win.BarcodeDetector({ formats: ['qr_code'] });
              const found = await detector.detect(img);
              const val = found.find((item) => item.rawValue?.trim())?.rawValue?.trim();
              if (val) {
                resolve(val);
                return;
              }
            } catch {
              // lanjut ke fallback jsQR
            }
          }

          // Pass 2: jsQR pada gambar penuh beresolusi tajam
          const fullCanvas = drawScaled(1400);
          if (fullCanvas) {
            const val = runJsQr(fullCanvas);
            if (val) {
              resolve(val);
              return;
            }
          }

          // Pass 3: jsQR pada crop area tengah poster standar QRIS nasional
          const centerCrop = {
            sx: Math.round(img.width * 0.12),
            sy: Math.round(img.height * 0.2),
            sw: Math.round(img.width * 0.76),
            sh: Math.round(img.height * 0.65),
          };
          const cropCanvas = drawScaled(1200, centerCrop);
          if (cropCanvas) {
            const val = runJsQr(cropCanvas);
            if (val) {
              resolve(val);
              return;
            }
            // Pass 4: Kontras tinggi (grayscale threshold) pada crop tengah
            const valHighContrast = runJsQr(cropCanvas, 150) || runJsQr(cropCanvas, 115);
            if (valHighContrast) {
              resolve(valHighContrast);
              return;
            }
          }

          resolve(null);
        } catch {
          resolve(null);
        }
      };
      img.src = src;
    });
  };

  const decodeQrisPayloadFromFile = async (file: File): Promise<string | null> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onerror = () => resolve(null);
      reader.onload = () => {
        void decodeQrisFromImageSource(String(reader.result)).then(resolve);
      };
      reader.readAsDataURL(file);
    });
  };

  const handleDetectFromExistingImage = async () => {
    if (!qrisImageUrl) return;
    setErrorMsg('');
    setDecodeInfo('');
    setIsDetectingPayload(true);
    const decoded = await decodeQrisFromImageSource(qrisImageUrl);
    if (!decoded) {
      setIsDetectingPayload(false);
      setDecodeInfo(
        'Belum terbaca otomatis dari gambar saat ini (kemungkinan resolusi gambar terkompresi/buram). Unggah ulang poster QRIS asli resolusi tajam, tempel payload teks manual, atau klik "Muat Contoh Uji Coba".'
      );
      return;
    }

    const validation = validateQrisPayload(decoded);
    if (!validation.valid) {
      setIsDetectingPayload(false);
      setDecodeInfo(
        `QR terbaca tetapi formatnya belum sesuai standar EMVCo QRIS (${validation.error}).`
      );
      return;
    }

    setQrisPayload(decoded);
    const res = await backofficeStaffService.updateMerchantProfileAsync({
      nama_toko: namaToko || backofficeStaffService.getMerchant().nama_toko,
      jenis_usaha: jenisUsaha,
      alamat,
      telepon,
      footer_struk: footerStruk,
      qris_image_url: qrisImageUrl,
      qris_payload: decoded,
    });
    setIsDetectingPayload(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Payload terbaca tetapi gagal sinkron ke Supabase.');
      return;
    }

    setDecodeInfo(
      `QRIS EMVCo terdeteksi otomatis (${validation.merchantName} • ${validation.merchantCity}) dan langsung tersinkron ke Kasir.`
    );
    showToast('QRIS Nominal Otomatis Offline berhasil diaktifkan!');
  };

  const loadProfile = () => {
    const m = backofficeStaffService.getMerchant();
    setNamaToko(m.nama_toko);
    setJenisUsaha(m.jenis_usaha);
    setAlamat(m.alamat || '');
    setTelepon(m.telepon || '');
    setFooterStruk(m.footer_struk || 'Terima kasih telah berbelanja!');
    setQrisImageUrl(m.qris_image_url || '');
    setQrisPayload(m.qris_payload || '');
    setWaOwnerPhone(m.wa_owner_phone || '');
    setWaNotifyShift(Boolean(m.wa_notify_shift));
    setWaNotifyVoid(Boolean(m.wa_notify_void));
  };

  useEffect(() => {
    loadProfile();
    const initialMerchant = backofficeStaffService.getMerchant();
    void whatsappService.getProviderStatusAsync().then(setWaProviderInfo);
    void whatsappService.fetchLogsAsync(initialMerchant.id).then(setWaLogs);
    void backofficeStaffService.fetchFromSupabaseAsync({ includeQrisImage: true, force: true }).then((res) => {
      if (res.connected) {
        setNamaToko(res.merchant.nama_toko);
        setJenisUsaha(res.merchant.jenis_usaha);
        setAlamat(res.merchant.alamat || '');
        setTelepon(res.merchant.telepon || '');
        setFooterStruk(res.merchant.footer_struk || 'Terima kasih telah berbelanja!');
        setQrisImageUrl(res.merchant.qris_image_url || '');
        setQrisPayload(res.merchant.qris_payload || '');
        setWaOwnerPhone(res.merchant.wa_owner_phone || '');
        setWaNotifyShift(Boolean(res.merchant.wa_notify_shift));
        setWaNotifyVoid(Boolean(res.merchant.wa_notify_void));
        void whatsappService.fetchLogsAsync(res.merchant.id).then(setWaLogs);
      }
    });
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (qrisPayload.trim() && !validateQrisPayload(qrisPayload).valid) {
      setErrorMsg(
        validateQrisPayload(qrisPayload).error || 'Payload QRIS EMVCo belum valid.'
      );
      return;
    }
    setIsSaving(true);
    const res = await backofficeStaffService.updateMerchantProfileAsync({
      nama_toko: namaToko,
      jenis_usaha: jenisUsaha,
      alamat,
      telepon,
      footer_struk: footerStruk,
      qris_image_url: qrisImageUrl || null,
      qris_payload: qrisPayload.trim() || null,
    });
    setIsSaving(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Gagal menyimpan pengaturan toko.');
      return;
    }

    showToast('Pengaturan toko & QRIS tersimpan dan siap disinkronkan ke tablet Kasir.');
  };

  const handleUploadQris = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setDecodeInfo('');
    try {
      const [compressed, decoded] = await Promise.all([
        compressQrisToDataUrl(file),
        decodeQrisPayloadFromFile(file),
      ]);
      setQrisImageUrl(compressed);

      let nextPayloadToSave: string | undefined;
      if (decoded) {
        const validation = validateQrisPayload(decoded);
        if (validation.valid) {
          setQrisPayload(decoded);
          nextPayloadToSave = decoded;
          setDecodeInfo(
            `QRIS EMVCo terdeteksi otomatis (${validation.merchantName} • ${validation.merchantCity}).`
          );
        } else {
          setDecodeInfo(
            `QR terbaca namun bukan format QRIS EMVCo Indonesia (${validation.error}). Gambar tetap disimpan sebagai QRIS statis.`
          );
        }
      } else {
        setDecodeInfo(
          'Gambar tersimpan sebagai QRIS statis. Jika ingin nominal terisi otomatis, tempel string payload QRIS di kolom bawah (foto mungkin buram/miring).'
        );
      }

      const res = await backofficeStaffService.updateMerchantProfileAsync({
        nama_toko: namaToko || backofficeStaffService.getMerchant().nama_toko,
        jenis_usaha: jenisUsaha,
        alamat,
        telepon,
        footer_struk: footerStruk,
        qris_image_url: compressed,
        ...(nextPayloadToSave !== undefined ? { qris_payload: nextPayloadToSave } : {}),
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Gambar terpasang lokal, namun gagal sinkron ke cloud.');
      } else if (nextPayloadToSave) {
        showToast(
          'QRIS EMVCo terdeteksi otomatis! QRIS Nominal Otomatis Offline kini AKTIF untuk kasir.'
        );
      } else {
        showToast('Gambar QRIS Statis berhasil diunggah & tersinkron ke Kasir.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses gambar QRIS.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveQrisPayload = async () => {
    setErrorMsg('');
    setDecodeInfo('');
    const trimmed = qrisPayload.trim();
    if (trimmed) {
      const check = validateQrisPayload(trimmed);
      if (!check.valid) {
        setErrorMsg(check.error || 'Payload QRIS EMVCo tidak valid.');
        return;
      }
    }
    setIsSavingPayload(true);
    const res = await backofficeStaffService.updateMerchantProfileAsync({
      nama_toko: namaToko || backofficeStaffService.getMerchant().nama_toko,
      jenis_usaha: jenisUsaha,
      alamat,
      telepon,
      footer_struk: footerStruk,
      qris_image_url: qrisImageUrl || null,
      qris_payload: trimmed || null,
    });
    setIsSavingPayload(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Gagal menyimpan payload QRIS.');
      return;
    }
    showToast(
      trimmed
        ? 'Payload QRIS EMVCo tersimpan — Kasir siap menampilkan QR Nominal Otomatis Offline.'
        : 'Payload QRIS EMVCo dihapus. Kasir kembali memakai QRIS Statis.'
    );
  };

  const handleLoadSamplePayload = () => {
    setErrorMsg('');
    const cityGuess = alamat.split(',').pop()?.trim() || 'JAKARTA';
    const sample = buildSampleStaticQris(namaToko || 'TOKO DIKO DEMO', cityGuess);
    setQrisPayload(sample);
    setDecodeInfo(
      'Contoh QRIS EMVCo uji coba dimuat. Klik "Simpan Payload QRIS" untuk menguji di layar Kasir.'
    );
  };

  const handleRemoveQrisPayload = async () => {
    setQrisPayload('');
    setDynamicPreviewUrl('');
    setDecodeInfo('');
    const res = await backofficeStaffService.updateMerchantProfileAsync({
      nama_toko: namaToko || backofficeStaffService.getMerchant().nama_toko,
      jenis_usaha: jenisUsaha,
      alamat,
      telepon,
      footer_struk: footerStruk,
      qris_image_url: qrisImageUrl || null,
      qris_payload: null,
    });
    if (res.ok) {
      showToast('Payload QRIS EMVCo dihapus.');
    } else if (res.error) {
      setErrorMsg(res.error);
    }
  };

  const handleRemoveQris = async () => {
    setQrisImageUrl('');
    const res = await backofficeStaffService.updateMerchantProfileAsync({
      nama_toko: namaToko || backofficeStaffService.getMerchant().nama_toko,
      jenis_usaha: jenisUsaha,
      alamat,
      telepon,
      footer_struk: footerStruk,
      qris_image_url: null,
    });
    if (res.ok) {
      showToast('Gambar QRIS Statis dihapus.');
    } else if (res.error) {
      setErrorMsg(res.error);
    }
  };

  const handleSaveWaSettings = async () => {
    setErrorMsg('');
    setWaSaving(true);
    const merchant = backofficeStaffService.getMerchant();
    const res = await backofficeStaffService.updateMerchantProfileAsync({
      nama_toko: namaToko || merchant.nama_toko,
      jenis_usaha: jenisUsaha,
      alamat,
      telepon,
      footer_struk: footerStruk,
      wa_owner_phone: waOwnerPhone.trim() || null,
      wa_notify_shift: waNotifyShift,
      wa_notify_void: waNotifyVoid,
    });
    setWaSaving(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Gagal menyimpan pengaturan WhatsApp Owner.');
      return;
    }
    showToast('Pengaturan Notifikasi WhatsApp Owner berhasil disimpan.');
  };

  const handleTestWaOwner = async (mode: 'test' | 'shift_preview') => {
    setErrorMsg('');
    setWaPreviewMessage('');
    setWaTesting(true);
    const merchant = backofficeStaffService.getMerchant();
    const nowIso = new Date().toISOString();
    const openedIso = new Date(Date.now() - 8 * 3_600_000).toISOString();
    const overridePhone = waOwnerPhone.trim() || telepon.trim();

    const res =
      mode === 'test'
        ? await whatsappService.sendOwnerNotificationAsync({
            merchantId: merchant.id,
            eventType: 'test',
            namaToko: namaToko || merchant.nama_toko,
            overridePhone,
            isPreview: true,
          })
        : await whatsappService.sendOwnerNotificationAsync({
            merchantId: merchant.id,
            eventType: 'shift_close',
            namaToko: namaToko || merchant.nama_toko,
            overridePhone,
            isPreview: true,
            shiftData: {
              deviceKode: merchant.kode_perangkat || 'D1',
              kasirNama: 'Desia (Contoh)',
              dibukaPada: openedIso,
              ditutupPada: nowIso,
              kasAwal: 150000,
              totalTunai: 420000,
              totalQris: 285000,
              totalKasMasuk: 50000,
              totalKasKeluar: 20000,
              totalEkspektasi: 600000,
              kasAkhir: 600000,
              selisih: 0,
              jumlahTransaksi: 19,
              mutasiKas: [
                {
                  id: 'preview-1',
                  tipe: 'keluar',
                  nominal: 20000,
                  keterangan: 'Beli es batu',
                  waktu: nowIso,
                  kasir_nama: 'Desia',
                },
                {
                  id: 'preview-2',
                  tipe: 'masuk',
                  nominal: 50000,
                  keterangan: 'Tambah uang pecahan',
                  waktu: openedIso,
                  kasir_nama: 'Desia',
                },
              ],
            },
          });

    setWaTesting(false);
    if (res.messagePreview) {
      setWaPreviewMessage(res.messagePreview);
    }
    if (!res.ok) {
      setErrorMsg(res.error || 'Gagal mengirim notifikasi WhatsApp Owner.');
    } else if (res.status === 'simulated') {
      showToast(
        `Simulasi berhasil dicatat untuk ${res.targetPhone} (Mode Simulasi — Rp 0).`
      );
    } else {
      showToast(`Pesan WhatsApp terkirim ke ${res.targetPhone} via ${res.provider}.`);
    }

    const updatedLogs = await whatsappService.fetchLogsAsync(merchant.id);
    setWaLogs(updatedLogs);
  };

  const formatLogEventLabel = (eventType: OwnerWaLogItem['event_type']): string => {
    if (eventType === 'shift_close') return 'Tutup Shift';
    if (eventType === 'tx_void') return 'Alert Void';
    return 'Tes Kirim';
  };

  const handleRetryWaLog = async (logId: string) => {
    setErrorMsg('');
    setRetryingLogId(logId);
    const merchant = backofficeStaffService.getMerchant();
    const res = await whatsappService.retryFailedLogAsync(merchant.id, logId);
    setRetryingLogId(null);

    if (!res.ok) {
      setErrorMsg(res.error || 'Gagal mengirim ulang notifikasi WhatsApp.');
    } else if (res.status === 'simulated') {
      showToast(`Simulasi kirim ulang dicatat untuk ${res.targetPhone}.`);
    } else {
      showToast(`Pesan WhatsApp berhasil dikirim ulang ke ${res.targetPhone}.`);
    }

    const updatedLogs = await whatsappService.fetchLogsAsync(merchant.id);
    setWaLogs(updatedLogs);
  };

  const formatLogTime = (iso: string): string => {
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
    <div className="bo-layout">
      <Sidebar />

      <main className="bo-main">
        <header className="bo-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h1 className="bo-header-title">Pengaturan Toko, Struk, QRIS &amp; WA Owner</h1>
          </div>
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

          {errorMsg && (
            <div
              style={{
                marginBottom: 16,
                padding: '10px 14px',
                borderRadius: 8,
                background: 'rgba(184, 80, 75, 0.1)',
                border: '1px solid rgba(184, 80, 75, 0.3)',
                color: 'var(--color-status-gagal)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              <AlertCircle size={16} />
              <span>{errorMsg}</span>
            </div>
          )}

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
              gap: 20,
              alignItems: 'start',
            }}
          >
            {/* Kartu 1: Profil Toko & Tampilan Struk */}
            <form
              onSubmit={handleSaveSettings}
              style={{
                background: '#FFFFFF',
                border: '1px solid var(--color-border)',
                borderRadius: 12,
                padding: 20,
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingBottom: 10, borderBottom: '1px solid var(--color-border)' }}>
                <Store size={18} color="var(--color-enamel-600)" />
                <div>
                  <h2 style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-enamel-900)' }}>
                    Profil Toko &amp; Tampilan Struk 58mm
                  </h2>
                  <p style={{ fontSize: 12, color: 'var(--color-muted-foreground)' }}>
                    Informasi ini langsung tercetak di struk pelanggan &amp; pesan WhatsApp kasir.
                  </p>
                </div>
              </div>

              <div className="bo-form-group" style={{ marginBottom: 0 }}>
                <label className="bo-form-label" htmlFor="set-nama-toko">Nama Toko / Outlet *</label>
                <input
                  id="set-nama-toko"
                  type="text"
                  className="bo-form-input"
                  value={namaToko}
                  onChange={(e) => setNamaToko(e.target.value)}
                  required
                />
              </div>

              <div className="bo-form-group" style={{ marginBottom: 0 }}>
                <label className="bo-form-label">Jenis Usaha</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setJenisUsaha('fnb')}
                    style={{
                      height: 40,
                      borderRadius: 8,
                      border: jenisUsaha === 'fnb' ? '1.5px solid var(--color-enamel-900)' : '1px solid var(--color-border)',
                      background: jenisUsaha === 'fnb' ? 'var(--color-enamel-900)' : 'var(--color-latar)',
                      color: jenisUsaha === 'fnb' ? '#FFFFFF' : 'var(--color-muted-foreground)',
                      fontSize: 12.5,
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      cursor: 'pointer',
                    }}
                  >
                    <Coffee size={14} />
                    <span>F&amp;B / Kopi</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setJenisUsaha('retail')}
                    style={{
                      height: 40,
                      borderRadius: 8,
                      border: jenisUsaha === 'retail' ? '1.5px solid var(--color-enamel-900)' : '1px solid var(--color-border)',
                      background: jenisUsaha === 'retail' ? 'var(--color-enamel-900)' : 'var(--color-latar)',
                      color: jenisUsaha === 'retail' ? '#FFFFFF' : 'var(--color-muted-foreground)',
                      fontSize: 12.5,
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      cursor: 'pointer',
                    }}
                  >
                    <ShoppingBag size={14} />
                    <span>Retail / Toko</span>
                  </button>
                </div>
              </div>

              <div className="bo-form-group" style={{ marginBottom: 0 }}>
                <label className="bo-form-label" htmlFor="set-alamat">Alamat Toko</label>
                <input
                  id="set-alamat"
                  type="text"
                  className="bo-form-input"
                  placeholder="Contoh: Jl. Merdeka No. 18, Bandung"
                  value={alamat}
                  onChange={(e) => setAlamat(e.target.value)}
                />
              </div>

              <div className="bo-form-group" style={{ marginBottom: 0 }}>
                <label className="bo-form-label" htmlFor="set-telp">No. Telepon / WhatsApp Toko</label>
                <input
                  id="set-telp"
                  type="text"
                  className="bo-form-input"
                  placeholder="Contoh: 0812-3456-7890"
                  value={telepon}
                  onChange={(e) => setTelepon(e.target.value)}
                />
              </div>

              <div className="bo-form-group" style={{ marginBottom: 0 }}>
                <label className="bo-form-label" htmlFor="set-footer">Pesan Bawah Struk (Footer)</label>
                <input
                  id="set-footer"
                  type="text"
                  className="bo-form-input"
                  placeholder="Contoh: Terima kasih! IG: @kopiinsan • WiFi: kopi123"
                  value={footerStruk}
                  onChange={(e) => setFooterStruk(e.target.value)}
                />
              </div>

              {/* Pratinjau mini header & footer struk */}
              <div
                style={{
                  background: '#FFFDF8',
                  border: '1px dashed var(--color-border)',
                  borderRadius: 10,
                  padding: 14,
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11.5,
                  color: '#18181B',
                  textAlign: 'center',
                }}
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, color: 'var(--color-muted-foreground)', marginBottom: 6 }}>
                  <Receipt size={12} />
                  <span>Pratinjau Header &amp; Footer Struk 58mm</span>
                </div>
                <div style={{ fontWeight: 800, fontSize: 13 }}>{(namaToko || 'NAMA TOKO').toUpperCase()}</div>
                {alamat && <div style={{ fontSize: 11, color: '#52525B' }}>{alamat}</div>}
                {telepon && <div style={{ fontSize: 11, color: '#52525B' }}>Telp: {telepon}</div>}
                <div style={{ borderTop: '1px dashed #D4D4D8', margin: '8px 0' }} />
                <div style={{ fontSize: 11, fontWeight: 600 }}>TERIMA KASIH</div>
                <div style={{ fontSize: 10.5, color: '#52525B', marginTop: 2 }}>
                  {footerStruk || 'Terima kasih telah berbelanja!'}
                </div>
              </div>

              <button
                type="submit"
                disabled={isSaving}
                className="bo-btn bo-btn-primary"
                style={{ height: 44, justifyContent: 'center', gap: 8 }}
              >
                <Save size={15} />
                <span>{isSaving ? 'Menyimpan...' : 'Simpan Pengaturan Toko'}</span>
              </button>
            </form>

            {/* Kartu 2: Upload QRIS Statis Toko */}
            <div
              style={{
                background: '#FFFFFF',
                border: '1px solid var(--color-border)',
                borderRadius: 12,
                padding: 20,
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingBottom: 10, borderBottom: '1px solid var(--color-border)' }}>
                <QrCode size={18} color="var(--color-enamel-600)" />
                <div>
                  <h2 style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-enamel-900)' }}>
                    Gambar QRIS Statis Toko
                  </h2>
                  <p style={{ fontSize: 12, color: 'var(--color-muted-foreground)' }}>
                    Unggah QRIS merchant Anda (BCA, BRI, GoPay, Dana, dll) agar muncul di tablet kasir.
                  </p>
                </div>
              </div>

              <div
                style={{
                  border: '1.5px dashed var(--color-enamel-400)',
                  borderRadius: 12,
                  background: 'var(--color-latar)',
                  padding: 20,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 12,
                  minHeight: 260,
                  textAlign: 'center',
                }}
              >
                {qrisImageUrl ? (
                  <>
                    <div
                      style={{
                        background: '#FFFFFF',
                        padding: 12,
                        borderRadius: 12,
                        border: '1px solid var(--color-border)',
                        boxShadow: '0 4px 12px rgba(22, 52, 58, 0.08)',
                      }}
                    >
                      <img
                        src={qrisImageUrl}
                        alt="QRIS Statis Toko"
                        style={{
                          width: 200,
                          height: 200,
                          objectFit: 'contain',
                          display: 'block',
                        }}
                      />
                    </div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-enamel-900)' }}>
                      QRIS Aktif — otomatis tampil di modal bayar QRIS Kasir (offline-ready).
                    </div>
                  </>
                ) : (
                  <>
                    <QrCode size={56} color="var(--color-enamel-400)" />
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-enamel-900)' }}>
                      Belum ada gambar QRIS diunggah
                    </div>
                    <p style={{ fontSize: 12, color: 'var(--color-muted-foreground)', maxWidth: 300 }}>
                      Unggah foto / screenshot QRIS statis toko Anda (PNG/JPG). Gambar dikompresi otomatis agar tetap ringan saat kasir offline.
                    </p>
                  </>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleUploadQris}
                style={{ display: 'none' }}
              />

              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="bo-btn bo-btn-primary"
                  style={{ flex: 1, height: 42, justifyContent: 'center', gap: 8 }}
                >
                  <Upload size={15} />
                  <span>{qrisImageUrl ? 'Ganti Gambar QRIS' : 'Unggah Gambar QRIS'}</span>
                </button>

                {qrisImageUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveQris}
                    className="bo-btn bo-btn-danger"
                    style={{ height: 42, padding: '0 14px', gap: 6 }}
                  >
                    <Trash2 size={14} />
                    <span>Hapus</span>
                  </button>
                )}
              </div>

              {decodeInfo && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'var(--color-enamel-50)',
                    border: '1px solid var(--color-enamel-100)',
                    color: 'var(--color-enamel-900)',
                    fontSize: 12,
                    lineHeight: 1.45,
                  }}
                >
                  {decodeInfo}
                </div>
              )}

              {/* Bagian QRIS Nominal Otomatis Offline (EMVCo Bank Indonesia + CRC-16) */}
              <div
                style={{
                  borderTop: '1px solid var(--color-border)',
                  paddingTop: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <Sparkles size={16} color="var(--color-enamel-600)" />
                    <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--color-enamel-900)' }}>
                      QRIS Nominal Otomatis Offline (EMVCo)
                    </span>
                  </div>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '3px 9px',
                      borderRadius: 999,
                      fontSize: 11,
                      fontWeight: 700,
                      background: payloadValidation?.valid
                        ? 'var(--color-enamel-100)'
                        : 'var(--color-latar)',
                      color: payloadValidation?.valid
                        ? 'var(--color-enamel-900)'
                        : 'var(--color-muted-foreground)',
                      border: '1px solid var(--color-border)',
                    }}
                  >
                    <WifiOff size={11} />
                    <span>
                      {payloadValidation?.valid ? 'Aktif (EMVCo Valid)' : 'Belum Aktif'}
                    </span>
                  </span>
                </div>

                <p style={{ fontSize: 12, color: 'var(--color-muted-foreground)', lineHeight: 1.5 }}>
                  Tempel payload teks QRIS statis milik toko (atau unggah gambar QRIS tajam agar terbaca otomatis). Kasir akan menyisipkan nominal transaksi (Tag 54 + CRC-16) secara lokal — <strong>100% offline, 0% biaya gateway</strong>.
                </p>

                <div className="bo-form-group" style={{ marginBottom: 0 }}>
                  <label className="bo-form-label" htmlFor="set-qris-payload">
                    Payload String QRIS Statis (EMVCo)
                  </label>
                  <textarea
                    id="set-qris-payload"
                    rows={3}
                    className="bo-form-input"
                    placeholder="00020101021151...6304XXXX"
                    value={qrisPayload}
                    onChange={(e) => setQrisPayload(e.target.value)}
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 11.5,
                      lineHeight: 1.45,
                      resize: 'vertical',
                      paddingTop: 8,
                      paddingBottom: 8,
                    }}
                  />
                </div>

                {payloadValidation && !payloadValidation.valid && (
                  <div
                    style={{
                      padding: '9px 12px',
                      borderRadius: 8,
                      background: 'rgba(184, 80, 75, 0.1)',
                      border: '1px solid rgba(184, 80, 75, 0.3)',
                      color: 'var(--color-status-gagal)',
                      fontSize: 12,
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 7,
                    }}
                  >
                    <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                    <span>{payloadValidation.error}</span>
                  </div>
                )}

                {payloadValidation?.valid && (
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 10,
                      background: 'var(--color-latar)',
                      border: '1px solid var(--color-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                      <div style={{ fontSize: 12, color: 'var(--color-enamel-900)' }}>
                        Merchant: <strong>{payloadValidation.merchantName}</strong> ({payloadValidation.merchantCity})
                      </div>
                      <span style={{ fontSize: 11, color: 'var(--color-muted-foreground)' }}>
                        Tipe asal: {payloadValidation.isStatic ? 'Statis (11) → Dinamis (12)' : 'Dinamis (12)'}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                      {dynamicPreviewUrl && (
                        <div
                          style={{
                            background: '#FFFFFF',
                            padding: 8,
                            borderRadius: 10,
                            border: '1px solid var(--color-border)',
                            flexShrink: 0,
                          }}
                        >
                          <img
                            src={dynamicPreviewUrl}
                            alt="Pratinjau QRIS Nominal Otomatis"
                            style={{ width: 132, height: 132, display: 'block' }}
                          />
                        </div>
                      )}

                      <div style={{ flex: 1, minWidth: 160, display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <label htmlFor="qris-test-amount" style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--color-muted-foreground)' }}>
                          Uji Nominal QR (scan pakai m-banking/e-wallet):
                        </label>
                        <input
                          id="qris-test-amount"
                          type="number"
                          min={1}
                          step={1}
                          className="bo-form-input"
                          value={testAmountInput}
                          onChange={(e) => setTestAmountInput(e.target.value)}
                          style={{ fontFamily: 'var(--font-mono)', height: 36 }}
                        />
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {[15000, 25000, 50000].map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setTestAmountInput(String(amt))}
                              style={{
                                padding: '4px 8px',
                                borderRadius: 6,
                                border: '1px solid var(--color-border)',
                                background: '#FFFFFF',
                                fontSize: 11,
                                fontFamily: 'var(--font-mono)',
                                cursor: 'pointer',
                              }}
                            >
                              {formatRupiahFull(amt)}
                            </button>
                          ))}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--color-muted-foreground)' }}>
                          Tag 54 aktif: <strong>{formatRupiahFull(parsedTestAmount)}</strong>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {qrisImageUrl && !qrisPayload && (
                    <button
                      type="button"
                      onClick={handleDetectFromExistingImage}
                      disabled={isDetectingPayload}
                      className="bo-btn"
                      style={{
                        width: '100%',
                        height: 40,
                        justifyContent: 'center',
                        gap: 6,
                        background: 'var(--color-enamel-50)',
                        border: '1px solid var(--color-enamel-400)',
                        color: 'var(--color-enamel-900)',
                        fontSize: 12.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      <Sparkles size={14} />
                      <span>
                        {isDetectingPayload
                          ? 'Mendeteksi QRIS dari Gambar...'
                          : 'Deteksi Otomatis dari Gambar QRIS'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleSaveQrisPayload}
                    disabled={isSavingPayload || Boolean(payloadValidation && !payloadValidation.valid)}
                    className="bo-btn bo-btn-primary"
                    style={{ flex: 1, minWidth: 160, height: 40, justifyContent: 'center', gap: 6 }}
                  >
                    <Save size={14} />
                    <span>{isSavingPayload ? 'Menyimpan...' : 'Simpan Payload QRIS'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadSamplePayload}
                    className="bo-btn"
                    style={{
                      height: 40,
                      padding: '0 12px',
                      background: 'var(--color-latar)',
                      border: '1px solid var(--color-border)',
                      color: 'var(--color-enamel-900)',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Muat Contoh Uji Coba
                  </button>
                  {qrisPayload && (
                    <button
                      type="button"
                      onClick={handleRemoveQrisPayload}
                      className="bo-btn bo-btn-danger"
                      style={{ height: 40, padding: '0 12px', gap: 5 }}
                    >
                      <Trash2 size={13} />
                      <span>Hapus Payload</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Kartu 3 (Lebar Penuh): Notifikasi WhatsApp Otomatis Khusus Owner */}
          <div
            style={{
              marginTop: 20,
              background: '#FFFFFF',
              border: '1px solid var(--color-border)',
              borderRadius: 12,
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
                paddingBottom: 12,
                borderBottom: '1px solid var(--color-border)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <MessageCircle size={19} color="var(--color-enamel-600)" />
                <div>
                  <h2 style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-enamel-900)' }}>
                    Notifikasi WhatsApp Otomatis Khusus Owner (Fonnte)
                  </h2>
                  <p style={{ fontSize: 12, color: 'var(--color-muted-foreground)' }}>
                    Kirim laporan tutup shift &amp; alert pembatalan (Void) langsung ke WA Owner lewat Fonnte setelah Kasir online &amp; sinkron (100% offline-first).
                  </p>
                </div>
              </div>

              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 10px',
                  borderRadius: 999,
                  fontSize: 11.5,
                  fontWeight: 700,
                  background: waProviderInfo?.isLive
                    ? 'var(--color-enamel-100)'
                    : 'rgba(160, 106, 27, 0.12)',
                  color: waProviderInfo?.isLive ? 'var(--color-enamel-900)' : '#A06A1B',
                  border: `1px solid ${
                    waProviderInfo?.isLive ? 'var(--color-enamel-400)' : 'rgba(160, 106, 27, 0.35)'
                  }`,
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: waProviderInfo?.isLive ? 'var(--color-enamel-600)' : '#A06A1B',
                  }}
                />
                <span>{waProviderInfo?.label || 'Mode Simulasi (Rp 0)'}</span>
              </span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
                gap: 20,
                alignItems: 'start',
              }}
            >
              {/* Kolom kiri: Nomor & Toggle */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="bo-form-group" style={{ marginBottom: 0 }}>
                  <label className="bo-form-label" htmlFor="set-wa-owner-phone">
                    No. WhatsApp Owner Penerima Laporan
                  </label>
                  <input
                    id="set-wa-owner-phone"
                    type="tel"
                    className="bo-form-input"
                    placeholder="Contoh: 0812-3456-7890"
                    value={waOwnerPhone}
                    onChange={(e) => setWaOwnerPhone(e.target.value)}
                    style={{ fontFamily: 'var(--font-mono)' }}
                  />
                  <div style={{ fontSize: 11.5, color: 'var(--color-muted-foreground)', marginTop: 4 }}>
                    Kosongkan untuk otomatis memakai No. Telepon Toko ({telepon || 'belum diisi'}). Format otomatis ke kode negara 62.
                  </div>
                </div>

                {/* Toggle 1: Rekap Tutup Shift */}
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: 10,
                    background: 'var(--color-latar)',
                    border: '1px solid var(--color-border)',
                  }}
                >
                  <label className="bo-switch-label" style={{ cursor: 'pointer', alignItems: 'flex-start' }}>
                    <div
                      className={`bo-switch ${waNotifyShift ? 'active' : ''}`}
                      onClick={() => setWaNotifyShift((v) => !v)}
                      style={{ flexShrink: 0, marginTop: 2 }}
                    >
                      <div className="bo-switch-handle" />
                    </div>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-enamel-900)' }}>
                        Rekap Tutup Shift Otomatis
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--color-muted-foreground)', marginTop: 2 }}>
                        Kirim omzet Tunai/QRIS, kas masuk/keluar laci (petty cash), kas fisik, dan selisih saat kasir menutup shift.
                      </div>
                    </div>
                  </label>
                </div>

                {/* Toggle 2: Alert Void */}
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: 10,
                    background: 'var(--color-latar)',
                    border: '1px solid var(--color-border)',
                  }}
                >
                  <label className="bo-switch-label" style={{ cursor: 'pointer', alignItems: 'flex-start' }}>
                    <div
                      className={`bo-switch ${waNotifyVoid ? 'active' : ''}`}
                      onClick={() => setWaNotifyVoid((v) => !v)}
                      style={{ flexShrink: 0, marginTop: 2 }}
                    >
                      <div className="bo-switch-handle" />
                    </div>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-enamel-900)' }}>
                        Alert Pembatalan (Void) Transaksi
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--color-muted-foreground)', marginTop: 2 }}>
                        Kirim peringatan segera ke WA Owner saat ada transaksi dibatalkan beserta nominal, pelaku, dan alasan.
                      </div>
                    </div>
                  </label>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    disabled={waSaving}
                    onClick={() => void handleSaveWaSettings()}
                    className="bo-btn bo-btn-primary"
                    style={{ height: 42, gap: 6, flex: 1, minWidth: 180, justifyContent: 'center' }}
                  >
                    <Save size={15} />
                    <span>{waSaving ? 'Menyimpan...' : 'Simpan Pengaturan WA'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={waTesting}
                    onClick={() => void handleTestWaOwner('test')}
                    className="bo-btn bo-btn-secondary"
                    style={{ height: 42, gap: 6, padding: '0 14px' }}
                  >
                    <Send size={14} />
                    <span>{waTesting ? 'Mengirim...' : 'Tes Kirim WA'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={waTesting}
                    onClick={() => void handleTestWaOwner('shift_preview')}
                    className="bo-btn bo-btn-secondary"
                    style={{ height: 42, gap: 6, padding: '0 14px' }}
                  >
                    <Clock size={14} />
                    <span>Simulasi Rekap Shift</span>
                  </button>
                </div>

                {waPreviewMessage && (
                  <pre
                    style={{
                      margin: 0,
                      padding: 12,
                      borderRadius: 10,
                      background: '#FFFDF8',
                      border: '1px dashed var(--color-enamel-400)',
                      fontFamily: 'var(--font-mono)',
                      fontSize: 11.5,
                      lineHeight: 1.45,
                      color: 'var(--color-enamel-900)',
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {waPreviewMessage}
                  </pre>
                )}
              </div>

              {/* Kolom kanan: Panduan Env + Riwayat Pengiriman */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div
                  style={{
                    border: '1px solid var(--color-border)',
                    borderRadius: 10,
                    background: 'var(--color-latar)',
                    overflow: 'hidden',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setShowWaEnvGuide((v) => !v)}
                    style={{
                      width: '100%',
                      padding: '10px 14px',
                      border: 'none',
                      background: 'transparent',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: 'var(--color-enamel-900)',
                    }}
                  >
                    <span>Panduan Integrasi Fonnte (Siap Testing dalam 3 Menit)</span>
                    {showWaEnvGuide ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </button>

                  {showWaEnvGuide && (
                    <div
                      style={{
                        padding: '10px 14px 12px 14px',
                        borderTop: '1px solid var(--color-border)',
                        fontSize: 12,
                        color: 'var(--color-muted-foreground)',
                        lineHeight: 1.55,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div>
                        Tanpa token, sistem berjalan dalam <strong>Mode Simulasi (Rp 0)</strong>. Untuk mengaktifkan pengiriman WA nyata khusus ke Owner lewat <strong>Fonnte</strong>:
                      </div>
                      <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <li>Daftar / login di <strong>fonnte.com</strong>, tambah Device, lalu scan QR WhatsApp.</li>
                        <li>Salin <strong>Token</strong> dari menu Device Fonnte.</li>
                        <li>
                          Tambahkan variabel berikut di <code>apps/backoffice/.env.local</code> (lokal, lalu restart <code>next dev</code>) atau di <strong>Vercel → Backoffice → Environment Variables</strong> (produksi, lalu Redeploy):
                        </li>
                      </ol>
                      <div
                        style={{
                          padding: 10,
                          borderRadius: 8,
                          background: '#FFFFFF',
                          border: '1px solid var(--color-border)',
                          fontFamily: 'var(--font-mono)',
                          fontSize: 11,
                          color: 'var(--color-enamel-900)',
                        }}
                      >
                        <div>FONNTE_TOKEN=token_dari_fonnte</div>
                      </div>
                      <div>
                        Opsional produksi: set <code>VITE_BACKOFFICE_URL</code> di project Vercel Kasir ke domain Backoffice agar sync tutup shift &amp; void dari Kasir langsung memicu WA Fonnte.
                      </div>
                    </div>
                  )}
                </div>

                {/* Riwayat Pengiriman WA Owner */}
                <div>
                  <div
                    style={{
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: 'var(--color-enamel-900)',
                      marginBottom: 8,
                    }}
                  >
                    Riwayat Pengiriman WA Owner (Terbaru)
                  </div>

                  {waLogs.length === 0 ? (
                    <div
                      style={{
                        padding: 16,
                        borderRadius: 10,
                        border: '1px dashed var(--color-border)',
                        textAlign: 'center',
                        fontSize: 12,
                        color: 'var(--color-muted-foreground)',
                      }}
                    >
                      Belum ada riwayat notifikasi. Klik <strong>Tes Kirim WA</strong> atau <strong>Simulasi Rekap Shift</strong> untuk mencoba.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {waLogs.slice(0, 6).map((log) => {
                        const isExpanded = expandedLogId === log.id;
                        const statusColor =
                          log.status === 'failed'
                            ? '#B8504B'
                            : log.status === 'simulated'
                            ? '#A06A1B'
                            : 'var(--color-enamel-600)';
                        const statusLabel =
                          log.status === 'failed'
                            ? 'Gagal'
                            : log.status === 'simulated'
                            ? 'Simulasi'
                            : 'Terkirim';
                        return (
                          <div
                            key={log.id}
                            style={{
                              border: '1px solid var(--color-border)',
                              borderRadius: 8,
                              background: 'var(--color-latar)',
                              overflow: 'hidden',
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                              style={{
                                width: '100%',
                                padding: '8px 10px',
                                border: 'none',
                                background: 'transparent',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                                cursor: 'pointer',
                                textAlign: 'left',
                              }}
                            >
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-enamel-900)' }}>
                                  {formatLogEventLabel(log.event_type)}{' '}
                                  <span style={{ fontWeight: 500, fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--color-muted-foreground)' }}>
                                    • {log.target_phone}
                                  </span>
                                </div>
                                <div style={{ fontSize: 10.5, color: 'var(--color-muted-foreground)' }}>
                                  {formatLogTime(log.created_at)} • {log.provider}
                                </div>
                              </div>
                              <span
                                style={{
                                  fontSize: 11,
                                  fontWeight: 700,
                                  color: statusColor,
                                  flexShrink: 0,
                                }}
                              >
                                {statusLabel}
                              </span>
                            </button>
                            {isExpanded && (
                              <div
                                style={{
                                  padding: '8px 10px',
                                  borderTop: '1px solid var(--color-border)',
                                  background: '#FFFFFF',
                                }}
                              >
                                {log.error_message && (
                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      gap: 8,
                                      flexWrap: 'wrap',
                                      marginBottom: 8,
                                    }}
                                  >
                                    <div style={{ fontSize: 11, color: '#B8504B', fontWeight: 600 }}>
                                      Error: {log.error_message}
                                    </div>
                                    {log.status === 'failed' && (
                                      <button
                                        type="button"
                                        disabled={retryingLogId === log.id}
                                        onClick={() => void handleRetryWaLog(log.id)}
                                        className="bo-btn bo-btn-secondary"
                                        style={{
                                          height: 28,
                                          padding: '0 10px',
                                          fontSize: 11,
                                          fontWeight: 700,
                                          gap: 5,
                                        }}
                                      >
                                        <RefreshCw size={12} />
                                        <span>
                                          {retryingLogId === log.id
                                            ? 'Mengirim...'
                                            : 'Kirim Ulang Sekarang'}
                                        </span>
                                      </button>
                                    )}
                                  </div>
                                )}
                                <pre
                                  style={{
                                    margin: 0,
                                    fontFamily: 'var(--font-mono)',
                                    fontSize: 10.5,
                                    lineHeight: 1.4,
                                    whiteSpace: 'pre-wrap',
                                    color: 'var(--color-enamel-900)',
                                  }}
                                >
                                  {log.message_preview}
                                </pre>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

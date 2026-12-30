// Katalog Paket Langganan SaaS Diko (Digital Toko) — Integer Rupiah penuh (Rule 2.7)
// Strategi harga hasil riset kompetitor (Moka, majoo, Qasir):
// - Starter Gratis (Rp 0) dengan riwayat laporan 30 hari sebagai pintu masuk akuisisi
// - Pro Bulanan: Normal Rp 79.000 -> Promo Perintis Rp 49.000/bln (50 toko pertama)
// - Pro Tahunan: Normal Rp 790.000 -> Promo Perintis Rp 490.000/thn (hemat 2 bulan)

export type PlanTier = 'starter' | 'pro_monthly' | 'pro_yearly';
export type PaidPlanTier = 'pro_monthly' | 'pro_yearly';
export type PlanStatus = 'active' | 'past_due' | 'canceled';
export type InvoiceStatus = 'pending' | 'paid' | 'expired' | 'canceled';
export type BillingProvider = 'mayar_simulation' | 'mayar_live';

export interface SubscriptionPlanSpec {
  id: PlanTier;
  name: string;
  tagline: string;
  badge: string;
  priceNormal: number; // Rupiah penuh integer
  pricePromo: number; // Rupiah penuh integer
  periodLabel: string;
  durationDays: number | null;
  effectiveMonthly?: number;
  highlight?: boolean;
  features: string[];
  limitations?: string[];
}

export const SUBSCRIPTION_PLANS: SubscriptionPlanSpec[] = [
  {
    id: 'starter',
    name: 'DIKO Starter',
    tagline: 'Untuk UMKM rintisan yang baru beralih dari catatan manual.',
    badge: 'Gratis Selamanya',
    priceNormal: 0,
    pricePromo: 0,
    periodLabel: 'Selamanya',
    durationDays: null,
    features: [
      'Kasir POS Offline-First transaksi tanpa batas',
      'Cetak Struk 58mm & Simulator Printer Virtual',
      'QRIS Nominal Otomatis Offline (0% biaya gateway)',
      '1 perangkat kasir utama (D1)',
      'Manajemen menu dasar & Auto-SKU',
    ],
    limitations: [
      'Riwayat laporan dibatasi 30 hari terakhir',
      'Belum termasuk WA otomatis ke Owner (Fonnte)',
    ],
  },
  {
    id: 'pro_monthly',
    name: 'DIKO Pro Bulanan',
    tagline: 'Kontrol penuh laba & kas harian langsung dari WhatsApp Owner.',
    badge: 'Promo Perintis (50 Toko Pertama)',
    priceNormal: 79000,
    pricePromo: 49000,
    periodLabel: '/ bulan',
    durationDays: 30,
    highlight: true,
    features: [
      'Semua fitur DIKO Starter',
      'Laporan penjualan tanpa batas waktu & Export CSV',
      'Estimasi Laba Kotor & Margin (%) berbasis HPP',
      'Rekap Tutup Shift + Petty Cash otomatis ke WA Owner',
      'Alert Void / Pembatalan real-time ke WA Owner',
      'Akses staf 3 peran (Owner / Kepala Toko / Kasir)',
      'Tiket Dapur 58mm & dukungan multi-perangkat',
    ],
  },
  {
    id: 'pro_yearly',
    name: 'DIKO Pro Tahunan',
    tagline: 'Lebih hemat 2 bulan untuk usaha yang sudah berjalan stabil.',
    badge: 'Paling Hemat (Gratis 2 Bulan)',
    priceNormal: 790000,
    pricePromo: 490000,
    periodLabel: '/ tahun',
    durationDays: 365,
    effectiveMonthly: 40833,
    features: [
      'Semua fitur DIKO Pro Bulanan',
      'Hemat Rp 98.000/tahun dibanding bayar bulanan (~Rp 40.800/bln)',
      'Lebih hemat dari kompetitor tahunan (mulai Rp 699.000/thn)',
      'Prioritas dukungan & setup perangkat outlet',
    ],
  },
];

export function getPlanById(tier: PlanTier): SubscriptionPlanSpec {
  const found = SUBSCRIPTION_PLANS.find((plan) => plan.id === tier);
  return found || SUBSCRIPTION_PLANS[0]!;
}

export function isProPlan(tier?: string | null): boolean {
  return tier === 'pro_monthly' || tier === 'pro_yearly';
}

export function isPaidPlanTier(value: unknown): value is PaidPlanTier {
  return value === 'pro_monthly' || value === 'pro_yearly';
}

export function generateInvoiceNumber(): string {
  const now = new Date();
  const y = String(now.getFullYear());
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `INV-DKO-${y}${m}${d}-${rand}`;
}

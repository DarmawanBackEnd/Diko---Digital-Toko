// Layanan Autentikasi Pemilik Toko (Supabase Auth), Isolasi Tenant, & Mode Demo — Backoffice Diko

import { generateId, type Kategori } from '@kasir-pintar/core';
import { getSupabaseClient } from './supabaseClient';
import {
  backofficeStaffService,
  type MerchantProfile,
  type StaffMember,
} from './staffService';
import { catalogService } from './catalogService';
import { backofficeTransactionService } from './transactionService';
import { warehouseService } from './warehouseService';

export type BackofficeSessionMode = 'auth' | 'demo' | 'none';

export const STORAGE_SESSION_MODE = 'diko_bo_session_mode_v1';

const CACHE_KEYS = [
  'diko_backoffice_categories',
  'diko_backoffice_products',
  'diko_bo_transactions_v1',
  'diko_bo_shifts_v1',
  'diko_backoffice_gudang',
  'diko_backoffice_pergerakan_stok',
];

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function generatePairingCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `DKO-${num}`;
}

const SESSION_TTL_MS = 60_000;
let lastVerifiedMode: BackofficeSessionMode | null = null;
let lastVerifiedAt = 0;
let hydratedMerchantId: string | null = null;
let inFlightSessionCheck: Promise<BackofficeSessionMode> | null = null;

function resetSessionCache(): void {
  lastVerifiedMode = null;
  lastVerifiedAt = 0;
  hydratedMerchantId = null;
  inFlightSessionCheck = null;
}

export function clearMerchantLocalCaches(): void {
  if (!isBrowser()) return;
  for (const key of CACHE_KEYS) {
    localStorage.removeItem(key);
  }
  resetSessionCache();
}

export function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('already registered') || lower.includes('user already exists')) {
    return 'Email ini sudah terdaftar. Silakan masuk di halaman Login.';
  }
  if (lower.includes('invalid login credentials')) {
    return 'Email atau kata sandi salah. Periksa kembali lalu coba lagi.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Email Anda belum diverifikasi. Cek kotak masuk / spam atau kirim ulang email verifikasi.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.';
  }
  if (lower.includes('password') && lower.includes('least')) {
    return 'Kata sandi minimal 6 karakter.';
  }
  if (lower.includes('invalid email')) {
    return 'Format alamat email tidak valid.';
  }
  return message;
}

function buildStarterCategories(merchantId: string, jenisUsaha: 'fnb' | 'retail'): Kategori[] {
  const now = new Date().toISOString();
  const names =
    jenisUsaha === 'fnb'
      ? ['Minuman', 'Makanan', 'Snack']
      : ['Produk Utama', 'Aksesoris', 'Lainnya'];
  return names.map((nama, idx) => ({
    id: generateId(),
    merchant_id: merchantId,
    nama,
    urutan: idx + 1,
    updated_at: now,
    deleted_at: null,
  }));
}

async function hydrateAuthenticatedMerchant(
  userId: string,
  userEmail: string,
  options?: { backgroundSync?: boolean }
): Promise<MerchantProfile | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const currentLocal = backofficeStaffService.getMerchant();
  const needQrisImg = !currentLocal.qris_image_url;

  interface MerchantRowShape {
    id: string;
    auth_user_id: string | null;
    nama: string;
    jenis_usaha: string | null;
    alamat: string | null;
    telepon: string | null;
    footer_struk: string | null;
    qris_image_url?: string | null;
    qris_payload: string | null;
    email_owner: string | null;
    kode_pairing: string;
    created_at: string | null;
  }

  // 1. Cari merchant berdasarkan auth_user_id
  const qByAuth = needQrisImg
    ? supabase
        .from('merchant')
        .select(
          'id, auth_user_id, nama, jenis_usaha, alamat, telepon, footer_struk, qris_image_url, qris_payload, email_owner, kode_pairing, created_at'
        )
        .eq('auth_user_id', userId)
        .maybeSingle()
    : supabase
        .from('merchant')
        .select(
          'id, auth_user_id, nama, jenis_usaha, alamat, telepon, footer_struk, qris_payload, email_owner, kode_pairing, created_at'
        )
        .eq('auth_user_id', userId)
        .maybeSingle();
  const resByAuth = await qByAuth;
  let mRow = resByAuth.data as MerchantRowShape | null;

  // 2. Fallback cari lewat email_owner lalu backfill auth_user_id
  if (!mRow && userEmail) {
    const qByEmail = needQrisImg
      ? supabase
          .from('merchant')
          .select(
            'id, auth_user_id, nama, jenis_usaha, alamat, telepon, footer_struk, qris_image_url, qris_payload, email_owner, kode_pairing, created_at'
          )
          .eq('email_owner', userEmail)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
      : supabase
          .from('merchant')
          .select(
            'id, auth_user_id, nama, jenis_usaha, alamat, telepon, footer_struk, qris_payload, email_owner, kode_pairing, created_at'
          )
          .eq('email_owner', userEmail)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
    const resByEmail = await qByEmail;
    const byEmail = resByEmail.data as MerchantRowShape | null;

    if (byEmail) {
      mRow = byEmail;
      if (!byEmail.auth_user_id) {
        await supabase
          .from('merchant')
          .update({ auth_user_id: userId })
          .eq('id', byEmail.id);
      }
    }
  }

  if (!mRow) return null;

  const isDifferentMerchant = currentLocal.id !== mRow.id;

  const profile: MerchantProfile = {
    id: String(mRow.id),
    nama_toko: String(mRow.nama),
    jenis_usaha: (mRow.jenis_usaha as 'fnb' | 'retail') || 'fnb',
    alamat: mRow.alamat ? String(mRow.alamat) : undefined,
    telepon: mRow.telepon ? String(mRow.telepon) : undefined,
    footer_struk: mRow.footer_struk ? String(mRow.footer_struk) : undefined,
    qris_image_url:
      mRow.qris_image_url !== undefined
        ? mRow.qris_image_url
          ? String(mRow.qris_image_url)
          : undefined
        : isDifferentMerchant
        ? undefined
        : currentLocal.qris_image_url,
    qris_payload: mRow.qris_payload ? String(mRow.qris_payload) : undefined,
    email_owner: String(mRow.email_owner || userEmail),
    kode_perangkat: 'D1',
    nama_perangkat: 'Kasir Utama (D1)',
    kode_pairing: String(mRow.kode_pairing),
    terdaftar_pada: String(mRow.created_at || new Date().toISOString()),
  };

  backofficeStaffService.saveMerchant(profile);
  if (isBrowser()) {
    localStorage.setItem(STORAGE_SESSION_MODE, 'auth');
  }

  if (isDifferentMerchant) {
    clearMerchantLocalCaches();
  }

  hydratedMerchantId = profile.id;
  lastVerifiedMode = 'auth';
  lastVerifiedAt = Date.now();

  const syncTask = Promise.all([
    backofficeStaffService.fetchFromSupabaseAsync({ includeQrisImage: false }),
    catalogService.fetchCatalogFromSupabaseAsync(),
    backofficeTransactionService.fetchTransactionsFromSupabase(),
    backofficeTransactionService.fetchShiftsFromSupabase(),
    warehouseService.fetchStockMovementsFromSupabaseAsync(),
  ]);

  if (options?.backgroundSync && !isDifferentMerchant) {
    void syncTask;
  } else {
    await syncTask;
  }

  return profile;
}

export const authService = {
  getSessionMode(): BackofficeSessionMode {
    if (!isBrowser()) return 'none';
    const raw = localStorage.getItem(STORAGE_SESSION_MODE);
    if (raw === 'auth' || raw === 'demo') return raw;
    return 'none';
  },

  async signUpOwnerWithMerchant(input: {
    namaPemilik: string;
    email: string;
    password: string;
    namaToko: string;
    jenisUsaha: 'fnb' | 'retail';
    alamat?: string;
    pinOwner: string;
  }): Promise<
    | {
        ok: true;
        needsEmailVerification: boolean;
        merchant: MerchantProfile;
        owner: StaffMember;
      }
    | { ok: false; error: string }
  > {
    const namaPemilik = input.namaPemilik.trim();
    const email = input.email.trim().toLowerCase();
    const password = input.password;
    const namaToko = input.namaToko.trim();
    const alamat = input.alamat?.trim() || undefined;
    const pinOwner = input.pinOwner.trim();

    if (!namaPemilik) return { ok: false, error: 'Nama pemilik wajib diisi.' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { ok: false, error: 'Masukkan alamat email aktif yang valid (misal: nama@toko.id).' };
    }
    if (password.length < 6) {
      return { ok: false, error: 'Kata sandi minimal 6 karakter.' };
    }
    if (!namaToko) return { ok: false, error: 'Nama toko / outlet wajib diisi.' };
    if (!/^\d{4}$/.test(pinOwner)) {
      return { ok: false, error: 'PIN Owner harus terdiri dari tepat 4 digit angka.' };
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      return { ok: false, error: 'Konfigurasi Supabase belum tersedia di lingkungan ini.' };
    }

    const redirectUrl = isBrowser() ? `${window.location.origin}/masuk?verified=1` : undefined;
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: redirectUrl,
        data: {
          nama_pemilik: namaPemilik,
          nama_toko: namaToko,
        },
      },
    });

    if (error) {
      return { ok: false, error: translateAuthError(error.message) };
    }

    if (!data.user || (Array.isArray(data.user.identities) && data.user.identities.length === 0)) {
      return {
        ok: false,
        error: 'Email ini sudah terdaftar. Silakan masuk di halaman Login.',
      };
    }

    const now = new Date().toISOString();
    const merchantId = generateId();
    const ownerId = generateId();
    const kodePairing = generatePairingCode();

    const { error: merchantErr } = await supabase.from('merchant').upsert(
      {
        id: merchantId,
        auth_user_id: data.user.id,
        nama: namaToko,
        jenis_usaha: input.jenisUsaha,
        alamat: alamat || null,
        email_owner: email,
        kode_pairing: kodePairing,
      },
      { onConflict: 'id' }
    );

    if (merchantErr) {
      return { ok: false, error: `Gagal membuat profil toko: ${merchantErr.message}` };
    }

    const { error: ownerErr } = await supabase.from('pengguna').upsert(
      {
        id: ownerId,
        merchant_id: merchantId,
        nama: namaPemilik,
        email,
        pin_hash: pinOwner,
        peran: 'owner',
        aktif: true,
        is_primary_owner: true,
      },
      { onConflict: 'id' }
    );

    if (ownerErr) {
      return { ok: false, error: `Gagal menyimpan akun Owner: ${ownerErr.message}` };
    }

    const starterCategories = buildStarterCategories(merchantId, input.jenisUsaha);
    await supabase.from('kategori').upsert(
      starterCategories.map((c) => ({
        id: c.id,
        merchant_id: c.merchant_id,
        nama: c.nama,
        urutan: c.urutan,
        updated_at: c.updated_at,
        deleted_at: null,
      })),
      { onConflict: 'id' }
    );

    const merchant: MerchantProfile = {
      id: merchantId,
      nama_toko: namaToko,
      jenis_usaha: input.jenisUsaha,
      alamat,
      email_owner: email,
      kode_perangkat: 'D1',
      nama_perangkat: 'Kasir Utama (D1)',
      kode_pairing: kodePairing,
      terdaftar_pada: now,
    };

    const owner: StaffMember = {
      id: ownerId,
      nama: namaPemilik,
      email,
      peran: 'owner',
      pin: pinOwner,
      aktif: true,
      isPrimaryOwner: true,
      dibuat_pada: now,
    };

    backofficeStaffService.saveMerchant(merchant);
    backofficeStaffService.saveStaffList([owner]);
    clearMerchantLocalCaches();

    if (isBrowser()) {
      localStorage.setItem('diko_backoffice_categories', JSON.stringify(starterCategories));
      if (data.session) {
        localStorage.setItem(STORAGE_SESSION_MODE, 'auth');
      } else {
        localStorage.removeItem(STORAGE_SESSION_MODE);
      }
    }

    return {
      ok: true,
      needsEmailVerification: !data.session,
      merchant,
      owner,
    };
  },

  async signInOwner(
    email: string,
    password: string
  ): Promise<
    | { ok: true; merchant: MerchantProfile }
    | { ok: false; error: string; unconfirmedEmail?: string }
  > {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      return { ok: false, error: 'Email dan kata sandi wajib diisi.' };
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      return { ok: false, error: 'Konfigurasi Supabase belum tersedia.' };
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (error) {
      const isUnconfirmed = error.message.toLowerCase().includes('email not confirmed');
      return {
        ok: false,
        error: translateAuthError(error.message),
        unconfirmedEmail: isUnconfirmed ? cleanEmail : undefined,
      };
    }

    if (!data.user) {
      return { ok: false, error: 'Gagal memuat data pengguna. Coba ulangi beberapa saat lagi.' };
    }

    const merchant = await hydrateAuthenticatedMerchant(data.user.id, data.user.email || cleanEmail);
    if (!merchant) {
      return {
        ok: false,
        error: 'Akun login valid, namun data toko tidak ditemukan. Silakan daftar toko baru.',
      };
    }

    return { ok: true, merchant };
  },

  async resendVerificationEmail(email: string): Promise<{ ok: boolean; error?: string }> {
    const supabase = getSupabaseClient();
    if (!supabase) return { ok: false, error: 'Supabase belum terkonfigurasi.' };
    const redirectUrl = isBrowser() ? `${window.location.origin}/masuk?verified=1` : undefined;
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: redirectUrl },
    });
    if (error) return { ok: false, error: translateAuthError(error.message) };
    return { ok: true };
  },

  enterDemoMode(): MerchantProfile {
    clearMerchantLocalCaches();
    const { merchant } = backofficeStaffService.resetToDemoStore();
    if (isBrowser()) {
      localStorage.setItem(STORAGE_SESSION_MODE, 'demo');
    }
    lastVerifiedMode = 'demo';
    lastVerifiedAt = Date.now();
    return merchant;
  },

  async signOut(): Promise<void> {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    if (isBrowser()) {
      localStorage.removeItem(STORAGE_SESSION_MODE);
    }
    clearMerchantLocalCaches();
  },

  async checkSessionAsync(force = false): Promise<BackofficeSessionMode> {
    if (!isBrowser()) return 'none';

    const now = Date.now();
    if (!force && lastVerifiedMode && now - lastVerifiedAt < SESSION_TTL_MS) {
      return lastVerifiedMode;
    }

    if (inFlightSessionCheck) {
      return inFlightSessionCheck;
    }

    const storedMode = localStorage.getItem(STORAGE_SESSION_MODE);
    const localMerchant = backofficeStaffService.getMerchant();

    inFlightSessionCheck = (async () => {
      try {
        const supabase = getSupabaseClient();
        if (supabase) {
          const { data } = await supabase.auth.getSession();
          const session = data.session;
          if (session?.user) {
            if (hydratedMerchantId && hydratedMerchantId === localMerchant.id) {
              lastVerifiedMode = 'auth';
              lastVerifiedAt = Date.now();
              return 'auth' as const;
            }

            if (storedMode === 'auth' && localMerchant.id && localMerchant.email_owner) {
              // Segera izinkan akses dari cache lokal & segarkan data di background
              lastVerifiedMode = 'auth';
              lastVerifiedAt = Date.now();
              void hydrateAuthenticatedMerchant(session.user.id, session.user.email || '', {
                backgroundSync: true,
              });
              return 'auth' as const;
            }

            const merchant = await hydrateAuthenticatedMerchant(
              session.user.id,
              session.user.email || ''
            );
            if (merchant) return 'auth' as const;
          }
        }

        if (storedMode === 'demo') {
          lastVerifiedMode = 'demo';
          lastVerifiedAt = Date.now();
          return 'demo' as const;
        }

        lastVerifiedMode = 'none';
        lastVerifiedAt = Date.now();
        return 'none' as const;
      } finally {
        inFlightSessionCheck = null;
      }
    })();

    return inFlightSessionCheck;
  },
};

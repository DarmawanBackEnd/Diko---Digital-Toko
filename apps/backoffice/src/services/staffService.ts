// Layanan Manajemen Akun Toko (Owner Onboarding), Staf 3 Peran & Kode Pairing Perangkat — Backoffice Diko
// Menerapkan aturan AGENTS.md: Master data staf & PIN dikelola di Backoffice lalu mengalir 1 arah ke perangkat kasir.

import { generateId, type PeranPengguna } from '@kasir-pintar/core';
import { getSupabaseClient, DEFAULT_MERCHANT_UUID } from './supabaseClient';
import type { PlanStatus, PlanTier } from '../lib/subscriptionPlans';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface StaffMember {
  id: string;
  nama: string;
  email?: string;
  peran: PeranPengguna;
  pin: string;
  aktif: boolean;
  isPrimaryOwner?: boolean;
  dibuat_pada: string;
}

export interface MerchantProfile {
  id: string;
  nama_toko: string;
  jenis_usaha: 'fnb' | 'retail';
  alamat?: string;
  telepon?: string;
  footer_struk?: string;
  qris_image_url?: string;
  qris_payload?: string;
  wa_owner_phone?: string;
  wa_notify_shift?: boolean;
  wa_notify_void?: boolean;
  plan_tier?: PlanTier;
  plan_status?: PlanStatus;
  plan_active_until?: string | null;
  email_owner: string;
  kode_perangkat: string;
  nama_perangkat: string;
  kode_pairing: string;
  terdaftar_pada: string;
}

const STORAGE_MERCHANT_KEY = 'diko_merchant_profile_v1';
const STORAGE_STAFF_KEY = 'diko_staff_members_v1';

const DEFAULT_MERCHANT: MerchantProfile = {
  id: DEFAULT_MERCHANT_UUID,
  nama_toko: 'Diko Coffee & Eatery',
  jenis_usaha: 'fnb',
  alamat: 'Outlet Pusat — Jakarta',
  telepon: '0812-3456-7890',
  footer_struk: 'Terima kasih telah berbelanja di Diko!',
  email_owner: 'budi@dikokopi.id',
  kode_perangkat: 'D1',
  nama_perangkat: 'Outlet Utama (D1)',
  kode_pairing: 'DKO-8492',
  terdaftar_pada: '2026-12-01T08:00:00.000Z',
};

const DEFAULT_STAFF: StaffMember[] = [
  {
    id: '01950000-0000-7000-8000-000000000101',
    nama: 'Budi Santoso',
    email: 'budi@dikokopi.id',
    peran: 'owner',
    pin: '5678',
    aktif: true,
    isPrimaryOwner: true,
    dibuat_pada: '2026-12-01T08:00:00.000Z',
  },
  {
    id: '01950000-0000-7000-8000-000000000102',
    nama: 'Raka Pratama',
    peran: 'manager',
    pin: '2468',
    aktif: true,
    dibuat_pada: '2026-12-02T09:00:00.000Z',
  },
  {
    id: '01950000-0000-7000-8000-000000000103',
    nama: 'Desia Putri',
    peran: 'kasir',
    pin: '1234',
    aktif: true,
    dibuat_pada: '2026-12-02T09:15:00.000Z',
  },
];

const STAFF_FETCH_TTL_MS = 30_000;
let lastStaffFetchAt = 0;
let lastStaffMerchantId: string | null = null;
let inFlightStaffFetch: Promise<{
  merchant: MerchantProfile;
  staff: StaffMember[];
  connected: boolean;
}> | null = null;

function invalidateStaffCache(): void {
  lastStaffFetchAt = 0;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function generatePairingCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `DKO-${num}`;
}

export const backofficeStaffService = {
  getMerchant(): MerchantProfile {
    if (!isBrowser()) return DEFAULT_MERCHANT;
    try {
      const raw = localStorage.getItem(STORAGE_MERCHANT_KEY);
      if (raw) return JSON.parse(raw) as MerchantProfile;
    } catch {
      // fallback ke default
    }
    localStorage.setItem(STORAGE_MERCHANT_KEY, JSON.stringify(DEFAULT_MERCHANT));
    return DEFAULT_MERCHANT;
  },

  saveMerchant(profile: MerchantProfile): MerchantProfile {
    if (isBrowser()) {
      localStorage.setItem(STORAGE_MERCHANT_KEY, JSON.stringify(profile));
    }
    return profile;
  },

  getStaffList(): StaffMember[] {
    if (!isBrowser()) return DEFAULT_STAFF;
    try {
      const raw = localStorage.getItem(STORAGE_STAFF_KEY);
      if (raw) return JSON.parse(raw) as StaffMember[];
    } catch {
      // fallback ke default
    }
    localStorage.setItem(STORAGE_STAFF_KEY, JSON.stringify(DEFAULT_STAFF));
    return DEFAULT_STAFF;
  },

  saveStaffList(list: StaffMember[]): void {
    if (isBrowser()) {
      localStorage.setItem(STORAGE_STAFF_KEY, JSON.stringify(list));
    }
  },

  /**
   * Registrasi toko baru: pendaftar pertama OTOMATIS menjadi Owner (Pemilik)
   * dengan PIN Owner 4 digit dan kode perangkat default D1.
   */
  registerMerchantAsOwner(input: {
    namaPemilik: string;
    email: string;
    namaToko: string;
    jenisUsaha: 'fnb' | 'retail';
    pinOwner: string;
  }): { ok: true; merchant: MerchantProfile; owner: StaffMember } | { ok: false; error: string } {
    const namaPemilik = input.namaPemilik.trim();
    const email = input.email.trim();
    const namaToko = input.namaToko.trim();
    const pinOwner = input.pinOwner.trim();

    if (!namaPemilik) return { ok: false, error: 'Nama pemilik wajib diisi.' };
    if (!email) return { ok: false, error: 'Email atau No. WhatsApp wajib diisi.' };
    if (!namaToko) return { ok: false, error: 'Nama toko / outlet wajib diisi.' };
    if (!/^\d{4}$/.test(pinOwner)) {
      return { ok: false, error: 'PIN Owner harus terdiri dari tepat 4 digit angka.' };
    }

    const now = new Date().toISOString();
    const merchantId = generateId();
    const ownerId = generateId();
    const merchant: MerchantProfile = {
      id: merchantId,
      nama_toko: namaToko,
      jenis_usaha: input.jenisUsaha,
      email_owner: email,
      kode_perangkat: 'D1',
      nama_perangkat: 'Kasir Utama (D1)',
      kode_pairing: generatePairingCode(),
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

    this.saveMerchant(merchant);
    this.saveStaffList([owner]);

    const supabase = getSupabaseClient();
    if (supabase) {
      void (async () => {
        const { error: mErr } = await supabase.from('merchant').upsert(
          {
            id: merchantId,
            nama: namaToko,
            jenis_usaha: input.jenisUsaha,
            email_owner: email,
            kode_pairing: merchant.kode_pairing,
          },
          { onConflict: 'id' }
        );
        if (mErr) return;
        await supabase.from('pengguna').upsert(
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
      })();
    }

    return { ok: true, merchant, owner };
  },

  addStaff(input: {
    nama: string;
    peran: PeranPengguna;
    pin: string;
    email?: string;
  }): { ok: true; staff: StaffMember } | { ok: false; error: string } {
    const nama = input.nama.trim();
    const pin = input.pin.trim();
    if (!nama) return { ok: false, error: 'Nama panggilan staf wajib diisi.' };
    if (!/^\d{4}$/.test(pin)) {
      return { ok: false, error: 'PIN kasir harus terdiri dari 4 digit angka.' };
    }

    const list = this.getStaffList();
    const duplicate = list.find((s) => s.aktif && s.pin === pin);
    if (duplicate) {
      return {
        ok: false,
        error: `PIN ${pin} sudah digunakan oleh ${duplicate.nama}. Gunakan PIN unik lain.`,
      };
    }

    const newStaff: StaffMember = {
      id: generateId(),
      nama,
      email: input.email?.trim() || undefined,
      peran: input.peran,
      pin,
      aktif: true,
      dibuat_pada: new Date().toISOString(),
    };

    this.saveStaffList([...list, newStaff]);

    void this.syncStaffToSupabaseAsync(newStaff);

    return { ok: true, staff: newStaff };
  },

  async syncStaffToSupabaseAsync(
    staff: StaffMember
  ): Promise<{ synced: boolean; error?: string }> {
    const supabase = getSupabaseClient();
    if (!supabase || !UUID_REGEX.test(staff.id)) {
      return { synced: false };
    }
    const merchant = this.getMerchant();
    const merchantId = UUID_REGEX.test(merchant.id) ? merchant.id : DEFAULT_MERCHANT_UUID;
    const { error } = await supabase.from('pengguna').upsert(
      {
        id: staff.id,
        merchant_id: merchantId,
        nama: staff.nama,
        email: staff.email || null,
        pin_hash: staff.pin,
        peran: staff.peran,
        aktif: staff.aktif,
        is_primary_owner: Boolean(staff.isPrimaryOwner),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
    if (error) {
      return { synced: false, error: error.message };
    }
    return { synced: true };
  },

  async syncPairingCodeToSupabaseAsync(
    kodePairing: string
  ): Promise<{ synced: boolean; error?: string }> {
    const supabase = getSupabaseClient();
    if (!supabase) return { synced: false };
    const merchant = this.getMerchant();
    const merchantId = UUID_REGEX.test(merchant.id) ? merchant.id : DEFAULT_MERCHANT_UUID;
    const { error } = await supabase
      .from('merchant')
      .update({ kode_pairing: kodePairing })
      .eq('id', merchantId);
    if (error) return { synced: false, error: error.message };
    return { synced: true };
  },

  updateStaff(
    id: string,
    patch: { nama?: string; peran?: PeranPengguna; pin?: string; aktif?: boolean }
  ): { ok: true; staff: StaffMember } | { ok: false; error: string } {
    const list = this.getStaffList();
    const target = list.find((s) => s.id === id);
    if (!target) return { ok: false, error: 'Data staf tidak ditemukan.' };

    if (target.isPrimaryOwner && patch.aktif === false) {
      return { ok: false, error: 'Akun Owner utama tidak dapat dinonaktifkan.' };
    }

    const nextPin = patch.pin !== undefined ? patch.pin.trim() : target.pin;
    if (!/^\d{4}$/.test(nextPin)) {
      return { ok: false, error: 'PIN kasir harus terdiri dari 4 digit angka.' };
    }

    const nextAktif = patch.aktif !== undefined ? patch.aktif : target.aktif;
    if (nextAktif) {
      const duplicate = list.find((s) => s.id !== id && s.aktif && s.pin === nextPin);
      if (duplicate) {
        return {
          ok: false,
          error: `PIN ${nextPin} sudah dipakai oleh ${duplicate.nama}.`,
        };
      }
    }

    const updated: StaffMember = {
      ...target,
      nama: patch.nama !== undefined ? patch.nama.trim() || target.nama : target.nama,
      peran: target.isPrimaryOwner ? 'owner' : patch.peran ?? target.peran,
      pin: nextPin,
      aktif: nextAktif,
    };

    this.saveStaffList(list.map((s) => (s.id === id ? updated : s)));

    void this.syncStaffToSupabaseAsync(updated);

    return { ok: true, staff: updated };
  },

  regeneratePairingCode(): MerchantProfile {
    const merchant = this.getMerchant();
    const updated: MerchantProfile = {
      ...merchant,
      kode_pairing: generatePairingCode(),
    };
    this.saveMerchant(updated);

    void this.syncPairingCodeToSupabaseAsync(updated.kode_pairing);

    return updated;
  },

  async fetchFromSupabaseAsync(options?: {
    includeQrisImage?: boolean;
    force?: boolean;
  }): Promise<{
    merchant: MerchantProfile;
    staff: StaffMember[];
    connected: boolean;
  }> {
    const currentMerchant = this.getMerchant();
    const currentStaff = this.getStaffList();
    const supabase = getSupabaseClient();
    if (!supabase) {
      return { merchant: currentMerchant, staff: currentStaff, connected: false };
    }

    const merchantId = UUID_REGEX.test(currentMerchant.id)
      ? currentMerchant.id
      : DEFAULT_MERCHANT_UUID;
    const includeQrisImage = Boolean(options?.includeQrisImage) || !currentMerchant.qris_image_url;
    const force = Boolean(options?.force);

    if (
      !force &&
      !includeQrisImage &&
      lastStaffMerchantId === merchantId &&
      Date.now() - lastStaffFetchAt < STAFF_FETCH_TTL_MS
    ) {
      return { merchant: currentMerchant, staff: currentStaff, connected: true };
    }

    if (inFlightStaffFetch && !force) {
      return inFlightStaffFetch;
    }

    interface MerchantSelectRow {
      id: string;
      nama: string;
      jenis_usaha: string | null;
      alamat: string | null;
      telepon: string | null;
      footer_struk: string | null;
      qris_image_url?: string | null;
      qris_payload: string | null;
      wa_owner_phone: string | null;
      wa_notify_shift: boolean | null;
      wa_notify_void: boolean | null;
      plan_tier: string | null;
      plan_status: string | null;
      plan_active_until: string | null;
      email_owner: string | null;
      kode_pairing: string | null;
      created_at: string | null;
    }

    const task = (async () => {
      try {
        const merchantQuery = includeQrisImage
          ? supabase
              .from('merchant')
              .select(
                'id, nama, jenis_usaha, alamat, telepon, footer_struk, qris_image_url, qris_payload, wa_owner_phone, wa_notify_shift, wa_notify_void, plan_tier, plan_status, plan_active_until, email_owner, kode_pairing, created_at'
              )
              .eq('id', merchantId)
              .maybeSingle()
          : supabase
              .from('merchant')
              .select(
                'id, nama, jenis_usaha, alamat, telepon, footer_struk, qris_payload, wa_owner_phone, wa_notify_shift, wa_notify_void, plan_tier, plan_status, plan_active_until, email_owner, kode_pairing, created_at'
              )
              .eq('id', merchantId)
              .maybeSingle();

        const [merchantRes, { data: pRows }] = await Promise.all([
          merchantQuery,
          supabase
            .from('pengguna')
            .select('id, nama, email, pin_hash, peran, aktif, is_primary_owner, updated_at')
            .eq('merchant_id', merchantId)
            .order('is_primary_owner', { ascending: false }),
        ]);

        const mRow = merchantRes.data as MerchantSelectRow | null;

        let nextMerchant = currentMerchant;
        if (mRow) {
          nextMerchant = {
            ...currentMerchant,
            id: mRow.id,
            nama_toko: mRow.nama,
            jenis_usaha: (mRow.jenis_usaha as 'fnb' | 'retail') || 'fnb',
            alamat: mRow.alamat ?? currentMerchant.alamat,
            telepon: mRow.telepon ?? currentMerchant.telepon,
            footer_struk: mRow.footer_struk ?? currentMerchant.footer_struk,
            qris_image_url:
              mRow.qris_image_url !== undefined
                ? mRow.qris_image_url ?? undefined
                : currentMerchant.qris_image_url,
            qris_payload: mRow.qris_payload ?? undefined,
            wa_owner_phone: mRow.wa_owner_phone ?? undefined,
            wa_notify_shift: Boolean(mRow.wa_notify_shift),
            wa_notify_void: Boolean(mRow.wa_notify_void),
            plan_tier:
              mRow.plan_tier === 'pro_monthly' || mRow.plan_tier === 'pro_yearly'
                ? mRow.plan_tier
                : 'starter',
            plan_status:
              mRow.plan_status === 'past_due' || mRow.plan_status === 'canceled'
                ? mRow.plan_status
                : 'active',
            plan_active_until: mRow.plan_active_until ?? null,
            email_owner: mRow.email_owner || currentMerchant.email_owner,
            kode_pairing: mRow.kode_pairing || currentMerchant.kode_pairing,
            terdaftar_pada: mRow.created_at || currentMerchant.terdaftar_pada,
          };
          this.saveMerchant(nextMerchant);
        }

        let nextStaff = currentStaff;
        if (pRows && pRows.length > 0) {
          nextStaff = pRows.map((r) => ({
            id: r.id,
            nama: r.nama,
            email: r.email || undefined,
            peran: r.peran as PeranPengguna,
            pin: r.pin_hash,
            aktif: Boolean(r.aktif),
            isPrimaryOwner: Boolean(r.is_primary_owner),
            dibuat_pada: r.updated_at || new Date().toISOString(),
          }));
          this.saveStaffList(nextStaff);
        }

        lastStaffMerchantId = merchantId;
        lastStaffFetchAt = Date.now();
        return { merchant: nextMerchant, staff: nextStaff, connected: Boolean(mRow) };
      } finally {
        inFlightStaffFetch = null;
      }
    })();

    inFlightStaffFetch = task;
    return task;
  },

  async updateMerchantProfileAsync(patch: {
    nama_toko: string;
    jenis_usaha: 'fnb' | 'retail';
    alamat?: string;
    telepon?: string;
    footer_struk?: string;
    qris_image_url?: string | null;
    qris_payload?: string | null;
    wa_owner_phone?: string | null;
    wa_notify_shift?: boolean;
    wa_notify_void?: boolean;
  }): Promise<{ ok: boolean; merchant: MerchantProfile; error?: string }> {
    const current = this.getMerchant();
    const namaToko = patch.nama_toko.trim();
    if (!namaToko) {
      return { ok: false, merchant: current, error: 'Nama toko wajib diisi.' };
    }

    const nextQris =
      patch.qris_image_url === undefined
        ? current.qris_image_url
        : patch.qris_image_url || undefined;

    const nextQrisPayload =
      patch.qris_payload === undefined
        ? current.qris_payload
        : patch.qris_payload?.trim() || undefined;

    const nextWaOwnerPhone =
      patch.wa_owner_phone === undefined
        ? current.wa_owner_phone
        : patch.wa_owner_phone?.trim() || undefined;

    const nextWaNotifyShift =
      patch.wa_notify_shift === undefined
        ? Boolean(current.wa_notify_shift)
        : Boolean(patch.wa_notify_shift);

    const nextWaNotifyVoid =
      patch.wa_notify_void === undefined
        ? Boolean(current.wa_notify_void)
        : Boolean(patch.wa_notify_void);

    const updated: MerchantProfile = {
      ...current,
      nama_toko: namaToko,
      jenis_usaha: patch.jenis_usaha,
      alamat: patch.alamat?.trim() || undefined,
      telepon: patch.telepon?.trim() || undefined,
      footer_struk: patch.footer_struk?.trim() || undefined,
      qris_image_url: nextQris,
      qris_payload: nextQrisPayload,
      wa_owner_phone: nextWaOwnerPhone,
      wa_notify_shift: nextWaNotifyShift,
      wa_notify_void: nextWaNotifyVoid,
    };

    this.saveMerchant(updated);
    invalidateStaffCache();

    const supabase = getSupabaseClient();
    const merchantId = UUID_REGEX.test(updated.id) ? updated.id : DEFAULT_MERCHANT_UUID;
    if (supabase) {
      const updatePayload: Record<string, string | boolean | null> = {
        nama: updated.nama_toko,
        jenis_usaha: updated.jenis_usaha,
        alamat: updated.alamat || null,
        telepon: updated.telepon || null,
        footer_struk: updated.footer_struk || null,
        qris_image_url: updated.qris_image_url || null,
        qris_payload: updated.qris_payload || null,
      };
      if (patch.wa_owner_phone !== undefined) {
        updatePayload.wa_owner_phone = nextWaOwnerPhone || null;
      }
      if (patch.wa_notify_shift !== undefined) {
        updatePayload.wa_notify_shift = nextWaNotifyShift;
      }
      if (patch.wa_notify_void !== undefined) {
        updatePayload.wa_notify_void = nextWaNotifyVoid;
      }
      const { error } = await supabase
        .from('merchant')
        .update(updatePayload)
        .eq('id', merchantId);

      if (error) {
        return { ok: false, merchant: updated, error: error.message };
      }
    }

    return { ok: true, merchant: updated };
  },

  updateLocalSubscriptionCache(sub: {
    plan_tier: PlanTier;
    plan_status: PlanStatus;
    plan_active_until: string | null;
  }): MerchantProfile {
    const updated: MerchantProfile = {
      ...this.getMerchant(),
      plan_tier: sub.plan_tier,
      plan_status: sub.plan_status,
      plan_active_until: sub.plan_active_until,
    };
    this.saveMerchant(updated);
    invalidateStaffCache();
    return updated;
  },

  resetToDemoStore(): { merchant: MerchantProfile; staff: StaffMember[] } {
    this.saveMerchant(DEFAULT_MERCHANT);
    this.saveStaffList(DEFAULT_STAFF);
    return { merchant: DEFAULT_MERCHANT, staff: DEFAULT_STAFF };
  },

  getRoleLabel(peran: PeranPengguna): string {
    if (peran === 'owner') return 'Owner';
    if (peran === 'manager') return 'Kepala Toko';
    return 'Kasir';
  },
};

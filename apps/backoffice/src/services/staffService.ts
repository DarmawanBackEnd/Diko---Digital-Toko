// Layanan Manajemen Akun Toko (Owner Onboarding), Staf 3 Peran & Kode Pairing Perangkat — Backoffice Diko
// Menerapkan aturan AGENTS.md: Master data staf & PIN dikelola di Backoffice lalu mengalir 1 arah ke perangkat kasir.

import { generateId, type PeranPengguna } from '@kasir-pintar/core';
import { getSupabaseClient, DEFAULT_MERCHANT_UUID } from './supabaseClient';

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
      void supabase
        .from('merchant')
        .upsert(
          {
            id: merchantId,
            nama: namaToko,
            jenis_usaha: input.jenisUsaha,
            email_owner: email,
            kode_pairing: merchant.kode_pairing,
          },
          { onConflict: 'id' }
        )
        .then(() =>
          supabase.from('pengguna').upsert(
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
          )
        );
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

    const supabase = getSupabaseClient();
    const merchant = this.getMerchant();
    const merchantId = UUID_REGEX.test(merchant.id) ? merchant.id : DEFAULT_MERCHANT_UUID;
    if (supabase) {
      void supabase.from('pengguna').upsert(
        {
          id: newStaff.id,
          merchant_id: merchantId,
          nama: newStaff.nama,
          email: newStaff.email || null,
          pin_hash: newStaff.pin,
          peran: newStaff.peran,
          aktif: true,
          is_primary_owner: false,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
    }

    return { ok: true, staff: newStaff };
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

    const supabase = getSupabaseClient();
    const merchant = this.getMerchant();
    const merchantId = UUID_REGEX.test(merchant.id) ? merchant.id : DEFAULT_MERCHANT_UUID;
    if (supabase && UUID_REGEX.test(updated.id)) {
      void supabase.from('pengguna').upsert(
        {
          id: updated.id,
          merchant_id: merchantId,
          nama: updated.nama,
          email: updated.email || null,
          pin_hash: updated.pin,
          peran: updated.peran,
          aktif: updated.aktif,
          is_primary_owner: Boolean(updated.isPrimaryOwner),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
    }

    return { ok: true, staff: updated };
  },

  regeneratePairingCode(): MerchantProfile {
    const merchant = this.getMerchant();
    const updated: MerchantProfile = {
      ...merchant,
      kode_pairing: generatePairingCode(),
    };
    this.saveMerchant(updated);

    const supabase = getSupabaseClient();
    const merchantId = UUID_REGEX.test(updated.id) ? updated.id : DEFAULT_MERCHANT_UUID;
    if (supabase) {
      void supabase
        .from('merchant')
        .update({ kode_pairing: updated.kode_pairing })
        .eq('id', merchantId);
    }

    return updated;
  },

  async fetchFromSupabaseAsync(): Promise<{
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

    const { data: mRow } = await supabase
      .from('merchant')
      .select('id, nama, jenis_usaha, email_owner, kode_pairing, created_at')
      .eq('id', merchantId)
      .maybeSingle();

    let nextMerchant = currentMerchant;
    if (mRow) {
      nextMerchant = {
        ...currentMerchant,
        id: mRow.id,
        nama_toko: mRow.nama,
        jenis_usaha: (mRow.jenis_usaha as 'fnb' | 'retail') || 'fnb',
        email_owner: mRow.email_owner || currentMerchant.email_owner,
        kode_pairing: mRow.kode_pairing || currentMerchant.kode_pairing,
        terdaftar_pada: mRow.created_at || currentMerchant.terdaftar_pada,
      };
      this.saveMerchant(nextMerchant);
    }

    const { data: pRows } = await supabase
      .from('pengguna')
      .select('id, nama, email, pin_hash, peran, aktif, is_primary_owner, updated_at')
      .eq('merchant_id', merchantId)
      .order('is_primary_owner', { ascending: false });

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

    return { merchant: nextMerchant, staff: nextStaff, connected: Boolean(mRow) };
  },

  getRoleLabel(peran: PeranPengguna): string {
    if (peran === 'owner') return 'Owner';
    if (peran === 'manager') return 'Kepala Toko';
    return 'Kasir';
  },
};

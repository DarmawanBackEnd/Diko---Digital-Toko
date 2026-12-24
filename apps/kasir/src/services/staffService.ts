// Layanan Manajemen Staf 3 Peran, Onboarding Owner & Pairing Perangkat Lokal (Offline-First) — Aplikasi Kasir Diko
// Data staf + PIN tersimpan lokal di perangkat kasir sehingga ganti akun & shift tetap berjalan 100% tanpa internet.

import { generateId, type PeranPengguna } from '@kasir-pintar/core';
import { getSupabaseClient, DEFAULT_MERCHANT_UUID } from './supabaseClient';
import { catalogService } from './catalogService';
import { transactionService } from './transactionService';
import { warehouseService } from './warehouseService';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface LocalStaffMember {
  id: string;
  nama: string;
  email?: string;
  peran: PeranPengguna;
  pin: string;
  aktif: boolean;
  isPrimaryOwner?: boolean;
  dibuat_pada: string;
}

export interface LocalMerchantDevice {
  merchantId: string;
  namaToko: string;
  jenisUsaha: 'fnb' | 'retail';
  alamat?: string;
  telepon?: string;
  footerStruk?: string;
  qrisImageUrl?: string;
  qrisPayload?: string;
  emailOwner: string;
  kodePerangkat: string;
  namaPerangkat: string;
  kodePairing: string;
  pairedAt: string;
}

const STORAGE_MERCHANT_KEY = 'diko_merchant_profile_v1';
const STORAGE_STAFF_KEY = 'diko_staff_members_v1';

const DEFAULT_DEVICE: LocalMerchantDevice = {
  merchantId: DEFAULT_MERCHANT_UUID,
  namaToko: 'Diko Coffee & Eatery',
  jenisUsaha: 'fnb',
  alamat: 'Outlet Pusat — Jakarta',
  telepon: '0812-3456-7890',
  footerStruk: 'Terima kasih telah berbelanja di Diko!',
  emailOwner: 'budi@dikokopi.id',
  kodePerangkat: 'D1',
  namaPerangkat: 'Kasir Depan',
  kodePairing: 'DKO-8492',
  pairedAt: '2026-12-01T08:00:00.000Z',
};

const DEFAULT_STAFF: LocalStaffMember[] = [
  {
    id: '01950000-0000-7000-8000-000000000103',
    nama: 'Desia',
    peran: 'kasir',
    pin: '1234',
    aktif: true,
    dibuat_pada: '2026-12-02T09:15:00.000Z',
  },
  {
    id: '01950000-0000-7000-8000-000000000102',
    nama: 'Raka',
    peran: 'manager',
    pin: '2468',
    aktif: true,
    dibuat_pada: '2026-12-02T09:00:00.000Z',
  },
  {
    id: '01950000-0000-7000-8000-000000000101',
    nama: 'Budi',
    email: 'budi@dikokopi.id',
    peran: 'owner',
    pin: '5678',
    aktif: true,
    isPrimaryOwner: true,
    dibuat_pada: '2026-12-01T08:00:00.000Z',
  },
];

function generatePairingCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `DKO-${num}`;
}

const STAFF_SYNC_TTL_MS = 45_000;
let lastKasirStaffSyncAt = 0;
let lastKasirStaffMerchantId: string | null = null;
let inFlightKasirStaffSync: Promise<{ synced: boolean; staffCount: number }> | null = null;

export const kasirStaffService = {
  getDeviceProfile(): LocalMerchantDevice {
    try {
      const raw = localStorage.getItem(STORAGE_MERCHANT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, string>;
        // Mendukung format dari Backoffice maupun format lokal Kasir
        return {
          merchantId: parsed.merchantId || parsed.id || DEFAULT_DEVICE.merchantId,
          namaToko: parsed.namaToko || parsed.nama_toko || DEFAULT_DEVICE.namaToko,
          jenisUsaha: (parsed.jenisUsaha || parsed.jenis_usaha || 'fnb') as 'fnb' | 'retail',
          alamat: parsed.alamat || undefined,
          telepon: parsed.telepon || undefined,
          footerStruk: parsed.footerStruk || parsed.footer_struk || undefined,
          qrisImageUrl: parsed.qrisImageUrl || parsed.qris_image_url || undefined,
          qrisPayload: parsed.qrisPayload || parsed.qris_payload || undefined,
          emailOwner: parsed.emailOwner || parsed.email_owner || DEFAULT_DEVICE.emailOwner,
          kodePerangkat: parsed.kodePerangkat || parsed.kode_perangkat || 'D1',
          namaPerangkat: parsed.namaPerangkat || parsed.nama_perangkat || 'Kasir Depan',
          kodePairing: parsed.kodePairing || parsed.kode_pairing || 'DKO-8492',
          pairedAt: parsed.pairedAt || parsed.terdaftar_pada || DEFAULT_DEVICE.pairedAt,
        };
      }
    } catch {
      // fallback ke default
    }
    localStorage.setItem(STORAGE_MERCHANT_KEY, JSON.stringify(DEFAULT_DEVICE));
    return DEFAULT_DEVICE;
  },

  saveDeviceProfile(profile: LocalMerchantDevice): LocalMerchantDevice {
    localStorage.setItem(STORAGE_MERCHANT_KEY, JSON.stringify(profile));
    return profile;
  },

  getStaffList(): LocalStaffMember[] {
    try {
      const raw = localStorage.getItem(STORAGE_STAFF_KEY);
      if (raw) {
        const list = JSON.parse(raw) as LocalStaffMember[];
        if (Array.isArray(list) && list.length > 0) return list;
      }
    } catch {
      // fallback ke default
    }
    localStorage.setItem(STORAGE_STAFF_KEY, JSON.stringify(DEFAULT_STAFF));
    return DEFAULT_STAFF;
  },

  getActiveStaff(): LocalStaffMember[] {
    return this.getStaffList().filter((s) => s.aktif);
  },

  saveStaffList(list: LocalStaffMember[]): void {
    localStorage.setItem(STORAGE_STAFF_KEY, JSON.stringify(list));
  },

  /**
   * Verifikasi PIN Owner untuk otorisasi tindakan sensitif (seperti Void Transaksi).
   */
  verifyOwnerPin(pin: string): LocalStaffMember | null {
    const clean = pin.trim();
    const activeOwners = this.getStaffList().filter((s) => s.aktif && s.peran === 'owner');
    return activeOwners.find((o) => o.pin === clean) || null;
  },

  /**
   * Daftar toko baru langsung dari perangkat: otomatis menjadi Owner (peran default) + kode perangkat D1.
   */
  registerNewStoreAsOwner(input: {
    namaPemilik: string;
    email: string;
    namaToko: string;
    jenisUsaha: 'fnb' | 'retail';
    pinOwner: string;
  }): { ok: true; device: LocalMerchantDevice; owner: LocalStaffMember } | { ok: false; error: string } {
    const namaPemilik = input.namaPemilik.trim();
    const email = input.email.trim();
    const namaToko = input.namaToko.trim();
    const pinOwner = input.pinOwner.trim();

    if (!namaPemilik) return { ok: false, error: 'Nama pemilik wajib diisi.' };
    if (!email) return { ok: false, error: 'Email / No. WhatsApp wajib diisi.' };
    if (!namaToko) return { ok: false, error: 'Nama toko / outlet wajib diisi.' };
    if (!/^\d{4}$/.test(pinOwner)) {
      return { ok: false, error: 'PIN Owner harus 4 digit angka.' };
    }

    const now = new Date().toISOString();
    const merchantUuid = generateId();
    const ownerUuid = generateId();
    const device: LocalMerchantDevice = {
      merchantId: merchantUuid,
      namaToko,
      jenisUsaha: input.jenisUsaha,
      emailOwner: email,
      kodePerangkat: 'D1',
      namaPerangkat: 'Kasir Utama',
      kodePairing: generatePairingCode(),
      pairedAt: now,
    };

    const owner: LocalStaffMember = {
      id: ownerUuid,
      nama: namaPemilik,
      email,
      peran: 'owner',
      pin: pinOwner,
      aktif: true,
      isPrimaryOwner: true,
      dibuat_pada: now,
    };

    this.saveDeviceProfile(device);
    this.saveStaffList([owner]);
    transactionService.resetStoreLocalData();
    catalogService.clearCatalogCache();
    warehouseService.resetWarehouseCache();

    // Sync non-blocking ke Supabase
    const supabase = getSupabaseClient();
    if (supabase) {
      void (async () => {
        const { error: mErr } = await supabase.from('merchant').upsert(
          {
            id: merchantUuid,
            nama: namaToko,
            jenis_usaha: input.jenisUsaha,
            email_owner: email,
            kode_pairing: device.kodePairing,
          },
          { onConflict: 'id' }
        );
        if (mErr) return;
        await supabase.from('pengguna').upsert(
          {
            id: ownerUuid,
            merchant_id: merchantUuid,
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

    return { ok: true, device, owner };
  },

  /**
   * Tarik daftar staf aktif & info toko satu arah dari Supabase → Perangkat Kasir (Rule 2.5)
   */
  async syncFromSupabaseAsync(options?: {
    includeQrisImage?: boolean;
    force?: boolean;
  }): Promise<{ synced: boolean; staffCount: number }> {
    const supabase = getSupabaseClient();
    if (!supabase || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return { synced: false, staffCount: this.getActiveStaff().length };
    }

    const current = this.getDeviceProfile();
    const merchantId = UUID_REGEX.test(current.merchantId)
      ? current.merchantId
      : DEFAULT_MERCHANT_UUID;
    const includeQrisImage = Boolean(options?.includeQrisImage) || !current.qrisImageUrl;
    const force = Boolean(options?.force);

    if (
      !force &&
      !includeQrisImage &&
      lastKasirStaffMerchantId === merchantId &&
      Date.now() - lastKasirStaffSyncAt < STAFF_SYNC_TTL_MS
    ) {
      return { synced: false, staffCount: this.getActiveStaff().length };
    }

    if (inFlightKasirStaffSync && !force) {
      return inFlightKasirStaffSync;
    }

    // Lapis Pengaman 1: jaga counter nomor struk lokal tetap di atas server saat online
    void transactionService.syncReceiptCounterFromSupabaseAsync(merchantId, current.kodePerangkat);

    interface KasirMerchantRow {
      id: string;
      nama: string;
      jenis_usaha: string | null;
      alamat: string | null;
      telepon: string | null;
      footer_struk: string | null;
      qris_image_url?: string | null;
      qris_payload: string | null;
      email_owner: string | null;
      kode_pairing: string | null;
    }

    const task = (async () => {
      try {
        const merchantQuery = includeQrisImage
          ? supabase
              .from('merchant')
              .select(
                'id, nama, jenis_usaha, alamat, telepon, footer_struk, qris_image_url, qris_payload, email_owner, kode_pairing'
              )
              .eq('id', merchantId)
              .maybeSingle()
          : supabase
              .from('merchant')
              .select(
                'id, nama, jenis_usaha, alamat, telepon, footer_struk, qris_payload, email_owner, kode_pairing'
              )
              .eq('id', merchantId)
              .maybeSingle();

        const [merchantRes, { data: staffRows }] = await Promise.all([
          merchantQuery,
          supabase
            .from('pengguna')
            .select('id, nama, email, pin_hash, peran, aktif, is_primary_owner, updated_at')
            .eq('merchant_id', merchantId)
            .order('is_primary_owner', { ascending: false }),
        ]);

        const merchantRow = merchantRes.data as KasirMerchantRow | null;

        if (merchantRow) {
          this.saveDeviceProfile({
            ...current,
            merchantId: merchantRow.id,
            namaToko: merchantRow.nama,
            jenisUsaha: (merchantRow.jenis_usaha as 'fnb' | 'retail') || 'fnb',
            alamat: merchantRow.alamat || undefined,
            telepon: merchantRow.telepon || undefined,
            footerStruk: merchantRow.footer_struk || undefined,
            qrisImageUrl:
              merchantRow.qris_image_url !== undefined
                ? merchantRow.qris_image_url || undefined
                : current.qrisImageUrl,
            qrisPayload: merchantRow.qris_payload || undefined,
            emailOwner: merchantRow.email_owner || current.emailOwner,
            kodePairing: merchantRow.kode_pairing || current.kodePairing,
          });
        }

        lastKasirStaffMerchantId = merchantId;
        lastKasirStaffSyncAt = Date.now();

        if (staffRows && staffRows.length > 0) {
          const mapped: LocalStaffMember[] = staffRows.map((r) => ({
            id: r.id,
            nama: r.nama,
            email: r.email || undefined,
            peran: r.peran as PeranPengguna,
            pin: r.pin_hash,
            aktif: Boolean(r.aktif),
            isPrimaryOwner: Boolean(r.is_primary_owner),
            dibuat_pada: r.updated_at || new Date().toISOString(),
          }));
          this.saveStaffList(mapped);
          return { synced: true, staffCount: mapped.filter((s) => s.aktif).length };
        }

        return { synced: Boolean(merchantRow), staffCount: this.getActiveStaff().length };
      } finally {
        inFlightKasirStaffSync = null;
      }
    })();

    inFlightKasirStaffSync = task;
    return task;
  },

  /**
   * Pairing perangkat nyata via Kode Pairing Supabase (DKO-XXXX) → unduh nama toko, staf 3 peran & katalog menu
   */
  async pairDeviceFromSupabaseAsync(input: {
    kodePairing: string;
    namaPerangkat: string;
    kodePerangkat?: string;
  }): Promise<
    | { ok: true; device: LocalMerchantDevice; staffCount: number; productCount: number }
    | { ok: false; error: string }
  > {
    const cleanCode = input.kodePairing.trim().toUpperCase();
    if (!/^DKO-\d{4}$/.test(cleanCode)) {
      return { ok: false, error: 'Format kode pairing tidak valid. Contoh: DKO-8492.' };
    }

    const previousMerchantId = this.getDeviceProfile().merchantId;
    const supabase = getSupabaseClient();
    const isOnline = typeof navigator === 'undefined' || navigator.onLine;

    if (supabase && isOnline) {
      const { data: mRow, error: mErr } = await supabase
        .from('merchant')
        .select(
          'id, nama, jenis_usaha, alamat, telepon, footer_struk, qris_image_url, qris_payload, email_owner, kode_pairing'
        )
        .eq('kode_pairing', cleanCode)
        .maybeSingle();

      if (mErr) {
        return { ok: false, error: `Gagal memeriksa kode pairing ke server: ${mErr.message}` };
      }

      if (!mRow) {
        return {
          ok: false,
          error:
            'Kode pairing tidak ditemukan di server. Periksa kembali kode di Backoffice → Staf & Akses PIN.',
        };
      }

      const updated: LocalMerchantDevice = {
        merchantId: mRow.id,
        namaToko: mRow.nama,
        jenisUsaha: (mRow.jenis_usaha as 'fnb' | 'retail') || 'fnb',
        alamat: mRow.alamat || undefined,
        telepon: mRow.telepon || undefined,
        footerStruk: mRow.footer_struk || undefined,
        qrisImageUrl: mRow.qris_image_url || undefined,
        qrisPayload: mRow.qris_payload || undefined,
        emailOwner: mRow.email_owner || '',
        kodePerangkat: (input.kodePerangkat || 'D1').toUpperCase(),
        namaPerangkat: input.namaPerangkat.trim() || 'Kasir Depan',
        kodePairing: mRow.kode_pairing,
        pairedAt: new Date().toISOString(),
      };

      if (mRow.id !== previousMerchantId) {
        transactionService.resetStoreLocalData();
        catalogService.clearCatalogCache();
        warehouseService.resetWarehouseCache();
      }

      this.saveDeviceProfile(updated);

      const [staffRes, catalogRes] = await Promise.all([
        this.syncFromSupabaseAsync({ includeQrisImage: false, force: true }),
        catalogService.syncFromSupabaseAsync(mRow.id, true),
        warehouseService.syncFromSupabaseAsync(mRow.id, true),
        transactionService.syncReceiptCounterFromSupabaseAsync(mRow.id, updated.kodePerangkat),
      ]);

      return {
        ok: true,
        device: updated,
        staffCount: staffRes.staffCount,
        productCount: catalogRes.productCount,
      };
    }

    const localRes = this.pairDeviceWithCode(input);
    if (!localRes.ok) return localRes;
    return {
      ok: true,
      device: localRes.device,
      staffCount: this.getActiveStaff().length,
      productCount: catalogService.getProducts().length,
    };
  },

  /**
   * Hubungkan (pairing) perangkat kasir ke toko menggunakan Kode Pairing dari Backoffice.
   */
  pairDeviceWithCode(input: {
    kodePairing: string;
    namaPerangkat: string;
    kodePerangkat?: string;
  }): { ok: true; device: LocalMerchantDevice } | { ok: false; error: string } {
    const cleanCode = input.kodePairing.trim().toUpperCase();
    if (!/^DKO-\d{4}$/.test(cleanCode)) {
      return { ok: false, error: 'Format kode pairing tidak valid. Contoh: DKO-8492.' };
    }

    const current = this.getDeviceProfile();
    const updated: LocalMerchantDevice = {
      ...current,
      kodePairing: cleanCode,
      namaPerangkat: input.namaPerangkat.trim() || 'Kasir Depan',
      kodePerangkat: (input.kodePerangkat || current.kodePerangkat || 'D1').toUpperCase(),
      pairedAt: new Date().toISOString(),
    };

    this.saveDeviceProfile(updated);
    // Pastikan daftar staf tetap terisi jika sebelumnya kosong
    this.getStaffList();
    return { ok: true, device: updated };
  },

  addStaff(input: {
    nama: string;
    peran: PeranPengguna;
    pin: string;
    email?: string;
  }): { ok: true; staff: LocalStaffMember } | { ok: false; error: string } {
    const nama = input.nama.trim();
    const pin = input.pin.trim();
    if (!nama) return { ok: false, error: 'Nama staf wajib diisi.' };
    if (!/^\d{4}$/.test(pin)) {
      return { ok: false, error: 'PIN kasir harus terdiri dari 4 digit angka.' };
    }

    const list = this.getStaffList();
    const dup = list.find((s) => s.aktif && s.pin === pin);
    if (dup) {
      return { ok: false, error: `PIN ${pin} sudah digunakan oleh ${dup.nama}.` };
    }

    const staff: LocalStaffMember = {
      id: generateId(),
      nama,
      email: input.email?.trim() || undefined,
      peran: input.peran,
      pin,
      aktif: true,
      dibuat_pada: new Date().toISOString(),
    };

    this.saveStaffList([...list, staff]);

    // Sync non-blocking ke Supabase
    const supabase = getSupabaseClient();
    const dev = this.getDeviceProfile();
    const merchantId = UUID_REGEX.test(dev.merchantId) ? dev.merchantId : DEFAULT_MERCHANT_UUID;
    if (supabase) {
      void (async () => {
        await supabase.from('pengguna').upsert(
          {
            id: staff.id,
            merchant_id: merchantId,
            nama: staff.nama,
            email: staff.email || null,
            pin_hash: staff.pin,
            peran: staff.peran,
            aktif: true,
            is_primary_owner: false,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );
      })();
    }

    return { ok: true, staff };
  },

  updateStaff(
    id: string,
    patch: { nama?: string; peran?: PeranPengguna; pin?: string; aktif?: boolean }
  ): { ok: true; staff: LocalStaffMember } | { ok: false; error: string } {
    const list = this.getStaffList();
    const target = list.find((s) => s.id === id);
    if (!target) return { ok: false, error: 'Staf tidak ditemukan.' };
    if (target.isPrimaryOwner && patch.aktif === false) {
      return { ok: false, error: 'Akun Owner utama tidak dapat dinonaktifkan.' };
    }

    const nextPin = patch.pin !== undefined ? patch.pin.trim() : target.pin;
    if (!/^\d{4}$/.test(nextPin)) {
      return { ok: false, error: 'PIN harus 4 digit angka.' };
    }

    const nextAktif = patch.aktif !== undefined ? patch.aktif : target.aktif;
    if (nextAktif) {
      const dup = list.find((s) => s.id !== id && s.aktif && s.pin === nextPin);
      if (dup) {
        return { ok: false, error: `PIN ${nextPin} sudah dipakai oleh ${dup.nama}.` };
      }
    }

    const updated: LocalStaffMember = {
      ...target,
      nama: patch.nama !== undefined ? patch.nama.trim() || target.nama : target.nama,
      peran: target.isPrimaryOwner ? 'owner' : patch.peran ?? target.peran,
      pin: nextPin,
      aktif: nextAktif,
    };

    this.saveStaffList(list.map((s) => (s.id === id ? updated : s)));

    const supabase = getSupabaseClient();
    const dev = this.getDeviceProfile();
    const merchantId = UUID_REGEX.test(dev.merchantId) ? dev.merchantId : DEFAULT_MERCHANT_UUID;
    if (supabase && UUID_REGEX.test(updated.id)) {
      void (async () => {
        await supabase.from('pengguna').upsert(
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
      })();
    }

    return { ok: true, staff: updated };
  },

  subscribeStaffRealtime(onChange: () => void): () => void {
    const supabase = getSupabaseClient();
    if (!supabase) return () => {};
    const dev = this.getDeviceProfile();
    const merchantId = UUID_REGEX.test(dev.merchantId) ? dev.merchantId : DEFAULT_MERCHANT_UUID;
    const channel = supabase
      .channel(`diko-kasir-staff-${merchantId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pengguna', filter: `merchant_id=eq.${merchantId}` },
        () => {
          onChange();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  },

  regeneratePairingCode(): LocalMerchantDevice {
    const current = this.getDeviceProfile();
    return this.saveDeviceProfile({
      ...current,
      kodePairing: generatePairingCode(),
    });
  },

  resetToDemoStore(): void {
    localStorage.setItem(STORAGE_MERCHANT_KEY, JSON.stringify(DEFAULT_DEVICE));
    localStorage.setItem(STORAGE_STAFF_KEY, JSON.stringify(DEFAULT_STAFF));
    transactionService.resetStoreLocalData();
    catalogService.clearCatalogCache();
    warehouseService.resetWarehouseCache();
    transactionService.getTransactions();
    catalogService.getProducts();
  },

  getRoleLabel(peran: PeranPengguna): string {
    if (peran === 'owner') return 'Owner';
    if (peran === 'manager') return 'Kepala Toko';
    return 'Kasir';
  },
};

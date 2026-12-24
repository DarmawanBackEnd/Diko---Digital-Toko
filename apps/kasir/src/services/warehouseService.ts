// Service layer pengelolaan Gudang (Warehouse) dan Ledger Pergerakan Stok di Aplikasi Kasir Diko
// Mengikuti aturan mutlak AGENTS.md Rule 2.4: Stok adalah Ledger, Bukan Angka yang Di-Update Langsung!

import { PergerakanStok, ItemKeranjang, generateId } from '@kasir-pintar/core';
import { catalogService } from './catalogService';
import { getSupabaseClient, DEFAULT_MERCHANT_UUID } from './supabaseClient';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveMerchantUuid(): string {
  if (typeof window === 'undefined') return DEFAULT_MERCHANT_UUID;
  try {
    const raw = localStorage.getItem('diko_merchant_profile_v1');
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, string>;
      const candidate = parsed.merchantId || parsed.id || '';
      if (UUID_REGEX.test(candidate)) return candidate;
    }
  } catch {
    // fallback
  }
  return DEFAULT_MERCHANT_UUID;
}

function isDemoMerchant(): boolean {
  return resolveMerchantUuid() === DEFAULT_MERCHANT_UUID;
}

export interface Gudang {
  id: string;
  merchant_id: string;
  kode: string; // 'G1', 'GD', 'GT'
  nama: string; // 'Gudang Utama', 'Gudang Dapur', 'Gudang Toko'
  lokasi?: string;
  pic: string; // Penanggung Jawab
  aktif: boolean;
  created_at: string;
  deleted_at: string | null;
}

export interface PergerakanStokRecord extends PergerakanStok {
  produk_nama: string;
  gudang_id?: string;
  gudang_nama?: string;
  nomor_referensi?: string;
  catatan?: string;
}

export interface StokProdukRingkasan {
  produk_id: string;
  produk_nama: string;
  sku: string | null;
  kategori_nama: string;
  harga: number;
  total_stok: number;
  status: 'aman' | 'menipis' | 'habis' | 'minus';
  terakhir_diperbarui: string;
}

const DEFAULT_MERCHANT_ID = '01918a90-0000-7000-8000-000000000001';

const INITIAL_GUDANG: Gudang[] = [
  {
    id: 'g-1',
    merchant_id: DEFAULT_MERCHANT_ID,
    kode: 'GD-01',
    nama: 'Gudang Utama (Pusat)',
    lokasi: 'Ruko Blok A No. 12',
    pic: 'Pak Budi (Owner)',
    aktif: true,
    created_at: new Date(Date.now() - 30 * 86400000).toISOString(),
    deleted_at: null,
  },
  {
    id: 'g-2',
    merchant_id: DEFAULT_MERCHANT_ID,
    kode: 'GD-02',
    nama: 'Gudang Dapur & Bar',
    lokasi: 'Outlet Kasir Diko',
    pic: 'Desia (Kasir/Barista)',
    aktif: true,
    created_at: new Date(Date.now() - 15 * 86400000).toISOString(),
    deleted_at: null,
  },
];

const INITIAL_PERGERAKAN_STOK: PergerakanStokRecord[] = [
  {
    id: 'ps-1',
    merchant_id: DEFAULT_MERCHANT_ID,
    produk_id: 'p1', // Espresso
    produk_nama: 'Espresso (Beans Arabica)',
    gudang_id: 'g-1',
    gudang_nama: 'Gudang Utama (Pusat)',
    varian_id: null,
    qty: 50,
    tipe: 'awal',
    ref_id: null,
    nomor_referensi: 'PO-2026-001',
    catatan: 'Stok awal pembukaan toko',
    waktu_client: new Date(Date.now() - 5 * 86400000).toISOString(),
    waktu_server: new Date(Date.now() - 5 * 86400000).toISOString(),
  },
  {
    id: 'ps-2',
    merchant_id: DEFAULT_MERCHANT_ID,
    produk_id: 'p2', // Americano
    produk_nama: 'Americano',
    gudang_id: 'g-1',
    gudang_nama: 'Gudang Utama (Pusat)',
    varian_id: null,
    qty: 40,
    tipe: 'awal',
    ref_id: null,
    nomor_referensi: 'PO-2026-001',
    catatan: 'Stok awal pembukaan toko',
    waktu_client: new Date(Date.now() - 5 * 86400000).toISOString(),
    waktu_server: new Date(Date.now() - 5 * 86400000).toISOString(),
  },
  {
    id: 'ps-3',
    merchant_id: DEFAULT_MERCHANT_ID,
    produk_id: 'p3', // Kopi Susu Diko
    produk_nama: 'Kopi Susu Diko',
    gudang_id: 'g-2',
    gudang_nama: 'Gudang Dapur & Bar',
    varian_id: null,
    qty: 35,
    tipe: 'awal',
    ref_id: null,
    nomor_referensi: 'PO-2026-002',
    catatan: 'Stok awal sirup & susu',
    waktu_client: new Date(Date.now() - 4 * 86400000).toISOString(),
    waktu_server: new Date(Date.now() - 4 * 86400000).toISOString(),
  },
  {
    id: 'ps-4',
    merchant_id: DEFAULT_MERCHANT_ID,
    produk_id: 'p9', // Kentang Goreng
    produk_nama: 'Kentang Goreng Krispi',
    gudang_id: 'g-2',
    gudang_nama: 'Gudang Dapur & Bar',
    varian_id: null,
    qty: 8,
    tipe: 'awal',
    ref_id: null,
    nomor_referensi: 'PO-2026-003',
    catatan: 'Stok kentang beku (menipis)',
    waktu_client: new Date(Date.now() - 3 * 86400000).toISOString(),
    waktu_server: new Date(Date.now() - 3 * 86400000).toISOString(),
  },
  {
    id: 'ps-5',
    merchant_id: DEFAULT_MERCHANT_ID,
    produk_id: 'p10', // Croissant
    produk_nama: 'Croissant Butter',
    gudang_id: 'g-2',
    gudang_nama: 'Gudang Dapur & Bar',
    varian_id: null,
    qty: 0,
    tipe: 'penyesuaian',
    ref_id: null,
    nomor_referensi: 'ADJ-2026-001',
    catatan: 'Stok habis terjual di akhir shift',
    waktu_client: new Date(Date.now() - 1 * 86400000).toISOString(),
    waktu_server: new Date(Date.now() - 1 * 86400000).toISOString(),
  },
];

const STORAGE_KEY_GUDANG = 'diko_backoffice_gudang';
const STORAGE_KEY_PERGERAKAN_STOK = 'diko_backoffice_pergerakan_stok';

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

export const warehouseService = {
  // === MASTER GUDANG (CRUD) ===
  getGudang(): Gudang[] {
    const demo = isDemoMerchant();
    const merchantId = resolveMerchantUuid();
    if (!isBrowser()) return demo ? INITIAL_GUDANG : [];
    const stored = localStorage.getItem(STORAGE_KEY_GUDANG);
    if (!stored) {
      if (demo) {
        localStorage.setItem(STORAGE_KEY_GUDANG, JSON.stringify(INITIAL_GUDANG));
        return INITIAL_GUDANG;
      }
      const starter: Gudang = {
        id: generateId(),
        merchant_id: merchantId,
        kode: 'GD-01',
        nama: 'Gudang Utama',
        lokasi: 'Toko Utama',
        pic: 'Owner',
        aktif: true,
        created_at: new Date().toISOString(),
        deleted_at: null,
      };
      localStorage.setItem(STORAGE_KEY_GUDANG, JSON.stringify([starter]));
      const supabase = getSupabaseClient();
      if (supabase && UUID_REGEX.test(merchantId)) {
        void (async () => {
          await supabase.from('gudang').upsert(
            {
              id: starter.id,
              merchant_id: merchantId,
              kode: starter.kode,
              nama: starter.nama,
              lokasi: starter.lokasi || null,
              pic: starter.pic,
              updated_at: starter.created_at,
              deleted_at: null,
            },
            { onConflict: 'id' }
          );
        })();
      }
      return [starter];
    }
    try {
      const parsed: Gudang[] = JSON.parse(stored);
      return parsed.filter((g) => !g.deleted_at);
    } catch {
      return demo ? INITIAL_GUDANG : [];
    }
  },

  saveGudang(data: { id?: string; kode: string; nama: string; lokasi?: string; pic: string }): Gudang {
    const warehouses = this.getGudang();
    const merchantId = resolveMerchantUuid();
    const now = new Date().toISOString();

    let saved: Gudang;
    if (data.id) {
      const updated = warehouses.map((g) =>
        g.id === data.id
          ? {
              ...g,
              kode: data.kode,
              nama: data.nama,
              lokasi: data.lokasi,
              pic: data.pic,
            }
          : g
      );
      if (isBrowser()) {
        localStorage.setItem(STORAGE_KEY_GUDANG, JSON.stringify(updated));
      }
      saved = updated.find((g) => g.id === data.id)!;
    } else {
      const newGudang: Gudang = {
        id: generateId(),
        merchant_id: merchantId,
        kode: data.kode,
        nama: data.nama,
        lokasi: data.lokasi,
        pic: data.pic,
        aktif: true,
        created_at: now,
        deleted_at: null,
      };
      const updated = [newGudang, ...warehouses];
      if (isBrowser()) {
        localStorage.setItem(STORAGE_KEY_GUDANG, JSON.stringify(updated));
      }
      saved = newGudang;
    }

    const supabase = getSupabaseClient();
    if (supabase && UUID_REGEX.test(saved.id) && UUID_REGEX.test(merchantId)) {
      void (async () => {
        await supabase.from('gudang').upsert(
          {
            id: saved.id,
            merchant_id: merchantId,
            kode: saved.kode,
            nama: saved.nama,
            lokasi: saved.lokasi || null,
            pic: saved.pic,
            updated_at: now,
            deleted_at: null,
          },
          { onConflict: 'id' }
        );
      })();
    }

    return saved;
  },

  deleteGudang(id: string): void {
    const warehouses = this.getGudang();
    const merchantId = resolveMerchantUuid();
    const now = new Date().toISOString();
    const updated = warehouses.map((g) => (g.id === id ? { ...g, deleted_at: now } : g));
    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_GUDANG, JSON.stringify(updated));
    }

    const supabase = getSupabaseClient();
    if (supabase && UUID_REGEX.test(id) && UUID_REGEX.test(merchantId)) {
      void (async () => {
        await supabase
          .from('gudang')
          .update({ deleted_at: now, updated_at: now })
          .eq('id', id)
          .eq('merchant_id', merchantId);
      })();
    }
  },

  // === LEDGER PERGERAKAN STOK (APPEND-ONLY) ===
  getPergerakanStok(produkId?: string, gudangId?: string): PergerakanStokRecord[] {
    const demo = isDemoMerchant();
    let records: PergerakanStokRecord[] = demo ? INITIAL_PERGERAKAN_STOK : [];
    if (isBrowser()) {
      const stored = localStorage.getItem(STORAGE_KEY_PERGERAKAN_STOK);
      if (!stored) {
        if (demo) {
          localStorage.setItem(STORAGE_KEY_PERGERAKAN_STOK, JSON.stringify(INITIAL_PERGERAKAN_STOK));
        } else {
          records = [];
        }
      } else {
        try {
          records = JSON.parse(stored);
        } catch {
          records = demo ? INITIAL_PERGERAKAN_STOK : [];
        }
      }
    }

    let filtered = records;
    if (produkId) {
      filtered = filtered.filter((r) => r.produk_id === produkId);
    }
    if (gudangId) {
      filtered = filtered.filter((r) => r.gudang_id === gudangId);
    }

    // Urutkan dari yang terbaru ke terlama
    return filtered.sort((a, b) => new Date(b.waktu_client).getTime() - new Date(a.waktu_client).getTime());
  },

  // Perhitungan stok real-time: SUM(pergerakan_stok.qty WHERE produk_id = ?)
  // Menerapkan AGENTS.md Rule 2.4 secara ketat!
  getStokRingkasan(): StokProdukRingkasan[] {
    const products = catalogService.getProducts().filter((p) => p.lacak_stok);
    const ledger = this.getPergerakanStok();

    return products.map((product) => {
      // Hitung total dari seluruh pergerakan stok
      const productMovements = ledger.filter((m) => m.produk_id === product.id);
      const totalStok = productMovements.reduce((acc, m) => acc + Number(m.qty), 0);

      let status: 'aman' | 'menipis' | 'habis' | 'minus' = 'aman';
      if (totalStok < 0) {
        status = 'minus'; // Oversell normal per Rule 2.4
      } else if (totalStok === 0) {
        status = 'habis';
      } else if (totalStok <= 10) {
        status = 'menipis';
      }

      const latestMovement = productMovements[0];
      const terakhir = latestMovement?.waktu_client || product.updated_at;

      return {
        produk_id: product.id,
        produk_nama: product.nama,
        sku: product.sku,
        kategori_nama: product.kategori_nama || 'Menu',
        harga: product.harga,
        total_stok: totalStok,
        status,
        terakhir_diperbarui: terakhir,
      };
    });
  },

  // Catat Stok Masuk (Restock / Penerimaan Barang) -> Append ledger positif
  catatStokMasuk(data: {
    produk_id: string;
    gudang_id: string;
    qty: number;
    nomor_referensi?: string;
    catatan?: string;
    dicatat_oleh?: string;
  }): PergerakanStokRecord {
    const products = catalogService.getProducts();
    const warehouses = this.getGudang();
    const merchantId = resolveMerchantUuid();
    const product = products.find((p) => p.id === data.produk_id);
    const warehouse = warehouses.find((g) => g.id === data.gudang_id);

    const now = new Date().toISOString();
    const pelakuPrefix = data.dicatat_oleh ? `[Oleh: ${data.dicatat_oleh}] ` : '';
    const newEntry: PergerakanStokRecord = {
      id: generateId(),
      merchant_id: merchantId,
      produk_id: data.produk_id,
      produk_nama: product?.nama || 'Produk',
      gudang_id: data.gudang_id,
      gudang_nama: warehouse?.nama || 'Gudang Utama',
      varian_id: null,
      qty: Math.abs(Number(data.qty)), // Selalu positif untuk stok masuk
      tipe: 'awal', // Stok masuk
      ref_id: null,
      nomor_referensi: data.nomor_referensi || `RCV-${Date.now().toString().slice(-6)}`,
      catatan: `${pelakuPrefix}${data.catatan?.trim() || 'Penerimaan stok masuk (Restock)'}`,
      waktu_client: now,
      waktu_server: now,
    };

    const allMovements = this.getPergerakanStok();
    const updated = [newEntry, ...allMovements];

    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_PERGERAKAN_STOK, JSON.stringify(updated));
    }

    const supabase = getSupabaseClient();
    if (supabase && UUID_REGEX.test(merchantId)) {
      void (async () => {
        await supabase.from('pergerakan_stok').upsert(
          {
            id: newEntry.id,
            merchant_id: merchantId,
            produk_id: newEntry.produk_id,
            produk_nama: newEntry.produk_nama,
            gudang_id: newEntry.gudang_id || null,
            qty: newEntry.qty,
            tipe: 'masuk',
            nomor_referensi: newEntry.nomor_referensi || null,
            catatan: newEntry.catatan || null,
            waktu_client: newEntry.waktu_client,
          },
          { onConflict: 'id', ignoreDuplicates: true }
        );
      })();
    }

    return newEntry;
  },

  // Penyesuaian Stok (Stok Opname / Audit Fisik) -> Hitung selisih dan append delta
  catatPenyesuaianStok(data: {
    produk_id: string;
    gudang_id: string;
    stok_fisik: number;
    alasan: string;
    dicatat_oleh?: string;
  }): PergerakanStokRecord {
    const products = catalogService.getProducts();
    const warehouses = this.getGudang();
    const merchantId = resolveMerchantUuid();
    const product = products.find((p) => p.id === data.produk_id);
    const warehouse = warehouses.find((g) => g.id === data.gudang_id);

    // Hitung stok tercatat saat ini
    const allMovements = this.getPergerakanStok();
    const currentRecorded = allMovements
      .filter((m) => m.produk_id === data.produk_id)
      .reduce((acc, m) => acc + Number(m.qty), 0);

    const delta = Number(data.stok_fisik) - currentRecorded;
    const now = new Date().toISOString();
    const pelakuPrefix = data.dicatat_oleh ? `[Oleh: ${data.dicatat_oleh}] ` : '';

    const newEntry: PergerakanStokRecord = {
      id: generateId(),
      merchant_id: merchantId,
      produk_id: data.produk_id,
      produk_nama: product?.nama || 'Produk',
      gudang_id: data.gudang_id,
      gudang_nama: warehouse?.nama || 'Gudang',
      varian_id: null,
      qty: delta, // Delta bisa positif (kelebihan fisik) atau negatif (selisih kurang/rusak)
      tipe: 'penyesuaian',
      ref_id: null,
      nomor_referensi: `OPN-${Date.now().toString().slice(-6)}`,
      catatan: `${pelakuPrefix}Penyesuaian Opname: Fisik ${data.stok_fisik} vs Sistem ${currentRecorded}. Alasan: ${data.alasan}`,
      waktu_client: now,
      waktu_server: now,
    };

    const updated = [newEntry, ...allMovements];
    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_PERGERAKAN_STOK, JSON.stringify(updated));
    }

    const supabase = getSupabaseClient();
    if (supabase && UUID_REGEX.test(merchantId)) {
      void (async () => {
        await supabase.from('pergerakan_stok').upsert(
          {
            id: newEntry.id,
            merchant_id: merchantId,
            produk_id: newEntry.produk_id,
            produk_nama: newEntry.produk_nama,
            gudang_id: newEntry.gudang_id || null,
            qty: newEntry.qty,
            tipe: 'penyesuaian',
            nomor_referensi: newEntry.nomor_referensi || null,
            catatan: newEntry.catatan || null,
            waktu_client: newEntry.waktu_client,
          },
          { onConflict: 'id', ignoreDuplicates: true }
        );
      })();
    }

    return newEntry;
  },

  // Catat Pergerakan Stok Keluar dari Penjualan Kasir (Append-Only Ledger, Rule 2.4)
  // Tidak pernah memblokir penjualan walaupun stok habis / menjadi minus (oversell diterima)
  catatPenjualan(data: {
    transaksi_id: string;
    nomor_struk: string;
    items: ItemKeranjang[];
  }): PergerakanStokRecord[] {
    const products = catalogService.getProducts();
    const warehouses = this.getGudang();
    const merchantId = resolveMerchantUuid();
    const defaultWarehouse = warehouses.find((g) => g.kode === 'GD-02') || warehouses[0];
    const now = new Date().toISOString();

    const newEntries: PergerakanStokRecord[] = [];

    for (const item of data.items) {
      const product = products.find((p) => p.id === item.produk_id);
      if (!product || !product.lacak_stok) continue;

      newEntries.push({
        id: generateId(),
        merchant_id: merchantId,
        produk_id: item.produk_id,
        produk_nama: item.nama_produk,
        gudang_id: defaultWarehouse?.id || 'g-2',
        gudang_nama: defaultWarehouse?.nama || 'Gudang Dapur & Bar',
        varian_id: item.varian_id,
        qty: -Math.abs(item.qty), // Negatif = stok keluar penjualan
        tipe: 'penjualan',
        ref_id: data.transaksi_id,
        nomor_referensi: data.nomor_struk,
        catatan: `Penjualan kasir ${data.nomor_struk}`,
        waktu_client: now,
        waktu_server: now,
      });
    }

    if (newEntries.length > 0 && isBrowser()) {
      const allMovements = this.getPergerakanStok();
      localStorage.setItem(
        STORAGE_KEY_PERGERAKAN_STOK,
        JSON.stringify([...newEntries, ...allMovements])
      );
    }

    return newEntries;
  },

  // Pengembalian Stok akibat Void Transaksi -> Append baris positif baru (Audit Trail Utuh, Rule 2.4)
  catatPengembalianVoid(data: {
    transaksi_id: string;
    nomor_struk: string;
    items: ItemKeranjang[];
    alasan: string;
  }): PergerakanStokRecord[] {
    const products = catalogService.getProducts();
    const warehouses = this.getGudang();
    const merchantId = resolveMerchantUuid();
    const defaultWarehouse = warehouses.find((g) => g.kode === 'GD-02') || warehouses[0];
    const now = new Date().toISOString();

    const newEntries: PergerakanStokRecord[] = [];

    for (const item of data.items) {
      const product = products.find((p) => p.id === item.produk_id);
      if (!product || !product.lacak_stok) continue;

      newEntries.push({
        id: generateId(),
        merchant_id: merchantId,
        produk_id: item.produk_id,
        produk_nama: item.nama_produk,
        gudang_id: defaultWarehouse?.id || 'g-2',
        gudang_nama: defaultWarehouse?.nama || 'Gudang Dapur & Bar',
        varian_id: item.varian_id,
        qty: Math.abs(item.qty), // Positif = pengembalian stok karena void
        tipe: 'penyesuaian',
        ref_id: data.transaksi_id,
        nomor_referensi: `VOID-${data.nomor_struk}`,
        catatan: `Pengembalian stok Void ${data.nomor_struk}: ${data.alasan}`,
        waktu_client: now,
        waktu_server: now,
      });
    }

    if (newEntries.length > 0 && isBrowser()) {
      const allMovements = this.getPergerakanStok();
      localStorage.setItem(
        STORAGE_KEY_PERGERAKAN_STOK,
        JSON.stringify([...newEntries, ...allMovements])
      );
    }

    return newEntries;
  },

  /**
   * Sinkronisasi ledger stok & gudang dari Supabase (menggabungkan secara idempoten lewat UUIDv7 id).
   */
  async syncFromSupabaseAsync(merchantIdOverride?: string, force = false): Promise<{
    synced: boolean;
    movementCount: number;
  }> {
    const supabase = getSupabaseClient();
    const localMovements = this.getPergerakanStok();
    if (!supabase || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return { synced: false, movementCount: localMovements.length };
    }

    const merchantId =
      merchantIdOverride && UUID_REGEX.test(merchantIdOverride)
        ? merchantIdOverride
        : resolveMerchantUuid();
    const demo = merchantId === DEFAULT_MERCHANT_UUID;

    if (
      !force &&
      kasirWhLastMerchantId === merchantId &&
      Date.now() - kasirWhLastSyncAt < KASIR_WH_TTL_MS
    ) {
      return { synced: false, movementCount: localMovements.length };
    }

    if (inFlightKasirWhSync && !force) {
      return inFlightKasirWhSync;
    }

    const task = (async () => {
      try {
        const [{ data: gRows, error: gErr }, { data: mRows, error: mErr }] = await Promise.all([
      supabase
        .from('gudang')
        .select('id, merchant_id, kode, nama, lokasi, pic, updated_at, deleted_at')
        .eq('merchant_id', merchantId)
        .is('deleted_at', null),
      supabase
        .from('pergerakan_stok')
        .select(
          'id, merchant_id, produk_id, produk_nama, gudang_id, varian_id, qty, tipe, ref_id, nomor_referensi, catatan, waktu_client, waktu_server'
        )
        .eq('merchant_id', merchantId)
        .order('waktu_client', { ascending: false })
        .limit(500),
    ]);

    if (gErr || mErr) {
      return { synced: false, movementCount: localMovements.length };
    }

    let nextWarehouses = this.getGudang();
    if (gRows && gRows.length > 0) {
      nextWarehouses = gRows.map((g) => ({
        id: String(g.id),
        merchant_id: String(g.merchant_id),
        kode: String(g.kode),
        nama: String(g.nama),
        lokasi: g.lokasi ? String(g.lokasi) : undefined,
        pic: g.pic ? String(g.pic) : 'Owner',
        aktif: true,
        created_at: String(g.updated_at || new Date().toISOString()),
        deleted_at: null,
      }));
      if (isBrowser()) {
        localStorage.setItem(STORAGE_KEY_GUDANG, JSON.stringify(nextWarehouses));
      }
    }

    if (demo && (!mRows || mRows.length === 0)) {
      return { synced: true, movementCount: localMovements.length };
    }

    const whMap = new Map(nextWarehouses.map((w) => [w.id, w.nama]));
    const cloudMovements: PergerakanStokRecord[] = (mRows || []).map((r) => {
      const rawTipe = String(r.tipe);
      const normalizedTipe: PergerakanStokRecord['tipe'] =
        rawTipe === 'masuk'
          ? 'awal'
          : (rawTipe as PergerakanStokRecord['tipe']);
      return {
        id: String(r.id),
        merchant_id: String(r.merchant_id),
        produk_id: String(r.produk_id),
        produk_nama: r.produk_nama ? String(r.produk_nama) : 'Produk',
        gudang_id: r.gudang_id ? String(r.gudang_id) : undefined,
        gudang_nama: r.gudang_id ? whMap.get(String(r.gudang_id)) || 'Gudang' : 'Backoffice / Kasir',
        varian_id: r.varian_id ? String(r.varian_id) : null,
        qty: Number(r.qty),
        tipe: normalizedTipe,
        ref_id: r.ref_id ? String(r.ref_id) : null,
        nomor_referensi: r.nomor_referensi ? String(r.nomor_referensi) : undefined,
        catatan: r.catatan ? String(r.catatan) : undefined,
        waktu_client: String(r.waktu_client),
        waktu_server: String(r.waktu_server || r.waktu_client),
      };
    });

    // Union idempoten berdasarkan UUIDv7 id: pertahankan mutasi offline lokal yang belum tersinkron + semua baris cloud
    const unionMap = new Map<string, PergerakanStokRecord>();
    for (const local of localMovements) {
      if (demo || local.merchant_id === merchantId) {
        unionMap.set(local.id, local);
      }
    }
    for (const cloud of cloudMovements) {
      unionMap.set(cloud.id, cloud);
    }

    const merged = Array.from(unionMap.values()).sort(
      (a, b) => new Date(b.waktu_client).getTime() - new Date(a.waktu_client).getTime()
    );

    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_PERGERAKAN_STOK, JSON.stringify(merged));
    }

    kasirWhLastMerchantId = merchantId;
    kasirWhLastSyncAt = Date.now();
    return { synced: true, movementCount: merged.length };
      } finally {
        inFlightKasirWhSync = null;
      }
    })();

    inFlightKasirWhSync = task;
    return task;
  },

  subscribeStockRealtime(onChange: () => void): () => void {
    const supabase = getSupabaseClient();
    if (!supabase) return () => {};
    const merchantId = resolveMerchantUuid();
    const channel = supabase
      .channel(`diko-kasir-stock-${merchantId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'pergerakan_stok',
          filter: `merchant_id=eq.${merchantId}`,
        },
        () => {
          onChange();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  },

  resetWarehouseCache(): void {
    if (!isBrowser()) return;
    localStorage.removeItem(STORAGE_KEY_GUDANG);
    localStorage.removeItem(STORAGE_KEY_PERGERAKAN_STOK);
  },

  // Peta cepat stok saat ini per produk_id (untuk tampilan badge stok di layar kasir)
  getStokMap(): Record<string, number> {
    const summary = this.getStokRingkasan();
    const map: Record<string, number> = {};
    for (const row of summary) {
      map[row.produk_id] = row.total_stok;
    }
    return map;
  },
};

const KASIR_WH_TTL_MS = 45_000;
let kasirWhLastSyncAt = 0;
let kasirWhLastMerchantId: string | null = null;
let inFlightKasirWhSync: Promise<{
  synced: boolean;
  movementCount: number;
}> | null = null;

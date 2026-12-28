// Service layer pengelolaan Katalog Menu (Produk, Kategori, Varian) di Aplikasi Kasir Diko
// Mendukung persistensi lokal (localStorage) dan tersinkronisasi dengan Backoffice

import { Produk, Kategori, Varian, generateId } from '@kasir-pintar/core';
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

export interface ProductWithDetails extends Produk {
  kategori_nama?: string;
  variants: Varian[];
  stok_saat_ini?: number;
}

const DEFAULT_MERCHANT_ID = '01918a90-0000-7000-8000-000000000001';

const INITIAL_CATEGORIES: Kategori[] = [
  { id: 'cat-1', merchant_id: DEFAULT_MERCHANT_ID, nama: 'Kopi', urutan: 1, updated_at: new Date().toISOString(), deleted_at: null },
  { id: 'cat-2', merchant_id: DEFAULT_MERCHANT_ID, nama: 'Non-Kopi', urutan: 2, updated_at: new Date().toISOString(), deleted_at: null },
  { id: 'cat-3', merchant_id: DEFAULT_MERCHANT_ID, nama: 'Makanan', urutan: 3, updated_at: new Date().toISOString(), deleted_at: null },
  { id: 'cat-4', merchant_id: DEFAULT_MERCHANT_ID, nama: 'Snack', urutan: 4, updated_at: new Date().toISOString(), deleted_at: null },
];

const INITIAL_PRODUCTS: Array<Produk & { variants: Varian[] }> = [
  {
    id: 'p1',
    merchant_id: DEFAULT_MERCHANT_ID,
    kategori_id: 'cat-1',
    nama: 'Espresso',
    sku: 'KOP-ESP-01',
    harga: 15000,
    harga_modal: 6000,
    lacak_stok: true,
    updated_at: new Date().toISOString(),
    deleted_at: null,
    variants: [
      { id: 'v1', produk_id: 'p1', nama: 'Single Shot', selisih_harga: 0, updated_at: new Date().toISOString(), deleted_at: null },
      { id: 'v2', produk_id: 'p1', nama: 'Double Shot', selisih_harga: 5000, updated_at: new Date().toISOString(), deleted_at: null },
    ],
  },
  {
    id: 'p2',
    merchant_id: DEFAULT_MERCHANT_ID,
    kategori_id: 'cat-1',
    nama: 'Americano',
    sku: 'KOP-AME-02',
    harga: 18000,
    harga_modal: 7000,
    lacak_stok: true,
    updated_at: new Date().toISOString(),
    deleted_at: null,
    variants: [
      { id: 'v3', produk_id: 'p2', nama: 'Panas (Hot)', selisih_harga: 0, updated_at: new Date().toISOString(), deleted_at: null },
      { id: 'v4', produk_id: 'p2', nama: 'Dingin (Iced)', selisih_harga: 2000, updated_at: new Date().toISOString(), deleted_at: null },
    ],
  },
  {
    id: 'p3',
    merchant_id: DEFAULT_MERCHANT_ID,
    kategori_id: 'cat-1',
    nama: 'Kopi Susu Diko',
    sku: 'KOP-KSD-03',
    harga: 22000,
    harga_modal: 9500,
    lacak_stok: true,
    updated_at: new Date().toISOString(),
    deleted_at: null,
    variants: [
      { id: 'v5', produk_id: 'p3', nama: 'Reguler (Dingin)', selisih_harga: 0, updated_at: new Date().toISOString(), deleted_at: null },
      { id: 'v6', produk_id: 'p3', nama: 'Large (Dingin)', selisih_harga: 5000, updated_at: new Date().toISOString(), deleted_at: null },
    ],
  },
  {
    id: 'p4',
    merchant_id: DEFAULT_MERCHANT_ID,
    kategori_id: 'cat-1',
    nama: 'Cappuccino',
    sku: 'KOP-CAP-04',
    harga: 25000,
    harga_modal: 11000,
    lacak_stok: true,
    updated_at: new Date().toISOString(),
    deleted_at: null,
    variants: [
      { id: 'v7', produk_id: 'p4', nama: 'Panas', selisih_harga: 0, updated_at: new Date().toISOString(), deleted_at: null },
      { id: 'v8', produk_id: 'p4', nama: 'Dingin', selisih_harga: 2000, updated_at: new Date().toISOString(), deleted_at: null },
    ],
  },
  {
    id: 'p5',
    merchant_id: DEFAULT_MERCHANT_ID,
    kategori_id: 'cat-2',
    nama: 'Matcha Latte',
    sku: 'NON-MAT-05',
    harga: 27000,
    harga_modal: 12500,
    lacak_stok: true,
    updated_at: new Date().toISOString(),
    deleted_at: null,
    variants: [
      { id: 'v9', produk_id: 'p5', nama: 'Dingin', selisih_harga: 0, updated_at: new Date().toISOString(), deleted_at: null },
      { id: 'v10', produk_id: 'p5', nama: 'Panas', selisih_harga: 0, updated_at: new Date().toISOString(), deleted_at: null },
    ],
  },
  {
    id: 'p6',
    merchant_id: DEFAULT_MERCHANT_ID,
    kategori_id: 'cat-2',
    nama: 'Coklat Belgia',
    sku: 'NON-COK-06',
    harga: 24000,
    harga_modal: 11000,
    lacak_stok: true,
    updated_at: new Date().toISOString(),
    deleted_at: null,
    variants: [],
  },
  {
    id: 'p7',
    merchant_id: DEFAULT_MERCHANT_ID,
    kategori_id: 'cat-3',
    nama: 'Nasi Goreng Diko Spesial',
    sku: 'MAK-NGS-07',
    harga: 28000,
    harga_modal: 13000,
    lacak_stok: false,
    updated_at: new Date().toISOString(),
    deleted_at: null,
    variants: [],
  },
  {
    id: 'p8',
    merchant_id: DEFAULT_MERCHANT_ID,
    kategori_id: 'cat-3',
    nama: 'Roti Bakar Coklat Keju',
    sku: 'MAK-ROB-08',
    harga: 18000,
    harga_modal: 8000,
    lacak_stok: false,
    updated_at: new Date().toISOString(),
    deleted_at: null,
    variants: [],
  },
  {
    id: 'p9',
    merchant_id: DEFAULT_MERCHANT_ID,
    kategori_id: 'cat-4',
    nama: 'Kentang Goreng Krispi',
    sku: 'SNK-KTG-09',
    harga: 18000,
    harga_modal: 8500,
    lacak_stok: true,
    updated_at: new Date().toISOString(),
    deleted_at: null,
    variants: [],
  },
  {
    id: 'p10',
    merchant_id: DEFAULT_MERCHANT_ID,
    kategori_id: 'cat-4',
    nama: 'Croissant Butter',
    sku: 'SNK-CRS-10',
    harga: 19000,
    harga_modal: 9000,
    lacak_stok: true,
    updated_at: new Date().toISOString(),
    deleted_at: null,
    variants: [],
  },
];

const STORAGE_KEY_CATEGORIES = 'diko_backoffice_categories';
const STORAGE_KEY_PRODUCTS = 'diko_backoffice_products';

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

export const catalogService = {
  // === KATEGORI ===
  getCategories(): Kategori[] {
    const demo = isDemoMerchant();
    if (!isBrowser()) return demo ? INITIAL_CATEGORIES : [];
    const stored = localStorage.getItem(STORAGE_KEY_CATEGORIES);
    if (!stored) {
      if (demo) {
        localStorage.setItem(STORAGE_KEY_CATEGORIES, JSON.stringify(INITIAL_CATEGORIES));
        return INITIAL_CATEGORIES;
      }
      return [];
    }
    try {
      const parsed: Kategori[] = JSON.parse(stored);
      return parsed.filter((c) => !c.deleted_at);
    } catch {
      return demo ? INITIAL_CATEGORIES : [];
    }
  },

  saveCategory(nama: string, urutan?: number, id?: string): Kategori {
    const categories = this.getCategories();
    const merchantId = resolveMerchantUuid();
    const now = new Date().toISOString();

    let saved: Kategori;
    if (id) {
      // Update
      const updated = categories.map((c) =>
        c.id === id ? { ...c, nama, urutan: urutan ?? c.urutan, updated_at: now } : c
      );
      if (isBrowser()) {
        localStorage.setItem(STORAGE_KEY_CATEGORIES, JSON.stringify(updated));
      }
      saved = updated.find((c) => c.id === id)!;
    } else {
      // Create baru
      const newCat: Kategori = {
        id: generateId(),
        merchant_id: merchantId,
        nama,
        urutan: urutan ?? categories.length + 1,
        updated_at: now,
        deleted_at: null,
      };
      const updated = [...categories, newCat];
      if (isBrowser()) {
        localStorage.setItem(STORAGE_KEY_CATEGORIES, JSON.stringify(updated));
      }
      saved = newCat;
    }

    const supabase = getSupabaseClient();
    if (supabase && UUID_REGEX.test(saved.id) && UUID_REGEX.test(merchantId)) {
      void (async () => {
        await supabase.from('kategori').upsert(
          {
            id: saved.id,
            merchant_id: merchantId,
            nama: saved.nama,
            urutan: saved.urutan,
            updated_at: saved.updated_at,
            deleted_at: null,
          },
          { onConflict: 'id' }
        );
      })();
    }

    return saved;
  },

  deleteCategory(id: string): void {
    const categories = this.getCategories();
    const merchantId = resolveMerchantUuid();
    const now = new Date().toISOString();
    const updated = categories.map((c) => (c.id === id ? { ...c, deleted_at: now, updated_at: now } : c));
    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_CATEGORIES, JSON.stringify(updated));
    }

    const supabase = getSupabaseClient();
    if (supabase && UUID_REGEX.test(id) && UUID_REGEX.test(merchantId)) {
      void (async () => {
        await supabase
          .from('kategori')
          .update({ deleted_at: now, updated_at: now })
          .eq('id', id)
          .eq('merchant_id', merchantId);
      })();
    }
  },

  // === PRODUK ===
  getProducts(): ProductWithDetails[] {
    const demo = isDemoMerchant();
    const categories = this.getCategories();
    const catMap = new Map(categories.map((c) => [c.id, c.nama]));

    let rawProducts: Array<Produk & { variants: Varian[] }> = demo ? INITIAL_PRODUCTS : [];
    if (isBrowser()) {
      const stored = localStorage.getItem(STORAGE_KEY_PRODUCTS);
      if (!stored) {
        if (demo) {
          localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(INITIAL_PRODUCTS));
        } else {
          rawProducts = [];
        }
      } else {
        try {
          rawProducts = JSON.parse(stored);
        } catch {
          rawProducts = demo ? INITIAL_PRODUCTS : [];
        }
      }
    }

    return rawProducts
      .filter((p) => !p.deleted_at)
      .map((p) => ({
        ...p,
        kategori_nama: p.kategori_id ? catMap.get(p.kategori_id) || 'Tanpa Kategori' : 'Tanpa Kategori',
        variants: (p.variants || []).filter((v) => !v.deleted_at),
      }));
  },

  saveProduct(data: {
    id?: string;
    nama: string;
    kategori_id: string | null;
    sku: string | null;
    harga: number;
    harga_modal?: number;
    lacak_stok: boolean;
    variants: Array<{ id?: string; nama: string; selisih_harga: number }>;
  }): ProductWithDetails {
    const products = this.getProducts();
    const merchantId = resolveMerchantUuid();
    const now = new Date().toISOString();
    const productId = data.id || generateId();
    const existingProduct = data.id ? products.find((p) => p.id === data.id) : undefined;
    const previousVariantIds = (existingProduct?.variants || []).map((v) => v.id);
    const hargaModal = Math.max(0, Math.round(Number(data.harga_modal) || 0));

    const formattedVariants: Varian[] = data.variants.map((v) => ({
      id: v.id && UUID_REGEX.test(v.id) ? v.id : v.id || generateId(),
      produk_id: productId,
      nama: v.nama,
      selisih_harga: Math.round(Number(v.selisih_harga) || 0),
      updated_at: now,
      deleted_at: null,
    }));

    let updated: Array<Produk & { variants: Varian[] }>;
    let savedRow: Produk & { variants: Varian[] };

    if (data.id && existingProduct) {
      // Update produk
      savedRow = {
        ...existingProduct,
        merchant_id: merchantId,
        nama: data.nama,
        kategori_id: data.kategori_id,
        sku: data.sku,
        harga: Math.round(Number(data.harga)),
        harga_modal: hargaModal,
        lacak_stok: data.lacak_stok,
        updated_at: now,
        variants: formattedVariants,
      };
      updated = products.map((p) => (p.id === data.id ? savedRow : p));
    } else {
      // Tambah baru
      savedRow = {
        id: productId,
        merchant_id: merchantId,
        nama: data.nama,
        kategori_id: data.kategori_id,
        sku: data.sku,
        harga: Math.round(Number(data.harga)),
        harga_modal: hargaModal,
        lacak_stok: data.lacak_stok,
        updated_at: now,
        deleted_at: null,
        variants: formattedVariants,
      };
      updated = [savedRow, ...products];
    }

    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(updated));
    }

    const supabase = getSupabaseClient();
    if (supabase && UUID_REGEX.test(productId) && UUID_REGEX.test(merchantId)) {
      const kategoriUuid =
        savedRow.kategori_id && UUID_REGEX.test(savedRow.kategori_id) ? savedRow.kategori_id : null;
      const activeVarIds = new Set(formattedVariants.map((v) => v.id));
      const removedVariantIds = previousVariantIds.filter(
        (oldId) => UUID_REGEX.test(oldId) && !activeVarIds.has(oldId)
      );

      void (async () => {
        const { error: pErr } = await supabase.from('produk').upsert(
          {
            id: productId,
            merchant_id: merchantId,
            kategori_id: kategoriUuid,
            nama: savedRow.nama,
            sku: savedRow.sku,
            harga: savedRow.harga,
            harga_modal: savedRow.harga_modal ?? 0,
            lacak_stok: savedRow.lacak_stok,
            updated_at: now,
            deleted_at: null,
          },
          { onConflict: 'id' }
        );
        if (pErr) return;

        const validVariants = formattedVariants.filter((v) => UUID_REGEX.test(v.id));
        if (validVariants.length > 0) {
          await supabase.from('varian').upsert(
            validVariants.map((v) => ({
              id: v.id,
              produk_id: productId,
              nama: v.nama,
              selisih_harga: v.selisih_harga,
              updated_at: now,
              deleted_at: null,
            })),
            { onConflict: 'id' }
          );
        }

        if (removedVariantIds.length > 0) {
          await supabase
            .from('varian')
            .update({ deleted_at: now, updated_at: now })
            .eq('produk_id', productId)
            .in('id', removedVariantIds);
        }
      })();
    }

    return this.getProducts().find((p) => p.id === productId)!;
  },

  deleteProduct(id: string): void {
    const products = this.getProducts();
    const merchantId = resolveMerchantUuid();
    const now = new Date().toISOString();
    const updated = products.map((p) => (p.id === id ? { ...p, deleted_at: now, updated_at: now } : p));
    if (isBrowser()) {
      localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(updated));
    }

    const supabase = getSupabaseClient();
    if (supabase && UUID_REGEX.test(id) && UUID_REGEX.test(merchantId)) {
      void (async () => {
        await supabase
          .from('produk')
          .update({ deleted_at: now, updated_at: now })
          .eq('id', id)
          .eq('merchant_id', merchantId);
      })();
    }
  },

  clearCatalogCache(): void {
    if (!isBrowser()) return;
    localStorage.removeItem(STORAGE_KEY_CATEGORIES);
    localStorage.removeItem(STORAGE_KEY_PRODUCTS);
  },

  /**
   * Tarik katalog 1-arah (Kategori, Produk, Varian) dari Supabase → SQLite/localStorage Kasir (Rule 2.5)
   */
  async syncFromSupabaseAsync(merchantIdOverride?: string, force = false): Promise<{
    synced: boolean;
    categoryCount: number;
    productCount: number;
  }> {
    const supabase = getSupabaseClient();
    if (!supabase || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return {
        synced: false,
        categoryCount: this.getCategories().length,
        productCount: this.getProducts().length,
      };
    }

    const merchantId =
      merchantIdOverride && UUID_REGEX.test(merchantIdOverride)
        ? merchantIdOverride
        : resolveMerchantUuid();
    const demo = merchantId === DEFAULT_MERCHANT_UUID;

    if (
      !force &&
      kasirCatLastMerchantId === merchantId &&
      Date.now() - kasirCatLastSyncAt < KASIR_CATALOG_TTL_MS
    ) {
      return {
        synced: false,
        categoryCount: this.getCategories().length,
        productCount: this.getProducts().length,
      };
    }

    if (inFlightKasirCatSync && !force) {
      return inFlightKasirCatSync;
    }

    const task = (async () => {
      try {
        const [{ data: kRows, error: kErr }, { data: pRows, error: pErr }] = await Promise.all([
          supabase
            .from('kategori')
            .select('id, merchant_id, nama, urutan, updated_at, deleted_at')
            .eq('merchant_id', merchantId)
            .is('deleted_at', null)
            .order('urutan', { ascending: true }),
          supabase
            .from('produk')
            .select('id, merchant_id, kategori_id, nama, sku, harga, harga_modal, lacak_stok, updated_at, deleted_at')
            .eq('merchant_id', merchantId)
            .is('deleted_at', null)
            .order('updated_at', { ascending: false }),
        ]);

        if (kErr || pErr) {
          return {
            synced: false,
            categoryCount: this.getCategories().length,
            productCount: this.getProducts().length,
          };
        }

        if (demo && (!kRows || kRows.length === 0) && (!pRows || pRows.length === 0)) {
          kasirCatLastMerchantId = merchantId;
          kasirCatLastSyncAt = Date.now();
          return {
            synced: true,
            categoryCount: this.getCategories().length,
            productCount: this.getProducts().length,
          };
        }

        const productIds = (pRows || []).map((p) => String(p.id));
        const varianByProduct = new Map<string, Varian[]>();

        if (productIds.length > 0) {
          const { data: vRows } = await supabase
            .from('varian')
            .select('id, produk_id, nama, selisih_harga, updated_at, deleted_at')
            .in('produk_id', productIds)
            .is('deleted_at', null);

          if (vRows) {
            for (const v of vRows) {
              const pid = String(v.produk_id);
              const list = varianByProduct.get(pid) || [];
              list.push({
                id: String(v.id),
                produk_id: pid,
                nama: String(v.nama),
                selisih_harga: Number(v.selisih_harga || 0),
                updated_at: String(v.updated_at || new Date().toISOString()),
                deleted_at: null,
              });
              varianByProduct.set(pid, list);
            }
          }
        }

        const mappedCats: Kategori[] = (kRows || []).map((k) => ({
          id: String(k.id),
          merchant_id: String(k.merchant_id),
          nama: String(k.nama),
          urutan: Number(k.urutan || 0),
          updated_at: String(k.updated_at || new Date().toISOString()),
          deleted_at: null,
        }));

        const mappedProds: Array<Produk & { variants: Varian[] }> = (pRows || []).map((p) => ({
          id: String(p.id),
          merchant_id: String(p.merchant_id),
          kategori_id: p.kategori_id ? String(p.kategori_id) : null,
          nama: String(p.nama),
          sku: p.sku ? String(p.sku) : null,
          harga: Number(p.harga || 0),
          harga_modal: Math.max(0, Math.round(Number(p.harga_modal || 0))),
          lacak_stok: Boolean(p.lacak_stok),
          updated_at: String(p.updated_at || new Date().toISOString()),
          deleted_at: null,
          variants: varianByProduct.get(String(p.id)) || [],
        }));

        if (isBrowser()) {
          localStorage.setItem(STORAGE_KEY_CATEGORIES, JSON.stringify(mappedCats));
          localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(mappedProds));
        }

        kasirCatLastMerchantId = merchantId;
        kasirCatLastSyncAt = Date.now();
        return {
          synced: true,
          categoryCount: mappedCats.length,
          productCount: mappedProds.length,
        };
      } finally {
        inFlightKasirCatSync = null;
      }
    })();

    inFlightKasirCatSync = task;
    return task;
  },
};

const KASIR_CATALOG_TTL_MS = 45_000;
let kasirCatLastSyncAt = 0;
let kasirCatLastMerchantId: string | null = null;
let inFlightKasirCatSync: Promise<{
  synced: boolean;
  categoryCount: number;
  productCount: number;
}> | null = null;

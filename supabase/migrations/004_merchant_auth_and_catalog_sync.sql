-- Diko (Digital Toko) — Pemilik Auth Supabase & Sinkronisasi Katalog 1-Arah (Backoffice -> Kasir)
-- Menambahkan relasi auth_user_id pada merchant serta indeks untuk sinkronisasi katalog cepat.

alter table public.merchant
  add column if not exists auth_user_id uuid unique;

create index if not exists idx_merchant_auth_user_id on public.merchant(auth_user_id);
create index if not exists idx_kategori_merchant_id on public.kategori(merchant_id);
create index if not exists idx_produk_merchant_id on public.produk(merchant_id);
create index if not exists idx_varian_produk_id on public.varian(produk_id);

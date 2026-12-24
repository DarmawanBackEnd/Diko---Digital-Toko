-- Diko (Digital Toko) — Pengaturan Profil Toko, Footer Struk & Gambar QRIS Statis
-- Menambahkan kolom telepon, footer_struk, dan qris_image_url pada public.merchant

alter table public.merchant
  add column if not exists telepon text,
  add column if not exists footer_struk text,
  add column if not exists qris_image_url text;

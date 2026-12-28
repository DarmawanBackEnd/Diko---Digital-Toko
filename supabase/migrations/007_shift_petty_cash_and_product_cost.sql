-- Diko (Digital Toko) — Kas Keluar/Masuk Laci Shift (Petty Cash) & Harga Modal Opsional per Menu (HPP)
alter table public.produk
  add column if not exists harga_modal bigint not null default 0;

alter table public.shift
  add column if not exists total_kas_masuk bigint not null default 0,
  add column if not exists total_kas_keluar bigint not null default 0,
  add column if not exists mutasi_kas jsonb not null default '[]'::jsonb;

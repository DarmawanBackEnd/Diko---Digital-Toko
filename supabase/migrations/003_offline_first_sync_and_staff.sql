-- Diko (Digital Toko) — Offline-First POS Sync, Staf 3 Peran, RLS & Realtime
-- Diterapkan ke Supabase project bikipzvmfefswazvdcal

create table if not exists public.merchant (
  id            uuid primary key,
  nama          text not null,
  jenis_usaha   text not null default 'fnb' check (jenis_usaha in ('fnb', 'retail')),
  alamat        text,
  email_owner   text,
  kode_pairing  text not null unique,
  created_at    timestamptz not null default now()
);

create table if not exists public.device (
  id            uuid primary key,
  merchant_id   uuid not null references public.merchant(id) on delete cascade,
  kode          text not null,
  nama          text not null,
  last_sync_at  timestamptz,
  unique (merchant_id, kode)
);

create table if not exists public.pengguna (
  id                uuid primary key,
  merchant_id       uuid not null references public.merchant(id) on delete cascade,
  nama              text not null,
  email             text,
  pin_hash          text not null,
  peran             text not null check (peran in ('owner', 'manager', 'kasir')),
  aktif             boolean not null default true,
  is_primary_owner  boolean not null default false,
  updated_at        timestamptz not null default now()
);

create table if not exists public.shift (
  id              uuid primary key,
  merchant_id     uuid not null references public.merchant(id) on delete cascade,
  device_kode     text not null default 'D1',
  kasir_nama      text not null,
  dibuka_pada     timestamptz not null,
  ditutup_pada    timestamptz,
  kas_awal        bigint not null default 0,
  total_tunai     bigint not null default 0,
  total_qris      bigint not null default 0,
  total_transaksi int not null default 0,
  kas_ekspektasi  bigint,
  kas_akhir       bigint,
  selisih         bigint,
  waktu_server    timestamptz not null default now()
);

create table if not exists public.transaksi (
  id              uuid primary key,
  merchant_id     uuid not null references public.merchant(id) on delete cascade,
  device_kode     text not null default 'D1',
  shift_id        text,
  kasir_nama      text not null,
  nomor_struk     text not null,
  subtotal        bigint not null,
  diskon          bigint not null default 0,
  total           bigint not null,
  metode_bayar    text not null check (metode_bayar in ('tunai', 'qris')),
  dibayar         bigint not null,
  kembalian       bigint not null default 0,
  tipe_pesanan    text not null default 'dine_in' check (tipe_pesanan in ('dine_in', 'takeaway')),
  nomor_meja      text,
  status          text not null default 'selesai' check (status in ('selesai', 'void')),
  void_alasan     text,
  void_oleh       text,
  void_pada       timestamptz,
  waktu_client    timestamptz not null,
  waktu_server    timestamptz not null default now(),
  unique (merchant_id, device_kode, nomor_struk)
);

create table if not exists public.transaksi_item (
  id            uuid primary key,
  transaksi_id  uuid not null references public.transaksi(id) on delete cascade,
  produk_id     text not null,
  varian_id     text,
  nama_produk   text not null,
  harga_satuan  bigint not null,
  qty           int not null check (qty > 0),
  diskon        bigint not null default 0,
  catatan       text,
  subtotal      bigint not null
);

create table if not exists public.pergerakan_stok (
  id              uuid primary key,
  merchant_id     uuid not null references public.merchant(id) on delete cascade,
  produk_id       text not null,
  produk_nama     text,
  gudang_id       text,
  varian_id       text,
  qty             int not null,
  tipe            text not null check (tipe in ('penjualan', 'masuk', 'penyesuaian', 'awal', 'void')),
  ref_id          text,
  nomor_referensi text,
  catatan         text,
  waktu_client    timestamptz not null,
  waktu_server    timestamptz not null default now()
);

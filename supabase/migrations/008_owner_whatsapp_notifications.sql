-- Diko (Digital Toko) — Modul Notifikasi WhatsApp Otomatis Khusus Owner
alter table public.merchant
  add column if not exists wa_owner_phone text,
  add column if not exists wa_notify_shift boolean not null default false,
  add column if not exists wa_notify_void boolean not null default false;

create table if not exists public.notifikasi_wa_log (
  id uuid primary key,
  merchant_id uuid not null references public.merchant(id) on delete cascade,
  event_type text not null check (event_type in ('test', 'shift_close', 'tx_void')),
  ref_key text,
  target_phone text not null,
  provider text not null check (provider in ('simulation', 'fonnte', 'meta_cloud')),
  status text not null check (status in ('sent', 'simulated', 'failed')),
  message_preview text not null,
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifikasi_wa_log_merchant_created
  on public.notifikasi_wa_log (merchant_id, created_at desc);

create unique index if not exists idx_notifikasi_wa_log_ref_key
  on public.notifikasi_wa_log (merchant_id, ref_key)
  where ref_key is not null;

alter table public.notifikasi_wa_log enable row level security;

drop policy if exists "diko_mvp_notifikasi_wa_log_access" on public.notifikasi_wa_log;
create policy "diko_mvp_notifikasi_wa_log_access"
  on public.notifikasi_wa_log
  for all
  using (true)
  with check (true);

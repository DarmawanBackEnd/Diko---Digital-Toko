-- Diko (Digital Toko) — Langganan SaaS & Tagihan Mayar.id
alter table public.merchant
  add column if not exists plan_tier text not null default 'starter'
    check (plan_tier in ('starter', 'pro_monthly', 'pro_yearly')),
  add column if not exists plan_status text not null default 'active'
    check (plan_status in ('active', 'past_due', 'canceled')),
  add column if not exists plan_active_until timestamptz;

create table if not exists public.langganan_invoice (
  id uuid primary key,
  merchant_id uuid not null references public.merchant(id) on delete cascade,
  invoice_number text not null unique,
  plan_tier text not null check (plan_tier in ('pro_monthly', 'pro_yearly')),
  amount bigint not null check (amount > 0),
  promo_applied boolean not null default true,
  provider text not null check (provider in ('mayar_simulation', 'mayar_live')),
  mayar_transaction_id text,
  payment_url text,
  payment_method text,
  status text not null check (status in ('pending', 'paid', 'expired', 'canceled')),
  paid_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_langganan_invoice_merchant_created
  on public.langganan_invoice (merchant_id, created_at desc);

alter table public.langganan_invoice enable row level security;

drop policy if exists "diko_mvp_langganan_invoice_access" on public.langganan_invoice;
create policy "diko_mvp_langganan_invoice_access"
  on public.langganan_invoice
  for all
  using (true)
  with check (true);

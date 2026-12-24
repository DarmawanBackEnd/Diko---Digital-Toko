-- Diko (Digital Toko) — Payload Teks QRIS Statis EMVCo untuk QRIS Nominal Otomatis Offline
alter table public.merchant
  add column if not exists qris_payload text;

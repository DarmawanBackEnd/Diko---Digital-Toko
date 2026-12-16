// Klien Supabase untuk Aplikasi Kasir Diko (hanya dipakai oleh Background Outbox Worker & Sync 1 Arah)
// ATURAN AGENTS.md 2.2: JANGAN PERNAH memanggil klien ini secara blocking di alur tombol "Bayar"!

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const DEFAULT_MERCHANT_UUID =
  import.meta.env.VITE_DIKO_MERCHANT_ID || '01950000-0000-7000-8000-000000000001';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

let cachedClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseUrl && supabaseKey);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!supabaseUrl || !supabaseKey) return null;
  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cachedClient;
}

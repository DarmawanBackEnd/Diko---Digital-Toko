// Klien Supabase untuk Backoffice Web Diko (Realtime Transaksi, Audit Shift, dan Manajemen Staf)

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const DEFAULT_MERCHANT_UUID =
  process.env.NEXT_PUBLIC_DIKO_MERCHANT_ID || '01950000-0000-7000-8000-000000000001';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let cachedClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseUrl && supabaseKey);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!supabaseUrl || !supabaseKey) return null;
  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  }
  return cachedClient;
}

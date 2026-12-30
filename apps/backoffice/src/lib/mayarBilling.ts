// Helper Server-Side Integrasi Langganan Mayar.id — Diko Backoffice
// Mendukung 2 mode via environment variables:
// 1. mayar_simulation (default Rp 0 — alur checkout & aktivasi Pro langsung di Backoffice untuk demo investor)
// 2. mayar_live (MAYAR_API_KEY aktif — membuat payment link nyata di api.mayar.id)

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { BillingProvider, PaidPlanTier } from './subscriptionPlans';

export interface MayarProviderInfo {
  provider: BillingProvider;
  label: string;
  isLive: boolean;
  envHint: string;
}

export interface CreateMayarCheckoutInput {
  invoiceNumber: string;
  planTier: PaidPlanTier;
  planName: string;
  amount: number;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  redirectUrl: string;
}

export interface CreateMayarCheckoutResult {
  ok: boolean;
  provider: BillingProvider;
  mayarTransactionId: string | null;
  paymentUrl: string | null;
  expiresAt: string;
  error?: string;
}

export function getServerSupabaseClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function getMayarProviderInfo(): MayarProviderInfo {
  const apiKey = (process.env.MAYAR_API_KEY || '').trim();
  const mode = (process.env.MAYAR_MODE || '').trim().toLowerCase();
  const isSandbox = (process.env.MAYAR_SANDBOX || '').trim().toLowerCase() === 'true';

  if (apiKey && mode !== 'simulation') {
    return {
      provider: 'mayar_live',
      label: isSandbox ? 'Mayar.id Sandbox Aktif' : 'Mayar.id Live Aktif',
      isLive: true,
      envHint: isSandbox
        ? 'Terhubung ke Mayar Sandbox (api.mayar.io) via MAYAR_API_KEY.'
        : 'Terhubung ke API pembayaran Mayar.id via MAYAR_API_KEY.',
    };
  }

  return {
    provider: 'mayar_simulation',
    label: 'Mode Simulasi Mayar.id',
    isLive: false,
    envHint:
      'Tambahkan MAYAR_API_KEY di apps/backoffice/.env.local atau Environment Variables Vercel untuk mengaktifkan payment link Mayar.id nyata.',
  };
}

export async function createMayarCheckoutLink(
  input: CreateMayarCheckoutInput
): Promise<CreateMayarCheckoutResult> {
  const info = getMayarProviderInfo();
  const expiresAt = new Date(Date.now() + 24 * 3_600_000).toISOString();

  if (info.provider === 'mayar_simulation') {
    const suffix = input.invoiceNumber.replace(/[^A-Z0-9]/g, '').slice(-8);
    return {
      ok: true,
      provider: 'mayar_simulation',
      mayarTransactionId: `MAYAR-SIM-${suffix}`,
      paymentUrl: null,
      expiresAt,
    };
  }

  const apiKey = (process.env.MAYAR_API_KEY || '').trim();
  const isSandbox = (process.env.MAYAR_SANDBOX || '').trim().toLowerCase() === 'true';
  const defaultBaseUrl = isSandbox
    ? 'https://api.mayar.io/hl/v1'
    : 'https://api.mayar.id/hl/v1';
  const baseUrl = (process.env.MAYAR_API_BASE_URL || defaultBaseUrl)
    .trim()
    .replace(/\/+$/, '');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);

  try {
    const res = await fetch(`${baseUrl}/payment/create`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: input.customerName || 'Merchant DIKO',
        email: input.customerEmail || 'billing@dikopos.id',
        amount: Math.round(input.amount),
        mobile: input.customerPhone || '081234567890',
        redirectURL: input.redirectUrl,
        description: `Langganan ${input.planName} (${input.invoiceNumber})`,
        expiredAt: expiresAt,
      }),
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => null)) as {
      statusCode?: number;
      messages?: string;
      data?: { id?: string; transaction_id?: string; transactionId?: string; link?: string };
    } | null;

    if (!res.ok || !data?.data?.link) {
      return {
        ok: false,
        provider: 'mayar_live',
        mayarTransactionId: null,
        paymentUrl: null,
        expiresAt,
        error: data?.messages || `Gagal membuat tautan pembayaran Mayar.id (HTTP ${res.status}).`,
      };
    }

    return {
      ok: true,
      provider: 'mayar_live',
      mayarTransactionId:
        data.data.transactionId || data.data.transaction_id || data.data.id || null,
      paymentUrl: data.data.link,
      expiresAt,
    };
  } catch (err) {
    return {
      ok: false,
      provider: 'mayar_live',
      mayarTransactionId: null,
      paymentUrl: null,
      expiresAt,
      error:
        err instanceof Error && err.name === 'AbortError'
          ? 'Timeout koneksi ke api.mayar.id (>12 detik).'
          : err instanceof Error
          ? err.message
          : 'Gagal menghubungi API Mayar.id.',
    };
  } finally {
    clearTimeout(timer);
  }
}

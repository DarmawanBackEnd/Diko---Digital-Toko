// Client Service untuk Halaman Langganan & Tagihan (Mayar.id) — Backoffice Diko

import { getSupabaseClient, DEFAULT_MERCHANT_UUID } from './supabaseClient';
import { backofficeStaffService } from './staffService';
import type {
  BillingProvider,
  InvoiceStatus,
  PaidPlanTier,
  PlanStatus,
  PlanTier,
} from '../lib/subscriptionPlans';
import type { MayarProviderInfo } from '../lib/mayarBilling';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STORAGE_KEY_INVOICES = 'diko_billing_invoices_v1';

export interface OwnerInvoiceRecord {
  id: string;
  merchant_id: string;
  invoice_number: string;
  plan_tier: PaidPlanTier;
  amount: number;
  promo_applied: boolean;
  provider: BillingProvider;
  mayar_transaction_id: string | null;
  payment_url: string | null;
  payment_method: string | null;
  status: InvoiceStatus;
  paid_at: string | null;
  expires_at: string | null;
  created_at: string;
}

export interface SubscriptionSnapshot {
  plan_tier: PlanTier;
  plan_status: PlanStatus;
  plan_active_until: string | null;
}

function getLocalInvoices(): OwnerInvoiceRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_INVOICES);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OwnerInvoiceRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalInvoices(list: OwnerInvoiceRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_INVOICES, JSON.stringify(list.slice(0, 20)));
  } catch {
    // ignore storage quota errors
  }
}

export const billingService = {
  async getProviderStatusAsync(): Promise<MayarProviderInfo> {
    try {
      const res = await fetch('/api/billing/status', { cache: 'no-store' });
      if (!res.ok) throw new Error('status error');
      return (await res.json()) as MayarProviderInfo;
    } catch {
      return {
        provider: 'mayar_simulation',
        label: 'Mode Simulasi Mayar.id',
        isLive: false,
        envHint: 'Tidak dapat membaca status server; default Mode Simulasi.',
      };
    }
  },

  async fetchInvoicesAsync(merchantId?: string): Promise<OwnerInvoiceRecord[]> {
    const local = getLocalInvoices();
    const supabase = getSupabaseClient();
    const targetId =
      merchantId && UUID_REGEX.test(merchantId) ? merchantId : DEFAULT_MERCHANT_UUID;
    if (!supabase) return local;

    try {
      const { data, error } = await supabase
        .from('langganan_invoice')
        .select(
          'id, merchant_id, invoice_number, plan_tier, amount, promo_applied, provider, mayar_transaction_id, payment_url, payment_method, status, paid_at, expires_at, created_at'
        )
        .eq('merchant_id', targetId)
        .order('created_at', { ascending: false })
        .limit(20);

      if (error || !data) return local;

      const mapped: OwnerInvoiceRecord[] = data.map((row) => ({
        id: String(row.id),
        merchant_id: String(row.merchant_id),
        invoice_number: String(row.invoice_number),
        plan_tier: row.plan_tier === 'pro_yearly' ? 'pro_yearly' : 'pro_monthly',
        amount: Number(row.amount || 0),
        promo_applied: Boolean(row.promo_applied),
        provider: row.provider === 'mayar_live' ? 'mayar_live' : 'mayar_simulation',
        mayar_transaction_id: row.mayar_transaction_id ? String(row.mayar_transaction_id) : null,
        payment_url: row.payment_url ? String(row.payment_url) : null,
        payment_method: row.payment_method ? String(row.payment_method) : null,
        status: (row.status === 'paid' || row.status === 'expired' || row.status === 'canceled'
          ? row.status
          : 'pending') as InvoiceStatus,
        paid_at: row.paid_at ? String(row.paid_at) : null,
        expires_at: row.expires_at ? String(row.expires_at) : null,
        created_at: String(row.created_at),
      }));

      if (mapped.length > 0) {
        saveLocalInvoices(mapped);
        return mapped;
      }
      return local;
    } catch {
      return local;
    }
  },

  async createCheckoutAsync(input: {
    merchantId: string;
    planTier: PaidPlanTier;
    namaToko?: string;
    emailOwner?: string;
    telepon?: string;
  }): Promise<{ ok: boolean; invoice?: OwnerInvoiceRecord; error?: string }> {
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as {
        ok: boolean;
        invoice?: OwnerInvoiceRecord;
        error?: string;
      };
      if (!data.ok || !data.invoice) {
        return { ok: false, error: data.error || 'Gagal membuat tagihan langganan.' };
      }
      const existing = getLocalInvoices().filter((inv) => inv.id !== data.invoice!.id);
      saveLocalInvoices([data.invoice, ...existing]);
      return { ok: true, invoice: data.invoice };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal menghubungi server tagihan.',
      };
    }
  },

  async confirmSimulatedPaymentAsync(input: {
    merchantId: string;
    invoiceId: string;
    planTier: PaidPlanTier;
    paymentMethod: string;
  }): Promise<{
    ok: boolean;
    invoice?: OwnerInvoiceRecord;
    subscription?: SubscriptionSnapshot;
    error?: string;
  }> {
    try {
      const res = await fetch('/api/billing/simulate-pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'pay',
          merchantId: input.merchantId,
          invoiceId: input.invoiceId,
          planTier: input.planTier,
          paymentMethod: input.paymentMethod,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        invoice?: Partial<OwnerInvoiceRecord>;
        subscription?: SubscriptionSnapshot;
        error?: string;
      };

      if (!data.ok || !data.subscription) {
        return { ok: false, error: data.error || 'Gagal memproses simulasi pembayaran.' };
      }

      const updatedLocal = getLocalInvoices().map((inv) =>
        inv.id === input.invoiceId
          ? {
              ...inv,
              status: 'paid' as const,
              payment_method: input.paymentMethod,
              paid_at: data.invoice?.paid_at || new Date().toISOString(),
            }
          : inv
      );
      saveLocalInvoices(updatedLocal);
      backofficeStaffService.updateLocalSubscriptionCache(data.subscription);

      return {
        ok: true,
        invoice: updatedLocal.find((inv) => inv.id === input.invoiceId),
        subscription: data.subscription,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal menghubungi server simulasi pembayaran.',
      };
    }
  },

  async downgradeToStarterAsync(merchantId: string): Promise<{
    ok: boolean;
    subscription?: SubscriptionSnapshot;
    error?: string;
  }> {
    try {
      const res = await fetch('/api/billing/simulate-pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'downgrade_starter', merchantId }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        subscription?: SubscriptionSnapshot;
        error?: string;
      };
      if (!data.ok || !data.subscription) {
        return { ok: false, error: data.error || 'Gagal mengembalikan paket ke Starter.' };
      }
      backofficeStaffService.updateLocalSubscriptionCache(data.subscription);
      return { ok: true, subscription: data.subscription };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal menghubungi server.',
      };
    }
  },
};

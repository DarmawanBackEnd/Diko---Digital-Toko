import { NextResponse } from 'next/server';
import { generateId } from '@kasir-pintar/core';
import {
  generateInvoiceNumber,
  getPlanById,
  isPaidPlanTier,
} from '@/lib/subscriptionPlans';
import { createMayarCheckoutLink, getServerSupabaseClient } from '@/lib/mayarBilling';

export const dynamic = 'force-dynamic';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  if (!isRecord(rawBody)) {
    return NextResponse.json(
      { ok: false, error: 'Body permintaan harus berupa objek JSON.' },
      { status: 400 }
    );
  }

  const merchantId = typeof rawBody.merchantId === 'string' ? rawBody.merchantId.trim() : '';
  if (!UUID_REGEX.test(merchantId)) {
    return NextResponse.json({ ok: false, error: 'merchantId UUID tidak valid.' }, { status: 400 });
  }

  if (!isPaidPlanTier(rawBody.planTier)) {
    return NextResponse.json(
      { ok: false, error: 'planTier harus pro_monthly atau pro_yearly.' },
      { status: 400 }
    );
  }

  const planTier = rawBody.planTier;
  const plan = getPlanById(planTier);
  const promoApplied = true;
  const amount = promoApplied ? plan.pricePromo : plan.priceNormal;
  const invoiceId = generateId();
  const invoiceNumber = generateInvoiceNumber();
  const nowIso = new Date().toISOString();

  const supabase = getServerSupabaseClient();
  let merchantName =
    typeof rawBody.namaToko === 'string' && rawBody.namaToko.trim()
      ? rawBody.namaToko.trim()
      : 'Merchant DIKO';
  let merchantEmail =
    typeof rawBody.emailOwner === 'string' && rawBody.emailOwner.trim()
      ? rawBody.emailOwner.trim()
      : 'billing@dikopos.id';
  let merchantPhone =
    typeof rawBody.telepon === 'string' && rawBody.telepon.trim()
      ? rawBody.telepon.trim()
      : '081234567890';
  let merchantExistsInDb = false;

  if (supabase) {
    const { data: mRow } = await supabase
      .from('merchant')
      .select('id, nama, email_owner, telepon')
      .eq('id', merchantId)
      .maybeSingle();
    if (mRow) {
      merchantExistsInDb = true;
      merchantName = String(mRow.nama || merchantName);
      merchantEmail = String(mRow.email_owner || merchantEmail);
      merchantPhone = String(mRow.telepon || merchantPhone);
    }
  }

  const origin = request.headers.get('origin') || 'https://diko-digital-toko-backoffice.vercel.app';
  const checkoutRes = await createMayarCheckoutLink({
    invoiceNumber,
    planTier,
    planName: plan.name,
    amount,
    customerName: merchantName,
    customerEmail: merchantEmail,
    customerPhone: merchantPhone,
    redirectUrl: `${origin.replace(/\/+$/, '')}/langganan?invoice=${encodeURIComponent(invoiceNumber)}`,
  });

  if (!checkoutRes.ok) {
    return NextResponse.json(
      { ok: false, error: checkoutRes.error || 'Gagal membuat tagihan Mayar.id.' },
      { status: 502 }
    );
  }

  const invoiceRow = {
    id: invoiceId,
    merchant_id: merchantId,
    invoice_number: invoiceNumber,
    plan_tier: planTier,
    amount,
    promo_applied: promoApplied,
    provider: checkoutRes.provider,
    mayar_transaction_id: checkoutRes.mayarTransactionId,
    payment_url: checkoutRes.paymentUrl,
    payment_method: null as string | null,
    status: 'pending' as const,
    paid_at: null as string | null,
    expires_at: checkoutRes.expiresAt,
    created_at: nowIso,
  };

  if (supabase && merchantExistsInDb) {
    const { error: insErr } = await supabase.from('langganan_invoice').insert(invoiceRow);
    if (insErr) {
      console.error('Gagal menyimpan langganan_invoice:', insErr.message);
    }
  }

  return NextResponse.json({
    ok: true,
    invoice: invoiceRow,
  });
}

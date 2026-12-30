import { NextResponse } from 'next/server';
import { getPlanById, isPaidPlanTier } from '@/lib/subscriptionPlans';
import { getServerSupabaseClient } from '@/lib/mayarBilling';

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

  const action = rawBody.action === 'downgrade_starter' ? 'downgrade_starter' : 'pay';
  const supabase = getServerSupabaseClient();

  if (action === 'downgrade_starter') {
    if (supabase) {
      await supabase
        .from('merchant')
        .update({
          plan_tier: 'starter',
          plan_status: 'active',
          plan_active_until: null,
        })
        .eq('id', merchantId);
    }

    return NextResponse.json({
      ok: true,
      subscription: {
        plan_tier: 'starter' as const,
        plan_status: 'active' as const,
        plan_active_until: null,
      },
    });
  }

  // Action: pay (konfirmasi simulasi Mayar.id)
  const invoiceId = typeof rawBody.invoiceId === 'string' ? rawBody.invoiceId.trim() : '';
  if (!UUID_REGEX.test(invoiceId)) {
    return NextResponse.json({ ok: false, error: 'invoiceId UUID tidak valid.' }, { status: 400 });
  }

  const paymentMethod =
    typeof rawBody.paymentMethod === 'string' && rawBody.paymentMethod.trim()
      ? rawBody.paymentMethod.trim().slice(0, 40)
      : 'QRIS';
  const fallbackPlanTier = isPaidPlanTier(rawBody.planTier) ? rawBody.planTier : 'pro_monthly';
  const nowIso = new Date().toISOString();

  let targetPlanTier = fallbackPlanTier;
  let updatedInvoice: Record<string, unknown> | null = null;

  if (supabase) {
    const { data: existingInv } = await supabase
      .from('langganan_invoice')
      .select('*')
      .eq('id', invoiceId)
      .eq('merchant_id', merchantId)
      .maybeSingle();

    if (existingInv) {
      if (existingInv.provider === 'mayar_live') {
        return NextResponse.json(
          {
            ok: false,
            error:
              'Invoice mode live tidak dapat disimulasikan. Selesaikan pembayaran melalui tautan Mayar.id.',
          },
          { status: 400 }
        );
      }
      if (isPaidPlanTier(existingInv.plan_tier)) {
        targetPlanTier = existingInv.plan_tier;
      }

      const { data: invUpd } = await supabase
        .from('langganan_invoice')
        .update({
          status: 'paid',
          payment_method: paymentMethod,
          paid_at: nowIso,
        })
        .eq('id', invoiceId)
        .eq('merchant_id', merchantId)
        .select('*')
        .maybeSingle();

      if (invUpd) {
        updatedInvoice = invUpd as Record<string, unknown>;
      }
    }
  }

  const plan = getPlanById(targetPlanTier);
  const activeUntilIso = new Date(
    Date.now() + (plan.durationDays || 30) * 86_400_000
  ).toISOString();

  if (supabase) {
    await supabase
      .from('merchant')
      .update({
        plan_tier: targetPlanTier,
        plan_status: 'active',
        plan_active_until: activeUntilIso,
      })
      .eq('id', merchantId);
  }

  return NextResponse.json({
    ok: true,
    invoice: updatedInvoice || {
      id: invoiceId,
      status: 'paid',
      payment_method: paymentMethod,
      paid_at: nowIso,
    },
    subscription: {
      plan_tier: targetPlanTier,
      plan_status: 'active' as const,
      plan_active_until: activeUntilIso,
    },
  });
}

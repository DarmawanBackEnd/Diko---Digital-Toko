import { NextResponse } from 'next/server';
import { getPlanById, isPaidPlanTier } from '@/lib/subscriptionPlans';
import { getServerSupabaseClient } from '@/lib/mayarBilling';

export const dynamic = 'force-dynamic';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Webhook penerima konfirmasi pembayaran nyata dari Mayar.id.
 * Konfigurasi URL di dashboard Mayar.id:
 * https://<domain-backoffice>/api/billing/webhook
 * Opsional pengaman: set MAYAR_WEBHOOK_SECRET lalu kirim di header x-callback-token atau ?token=...
 */
export async function POST(request: Request) {
  const configuredSecret = (process.env.MAYAR_WEBHOOK_SECRET || '').trim();
  if (configuredSecret) {
    const url = new URL(request.url);
    const provided =
      request.headers.get('x-callback-token')?.trim() ||
      request.headers.get('x-mayar-token')?.trim() ||
      url.searchParams.get('token')?.trim() ||
      '';
    if (provided !== configuredSecret) {
      return NextResponse.json({ ok: false, error: 'Token webhook tidak valid.' }, { status: 401 });
    }
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Payload webhook tidak valid.' }, { status: 400 });
  }

  if (!isRecord(rawBody)) {
    return NextResponse.json({ ok: false, error: 'Format payload tidak didukung.' }, { status: 400 });
  }

  const eventName = typeof rawBody.event === 'string' ? rawBody.event.toLowerCase() : '';
  const data = isRecord(rawBody.data) ? rawBody.data : rawBody;
  const txStatusStr = typeof data.status === 'string' ? data.status.toUpperCase() : '';
  const txStatusBool = data.status === true;
  const isPaidEvent =
    eventName === 'payment.received' ||
    eventName === 'payment.success' ||
    txStatusBool ||
    txStatusStr === 'SUCCESS' ||
    txStatusStr === 'PAID';

  if (!isPaidEvent) {
    return NextResponse.json({ ok: true, ignored: true, event: eventName || txStatusStr });
  }

  const candidateIds = [
    typeof data.transactionId === 'string' ? data.transactionId.trim() : '',
    typeof data.transaction_id === 'string' ? data.transaction_id.trim() : '',
    typeof data.productId === 'string' ? data.productId.trim() : '',
    typeof data.id === 'string' ? data.id.trim() : '',
  ].filter(Boolean);

  const descRaw = [
    typeof data.description === 'string' ? data.description : '',
    typeof data.productDescription === 'string' ? data.productDescription : '',
  ].join(' ');
  const invMatch = /INV-DKO-\d{8}-\d{4}/i.exec(descRaw);
  const extractedInvoiceNumber = invMatch ? invMatch[0].toUpperCase() : '';

  if (candidateIds.length === 0 && !extractedInvoiceNumber) {
    return NextResponse.json(
      { ok: false, error: 'transactionId / invoiceNumber tidak ditemukan di payload webhook.' },
      { status: 400 }
    );
  }

  const supabase = getServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase belum dikonfigurasi.' }, { status: 500 });
  }

  let invoice: { id: string; merchant_id: string; plan_tier: string; status: string } | null = null;

  if (candidateIds.length > 0) {
    const { data: byTxId } = await supabase
      .from('langganan_invoice')
      .select('id, merchant_id, plan_tier, status')
      .in('mayar_transaction_id', candidateIds)
      .limit(1)
      .maybeSingle();
    if (byTxId) invoice = byTxId;
  }

  if (!invoice && extractedInvoiceNumber) {
    const { data: byInvNo } = await supabase
      .from('langganan_invoice')
      .select('id, merchant_id, plan_tier, status')
      .eq('invoice_number', extractedInvoiceNumber)
      .maybeSingle();
    if (byInvNo) invoice = byInvNo;
  }

  if (!invoice) {
    return NextResponse.json({ ok: true, ignored: true, reason: 'Invoice tidak ditemukan.' });
  }

  // Idempoten: bila sudah lunas, langsung balas 200 OK
  if (invoice.status === 'paid') {
    return NextResponse.json({ ok: true, alreadyPaid: true });
  }

  const nowIso = new Date().toISOString();
  const paymentMethod =
    typeof data.paymentMethod === 'string' && data.paymentMethod.trim()
      ? data.paymentMethod.trim().slice(0, 40)
      : 'Mayar.id';
  const planTier = isPaidPlanTier(invoice.plan_tier) ? invoice.plan_tier : 'pro_monthly';
  const plan = getPlanById(planTier);
  const activeUntilIso = new Date(
    Date.now() + (plan.durationDays || 30) * 86_400_000
  ).toISOString();

  await supabase
    .from('langganan_invoice')
    .update({
      status: 'paid',
      payment_method: paymentMethod,
      paid_at: nowIso,
    })
    .eq('id', String(invoice.id));

  await supabase
    .from('merchant')
    .update({
      plan_tier: planTier,
      plan_status: 'active',
      plan_active_until: activeUntilIso,
    })
    .eq('id', String(invoice.merchant_id));

  return NextResponse.json({
    ok: true,
    activated: true,
    merchantId: String(invoice.merchant_id),
    planTier,
    activeUntil: activeUntilIso,
  });
}

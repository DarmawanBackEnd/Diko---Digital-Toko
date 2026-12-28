import { NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { generateId, type MutasiKasShift } from '@kasir-pintar/core';
import {
  formatShiftCloseOwnerMessage,
  formatTestOwnerMessage,
  formatTxVoidOwnerMessage,
  normalizeIndonesianPhone,
  sendWhatsappMessage,
  type ShiftCloseNotifyPayload,
  type TxVoidNotifyPayload,
  type WhatsappEventType,
} from '@/lib/whatsappOwner';

export const dynamic = 'force-dynamic';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function getServerSupabaseClient(): SupabaseClient | null {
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toStringOr(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function toFiniteNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? Math.round(num) : fallback;
}

function parseMutasiKas(raw: unknown): MutasiKasShift[] {
  if (!Array.isArray(raw)) return [];
  const out: MutasiKasShift[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const tipe = item.tipe === 'masuk' ? 'masuk' : 'keluar';
    const nominal = toFiniteNumber(item.nominal, 0);
    if (nominal <= 0) continue;
    out.push({
      id: toStringOr(item.id, generateId()),
      tipe,
      nominal,
      keterangan: toStringOr(item.keterangan, tipe === 'masuk' ? 'Kas Masuk' : 'Kas Keluar'),
      waktu: toStringOr(item.waktu, new Date().toISOString()),
      kasir_nama: toStringOr(item.kasir_nama, 'Kasir'),
    });
  }
  return out;
}

function parseShiftData(raw: unknown): ShiftCloseNotifyPayload | null {
  if (!isRecord(raw)) return null;
  const nowIso = new Date().toISOString();
  return {
    deviceKode: toStringOr(raw.deviceKode, 'D1'),
    kasirNama: toStringOr(raw.kasirNama, 'Kasir'),
    dibukaPada: toStringOr(raw.dibukaPada, nowIso),
    ditutupPada: toStringOr(raw.ditutupPada, nowIso),
    kasAwal: toFiniteNumber(raw.kasAwal, 0),
    totalTunai: toFiniteNumber(raw.totalTunai, 0),
    totalQris: toFiniteNumber(raw.totalQris, 0),
    totalKasMasuk: toFiniteNumber(raw.totalKasMasuk, 0),
    totalKasKeluar: toFiniteNumber(raw.totalKasKeluar, 0),
    totalEkspektasi: toFiniteNumber(raw.totalEkspektasi, 0),
    kasAkhir: toFiniteNumber(raw.kasAkhir, 0),
    selisih: toFiniteNumber(raw.selisih, 0),
    jumlahTransaksi: toFiniteNumber(raw.jumlahTransaksi, 0),
    mutasiKas: parseMutasiKas(raw.mutasiKas),
  };
}

function parseVoidData(raw: unknown): TxVoidNotifyPayload | null {
  if (!isRecord(raw)) return null;
  return {
    nomorStruk: toStringOr(raw.nomorStruk, '-'),
    total: toFiniteNumber(raw.total, 0),
    metodeBayar: raw.metodeBayar === 'qris' ? 'qris' : 'tunai',
    kasirNama: toStringOr(raw.kasirNama, 'Kasir'),
    voidOleh: toStringOr(raw.voidOleh, 'Owner'),
    voidAlasan: toStringOr(raw.voidAlasan, 'Dibatalkan oleh Owner'),
    waktu: toStringOr(raw.waktu, new Date().toISOString()),
  };
}

function isEventType(value: unknown): value is WhatsappEventType {
  return value === 'test' || value === 'shift_close' || value === 'tx_void';
}

interface MerchantRow {
  nama: string | null;
  telepon: string | null;
  wa_owner_phone: string | null;
  wa_notify_shift: boolean | null;
  wa_notify_void: boolean | null;
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Payload JSON tidak valid.' },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  if (!isRecord(rawBody)) {
    return NextResponse.json(
      { ok: false, error: 'Body permintaan harus berupa objek JSON.' },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const merchantId = typeof rawBody.merchantId === 'string' ? rawBody.merchantId.trim() : '';
  if (!UUID_REGEX.test(merchantId)) {
    return NextResponse.json(
      { ok: false, error: 'merchantId UUID tidak valid.' },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const supabase = getServerSupabaseClient();

  // Mode kirim ulang manual dari log yang sebelumnya gagal
  const retryLogId = typeof rawBody.retryLogId === 'string' ? rawBody.retryLogId.trim() : '';
  if (retryLogId) {
    if (!UUID_REGEX.test(retryLogId)) {
      return NextResponse.json(
        { ok: false, error: 'retryLogId UUID tidak valid.' },
        { status: 400, headers: CORS_HEADERS }
      );
    }
    if (!supabase) {
      return NextResponse.json(
        { ok: false, error: 'Koneksi database Supabase tidak tersedia di server.' },
        { status: 500, headers: CORS_HEADERS }
      );
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('notifikasi_wa_log')
      .select('id, merchant_id, event_type, target_phone, message_preview, status')
      .eq('id', retryLogId)
      .eq('merchant_id', merchantId)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json(
        { ok: false, error: 'Riwayat log tidak ditemukan untuk dikirim ulang.' },
        { status: 404, headers: CORS_HEADERS }
      );
    }

    const sendRes = await sendWhatsappMessage(
      String(existing.target_phone),
      String(existing.message_preview)
    );
    const updatedAtIso = new Date().toISOString();

    await supabase
      .from('notifikasi_wa_log')
      .update({
        provider: sendRes.provider,
        status: sendRes.status,
        error_message: sendRes.error || null,
        created_at: updatedAtIso,
      })
      .eq('id', retryLogId)
      .eq('merchant_id', merchantId);

    return NextResponse.json(
      {
        ok: sendRes.ok,
        provider: sendRes.provider,
        status: sendRes.status,
        targetPhone: String(existing.target_phone),
        messagePreview: String(existing.message_preview),
        logId: String(existing.id),
        createdAt: updatedAtIso,
        error: sendRes.error,
      },
      { status: sendRes.ok ? 200 : 502, headers: CORS_HEADERS }
    );
  }

  if (!isEventType(rawBody.eventType)) {
    return NextResponse.json(
      { ok: false, error: 'eventType harus salah satu dari: test, shift_close, tx_void.' },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const eventType = rawBody.eventType;
  const isPreview = Boolean(rawBody.isPreview);
  const refKey =
    !isPreview && typeof rawBody.refKey === 'string' && rawBody.refKey.trim()
      ? rawBody.refKey.trim().slice(0, 120)
      : null;
  const overridePhone =
    typeof rawBody.overridePhone === 'string' ? rawBody.overridePhone.trim() : '';
  const bodyNamaToko =
    typeof rawBody.namaToko === 'string' ? rawBody.namaToko.trim() : '';

  let merchant: MerchantRow | null = null;

  if (supabase) {
    const { data } = await supabase
      .from('merchant')
      .select('nama, telepon, wa_owner_phone, wa_notify_shift, wa_notify_void')
      .eq('id', merchantId)
      .maybeSingle();
    if (data) {
      merchant = data as MerchantRow;
    }
  }

  // Hormati toggle Owner untuk event otomatis non-preview
  if (!isPreview && eventType === 'shift_close' && merchant && !merchant.wa_notify_shift) {
    return NextResponse.json(
      {
        ok: true,
        skipped: true,
        reason: 'Notifikasi tutup shift belum diaktifkan di Pengaturan.',
      },
      { headers: CORS_HEADERS }
    );
  }

  if (!isPreview && eventType === 'tx_void' && merchant && !merchant.wa_notify_void) {
    return NextResponse.json(
      {
        ok: true,
        skipped: true,
        reason: 'Notifikasi void transaksi belum diaktifkan di Pengaturan.',
      },
      { headers: CORS_HEADERS }
    );
  }

  // Idempotensi server: lewati jika sudah terkirim/simulasi, izinkan retry jika sebelumnya gagal
  let existingFailedLogId: string | null = null;
  if (refKey && supabase) {
    const { data: existingLog } = await supabase
      .from('notifikasi_wa_log')
      .select('id, status')
      .eq('merchant_id', merchantId)
      .eq('ref_key', refKey)
      .maybeSingle();
    if (existingLog) {
      if (existingLog.status !== 'failed') {
        return NextResponse.json(
          {
            ok: true,
            skipped: true,
            reason: 'Notifikasi sudah pernah dikirim (idempoten).',
          },
          { headers: CORS_HEADERS }
        );
      }
      existingFailedLogId = String(existingLog.id);
    }
  }

  const rawPhone =
    overridePhone || merchant?.wa_owner_phone || merchant?.telepon || '';
  const targetPhone = normalizeIndonesianPhone(rawPhone);
  if (!targetPhone) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Nomor WhatsApp Owner belum diisi atau tidak valid (contoh: 081234567890).',
      },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const namaToko = merchant?.nama || bodyNamaToko || 'Toko Diko';
  let message = '';

  if (eventType === 'test') {
    message = formatTestOwnerMessage(namaToko);
  } else if (eventType === 'shift_close') {
    const shiftData = parseShiftData(rawBody.shiftData);
    if (!shiftData) {
      return NextResponse.json(
        { ok: false, error: 'shiftData wajib diisi untuk event shift_close.' },
        { status: 400, headers: CORS_HEADERS }
      );
    }
    message = formatShiftCloseOwnerMessage(namaToko, shiftData);
  } else {
    const voidData = parseVoidData(rawBody.voidData);
    if (!voidData) {
      return NextResponse.json(
        { ok: false, error: 'voidData wajib diisi untuk event tx_void.' },
        { status: 400, headers: CORS_HEADERS }
      );
    }
    message = formatTxVoidOwnerMessage(namaToko, voidData);
  }

  const sendRes = await sendWhatsappMessage(targetPhone, message);
  const nowIso = new Date().toISOString();
  const logId = existingFailedLogId || generateId();

  if (supabase && merchant) {
    if (existingFailedLogId) {
      const { error: updateErr } = await supabase
        .from('notifikasi_wa_log')
        .update({
          target_phone: targetPhone,
          provider: sendRes.provider,
          status: sendRes.status,
          message_preview: message,
          error_message: sendRes.error || null,
          created_at: nowIso,
        })
        .eq('id', existingFailedLogId)
        .eq('merchant_id', merchantId);
      if (updateErr) {
        console.error('Gagal memperbarui notifikasi_wa_log:', updateErr.message);
      }
    } else {
      const { error: logErr } = await supabase.from('notifikasi_wa_log').insert({
        id: logId,
        merchant_id: merchantId,
        event_type: eventType,
        ref_key: refKey,
        target_phone: targetPhone,
        provider: sendRes.provider,
        status: sendRes.status,
        message_preview: message,
        error_message: sendRes.error || null,
      });
      // Abaikan konflik duplikat idempoten (23505) bila dua request masuk bersamaan
      if (logErr && logErr.code !== '23505') {
        console.error('Gagal mencatat notifikasi_wa_log:', logErr.message);
      }
    }
  }

  return NextResponse.json(
    {
      ok: sendRes.ok,
      provider: sendRes.provider,
      status: sendRes.status,
      targetPhone,
      messagePreview: message,
      logId,
      createdAt: nowIso,
      error: sendRes.error,
    },
    { status: sendRes.ok ? 200 : 502, headers: CORS_HEADERS }
  );
}

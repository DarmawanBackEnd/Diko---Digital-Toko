import { NextResponse } from 'next/server';
import { getActiveWhatsappProviderInfo } from '@/lib/whatsappOwner';

export const dynamic = 'force-dynamic';

export async function GET() {
  const info = getActiveWhatsappProviderInfo();
  return NextResponse.json(info, {
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}

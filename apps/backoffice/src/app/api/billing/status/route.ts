import { NextResponse } from 'next/server';
import { getMayarProviderInfo } from '@/lib/mayarBilling';

export const dynamic = 'force-dynamic';

export async function GET() {
  const info = getMayarProviderInfo();
  return NextResponse.json(info, {
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}

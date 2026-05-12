import { NextResponse } from 'next/server';
import { getMarketStats } from '@/lib/marketData';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json(await getMarketStats());
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 502 });
  }
}

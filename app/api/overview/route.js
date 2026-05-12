import { NextResponse } from 'next/server';
import { getOverview } from '@/lib/marketData';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const data = await getOverview({
      market: searchParams.get('market') || 'all',
      selectStr: searchParams.get('selectStr') || '1',
      time: searchParams.get('time') || '',
    });

    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 502 });
  }
}

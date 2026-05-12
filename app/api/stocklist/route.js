import { NextResponse } from 'next/server';
import { getEtfStocklist } from '@/lib/marketData';

export const runtime = 'nodejs';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    return NextResponse.json(await getEtfStocklist(searchParams.get('selectStr') || '1', searchParams.get('time') || ''));
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 502 });
  }
}

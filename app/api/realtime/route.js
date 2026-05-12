import { NextResponse } from 'next/server';
import { getJrjRealtimeQuotes, getQuotes } from '@/lib/marketData';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json(await getQuotes({ selectStr: '1', time: '' }));
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 502 });
  }
}

export async function POST() {
  try {
    return NextResponse.json({
      source: 'JRJ 实时行情',
      quotes: await getJrjRealtimeQuotes(),
    });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 502 });
  }
}

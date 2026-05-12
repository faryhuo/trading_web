import { NextResponse } from 'next/server';
import { getTreemap } from '@/lib/marketData';

export const runtime = 'nodejs';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    return NextResponse.json(await getTreemap(searchParams.get('market') || 'all'));
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 502 });
  }
}

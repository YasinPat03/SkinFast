import { NextRequest, NextResponse } from 'next/server';
import { loadSkinDetail } from '@/lib/skins';
import { getTradeupEligibility } from '@/lib/tradeup';

const SKIN_API_CACHE_HEADERS = {
  'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
};

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const detail = await loadSkinDetail(id);
  if (!detail) return NextResponse.json({ error: 'Skin not found' }, { status: 404 });

  return NextResponse.json({ ...detail, tradeup: await getTradeupEligibility(id) }, { headers: SKIN_API_CACHE_HEADERS });
}

import { NextRequest, NextResponse } from 'next/server';
import { findBuildOptions } from '@/lib/tradeup';

const MAX_QUERY_LENGTH = 100;

// Skins that can go into a contract, for the picker on /tradeups/build.
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const result = await findBuildOptions({
    query: (searchParams.get('q') ?? '').slice(0, MAX_QUERY_LENGTH),
    rarityId: searchParams.get('rarity') || null,
    statTrak: searchParams.get('st') === '1',
  });
  return NextResponse.json(result, { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' } });
}

import { NextRequest, NextResponse } from 'next/server';
import { evaluateContractBuild } from '@/lib/tradeup';
import { decodeBuild } from '@/lib/tradeup/build-url';

// Same query string as the /tradeups/build page. Prices move every few minutes
// at most, so a contract many people open is worked out once.
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const build = decodeBuild({ c: searchParams.get('c'), st: searchParams.get('st') });
  return NextResponse.json(await evaluateContractBuild(build), {
    headers: { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=300' },
  });
}

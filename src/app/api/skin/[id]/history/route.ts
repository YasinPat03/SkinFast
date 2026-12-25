import { NextRequest, NextResponse } from 'next/server';
import { loadHistory } from '@/lib/market/insight-store';

// History gains one point a day, so the edge can keep it for hours. A skin with
// none yet is checked again soon.
const FOUND = { 'Cache-Control': 'public, s-maxage=21600, stale-while-revalidate=86400' };
const NOT_YET = { 'Cache-Control': 'public, s-maxage=900' };

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const stored = await loadHistory(id);
  return NextResponse.json(
    { updated_at: stored?.updatedAt ?? null, variants: stored?.history ?? {} },
    { headers: stored ? FOUND : NOT_YET },
  );
}

import type { Metadata } from 'next';
import ContractBuilder from '@/components/ContractBuilder';
import { evaluateContractBuild } from '@/lib/tradeup';
import { decodeBuild, encodeBuild } from '@/lib/tradeup/build-url';
import { formatPrice, formatSignedPrice } from '@/lib/format';

type Params = Partial<Record<'c' | 'st', string | string[]>>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? null;

async function load(searchParams: Promise<Params>) {
  const params = await searchParams;
  const build = decodeBuild({ c: first(params.c), st: first(params.st) });
  return { build, evaluation: await evaluateContractBuild(build) };
}

// A shared contract says what it is worth in the link preview.
export async function generateMetadata({ searchParams }: { searchParams: Promise<Params> }): Promise<Metadata> {
  const { evaluation } = await load(searchParams);
  const { result, inputs } = evaluation;
  const shared = result && evaluation.filled === evaluation.size && evaluation.cost_complete;
  const title = shared
    ? `${inputs.map((input) => `${input.quantity}× ${input.skin_name}`).slice(0, 2).join(', ')}${inputs.length > 2 ? ' and more' : ''} | SkinFast`
    : 'Tradeup Contract Builder | SkinFast';
  const description = shared
    ? `Costs ${formatPrice(evaluation.cost_cents)}. Worth ${formatSignedPrice(result.ev_cents)} on average after Steam’s fees.`
    : 'Put any CS2 tradeup contract together and see what it costs, what can come out and what you keep after Steam’s fees.';
  return {
    title,
    description,
    alternates: { canonical: '/tradeups/build' },
    openGraph: { title, description },
    twitter: { card: 'summary', title, description },
  };
}

export default async function BuildPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { build, evaluation } = await load(searchParams);
  return (
    <div className="flex flex-1 flex-col items-center p-page">
      <div className="panel w-full max-w-6xl">
        <div className="space-y-related border-b border-white/10 p-panel">
          <h1 className="font-pixel text-pixel-1 text-white">Contract builder</h1>
          <p className="max-w-prose text-base text-pretty text-zinc-300">
            Add any skins of one rarity. You’ll see what they really cost, what can come out, and what you keep after Steam’s fees.
          </p>
        </div>
        {/* A link to another contract starts the builder afresh. */}
        <ContractBuilder key={encodeBuild(build)} initialBuild={build} initialEvaluation={evaluation} />
      </div>
    </div>
  );
}

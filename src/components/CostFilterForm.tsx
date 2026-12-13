"use client";

import { useState } from "react";
import Link from "next/link";
import { Input } from "@/components/ui/input";

export default function CostFilterForm({
  defaultMinCost,
  defaultMaxCost,
}: {
  defaultMinCost?: string;
  defaultMaxCost?: string;
}) {
  const [minCost, setMinCost] = useState(defaultMinCost ?? "");
  const [maxCost, setMaxCost] = useState(defaultMaxCost ?? "");

  const minVal = minCost ? parseFloat(minCost) : undefined;
  const maxVal = maxCost ? parseFloat(maxCost) : undefined;
  const maxInvalid =
    minVal !== undefined &&
    maxVal !== undefined &&
    Number.isFinite(minVal) &&
    Number.isFinite(maxVal) &&
    maxVal < minVal;

  return (
    <form className="grid grid-cols-2 items-end gap-3 md:grid-cols-[1fr_1fr_auto]">
      <div className="space-y-2 text-sm">
        <label htmlFor="minCost" className="block text-zinc-300">Min cost ($)</label>
        <Input
          id="minCost"
          name="minCost"
          type="number"
          min="0"
          step="0.01"
          value={minCost}
          onChange={(e) => setMinCost(e.target.value)}
          placeholder="0.00"
          className="h-11 border-zinc-700 bg-zinc-900 text-white placeholder:text-zinc-400 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
      </div>

      <div className="space-y-2 text-sm">
        <label htmlFor="maxCost" className="block text-zinc-300">Max cost ($)</label>
        <Input
          id="maxCost"
          name="maxCost"
          type="number"
          min="0"
          step="0.01"
          value={maxCost}
          onChange={(e) => setMaxCost(e.target.value)}
          placeholder="Any"
          aria-invalid={maxInvalid || undefined}
          aria-describedby={maxInvalid ? "rangeError" : undefined}
          className="h-11 border-zinc-700 bg-zinc-900 text-white placeholder:text-zinc-400 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
      </div>

      <div className="col-span-2 flex gap-3 md:col-span-1">
        <button
          type="submit"
          disabled={maxInvalid}
          className="primary-action flex-1 whitespace-nowrap"
        >
          Apply Filter
        </button>
        <Link
          href="/tradeups"
          onClick={() => { setMinCost(""); setMaxCost(""); }}
          className="secondary-action"
        >
          Reset
        </Link>
      </div>
      {maxInvalid && (
        <p role="alert" id="rangeError" className="col-span-full text-sm text-red-300">
          Maximum cost must be at least the minimum cost.
        </p>
      )}
    </form>
  );
}

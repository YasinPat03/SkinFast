"use client";

import { useState } from "react";
import Link from "next/link";
import { Input } from "@/components/ui/input";

export default function CostFilterForm({
  defaultMinCost,
  defaultMaxCost,
  defaultSpecificFloats = false,
}: {
  defaultMinCost?: string;
  defaultMaxCost?: string;
  defaultSpecificFloats?: boolean;
}) {
  const [minCost, setMinCost] = useState(defaultMinCost ?? "");
  const [maxCost, setMaxCost] = useState(defaultMaxCost ?? "");

  const [specificFloats, setSpecificFloats] = useState(defaultSpecificFloats);

  const minVal = minCost ? parseFloat(minCost) : undefined;
  const maxVal = maxCost ? parseFloat(maxCost) : undefined;
  const maxInvalid =
    minVal !== undefined &&
    maxVal !== undefined &&
    Number.isFinite(minVal) &&
    Number.isFinite(maxVal) &&
    maxVal < minVal;

  return (
    <form className="grid grid-cols-2 items-end gap-sibling md:grid-cols-[1fr_1fr_auto]">
      <div className="space-y-related text-sm">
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

      <div className="space-y-related text-sm">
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

      <div className="col-span-2 flex gap-sibling md:col-span-1">
        <button
          type="submit"
          disabled={maxInvalid}
          className="primary-action flex-1 whitespace-nowrap"
        >
          Apply Filter
        </button>
        <Link
          href="/tradeups"
          onClick={() => { setMinCost(""); setMaxCost(""); setSpecificFloats(false); }}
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
      <label className="col-span-full flex min-h-11 cursor-pointer items-center gap-related text-sm text-zinc-300">
        <input
          type="checkbox"
          name="floats"
          value="specific"
          checked={specificFloats}
          onChange={(e) => {
            setSpecificFloats(e.target.checked);
            if (!maxInvalid) e.target.form?.requestSubmit();
          }}
          className="size-4 accent-violet-400"
        />
        <span>
          Include tradeups that need specific floats
        </span>
      </label>
    </form>
  );
}

"use client"

import * as React from "react"
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

// One choice out of a few, with every option in view. Clicking the chosen
// option again keeps it, so there is always exactly one.
function SegmentedControl({
  label,
  value,
  onValueChange,
  className,
  children,
}: {
  label: string
  value: string
  onValueChange: (value: string) => void
  className?: string
  children: React.ReactNode
}) {
  const id = React.useId()
  return (
    <div className={cn("grid min-w-0 gap-related", className)}>
      <span id={id} className="text-sm text-zinc-300">{label}</span>
      <ToggleGroupPrimitive.Root
        type="single"
        data-slot="toggle-group"
        aria-labelledby={id}
        value={value}
        onValueChange={(next) => { if (next) onValueChange(next) }}
        className="flex h-11 rounded-lg border border-zinc-700 bg-zinc-900 p-menu"
      >
        {children}
      </ToggleGroupPrimitive.Root>
    </div>
  )
}

function Segment({ className, ...props }: React.ComponentProps<typeof ToggleGroupPrimitive.Item>) {
  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      className={cn(
        "flex-1 rounded-md px-item text-sm font-medium whitespace-nowrap text-zinc-300 outline-none hover:text-white focus-visible:ring-3 focus-visible:ring-violet-300/50 data-[state=on]:bg-violet-300 data-[state=on]:text-violet-950",
        className
      )}
      {...props}
    />
  )
}

export { SegmentedControl, Segment }

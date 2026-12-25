"use client"

import * as React from "react"
import { Switch as SwitchPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

// A switch with its label. The whole row is the target.
function SwitchField({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <label className={cn("flex min-h-11 cursor-pointer items-center gap-related text-sm text-zinc-200 select-none hover:text-white", className)}>
      <SwitchPrimitive.Root
        data-slot="switch"
        className="inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-zinc-500 bg-zinc-800 transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-violet-300/50 data-[state=checked]:border-violet-300 data-[state=checked]:bg-violet-300 motion-reduce:transition-none"
        {...props}
      >
        <SwitchPrimitive.Thumb
          data-slot="switch-thumb"
          className="block size-3 translate-x-1 rounded-full bg-zinc-200 transition-transform duration-150 data-[state=checked]:translate-x-[18px] data-[state=checked]:bg-violet-950 motion-reduce:transition-none"
        />
      </SwitchPrimitive.Root>
      <span>{children}</span>
    </label>
  )
}

export { SwitchField }

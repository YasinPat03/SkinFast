import { cn } from "@/lib/utils"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("dither-fill rounded text-zinc-800 motion-safe:animate-pulse", className)}
      {...props}
    />
  )
}

export { Skeleton }

import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// The spacing tokens from globals.css, so a later px-card replaces an earlier px-item.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      spacing: [
        "bound", "related", "sibling", "group", "section", "region",
        "page", "panel", "card", "item", "item-y", "tag", "control", "menu",
      ],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

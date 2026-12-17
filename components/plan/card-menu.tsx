'use client'

import { Ellipsis } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { Slot } from '@/lib/plan/queries'
import { cn } from '@/lib/utils'

export const ROUND =
  'bg-popover ring-foreground/10 text-muted-foreground hover:text-foreground size-6 rounded-full p-0 shadow-sm ring-1 has-[>svg]:p-0'

export function CardMenu({
  slot,
  meal,
  onRemove,
}: {
  slot: Slot
  meal: string
  onRemove: (slot: Slot) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn(
            ROUND,
            'absolute top-1 right-1 opacity-0 group-hover/slot:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100',
          )}
          aria-label={`Options for ${slot.recipes.name} in ${meal}`}
        >
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => onRemove(slot)}>Remove</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

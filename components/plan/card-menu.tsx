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
  moving,
  onMove,
  onRemove,
}: {
  slot: Slot
  meal: string
  moving: boolean
  onMove: (slot: Slot) => void
  onRemove: (slot: Slot) => void
}) {
  return (
    // Non-modal, so the menu holds no focus trap or body pointer lock to fight the move panel.
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn(
            ROUND,
            'absolute top-1 right-1 opacity-0 group-hover/slot:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100',
          )}
          aria-label={`Options for ${slot.recipes.name} in ${meal}`}
          data-slot-menu={slot.id}
        >
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem disabled={moving} onSelect={() => onMove(slot)}>
          Move to…
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onRemove(slot)}>Remove</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

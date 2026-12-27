import 'client-only'

import type { ReactNode } from 'react'
import { Popover, PopoverAnchor } from '@/components/ui/popover'
import { RecipePopoverContent } from '@/components/plan/recipe-picker'
import type { RecipeHit } from '@/lib/recipes/queries'

export function SwapPicker({
  open,
  onOpenChange,
  planned,
  onPick,
  onCloseAutoFocus,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  planned: string[]
  onPick: (recipe: RecipeHit) => void
  onCloseAutoFocus: (e: Event) => void
  children: ReactNode
}) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverAnchor asChild>{children}</PopoverAnchor>
      <RecipePopoverContent
        planned={planned}
        onPick={(recipe) => {
          onPick(recipe)
          onOpenChange(false)
        }}
        onCloseAutoFocus={onCloseAutoFocus}
      />
    </Popover>
  )
}

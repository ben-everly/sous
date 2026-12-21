'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import { useDragOperation, useDraggable, useDroppable } from '@dnd-kit/react'
import { Plus, Utensils } from 'lucide-react'
import { CardMenu, ROUND } from './card-menu'
import { RecipePicker } from './recipe-picker'
import { SwapPicker } from './swap-picker'
import type { RecipeHit } from '@/lib/recipes/queries'
import type { Slot } from '@/lib/plan/queries'
import { landingIndex, moveBlock, REASON } from '@/lib/plan/move'
import { cn } from '@/lib/utils'
import { mealLabel, type MealType } from '@/lib/plan/week'

const WIDTH = 'w-21 md:w-33'
export const CARD = `aspect-3/2 rounded-lg ${WIDTH}`
// A meal's label and cards on one tinted ground, so each meal reads as one object.
export const TRAY =
  'group/meal bg-foreground/2 relative flex shrink-0 items-stretch gap-0.5 rounded-xl p-1 md:gap-1'
// Turned to read bottom to top beside the cards, so the label costs no row of its own.
export const SPINE =
  'text-foreground/70 w-4 text-center md:w-5 text-xs font-medium capitalize rotate-180 [writing-mode:vertical-rl]'

type Props = {
  date: string
  mealType: MealType
  slots: Slot[]
  week: Slot[]
  full: boolean
  onAdd: (recipeId: string) => void
  onRemove: (slot: Slot) => void
  onMove: (slot: Slot) => void
  onSwap: (slot: Slot, recipe: RecipeHit) => void
  moving: (id: string) => boolean
}

export function CardFace({ name }: { name: string }) {
  return (
    <>
      <Utensils
        aria-hidden
        className="text-muted-foreground/60 absolute top-2 left-2 size-4 max-md:hidden"
      />
      <div className="absolute inset-x-0 bottom-0 px-2 pb-1.5">
        <p className="line-clamp-2 text-xs leading-snug font-medium">{name}</p>
      </div>
    </>
  )
}

// Inset: the strip scrolls horizontally, which clips anything drawn outside it.
const FOCUS =
  'rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset'

export const BADGE =
  'bg-popover ring-foreground/10 pointer-events-none absolute top-1/2 left-1/2 -translate-1/2 rounded-full px-2 py-0.5 text-xs whitespace-nowrap shadow-sm ring-1'

export const FACE = 'ring-foreground/10 relative block size-full rounded-lg ring-1 ring-inset'

function Card({
  slot,
  meal,
  planned,
  onRemove,
  onMove,
  onSwap,
  moving,
}: {
  slot: Slot
  meal: string
  planned: string[]
  onRemove: (slot: Slot) => void
  onMove: (slot: Slot) => void
  onSwap: (slot: Slot, recipe: RecipeHit) => void
  moving: boolean
}) {
  const [swapping, setSwapping] = useState(false)
  const li = useRef<HTMLLIElement>(null)
  const picked = useRef(false)
  // On the link, not the <li>, so pressing the menu button never starts a drag.
  const { ref, isDragging } = useDraggable({ id: slot.id, data: { slot }, disabled: moving })
  return (
    <SwapPicker
      open={swapping}
      onOpenChange={setSwapping}
      planned={planned}
      onPick={(r) => {
        picked.current = true
        onSwap(slot, r)
      }}
      onCloseAutoFocus={(e) => {
        e.preventDefault()
        // A click outside onto another control already moved focus there.
        if (picked.current || document.activeElement === document.body)
          li.current
            ?.querySelector<HTMLElement>(picked.current ? '[data-slot-id]' : '[data-slot-menu]')
            ?.focus({ preventScroll: true })
        picked.current = false
      }}
    >
      <li
        ref={li}
        className={cn(
          CARD,
          'group/slot bg-card relative snap-start overflow-hidden shadow-xs transition-[opacity,box-shadow,scale,translate] duration-200 ease-out',
          // An open menu holds the lift, so the card and its anchored menu don't drop when the pointer moves onto the menu.
          'hover:z-10 hover:shadow-lg has-focus-visible:z-10 has-focus-visible:shadow-lg has-data-[state=open]:z-10 has-data-[state=open]:shadow-lg',
          'motion-safe:hover:-translate-y-0.5 motion-safe:hover:scale-105 motion-safe:has-focus-visible:-translate-y-0.5 motion-safe:has-focus-visible:scale-105 motion-safe:has-data-[state=open]:-translate-y-0.5 motion-safe:has-data-[state=open]:scale-105',
          isDragging && 'opacity-40',
        )}
      >
        <Link
          ref={ref}
          // Without them, dnd-kit gives the draggable role="button" and roledescription "draggable",
          // which screen readers announce in place of "link".
          role="link"
          aria-roledescription="draggable link"
          data-slot-id={slot.id}
          href={`/recipes/${slot.recipes.slug}`}
          title={slot.recipes.name}
          className={cn(FACE, 'hover:[&_p]:underline', FOCUS)}
        >
          <CardFace name={slot.recipes.name} />
        </Link>
        <CardMenu
          slot={slot}
          meal={meal}
          moving={moving}
          onMove={onMove}
          onSwap={() => setSwapping(true)}
          onRemove={onRemove}
        />
      </li>
    </SwapPicker>
  )
}

export function MealCell({
  date,
  mealType,
  slots,
  week,
  full,
  onAdd,
  onRemove,
  onMove,
  onSwap,
  moving,
}: Props) {
  const meal = mealLabel(date, mealType)
  const { ref, isDropTarget } = useDroppable({
    id: `${date}:${mealType}`,
    data: { date, mealType },
  })
  const { source } = useDragOperation()
  const dragged = (source?.data as { slot?: Slot } | undefined)?.slot
  const block = dragged ? moveBlock(dragged, date, mealType, week) : undefined
  const refused = !!block && block !== 'same-meal'
  const dim = cn('transition-opacity', refused && 'opacity-40')
  // Day-full is badged once per row, not per meal.
  const badge = block === 'in-meal' && <span className={cn(BADGE, 'z-1')}>{REASON['in-meal']}</span>
  const ghost = isDropTarget && block === null && dragged && (
    <div aria-hidden className={cn(FACE, 'opacity-50')}>
      <CardFace name={dragged.recipes.name} />
    </div>
  )

  const planned = slots.map((slot) => slot.recipe_id)
  const picker = {
    planned,
    label: `Add recipe to ${meal}`,
    'data-add-to': `${date}:${mealType}`,
    onPick: (r: RecipeHit) => onAdd(r.id),
  }

  const cards = slots.map((slot) => (
    <Card
      key={slot.id}
      slot={slot}
      meal={meal}
      planned={planned}
      onRemove={onRemove}
      onMove={onMove}
      onSwap={onSwap}
      moving={moving(slot.id)}
    />
  ))
  // Mounted for the whole drag so it can widen and collapse, sliding the next cards over. Its
  // negative margin cancels its gap while collapsed, so starting a drag never shifts the row.
  if (slots.length && dragged && block === null)
    cards.splice(
      landingIndex(dragged, slots),
      0,
      <li
        key="ghost"
        aria-hidden
        className={cn(
          'shrink-0 overflow-hidden transition-[width,margin] duration-200',
          ghost ? WIDTH : '-ml-1 w-0',
        )}
      >
        {ghost && <div className={CARD}>{ghost}</div>}
      </li>,
    )

  return (
    <div
      ref={ref}
      data-drop-target={isDropTarget || undefined}
      className={cn(
        TRAY,
        'snap-start',
        refused &&
          isDropTarget &&
          // The drag's own cursor style sets every element to grabbing.
          'cursor-not-allowed! [&_*]:cursor-not-allowed!',
      )}
    >
      {badge}
      <span className={cn(dim, SPINE)}>{mealType}</span>
      {slots.length ? (
        <ul className={cn(dim, 'flex gap-1')}>{cards}</ul>
      ) : (
        ghost && <div className={CARD}>{ghost}</div>
      )}
      {/* One picker for both states, so focus stays on it when the first recipe lands. */}
      {!(slots.length ? full : ghost) && (
        <RecipePicker
          {...picker}
          {...(!slots.length && {
            label: full ? `Day full, can't add to ${meal}` : picker.label,
            disabled: full,
          })}
          className={cn(
            dim,
            slots.length
              ? // Straddles the tray's edge, in the gap to the next meal, so it adds no width and
                // a one-recipe meal lines up with an empty one.
                [
                  ROUND,
                  'absolute top-1/2 -right-3 z-10 -translate-y-1/2',
                  'focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]',
                  'mouse:opacity-0 mouse:group-hover/meal:opacity-100 mouse:focus-visible:opacity-100 mouse:data-[state=open]:opacity-100',
                ]
              : [
                  CARD,
                  'border-foreground/20 hover:border-foreground/35 text-muted-foreground hover:text-foreground hover:bg-foreground/3 h-auto border border-dashed p-0 font-normal has-[>svg]:p-0',
                  FOCUS,
                  refused && 'disabled:opacity-40',
                ],
          )}
        >
          <Plus />
        </RecipePicker>
      )}
    </div>
  )
}

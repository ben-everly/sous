'use client'

import Link from 'next/link'
import { useDragOperation, useDraggable, useDroppable } from '@dnd-kit/react'
import { Plus, Utensils, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { RecipePicker } from './recipe-picker'
import type { Slot } from '@/lib/plan/queries'
import { landingIndex, moveBlock, REASON } from '@/lib/plan/move'
import { cn } from '@/lib/utils'
import { MAX_SLOTS_PER_DAY, mealLabel, type MealType } from '@/lib/plan/week'

const WIDTH = 'w-21 md:w-33'
export const CARD = `aspect-3/2 rounded-lg ${WIDTH}`
// A meal's label and cards on one tinted ground, so each meal reads as one object.
export const TRAY =
  'bg-foreground/2 relative flex shrink-0 items-stretch gap-0.5 rounded-xl p-1 md:gap-1'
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

export const FACE = 'ring-foreground/10 relative block size-full rounded-lg ring-1 ring-inset'

function Card({
  slot,
  meal,
  onRemove,
  moving,
}: {
  slot: Slot
  meal: string
  onRemove: () => void
  moving: boolean
}) {
  // On the link, not the <li>, so pressing the remove button never starts a drag.
  const { ref, isDragging } = useDraggable({ id: slot.id, data: { slot }, disabled: moving })
  return (
    <li
      className={cn(
        CARD,
        'group/slot bg-card relative snap-start overflow-hidden shadow-xs transition-opacity',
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
      <Button
        variant="outline"
        size="sm"
        className="absolute top-1 right-1 size-6 rounded-full px-0 opacity-0 shadow-xs group-hover/slot:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        aria-label={`Remove ${slot.recipes.name} from ${meal}`}
        onClick={onRemove}
      >
        <X />
      </Button>
    </li>
  )
}

export function MealCell({ date, mealType, slots, week, full, onAdd, onRemove, moving }: Props) {
  const meal = mealLabel(date, mealType)
  const { ref, isDropTarget } = useDroppable({
    id: `${date}:${mealType}`,
    data: { date, mealType },
  })
  const { source } = useDragOperation()
  const dragged = (source?.data as { slot?: Slot } | undefined)?.slot
  const block = dragged ? moveBlock(dragged, date, mealType, week) : undefined
  const reason = block && block !== 'same-meal' ? REASON[block] : null
  const refused = !!reason
  const root = cn(
    'relative shrink-0',
    refused &&
      isDropTarget &&
      // The drag's own cursor style sets every element to grabbing.
      'cursor-not-allowed! [&_*]:cursor-not-allowed!',
  )
  const dim = cn('transition-opacity', refused && 'opacity-40')
  const badge = reason && (
    <span className="bg-popover ring-foreground/10 pointer-events-none absolute top-1/2 left-1/2 z-1 -translate-1/2 rounded-full px-2 py-0.5 text-xs whitespace-nowrap shadow-sm ring-1">
      {reason}
    </span>
  )
  const ghost = isDropTarget && block === null && dragged && (
    <div aria-hidden className={cn(FACE, 'opacity-50')}>
      <CardFace name={dragged.recipes.name} />
    </div>
  )

  const picker = {
    planned: slots.map((slot) => slot.recipe_id),
    label: `Add recipe to ${meal}`,
    onPick: onAdd,
  }

  const title = (
    <span className="text-muted-foreground flex h-6 items-center gap-1 text-xs font-normal capitalize">
      {mealType}
      {!full && <Plus className="size-3.5" />}
    </span>
  )
  // No ring on the button itself: the strip would clip its outer ring at the top edge.
  const pickerClass =
    'group/add h-auto p-0 hover:bg-transparent focus-visible:ring-0 dark:hover:bg-transparent'

  if (!slots.length)
    return (
      <div
        ref={ref}
        data-drop-target={isDropTarget || undefined}
        className={cn(root, 'flex snap-start flex-col')}
      >
        {badge}
        {/* Over the empty slot, not inside it: the slot is a button, which can't hold the card's blocks. */}
        {ghost && <div className={cn(CARD, 'absolute bottom-0 left-0')}>{ghost}</div>}
        <RecipePicker
          {...picker}
          disabled={full}
          className={cn(pickerClass, dim, 'flex-col items-start gap-1')}
        >
          {title}
          <span
            className={cn(
              CARD,
              'bg-foreground/3 group-hover/add:bg-foreground/6 text-muted-foreground/60 group-focus-visible/add:ring-ring/50 grid place-items-center group-focus-visible/add:ring-[3px]',
              ghost && 'invisible',
            )}
          >
            <Plus />
          </span>
        </RecipePicker>
      </div>
    )

  const cards = slots.map((slot) => (
    <Card
      key={slot.id}
      slot={slot}
      meal={meal}
      onRemove={() => onRemove(slot)}
      moving={moving(slot.id)}
    />
  ))
  // Mounted for the whole drag so it can widen and collapse, sliding the next cards over. Its
  // negative margin cancels its gap while collapsed, so starting a drag never shifts the row.
  if (dragged && block === null)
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
      className={cn(root, TRAY, 'snap-start')}
    >
      {badge}
      <span className={cn(dim, SPINE)}>{mealType}</span>
      <ul className={cn(dim, 'flex gap-1')}>
        {cards}
        <li>
          {full ? (
            <span className="text-muted-foreground flex h-full items-center text-xs">
              Day full ({MAX_SLOTS_PER_DAY} max)
            </span>
          ) : (
            <RecipePicker
              {...picker}
              // As tall as the cards, which a long meal label can stretch.
              className={cn(
                'text-muted-foreground hover:bg-foreground/5 hover:text-foreground h-full w-8 p-0 mouse:opacity-30 mouse:group-hover/day:opacity-100 mouse:focus-visible:opacity-100',
                FOCUS,
              )}
            >
              <Plus />
            </RecipePicker>
          )}
        </li>
      </ul>
    </div>
  )
}

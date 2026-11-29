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

export const CARD = 'aspect-4/3 w-21 rounded-lg md:w-32'

type Props = {
  date: string
  mealType: MealType
  slots: Slot[]
  week: Slot[]
  full: boolean
  onAdd: (recipeId: string) => void
  onRemove: (slot: Slot) => void
}

export function CardFace({ name }: { name: string }) {
  return (
    <>
      <Utensils aria-hidden className="text-muted-foreground/60 size-4 md:mb-6 md:size-5" />
      <div className="absolute inset-x-0 bottom-0 px-2 pb-1.5">
        <p className="line-clamp-2 text-xs leading-snug font-medium">{name}</p>
      </div>
    </>
  )
}

export const FACE =
  'bg-foreground/8 relative grid size-full place-items-center max-md:content-start max-md:pt-2'

function Card({ slot, meal, onRemove }: { slot: Slot; meal: string; onRemove: () => void }) {
  // On the link, not the <li>, so pressing the remove button never starts a drag.
  const { ref, isDragging } = useDraggable({ id: slot.id, data: { slot } })
  return (
    <li
      className={cn(
        CARD,
        'group/slot relative snap-start overflow-hidden transition-opacity',
        isDragging && 'opacity-40',
      )}
    >
      <Link
        ref={ref}
        // Without them, dnd-kit gives the draggable role="button" and roledescription "draggable",
        // which screen readers announce in place of "link".
        role="link"
        aria-roledescription="draggable link"
        href={`/recipes/${slot.recipes.slug}`}
        title={slot.recipes.name}
        className={cn(FACE, 'hover:[&_p]:underline')}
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

export function MealCell({ date, mealType, slots, week, full, onAdd, onRemove }: Props) {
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
    <span className="bg-background ring-foreground/10 pointer-events-none absolute top-1/2 left-1/2 z-1 -translate-1/2 rounded-full px-2 py-0.5 text-xs whitespace-nowrap shadow-sm ring-1">
      {reason}
    </span>
  )
  const ghost = isDropTarget && block === null && dragged && (
    <div aria-hidden className={cn(FACE, 'rounded-lg opacity-50')}>
      <CardFace name={dragged.recipes.name} />
    </div>
  )

  const title = (
    <span className="text-muted-foreground flex h-6 items-center gap-1 text-xs font-normal capitalize">
      {mealType}
      {!full && <Plus className="size-3.5" />}
    </span>
  )
  const picker = {
    disabled: full,
    planned: slots.map((slot) => slot.recipe_id),
    label: `Add recipe to ${meal}`,
    onPick: onAdd,
  }
  const pickerClass = 'group/add h-auto p-0 hover:bg-transparent dark:hover:bg-transparent'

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
        <RecipePicker {...picker} className={cn(pickerClass, dim, 'flex-col items-start gap-1')}>
          {title}
          <span
            className={cn(
              CARD,
              'bg-foreground/3 group-hover/add:bg-foreground/6 text-muted-foreground/60 grid place-items-center',
              ghost && 'invisible',
            )}
          >
            <Plus />
          </span>
        </RecipePicker>
      </div>
    )

  const cards = slots.map((slot) => (
    <Card key={slot.id} slot={slot} meal={meal} onRemove={() => onRemove(slot)} />
  ))
  // Mounted for the whole drag so it can widen and collapse, sliding the next cards over.
  if (dragged && block === null)
    cards.splice(
      landingIndex(dragged, slots),
      0,
      <li
        key="ghost"
        aria-hidden
        className={cn(
          'shrink-0 overflow-hidden transition-[width,margin] duration-200',
          ghost ? 'w-21 md:w-32' : '-ml-2 w-0',
        )}
      >
        {ghost && <div className={CARD}>{ghost}</div>}
      </li>,
    )

  return (
    <div ref={ref} data-drop-target={isDropTarget || undefined} className={root}>
      {badge}
      <div className={cn(dim, 'mb-1 flex items-center gap-2')}>
        {/* The extended hit area keeps the small label an easy tap target. */}
        <RecipePicker
          {...picker}
          className={cn(
            pickerClass,
            'hover:[&>span]:text-foreground relative after:absolute after:-inset-2',
          )}
        >
          {title}
        </RecipePicker>
        {full && (
          <span className="text-muted-foreground text-xs">Day full ({MAX_SLOTS_PER_DAY} max)</span>
        )}
      </div>
      <ul className={cn(dim, 'flex gap-2')}>{cards}</ul>
    </div>
  )
}

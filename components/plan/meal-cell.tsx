import 'client-only'

import Link from 'next/link'
import { useCallback, useRef, useState } from 'react'
import { useDragOperation, useDroppable } from '@dnd-kit/react'
import { useSortable } from '@dnd-kit/react/sortable'
import { Plus, Utensils } from 'lucide-react'
import { CardMenu, ROUND } from './card-menu'
import { slotOf } from './drag-announcements'
import { RecipePicker } from './recipe-picker'
import { SwapPicker } from './swap-picker'
import type { RecipeHit } from '@/lib/recipes/queries'
import type { Slot } from '@/lib/plan/queries'
import { dragBlock, mealKey, REASON } from '@/lib/plan/move'
import { cn } from '@/lib/utils'
import { mealLabel, type MealType } from '@/lib/plan/week'

export const CARD = 'aspect-3/2 rounded-lg w-21 md:w-33'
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
  /** A drag's card drawn where it would land; its index counts among `slots`. */
  ghost?: { slot: Slot; index: number }
  /** The id of a card being dragged to another meal. */
  away?: string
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

// The planner draws each drag's drop spot itself (see useDropSpot) and slides cards into it (see
// useFlip). dnd-kit's own slide on an index change would run on top, from shapes it measured last.
const NO_PLUGINS: never[] = []

function Card({
  slot,
  index,
  group,
  meal,
  planned,
  onRemove,
  onMove,
  onSwap,
  moving,
  away,
}: {
  slot: Slot
  index: number
  group: string
  meal: string
  planned: string[]
  onRemove: (slot: Slot) => void
  onMove: (slot: Slot) => void
  onSwap: (slot: Slot, recipe: RecipeHit) => void
  moving: boolean
  away: boolean
}) {
  const [swapping, setSwapping] = useState(false)
  const li = useRef<HTMLLIElement>(null)
  const picked = useRef(false)
  // The <li> slides aside as cards make room, unclipped by its own overflow; the link is the handle,
  // so pressing the menu button never starts a drag.
  const { ref, handleRef, isDropTarget, isDragging } = useSortable({
    id: slot.id,
    index,
    group,
    data: { slot },
    disabled: moving,
    plugins: NO_PLUGINS,
    transition: null,
  })
  const setLi = useCallback(
    (el: HTMLLIElement | null) => {
      li.current = el
      ref(el)
    },
    [ref],
  )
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
        ref={setLi}
        data-flip={slot.id}
        data-drop-target={isDropTarget || undefined}
        className={cn(
          CARD,
          'group/slot bg-card relative snap-start overflow-hidden shadow-xs transition-[opacity,box-shadow,scale,translate] duration-200 ease-out',
          // An open menu holds the lift, so the card and its anchored menu don't drop when the pointer moves onto the menu.
          'hover:z-10 hover:shadow-lg has-focus-visible:z-10 has-focus-visible:shadow-lg has-data-[state=open]:z-10 has-data-[state=open]:shadow-lg',
          'motion-safe:hover:-translate-y-0.5 motion-safe:hover:scale-105 motion-safe:has-focus-visible:-translate-y-0.5 motion-safe:has-focus-visible:scale-105 motion-safe:has-data-[state=open]:-translate-y-0.5 motion-safe:has-data-[state=open]:scale-105',
          isDragging && (away ? 'opacity-0' : 'opacity-40'),
        )}
      >
        <Link
          ref={handleRef}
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

// Where a drag over another meal would land its card. The card itself stays in its own meal for the
// drag: moved to another list, it would remount and lose its drag state and focus.
function Ghost({ slot }: { slot: Slot }) {
  return (
    <li
      data-flip="ghost"
      aria-hidden
      className={cn(CARD, 'bg-card relative overflow-hidden opacity-40 shadow-xs')}
    >
      <div className={FACE}>
        <CardFace name={slot.recipes.name} />
      </div>
    </li>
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
  ghost,
  away,
}: Props) {
  const meal = mealLabel(date, mealType)
  const id = mealKey({ date, mealType })
  const { ref, isDropTarget } = useDroppable({
    id,
    data: { date, mealType },
    // CollisionPriority.Normal: a card under the pointer (High) wins over the meal, while the meal
    // under the pointer wins over a card the dragged card's shape merely overlaps (also Normal).
    collisionPriority: 2,
  })
  const { source } = useDragOperation()
  const dragged = slotOf(source?.data)
  const block = dragged && dragBlock(dragged, date, mealType, week)
  const refused = !!block
  const dim = cn('transition-opacity', refused && 'opacity-40')
  // Day-full is badged once per row, not per meal.
  const badge = block === 'in-meal' && <span className={cn(BADGE, 'z-1')}>{REASON['in-meal']}</span>

  const planned = slots.map((slot) => slot.recipe_id)
  const picker = {
    planned,
    label: `Add recipe to ${meal}`,
    'data-add-to': id,
    onPick: (r: RecipeHit) => onAdd(r.id),
  }

  const cards = slots.map((slot, index) => (
    <Card
      key={slot.id}
      slot={slot}
      index={index}
      group={id}
      meal={meal}
      planned={planned}
      onRemove={onRemove}
      onMove={onMove}
      onSwap={onSwap}
      moving={moving(slot.id)}
      away={slot.id === away}
    />
  ))
  if (ghost) cards.splice(ghost.index, 0, <Ghost key="ghost" slot={ghost.slot} />)
  const shown = cards.length

  return (
    <div
      ref={ref}
      data-flip={id}
      data-drop-target={isDropTarget || undefined}
      className={cn(
        TRAY,
        'snap-start',
        // A card over the pointer wins the drop target from the tray, so a card in it counts too. In
        // CSS, so a new target re-renders only the cards it changes. The drag's own cursor style sets
        // every element to grabbing.
        refused &&
          '[&:is([data-drop-target],:has([data-drop-target]))]:cursor-not-allowed! [&:is([data-drop-target],:has([data-drop-target]))_*]:cursor-not-allowed!',
      )}
    >
      {badge}
      <span className={cn(dim, SPINE)}>{mealType}</span>
      {!!shown && <ul className={cn(dim, 'flex gap-1')}>{cards}</ul>}
      {/* One picker for both states, so focus stays on it when the first recipe lands. */}
      {!(shown && full) && (
        <RecipePicker
          {...picker}
          {...(!shown && {
            label: full ? `Day full, can't add to ${meal}` : picker.label,
            disabled: full,
          })}
          className={cn(
            dim,
            shown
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

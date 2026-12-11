'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Loader2 } from 'lucide-react'
import {
  DragDropProvider,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDragOperation,
  useDroppable,
} from '@dnd-kit/react'
import { useDragPlugins } from './drag-announcements'
import { CARD, CardFace, FACE, MealCell } from './meal-cell'
import { StepKeyboardSensor } from './step-keyboard-sensor'
import { useMealPlan } from './use-meal-plan'
import { useCurrentKitchen } from '@/components/kitchens/current-kitchen'
import { Button } from '@/components/ui/button'
import { LoadError } from '@/components/load-error'
import { useToday } from './use-today'
import { useWeek } from './use-week'
import { WeekPicker } from './week-picker'
import type { Slot } from '@/lib/plan/queries'
import { moveBlock } from '@/lib/plan/move'
import {
  MEAL_TYPES,
  type MealType,
  dayLabel,
  shiftWeek,
  weekHeading,
  weekDates,
  weekStart,
  weekRange,
  weekdayName,
} from '@/lib/plan/week'
import { cn } from '@/lib/utils'

const DAY = 'bg-background flex min-w-0 p-2.5'
// The negative margin keeps the days' content aligned with the header.
const DAYS = 'divide-foreground/8 mt-6 -mx-2.5 grid divide-y'
// Opaque, so the pinned date (which inherits it) hides cards scrolling beneath; light enough
// to keep muted text above 4.5:1.
const PAST = 'bg-[color-mix(in_oklab,var(--foreground)_2%,var(--card))]'
// Shared by both fold states, so folding a past day never moves its chevron.
const TOGGLE = 'absolute top-3.5 right-1.5 grid size-6 place-items-center'

// Enter is left to open the recipe link; Space alone picks a card up.
const SENSORS = [
  PointerSensor,
  {
    plugin: StepKeyboardSensor,
    options: {
      keyboardCodes: {
        ...KeyboardSensor.defaults.keyboardCodes,
        start: ['Space'],
        // Tab would otherwise drop the card wherever it is.
        cancel: ['Escape', 'Tab'],
        end: ['Space', 'Enter'],
      },
    },
  },
]

function Skeleton() {
  return (
    <div role="status" className={DAYS}>
      <span className="sr-only">Loading plan</span>
      {Array.from({ length: 7 }, (_, i) => (
        <div key={i} aria-hidden className={cn(DAY, 'animate-pulse gap-3 md:gap-5')}>
          <div className="flex w-8 shrink-0 flex-col justify-center gap-2.5 md:w-14 md:pl-0.5">
            <div className="bg-muted h-5 w-6 rounded md:h-7 md:w-8" />
            <div className="bg-muted h-3 w-7 rounded" />
          </div>
          {MEAL_TYPES.map((meal) => (
            <div key={meal} className="flex flex-col gap-2 pt-1.5 pb-2.5">
              <div className="bg-muted h-3 w-14 rounded" />
              <div className={cn(CARD, 'bg-muted')} />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

function Header({
  start,
  today,
  go,
  busy,
}: {
  start: string
  today: string
  go: (start: string) => void
  busy?: boolean
}) {
  const heading = weekHeading(start, today)
  const range = weekRange(weekDates(start), today)
  const [prev, next] = [-1, 1].map((n) => shiftWeek(start, n))
  const current = weekStart(today)
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <nav aria-label="Week" className="flex h-8 items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={current === start}
          onClick={() => go(current)}
        >
          Today
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="size-8 p-0"
          aria-label="Previous week"
          disabled={!prev}
          onClick={() => prev && go(prev)}
        >
          <ChevronLeft />
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="size-8 p-0"
          aria-label="Next week"
          disabled={!next}
          onClick={() => next && go(next)}
        >
          <ChevronRight />
        </Button>
      </nav>
      <WeekPicker start={start} today={today} go={go}>
        <h1 className="flex min-h-9 flex-wrap items-baseline gap-x-2 gap-y-1 text-3xl font-bold tracking-tight">
          {heading ?? range}
          {heading && <span className="text-muted-foreground text-lg font-normal"> {range}</span>}
        </h1>
      </WeekPicker>
      {busy && (
        <Loader2 aria-hidden className="text-muted-foreground size-5 animate-spin self-center" />
      )}
      {/* Mounted before it's needed: a live region inserted with its text often goes unannounced. */}
      <span role="status" className="sr-only">
        {busy && 'Loading week'}
      </span>
    </div>
  )
}

function DateLabel({ date, isToday, row }: { date: string; isToday?: boolean; row?: boolean }) {
  const { weekday, day, full } = dayLabel(date)
  return (
    <h2 aria-current={isToday ? 'date' : undefined} className="shrink-0">
      <span className="sr-only">{full}</span>
      <span
        aria-hidden
        className={cn('flex items-center gap-2', !row && 'flex-col gap-2.5 md:gap-4')}
      >
        <span
          className={cn(
            'grid place-items-center text-xl leading-none font-semibold tabular-nums',
            // As wide as today's circle, so the circle stays inside the date column and the
            // digits centre in it whatever their count.
            !row && 'w-8 md:w-11 md:text-3xl',
            row && 'h-8 min-w-8',
            // Drawn behind the digits so today lays out exactly like the other days.
            isToday &&
              'text-background relative isolate before:absolute before:top-1/2 before:left-1/2 before:-z-10 before:size-8 before:-translate-1/2 before:rounded-full before:bg-foreground/70 md:before:size-11',
          )}
        >
          {/* Trims to the digits, so they line up with the cards and centre in the circle. */}
          <span className="[text-box:trim-both_cap_alphabetic]">{day}</span>
        </span>
        <span className={cn('text-muted-foreground text-sm', !row && 'max-md:text-xs')}>
          {weekday}
        </span>
      </span>
    </h2>
  )
}

function Strip({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const dragging = !!useDragOperation().source
  // A drag gets no :hover, so the arrows show while one of the strip's meals is the drop target.
  // They let the pointer through, since auto-scroll looks for a scroller under it.
  const arrow = dragging && 'pointer-events-none group-has-[[data-drop-target]]/strip:opacity-100'
  const scroll = (dir: -1 | 1) =>
    ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.8, behavior: 'smooth' })

  return (
    <div className="group/strip relative -mx-2.5 flex min-w-0 flex-1 bg-inherit [timeline-scope:--strip] md:mr-0">
      <div
        ref={ref}
        className={cn(
          'scroll-fade-x flex min-w-0 flex-1 snap-x scroll-px-2.5 gap-3 overflow-x-auto bg-inherit px-2.5 pb-2.5 [scroll-timeline:--strip_x] [scrollbar-width:none] max-md:snap-mandatory md:scroll-pl-21.5 md:gap-5 md:px-0 md:[--scroll-fade-inset:calc(var(--spacing)*16.5)]',
          // Auto-scroll moves a few pixels at a time, which snapping would pull straight back.
          dragging && 'snap-none',
        )}
      >
        {children}
      </div>
      <ScrollArrow
        side="left"
        onClick={() => scroll(-1)}
        className={cn('scroll-arrow-left left-1 md:left-17.5', arrow)}
      />
      <ScrollArrow
        side="right"
        onClick={() => scroll(1)}
        className={cn('scroll-arrow-right right-1', arrow)}
      />
    </div>
  )
}

// Mouse-only: keyboard users reach every card by Tab, which scrolls it into view.
function ScrollArrow({
  side,
  onClick,
  className,
}: {
  side: 'left' | 'right'
  onClick: () => void
  className: string
}) {
  const Icon = side === 'left' ? ChevronLeft : ChevronRight
  return (
    <Button
      variant="outline"
      size="sm"
      aria-hidden
      tabIndex={-1}
      aria-label={`Scroll ${side}`}
      onClick={onClick}
      className={cn(
        'bg-popover absolute top-1/2 z-20 hidden size-8 -translate-y-1/2 rounded-full p-0 opacity-0 shadow-sm transition-opacity group-hover/strip:opacity-100 mouse:flex',
        className,
      )}
    >
      <Icon />
    </Button>
  )
}

const HOVER_OPEN_MS = 500

function FoldedDay({
  date,
  names,
  onOpen,
  onHoverOpen,
}: {
  date: string
  names: string[]
  onOpen: () => void
  onHoverOpen: (date: string) => void
}) {
  const { ref, isDropTarget } = useDroppable({
    id: `${date}:collapsed`,
    // A keyboard drag opens the day straight away, since it can't hover.
    data: { date, collapsed: true, open: () => onHoverOpen(date) },
  })
  useEffect(() => {
    if (!isDropTarget) return
    const t = setTimeout(() => onHoverOpen(date), HOVER_OPEN_MS)
    return () => clearTimeout(t)
  }, [isDropTarget, date, onHoverOpen])
  return (
    <section
      ref={ref}
      className={cn(
        DAY,
        PAST,
        'relative items-center gap-4 hover:bg-[color-mix(in_oklab,var(--foreground)_4%,var(--card))]',
      )}
    >
      <DateLabel date={date} row />
      {/* Its ::after stretches over the row, so the date expands it too. */}
      <button
        type="button"
        aria-expanded={false}
        aria-label={`Show ${weekdayName(date)}`}
        onClick={onOpen}
        className="text-muted-foreground min-w-0 flex-1 truncate pr-6 text-left text-sm after:absolute after:inset-0"
      >
        {names.length ? names.join(', ') : 'Nothing planned'}
        <ChevronDown className={cn(TOGGLE, 'p-1')} />
      </button>
    </section>
  )
}

export function MealPlanner() {
  const today = useToday()
  return today === null ? (
    <h1 className="min-h-9 text-3xl font-bold tracking-tight">
      <span className="sr-only">Meal plan</span>
    </h1>
  ) : (
    <Planner today={today} />
  )
}

function Planner({ today }: { today: string }) {
  const { start, go } = useWeek(today)
  const plan = useMealPlan(useCurrentKitchen(), start)
  const [opened, setOpened] = useState<string[]>([])
  // Days a drag opened by hovering; they fold again when the drag ends, unless dropped into.
  const [peeked, setPeeked] = useState<string[]>([])

  const shownDates = weekDates(plan.week)
  const weekSlots = shownDates.flatMap((d) => MEAL_TYPES.flatMap((m) => plan.slotsFor(d, m)))
  const plugins = useDragPlugins(weekSlots)
  // Stable: a new function each render would restart FoldedDay's hover timer.
  const hoverOpen = useCallback(
    (date: string) => setPeeked((p) => (p.includes(date) ? p : [...p, date])),
    [],
  )
  // A keyboard drop remounts the card in its new meal, and again in its old one if the server
  // rejects the move, so focus follows the card until the move settles or the user acts again.
  const refocus = useRef<string | null>(null)
  useEffect(() => {
    const id = refocus.current
    if (!id) return
    const card = document.querySelector<HTMLElement>(`[data-slot-id="${id}"]`)
    if (card && document.activeElement === document.body) card.focus()
    if (!plan.moving(id)) refocus.current = null
  })
  useEffect(() => {
    // Input on the card itself (a held key's repeat, a screen-reader modifier) keeps tracking it.
    const release = (e: Event) => {
      if ((e.target as HTMLElement).dataset?.slotId !== refocus.current) refocus.current = null
    }
    const events = ['pointerdown', 'keydown'] as const
    events.forEach((e) => addEventListener(e, release, true))
    return () => events.forEach((e) => removeEventListener(e, release, true))
  }, [])
  const toggle = (date: string) =>
    setOpened((o) => (o.includes(date) ? o.filter((d) => d !== date) : [...o, date]))

  return (
    <>
      <Header start={start} today={today} go={go} busy={plan.stale} />
      {plan.status === 'loading' && <Skeleton />}
      {plan.status === 'error' && (
        <LoadError message="Could not load your plan." onRetry={plan.retry} />
      )}
      {plan.status === 'ready' && (
        <DragDropProvider
          sensors={SENSORS}
          plugins={plugins}
          onDragEnd={({ operation: { source, target, activatorEvent }, canceled }) => {
            setPeeked([])
            refocus.current = null
            if (canceled || !source || !target) return
            const { slot } = source.data as { slot: Slot }
            const { date, mealType } = target.data as { date: string; mealType?: MealType }
            if (!mealType || moveBlock(slot, date, mealType, weekSlots)) return
            if (peeked.includes(date)) setOpened((o) => (o.includes(date) ? o : [...o, date]))
            if (activatorEvent instanceof KeyboardEvent) refocus.current = slot.id
            plan.move(slot, date, mealType)
          }}
        >
          <div
            inert={plan.stale}
            aria-busy={plan.stale}
            className={cn(DAYS, 'transition-opacity', plan.stale && 'opacity-50')}
          >
            {shownDates.map((date) => {
              const foldable = date < today && shownDates.includes(today)
              if (foldable && !opened.includes(date) && !peeked.includes(date)) {
                return (
                  <FoldedDay
                    key={date}
                    date={date}
                    names={MEAL_TYPES.flatMap((meal) =>
                      plan.slotsFor(date, meal).map((slot) => slot.recipes.name),
                    )}
                    onOpen={() => toggle(date)}
                    onHoverOpen={hoverOpen}
                  />
                )
              }
              return (
                <section key={date} className={cn(DAY, 'relative pb-0', foldable && PAST)}>
                  {foldable && (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-expanded
                      aria-label={`Hide ${weekdayName(date)}`}
                      onClick={() => toggle(date)}
                      className={cn(
                        TOGGLE,
                        'text-muted-foreground z-20 bg-inherit px-0 after:absolute after:-inset-x-1 after:-top-1 after:bottom-0',
                      )}
                    >
                      <ChevronUp />
                    </Button>
                  )}
                  <Strip>
                    <div className="z-10 flex w-8 shrink-0 snap-start flex-col items-start justify-center bg-inherit md:sticky md:left-0 md:w-16.5 md:pl-2.5">
                      <DateLabel date={date} isToday={date === today} />
                    </div>
                    {MEAL_TYPES.map((meal) => (
                      <MealCell
                        key={meal}
                        date={date}
                        mealType={meal}
                        slots={plan.slotsFor(date, meal)}
                        week={weekSlots}
                        full={plan.dayFull(date)}
                        onAdd={(recipeId) => void plan.add(date, meal, recipeId)}
                        onRemove={(slot) => void plan.remove(slot)}
                        moving={plan.moving}
                      />
                    ))}
                  </Strip>
                </section>
              )
            })}
          </div>
          {/* The strips clip their overflow, so the dragged card is drawn above them. */}
          {/* No drop animation: the drop preview already shows where the card lands. */}
          <DragOverlay dropAnimation={null}>
            {(source) => (
              <div
                className={cn(
                  CARD,
                  'bg-card scale-103 overflow-hidden shadow-lg transition-[scale,box-shadow] starting:scale-100 starting:shadow-none',
                )}
              >
                <div className={FACE}>
                  <CardFace name={(source.data as { slot: Slot }).slot.recipes.name} />
                </div>
              </div>
            )}
          </DragOverlay>
        </DragDropProvider>
      )}
    </>
  )
}

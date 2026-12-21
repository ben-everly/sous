'use client'

import { useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import {
  DragDropProvider,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDragOperation,
} from '@dnd-kit/react'
import { useDragPlugins } from './drag-announcements'
import { BADGE, CARD, CardFace, FACE, MealCell, SPINE, TRAY } from './meal-cell'
import { MovePanel } from './move-panel'
import { StepKeyboardSensor } from './step-keyboard-sensor'
import { useCardFocus } from './use-card-focus'
import { useMealPlan } from './use-meal-plan'
import { useCurrentKitchen } from '@/components/kitchens/current-kitchen'
import { Button } from '@/components/ui/button'
import { LoadError } from '@/components/load-error'
import { useToday } from './use-today'
import { useWeek } from './use-week'
import { WeekPicker } from './week-picker'
import type { Slot } from '@/lib/plan/queries'
import { dayRefuses, moveBlock, REASON } from '@/lib/plan/move'
import {
  MEAL_TYPES,
  type MealType,
  dayLabel,
  shiftWeek,
  weekHeading,
  weekDates,
  weekStart,
  weekRange,
} from '@/lib/plan/week'
import { cn } from '@/lib/utils'

// The negative margin keeps the days' content aligned with the header.
const DAYS = 'divide-foreground/8 mt-6 -mx-2.5 grid divide-y'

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

function Day({
  date,
  today,
  full = false,
  children,
}: {
  date: string
  today: string
  full?: boolean
  children: ReactNode
}) {
  const dragged = (useDragOperation().source?.data as { slot?: Slot } | undefined)?.slot
  return (
    <section
      data-past={date < today || undefined}
      data-today={date === today || undefined}
      className={cn(
        'group/day relative flex min-w-0 px-2.5 max-md:flex-col max-md:pt-2 md:gap-4',
        date === today &&
          'bg-foreground/3 before:bg-foreground/70 before:absolute before:inset-y-0 before:left-0 before:z-30 before:w-0.5',
      )}
    >
      <div className="flex shrink-0 items-center gap-2 md:w-14 md:flex-col md:justify-center md:gap-1">
        <DateLabel date={date} isToday={date === today} dayFull={full} />
        {full && (
          <span
            aria-hidden
            className="text-muted-foreground group-data-today/day:text-foreground/70 text-xs"
          >
            Day full
          </span>
        )}
      </div>
      <Strip
        badge={
          dragged &&
          dayRefuses(dragged, date, full) && (
            <span className={cn(BADGE, 'z-20')}>{REASON['day-full']}</span>
          )
        }
      >
        {children}
      </Strip>
    </section>
  )
}

function Skeleton({ dates, today }: { dates: string[]; today: string }) {
  return (
    <div className={DAYS}>
      <span role="status" className="sr-only">
        Loading plan
      </span>
      {dates.map((date) => (
        <Day key={date} date={date} today={today}>
          {MEAL_TYPES.map((meal) => (
            <div key={meal} className={cn(TRAY, 'animate-pulse')}>
              <span className={SPINE} />
              <div className={cn(CARD, 'bg-foreground/4')} />
            </div>
          ))}
        </Day>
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

function DateLabel({
  date,
  isToday,
  dayFull,
}: {
  date: string
  isToday?: boolean
  dayFull?: boolean
}) {
  const { weekday, day, full } = dayLabel(date)
  return (
    <h2 aria-current={isToday ? 'date' : undefined} className="shrink-0">
      <span className="sr-only">
        {full}
        {dayFull && ', day full'}
      </span>
      <span
        aria-hidden
        className="flex flex-row-reverse items-center gap-1 md:flex-col md:gap-4 md:group-data-today/day:gap-1"
      >
        <span
          className={cn(
            'grid place-items-center text-sm leading-none font-semibold tabular-nums',
            // As wide as today's circle, so the circle stays inside the date column and the
            // digits centre in it whatever their count.
            'group-data-past/day:text-muted-foreground w-6 md:w-11 md:text-3xl',
            // The circle is drawn behind the digits; on desktop the box grows to it, so today's
            // label centres on the row by what's seen, not by the digits alone.
            'md:group-data-today/day:h-11',
            isToday &&
              'text-background relative isolate before:absolute before:top-1/2 before:left-1/2 before:-z-10 before:size-6 before:-translate-1/2 before:rounded-full before:bg-foreground/70 md:before:size-11',
          )}
        >
          {/* Trims to the digits, so they line up with the cards and centre in the circle. */}
          <span className="[text-box:trim-both_cap_alphabetic]">{day}</span>
        </span>
        <span className="text-muted-foreground group-data-today/day:text-foreground/70 text-sm max-md:text-xs">
          {weekday}
        </span>
      </span>
    </h2>
  )
}

function Strip({ badge, children }: { badge?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const dragging = !!useDragOperation().source
  // A drag gets no :hover, so the arrows show while one of the strip's meals is the drop target.
  // They let the pointer through, since auto-scroll looks for a scroller under it.
  const arrow = dragging && 'pointer-events-none group-has-[[data-drop-target]]/strip:opacity-100'
  const scroll = (dir: -1 | 1) =>
    ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.8, behavior: 'smooth' })

  return (
    <div className="group/strip relative -mx-2.5 flex min-w-0 flex-1 [timeline-scope:--strip] md:mx-0">
      <div
        ref={ref}
        className={cn(
          'flex min-w-0 flex-1 snap-x scroll-px-2.5 gap-3 overflow-x-auto pr-4 pl-2.5 py-1.5 [scroll-timeline:--strip_x] [scrollbar-width:none] max-md:snap-mandatory md:scroll-px-0 md:gap-4 md:pl-0',
          // Auto-scroll moves a few pixels at a time, which snapping would pull straight back.
          dragging && 'snap-none',
        )}
      >
        {children}
      </div>
      {badge}
      <ScrollArrow
        side="left"
        onClick={() => scroll(-1)}
        className={cn('scroll-arrow-left left-1', arrow)}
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
      variant="ghost"
      size="sm"
      aria-hidden
      tabIndex={-1}
      aria-label={`Scroll ${side}`}
      onClick={onClick}
      className={cn(
        'bg-popover/80 ring-foreground/10 absolute top-1/2 z-20 hidden size-9 -translate-y-1/2 rounded-full p-0 opacity-0 shadow-md ring-1 backdrop-blur-sm transition-opacity group-hover/strip:opacity-100 mouse:flex',
        className,
      )}
    >
      <Icon className="size-5" />
    </Button>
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

  const shownDates = weekDates(plan.week)
  const weekSlots = shownDates.flatMap((d) => MEAL_TYPES.flatMap((m) => plan.slotsFor(d, m)))
  const plugins = useDragPlugins(weekSlots)
  const focus = useCardFocus(plan.moving)
  // The panel reads its recipe from the plan, which a settle refetch can change while it's open.
  // It closes on a week change too: Back/Forward keeps the old week's slots until the new ones load.
  const [panel, setPanel] = useState<{ id: string; week: string } | null>(null)
  const movingSlot = (panel && weekSlots.find((s) => s.id === panel.id)) ?? null
  if (panel && (panel.week !== start || !movingSlot)) setPanel(null)
  // The panel has no trigger for Radix to refocus. Focus waits for its close autofocus, which runs
  // once the rest of the page is no longer aria-hidden.
  const returnTo = useRef<(() => void) | null>(null)

  return (
    <>
      <Header start={start} today={today} go={go} busy={plan.stale} />
      {plan.status === 'loading' && <Skeleton dates={shownDates} today={today} />}
      {plan.status === 'error' && (
        <LoadError message="Could not load your plan." onRetry={plan.retry} />
      )}
      {plan.status === 'ready' && (
        <DragDropProvider
          sensors={SENSORS}
          plugins={plugins}
          onDragEnd={({ operation: { source, target, activatorEvent }, canceled }) => {
            focus.clear()
            if (canceled || !source || !target) return
            const { slot } = source.data as { slot: Slot }
            const { date, mealType } = target.data as { date: string; mealType?: MealType }
            if (!mealType || moveBlock(slot, date, mealType, weekSlots)) return
            if (activatorEvent instanceof KeyboardEvent) focus.follow(slot)
            plan.move(slot, { date, mealType, index: plan.slotsFor(date, mealType).length })
          }}
        >
          <div
            inert={plan.stale}
            aria-busy={plan.stale}
            className={cn(DAYS, 'transition-opacity', plan.stale && 'opacity-50')}
          >
            {shownDates.map((date) => (
              <Day key={date} date={date} today={today} full={plan.dayFull(date)}>
                {MEAL_TYPES.map((meal) => (
                  <MealCell
                    key={meal}
                    date={date}
                    mealType={meal}
                    slots={plan.slotsFor(date, meal)}
                    week={weekSlots}
                    full={plan.dayFull(date)}
                    onAdd={(recipeId) => void plan.add(date, meal, recipeId)}
                    onRemove={(slot) => {
                      focus.leave(slot, plan.slotsFor(slot.date, slot.meal_type))
                      void plan.remove(slot)
                    }}
                    onMove={(slot) => setPanel({ id: slot.id, week: start })}
                    onSwap={plan.swap}
                    moving={plan.moving}
                  />
                ))}
              </Day>
            ))}
          </div>
          {/* The strips clip their overflow, so the dragged card is drawn above them. */}
          {/* No drop animation: the drop preview already shows where the card lands. */}
          <DragOverlay dropAnimation={null}>
            {(source) => (
              <div
                className={cn(
                  CARD,
                  'bg-card scale-108 overflow-hidden shadow-xl transition-[scale,box-shadow] starting:scale-105 starting:shadow-lg',
                )}
              >
                <div className={FACE}>
                  <CardFace name={(source.data as { slot: Slot }).slot.recipes.name} />
                </div>
              </div>
            )}
          </DragOverlay>
          <MovePanel
            slot={movingSlot}
            dates={shownDates}
            week={weekSlots}
            onPick={(slot, to) => {
              returnTo.current = () => focus.toCard(slot)
              plan.move(slot, { ...to, index: plan.slotsFor(to.date, to.mealType).length })
              setPanel(null)
            }}
            onClose={() => {
              returnTo.current = movingSlot && (() => focus.toMenu(movingSlot))
              setPanel(null)
            }}
            onCloseAutoFocus={(e) => {
              if (!returnTo.current) return
              e.preventDefault()
              returnTo.current()
              returnTo.current = null
            }}
          />
        </DragDropProvider>
      )}
    </>
  )
}

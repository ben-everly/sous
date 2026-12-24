'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import {
  DragDropProvider,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDragDropManager,
  useDragDropMonitor,
  useDragOperation,
  type DragDropEventHandlers,
} from '@dnd-kit/react'
import { useLatest } from '@dnd-kit/react/hooks'
import { PointerActivationConstraints, type DragDropManager } from '@dnd-kit/dom'
import { keyboard, slotOf, useDragPlugins } from './drag-announcements'
import { pointerSpot, type Point } from './drop-spot'
import { BADGE, CARD, CardFace, FACE, MealCell, SPINE, TRAY } from './meal-cell'
import { MovePanel } from './move-panel'
import { StepKeyboardSensor } from './step-keyboard-sensor'
import { useCardFocus } from './use-card-focus'
import { useFlip } from './use-flip'
import { useMealPlan } from './use-meal-plan'
import { useCurrentKitchen } from '@/components/kitchens/current-kitchen'
import { Button } from '@/components/ui/button'
import { LoadError } from '@/components/load-error'
import { useToday } from './use-today'
import { useWeek } from './use-week'
import { WeekPicker } from './week-picker'
import type { Slot } from '@/lib/plan/queries'
import { dayRefuses, dragBlock, dropMoves, REASON, sameMeal, type Place } from '@/lib/plan/move'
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

const { activationConstraints: pointerDefaults } = PointerSensor.defaults

// Enter is left to open the recipe link; Space alone picks a card up.
const SENSORS = [
  PointerSensor.configure({
    // dnd-kit starts a mouse drag on a handle at the press, and the handle is the recipe link: a
    // click must still open it.
    activationConstraints: (event, source) =>
      event.pointerType === 'mouse'
        ? [new PointerActivationConstraints.Distance({ value: 5 })]
        : typeof pointerDefaults === 'function'
          ? pointerDefaults(event, source)
          : pointerDefaults,
  }),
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
  const dragged = slotOf(useDragOperation().source?.data)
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
          // Else auto-scroll would scroll it down under a dragged card whenever a slide overhangs it.
          'overflow-y-hidden',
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

type Handlers = DragDropEventHandlers

// Not DragDropProvider's handlers: the provider runs them in a transition. It holds the next drop
// target until that renders, and with it a keyboard step never changed the drop target. A drop's
// spot would clear late, after a failed move's rollback, and remount the card focus followed.
type Scroll = (manager: DragDropManager) => void

function Monitor({
  onScroll,
  ...handlers
}: Pick<Handlers, 'onDragEnd' | 'onDragMove'> & { onScroll: Scroll }) {
  const latest = useLatest({ ...handlers, onScroll })
  const [stable] = useState<typeof handlers>(() => ({
    onDragEnd: (...args) => latest.current?.onDragEnd?.(...args),
    onDragMove: (...args) => latest.current?.onDragMove?.(...args),
  }))
  useDragDropMonitor(stable)
  const manager = useDragDropManager()
  const dragging = !!useDragOperation().source
  // Auto-scroll moves the meals under a pointer held still, and that fires no dragmove.
  useEffect(() => {
    if (!dragging || !manager) return
    let frame = 0
    const scrolled = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => latest.current?.onScroll(manager))
    }
    document.addEventListener('scroll', scrolled, { capture: true, passive: true })
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('scroll', scrolled, { capture: true })
    }
  }, [dragging, manager, latest])
  return null
}

// Where a drag would drop its card, drawn by React. dnd-kit's own sorting moves the card's
// element between meals behind React's back, which breaks React's next render of either list.
type Spot = Place & { id: string }

function useDropSpot(
  slotsFor: (date: string, meal: MealType) => Slot[],
  week: Slot[],
  measure: () => void,
  placing: (id: string) => boolean,
) {
  const [spot, setSpot] = useState<Spot | null>(null)
  const [landings, setLandings] = useState<Spot[]>([])
  // Read at drop, which can come before the last spot has rendered.
  const latest = useRef(spot)
  const set = (next: Spot | null) => {
    const was = latest.current
    if (
      was === next ||
      (was && next && was.id === next.id && was.index === next.index && sameMeal(was, next))
    )
      return
    measure()
    latest.current = next
    setSpot(next)
  }
  const put = (slot: Slot, place: Place | null) =>
    set(
      place && !dragBlock(slot, place.date, place.mealType, week)
        ? { id: slot.id, ...place }
        : null,
    )
  // A dropped card's move draws it in its new spot only once its optimistic write lands, after the
  // drop; clearing the spot at the drop would draw it back home for a frame. It lands until that
  // write does, then the plan alone places the card, even through later moves in its meal.
  const landed = landings.filter((l) => placing(l.id))
  if (landed.length !== landings.length) setLandings(landed)
  const draw = (slots: Slot[], at: Spot, date: string, mealType: MealType) => {
    const rest = slots.filter((s) => s.id !== at.id)
    const dragged = week.find((s) => s.id === at.id)
    return dragged && sameMeal(at, { date, mealType }) ? rest.toSpliced(at.index, 0, dragged) : rest
  }

  return {
    // A spot in the card's own meal reorders it there. One in another meal draws a ghost there,
    // while the card itself waits at the end of its own meal, which so keeps its width.
    meal: (date: string, mealType: MealType) => {
      const here = { date, mealType }
      const slots = landed.reduce((s, at) => draw(s, at, date, mealType), slotsFor(date, mealType))
      const dragged = spot && week.find((s) => s.id === spot.id)
      if (!spot || !dragged) return { slots }
      const home = { date: dragged.date, mealType: dragged.meal_type }
      if (sameMeal(spot, home)) return { slots: draw(slots, spot, date, mealType) }
      if (sameMeal(spot, here)) return { slots, ghost: { slot: dragged, index: spot.index } }
      if (!sameMeal(home, here)) return { slots }
      return { slots: [...slots.filter((s) => s.id !== spot.id), dragged], away: spot.id }
    },
    spot: () => latest.current,
    point: (slot: Slot, to: Point, manager: DragDropManager) => {
      const place = pointerSpot(to, manager, slot, week, latest.current)
      // Drawn in the frame it was measured in, so cards already sliding don't jump back a frame.
      if (place !== undefined) flushSync(() => put(slot, place))
    },
    // A keyboard drag goes where it was last stepped.
    // Drawn at once, so the sensor can scroll the spot into view.
    step: (slot: Slot, place: Place | null) => place && flushSync(() => put(slot, place)),
    end: () => {
      const last = latest.current
      set(null)
      return last
    },
    land: (at: Spot) => setLandings((ls) => [...ls.filter((l) => l.id !== at.id), at]),
  }
}

function Planner({ today }: { today: string }) {
  const { start, go } = useWeek(today)
  const plan = useMealPlan(useCurrentKitchen(), start)

  const shownDates = weekDates(plan.week)
  const weekSlots = shownDates.flatMap((d) => MEAL_TYPES.flatMap((m) => plan.slotsFor(d, m)))
  const days = useRef<HTMLDivElement>(null)
  const drop = useDropSpot(plan.slotsFor, weekSlots, useFlip(days), plan.placing)
  const plugins = useDragPlugins(weekSlots, drop.spot)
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
        <DragDropProvider sensors={SENSORS} plugins={plugins}>
          <div
            ref={days}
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
                    {...drop.meal(date, meal)}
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
          <Monitor
            onDragEnd={({ operation, nativeEvent, canceled }, manager) => {
              const slot = slotOf(operation.source?.data)
              // dnd-kit applies a pointer move a frame later, so a drop can come before the last one.
              if (slot && nativeEvent instanceof PointerEvent && !canceled)
                drop.point(slot, { x: nativeEvent.clientX, y: nativeEvent.clientY }, manager)
              focus.clear()
              const spot = drop.end()
              if (!slot) return
              // A drop into another meal remounts the card there.
              if (keyboard(operation)) focus.follow(slot)
              if (canceled || !spot || !dropMoves(slot, spot, weekSlots)) return
              if (plan.move(slot, spot)) drop.land(spot)
            }}
            onScroll={(manager) => {
              const operation = manager.dragOperation
              const slot = slotOf(operation.source?.data)
              if (slot && !keyboard(operation))
                drop.point(slot, operation.position.current, manager)
            }}
            onDragMove={({ operation, to }, manager) => {
              const slot = slotOf(operation.source?.data)
              if (!slot) return
              if (!keyboard(operation))
                return drop.point(slot, to ?? operation.position.current, manager)
              drop.step(slot, StepKeyboardSensor.placeOf(manager))
            }}
          />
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
                  <CardFace name={slotOf(source.data)?.recipes.name ?? ''} />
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

import type { DragDropManager } from '@dnd-kit/dom'
import { parseTransform } from '@dnd-kit/dom/utilities'
import { mealSlots, sameMeal, type Meal, type Place } from '@/lib/plan/move'
import type { Slot } from '@/lib/plan/queries'

export type Point = { x: number; y: number }
type Box = { left: number; right: number; top: number; bottom: number }

// A meal as the pointer finds it: its tray, its day's row across the planner, and the run of equal
// card slots its cards fill from `first`, `pitch` apart. A meal with no cards has no `first`.
export type MealBox = Meal & {
  box: Box
  row: Pick<Box, 'left' | 'right'>
  first?: number
  pitch: number
  gap: number
}

// How far past the edge of the slot the card holds the pointer goes before the card follows it.
const SLACK = 8

const inside = (b: Box, { x, y }: Point) => x >= b.left && x < b.right && y >= b.top && y < b.bottom

// Where a pointer drag would drop its card, decided from the meals' own slots rather than from the
// cards the drop spot moves around, so drawing the spot can't move it again. `undefined` between
// meals keeps the last spot (`at`); off the planner's rows is `null`.
export function spotAt(
  p: Point,
  meals: MealBox[],
  at: Place | null,
  count: (meal: Meal) => number,
): Place | null | undefined {
  const hit = meals.find((m) => inside(m.box, p))
  if (!hit) {
    const span = {
      left: Math.min(...meals.map((m) => m.row.left)),
      right: Math.max(...meals.map((m) => m.row.right)),
      top: Math.min(...meals.map((m) => m.box.top)),
      bottom: Math.max(...meals.map((m) => m.box.bottom)),
    }
    return inside(span, p) ? undefined : null
  }
  const meal = { date: hit.date, mealType: hit.mealType }
  const { first, pitch, gap } = hit
  if (first === undefined || !pitch) return { ...meal, index: 0 }
  // Left of the first slot, over the meal's label, is the meal's start; past the last, its end.
  const end = count(meal)
  const slot = (x: number) => Math.min(Math.max(Math.floor((x - first + gap / 2) / pitch), 0), end)
  const near = [slot(p.x - SLACK), slot(p.x), slot(p.x + SLACK)]
  return {
    ...meal,
    index: at && sameMeal(at, meal) && near.includes(at.index) ? at.index : near[1],
  }
}

// A tray sliding aside (see useFlip) counts at the place it slides to.
const slid = (el: Element) => parseTransform(getComputedStyle(el)) ?? { x: 0, y: 0 }

// A meal's run of card slots, where its tray slides to.
export function track(element: Element) {
  const off = slid(element)
  const list = element.querySelector('ul')
  const card = list?.firstElementChild as HTMLElement | null | undefined
  const gap = list ? parseFloat(getComputedStyle(list).columnGap) || 0 : 0
  const r = list?.getBoundingClientRect()
  return {
    off,
    first: r && r.left - off.x,
    top: r && r.top - off.y,
    gap,
    pitch: (card?.offsetWidth ?? 0) + gap,
    height: card?.offsetHeight ?? 0,
  }
}

function mealBoxes(manager: DragDropManager): MealBox[] {
  return [...manager.registry.droppables].flatMap(({ data, element }) => {
    const { date, mealType } = (data ?? {}) as Partial<Meal>
    if (!date || !mealType || !element) return []
    const { off, first, gap, pitch } = track(element)
    const r = element.getBoundingClientRect()
    // The strip clips the trays scrolled out of it.
    const clip = element.parentElement?.getBoundingClientRect() ?? r
    const box = {
      left: Math.max(r.left - off.x, clip.left),
      right: Math.min(r.right - off.x, clip.right),
      top: r.top - off.y,
      bottom: r.bottom - off.y,
    }
    // A meal's add button reaches past the strip's clip, so the row decides what is off the planner.
    const { left, right } = element.closest('section')?.getBoundingClientRect() ?? r
    return [{ date, mealType, box, row: { left, right }, first, gap, pitch }]
  })
}

// The raw spot under the pointer; whether the meal takes the card is the caller's to judge.
export const pointerSpot = (
  p: Point,
  manager: DragDropManager,
  slot: Slot,
  week: Slot[],
  at: Place | null,
) => spotAt(p, mealBoxes(manager), at, (m) => mealSlots(week, m, slot.id).length)

import type { Slot } from './queries'
import { MAX_SLOTS_PER_DAY, MEAL_TYPES, type MealType } from './week'

export type MoveBlock = 'same-meal' | 'in-meal' | 'day-full'

export const REASON: Record<MoveBlock, string> = {
  'same-meal': 'Already in this meal',
  'in-meal': 'Already in this meal',
  'day-full': 'Day full',
}

// Moves within a day keep its count, so only a card from another day is refused by a full one.
export const dayRefuses = (slot: Slot, date: string, full: boolean) => full && date !== slot.date

export function moveBlock(
  slot: Slot,
  date: string,
  mealType: MealType,
  week: Slot[],
): MoveBlock | null {
  if (date === slot.date && mealType === slot.meal_type) return 'same-meal'
  const onDate = week.filter((s) => s.date === date)
  // Ahead of in-meal: the day badges its reason once for every meal in it.
  if (dayRefuses(slot, date, onDate.length >= MAX_SLOTS_PER_DAY)) return 'day-full'
  if (onDate.some((s) => s.meal_type === mealType && s.recipe_id === slot.recipe_id))
    return 'in-meal'
  return null
}

// A drag dropped back into its own meal reorders it, so only the other blocks refuse a drag.
export const dragBlock = (slot: Slot, date: string, mealType: MealType, week: Slot[]) => {
  const block = moveBlock(slot, date, mealType, week)
  return block === 'same-meal' ? null : block
}

export type Meal = { date: string; mealType: MealType }

export const mealKey = ({ date, mealType }: Meal) => `${date}:${mealType}`

export const sameMeal = (a: Meal | null | undefined, b: Meal) =>
  a?.date === b.date && a.mealType === b.mealType

/** index counts within the target meal, excluding the moving slot. */
export type Place = Meal & { index: number }

export const mealSlots = (week: Slot[], { date, mealType }: Meal, except?: string) =>
  week.filter((s) => s.id !== except && s.date === date && s.meal_type === mealType)

export const atIndex = (week: Slot[], slot: Slot, place: Place) =>
  mealSlots(week, place).findIndex((s) => s.id === slot.id) === place.index

// A drop moves its card unless the meal refuses it or it's back at its own index.
export const dropMoves = (slot: Slot, place: Place, week: Slot[]) =>
  !dragBlock(slot, place.date, place.mealType, week) && !atIndex(week, slot, place)

// Days run down the page and meals across each day, so up/down keep the meal and change the day.
// `size` counts a meal's slots without the dragged one, so a place's index runs 0..size.
export function stepPlace(
  at: Place,
  direction: 'up' | 'down' | 'left' | 'right',
  jump: boolean,
  dates: string[],
  size: (m: Meal) => number,
): Place | null {
  const by = direction === 'up' || direction === 'left' ? -1 : 1
  const end = (m: Meal) => ({ ...m, index: size(m) })
  if (direction === 'up' || direction === 'down') {
    const date = dates[dates.indexOf(at.date) + by]
    return date ? end({ date, mealType: at.mealType }) : null
  }
  const index = at.index + by
  if (!jump && index >= 0 && index <= size(at)) return { ...at, index }
  const mealType = MEAL_TYPES[MEAL_TYPES.indexOf(at.mealType) + by]
  if (!mealType) return null
  const meal = { date: at.date, mealType }
  return jump || by < 0 ? end(meal) : { ...meal, index: 0 }
}

// The cached rows a move changes, as move_slot changes them: `to` is the slot in its new meal at
// position index + 1, and both meals it touches are numbered 1..n.
export function movedRows(week: Slot[], to: Slot): Slot[] {
  const from = week.find((s) => s.id === to.id)
  const meal = (m: Pick<Slot, 'date' | 'meal_type'>) =>
    mealSlots(week, { date: m.date, mealType: m.meal_type }, to.id)
  const target = meal(to)
  const index = Math.max(0, Math.min(to.position - 1, target.length))
  const left = from && (from.date !== to.date || from.meal_type !== to.meal_type) ? meal(from) : []
  return [target.toSpliced(index, 0, to), left]
    .flatMap((m) => m.map((s, i) => ({ ...s, position: i + 1 })))
    .filter((s) => {
      const was = week.find((w) => w.id === s.id)
      return was?.position !== s.position || was.date !== s.date || was.meal_type !== s.meal_type
    })
}

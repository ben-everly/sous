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

// Where a moved slot lands among a meal's slots: it keeps its position, and meals read in
// mealPlanQuery's (position, created_at, id) order.
export function landingIndex(slot: Slot, slots: Slot[]) {
  const at = slots.findIndex(
    (s) =>
      s.position > slot.position ||
      (s.position === slot.position &&
        (s.created_at > slot.created_at || (s.created_at === slot.created_at && s.id > slot.id))),
  )
  return at < 0 ? slots.length : at
}

export type Meal = { date: string; mealType: MealType }

// Days run down the page and meals across each day, so up/down keep the meal and change the day.
export function stepMeal(
  at: Meal,
  direction: 'up' | 'down' | 'left' | 'right',
  dates: string[],
): Meal | null {
  const by = direction === 'up' || direction === 'left' ? -1 : 1
  if (direction === 'left' || direction === 'right') {
    const mealType = MEAL_TYPES[MEAL_TYPES.indexOf(at.mealType) + by]
    return mealType ? { date: at.date, mealType } : null
  }
  const date = dates[dates.indexOf(at.date) + by]
  return date ? { date, mealType: at.mealType } : null
}

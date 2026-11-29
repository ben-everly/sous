import type { Slot } from './queries'
import { MAX_SLOTS_PER_DAY, type MealType } from './week'

export type MoveBlock = 'same-meal' | 'in-meal' | 'day-full'

export function moveBlock(
  slot: Slot,
  date: string,
  mealType: MealType,
  week: Slot[],
): MoveBlock | null {
  if (date === slot.date && mealType === slot.meal_type) return 'same-meal'
  const onDate = week.filter((s) => s.date === date)
  if (onDate.some((s) => s.meal_type === mealType && s.recipe_id === slot.recipe_id))
    return 'in-meal'
  if (date !== slot.date && onDate.length >= MAX_SLOTS_PER_DAY) return 'day-full'
  return null
}

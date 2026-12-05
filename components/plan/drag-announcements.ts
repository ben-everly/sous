import { useEffect, useRef, useState } from 'react'
import { Accessibility, defaultPreset } from '@dnd-kit/dom'
import { moveBlock, REASON } from '@/lib/plan/move'
import type { Slot } from '@/lib/plan/queries'
import { mealLabel, weekdayName, type MealType } from '@/lib/plan/week'

type Announcements = NonNullable<
  NonNullable<ConstructorParameters<typeof Accessibility>[1]>['announcements']
>

type Data = Record<string, unknown> | null | undefined

const mealOf = (data: Data) => {
  const { date, mealType } = (data ?? {}) as { date?: string; mealType?: MealType }
  return date && mealType ? { date, mealType } : null
}

const slotOf = (data: Data) => (data as { slot?: Slot } | null | undefined)?.slot

// `week` is read at event time: the dragged card's grid keeps changing under the provider.
export function dragAnnouncements(week: () => Slot[]): Announcements {
  return {
    dragstart: ({ operation: { source } }) => {
      const slot = slotOf(source?.data)
      return slot && `Picked up ${slot.recipes.name} from ${mealLabel(slot.date, slot.meal_type)}.`
    },
    dragover: ({ operation: { source, target } }) => {
      const slot = slotOf(source?.data)
      const meal = mealOf(target?.data)
      if (!slot) return
      const { date, collapsed } = (target?.data ?? {}) as { date?: string; collapsed?: boolean }
      if (collapsed && date)
        return `${slot.recipes.name} is over ${weekdayName(date)}. Hold to open it.`
      if (!meal) return `${slot.recipes.name} is not over a meal.`
      const block = moveBlock(slot, meal.date, meal.mealType, week())
      return `${slot.recipes.name} is over ${mealLabel(meal.date, meal.mealType)}.${block ? ` ${REASON[block]}.` : ''}`
    },
    dragend: ({ operation: { source, target }, canceled }) => {
      const slot = slotOf(source?.data)
      if (!slot) return
      const meal = mealOf(target?.data)
      if (canceled || !meal || moveBlock(slot, meal.date, meal.mealType, week()))
        return `${slot.recipes.name} stays in ${mealLabel(slot.date, slot.meal_type)}.`
      return `Dropped ${slot.recipes.name} on ${mealLabel(meal.date, meal.mealType)}.`
    },
  }
}

// Stable across renders: a new plugins array would rebuild the Accessibility plugin, and its live
// region, mid-drag.
export function useDragPlugins(week: Slot[]) {
  const latest = useRef(week)
  useEffect(() => {
    latest.current = week
  })
  // The getter only runs inside drag events, never during render.
  // eslint-disable-next-line react-hooks/refs
  const [plugins] = useState(() =>
    defaultPreset.plugins.map((p) =>
      p === Accessibility
        ? Accessibility.configure({ announcements: dragAnnouncements(() => latest.current) })
        : p,
    ),
  )
  return plugins
}

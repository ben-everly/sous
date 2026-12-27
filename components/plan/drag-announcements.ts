import 'client-only'

import { useState } from 'react'
import { Accessibility, defaultPreset } from '@dnd-kit/dom'
import { useLatest } from '@dnd-kit/react/hooks'
import { pointerSpot } from './drop-spot'
import { StepKeyboardSensor } from './step-keyboard-sensor'
import { dragBlock, dropMoves, mealSlots, REASON, type Place } from '@/lib/plan/move'
import type { Slot } from '@/lib/plan/queries'
import { mealLabel } from '@/lib/plan/week'

type Announcements = NonNullable<
  NonNullable<ConstructorParameters<typeof Accessibility>[1]>['announcements']
>

type Data = Record<string, unknown> | null | undefined

export const slotOf = (data: Data) => (data as { slot?: Slot } | null | undefined)?.slot

// A keyboard drag is where it was last stepped. Its target can be the dragged card itself, still
// grouped with the meal it started in, and doesn't change on every step.
export const keyboard = ({ activatorEvent }: { activatorEvent: Event | null }) =>
  activatorEvent instanceof KeyboardEvent

// `week` and `spot` (the pointer drag's last drop spot) are read at event time: the dragged card's
// grid keeps changing under the provider. Announcements run before the planner's own drag handlers,
// so `spot` is still the spot before this event.
export function dragAnnouncements(week: () => Slot[], spot: () => Place | null): Announcements {
  // What a pointer drag last announced: it moves many times over each spot.
  let said: string | undefined
  const where = (slot: Slot, place: Place) =>
    `position ${place.index + 1} of ${mealSlots(week(), place, slot.id).length + 1} in ${mealLabel(place.date, place.mealType)}`
  const at = (slot: Slot, place: Place | null) => {
    if (!place) return `${slot.recipes.name} is not over a meal.`
    const block = dragBlock(slot, place.date, place.mealType, week())
    return `${slot.recipes.name} is ${where(slot, place)}.${block ? ` ${REASON[block]}.` : ''}`
  }
  return {
    dragstart: ({ operation: { source } }) => {
      said = undefined
      const slot = slotOf(source?.data)
      return slot && `Picked up ${slot.recipes.name} from ${mealLabel(slot.date, slot.meal_type)}.`
    },
    dragmove: ({ operation, to }, manager) => {
      const slot = slotOf(operation.source?.data)
      if (!slot) return
      if (keyboard(operation)) return at(slot, StepKeyboardSensor.placeOf(manager))
      const place = pointerSpot(to ?? operation.position.current, manager, slot, week(), spot())
      if (place === undefined) return
      const text = at(slot, place)
      if (text === said) return
      return (said = text)
    },
    dragend: ({ operation, canceled, nativeEvent }, manager) => {
      const slot = slotOf(operation.source?.data)
      if (!slot) return
      // A pointer drop goes to the spot under it, as the planner drops it, or else its last spot.
      const dropped = () => {
        if (!(nativeEvent instanceof PointerEvent)) return spot()
        const p = { x: nativeEvent.clientX, y: nativeEvent.clientY }
        const place = pointerSpot(p, manager, slot, week(), spot())
        return place === undefined ? spot() : place
      }
      const place = canceled
        ? null
        : keyboard(operation)
          ? StepKeyboardSensor.placeOf(manager)
          : dropped()
      if (!place || !dropMoves(slot, place, week()))
        return `${slot.recipes.name} stays in ${mealLabel(slot.date, slot.meal_type)}.`
      return `Dropped ${slot.recipes.name} at ${where(slot, place)}.`
    },
  }
}

// Stable across renders: a new plugins array would rebuild the Accessibility plugin, and its live
// region, mid-drag.
export function useDragPlugins(week: Slot[], spot: () => Place | null) {
  const latest = useLatest({ week, spot })
  const [plugins] = useState(() =>
    defaultPreset.plugins.map((p) =>
      p === Accessibility
        ? Accessibility.configure({
            announcements: dragAnnouncements(
              () => latest.current!.week,
              () => latest.current!.spot(),
            ),
          })
        : p,
    ),
  )
  return plugins
}

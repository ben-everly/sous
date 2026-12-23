import { describe, expect, it, vi } from 'vitest'

const pointed = vi.hoisted(() => vi.fn())
vi.mock('./drop-spot', () => ({ pointerSpot: pointed }))

import { dragAnnouncements } from './drag-announcements'
import { StepKeyboardSensor } from './step-keyboard-sensor'
import type { Slot } from '@/lib/plan/queries'
import type { Place } from '@/lib/plan/move'
import { MAX_SLOTS_PER_DAY, type MealType } from '@/lib/plan/week'

const slot = (id: string, date: string, meal_type: MealType, recipe_id = id) =>
  ({ id, date, meal_type, recipe_id, recipes: { name: 'Soup' } }) as Slot

// 2026-01-05 is a Monday.
const mine = slot('a', '2026-01-05', 'lunch', 'r1')

type Ev = never
const ev = (canceled = false) =>
  ({
    canceled,
    operation: { source: { id: 'a', data: { slot: mine } }, position: { current: { x: 0 } } },
  }) as unknown as Ev

describe('dragAnnouncements', () => {
  const run = (week: Slot[] = [mine], spot: Place | null = null) => {
    const a = dragAnnouncements(
      () => week,
      () => spot,
    )
    const call = (f?: (e: never, m: never) => string | undefined) => (e: Ev) =>
      f?.(e, null as never)
    return {
      dragstart: call(a.dragstart),
      dragmove: call(a.dragmove),
      dragend: call(a.dragend),
    }
  }
  const dinner = (id: string, recipe_id = id) => slot(id, '2026-01-06', 'dinner', recipe_id)

  it('announces the pick-up by recipe and meal', () => {
    expect(run().dragstart(ev())).toBe('Picked up Soup from Monday lunch.')
  })

  it('announces the spot under the pointer as it changes', () => {
    pointed.mockReturnValue({ date: '2026-01-06', mealType: 'dinner', index: 1 })
    const a = run([mine, dinner('b'), dinner('c')])
    expect(a.dragmove(ev())).toBe('Soup is position 2 of 3 in Tuesday dinner.')
    expect(a.dragmove(ev())).toBeUndefined()
    pointed.mockReturnValue({ date: '2026-01-06', mealType: 'dinner', index: 0 })
    expect(a.dragmove(ev())).toBe('Soup is position 1 of 3 in Tuesday dinner.')
  })

  it('announces a reorder within the meal, which is not a refusal', () => {
    pointed.mockReturnValue({ date: '2026-01-05', mealType: 'lunch', index: 1 })
    expect(run([mine, slot('b', '2026-01-05', 'lunch')]).dragmove(ev())).toBe(
      'Soup is position 2 of 2 in Monday lunch.',
    )
  })

  it('says nothing between meals', () => {
    pointed.mockReturnValue(undefined)
    expect(run().dragmove(ev())).toBeUndefined()
  })

  it('says it left the meals above or below them all', () => {
    pointed.mockReturnValue(null)
    expect(run().dragmove(ev())).toBe('Soup is not over a meal.')
  })

  it('gives the reason when the spot is refused', () => {
    pointed.mockReturnValue({ date: '2026-01-06', mealType: 'dinner', index: 1 })
    expect(run([mine, dinner('b', 'r1')]).dragmove(ev())).toBe(
      'Soup is position 2 of 2 in Tuesday dinner. Already in this meal.',
    )
    const full = Array.from({ length: MAX_SLOTS_PER_DAY }, (_, i) =>
      slot(`f${i}`, '2026-01-07', 'breakfast'),
    )
    pointed.mockReturnValue({ date: '2026-01-07', mealType: 'dinner', index: 0 })
    expect(run([mine, ...full]).dragmove(ev())).toBe(
      'Soup is position 1 of 1 in Wednesday dinner. Day full.',
    )
  })

  it('judges the pointer by its new position, holding the last spot', () => {
    const at = { date: '2026-01-06', mealType: 'dinner' as const, index: 0 }
    const e = ev()
    ;(e as unknown as { to: object }).to = { x: 5, y: 6 }
    run([mine], at).dragmove(e)
    expect(pointed).toHaveBeenCalledWith({ x: 5, y: 6 }, null, mine, [mine], at)
  })

  it('announces the drop at its spot', () => {
    const at = { date: '2026-01-06', mealType: 'dinner' as const, index: 1 }
    expect(run([mine, dinner('b'), dinner('c')], at).dragend(ev())).toBe(
      'Dropped Soup at position 2 of 3 in Tuesday dinner.',
    )
    const same = { date: '2026-01-05', mealType: 'lunch' as const, index: 1 }
    const week = [mine, slot('b', '2026-01-05', 'lunch')]
    expect(run(week, same).dragend(ev())).toBe('Dropped Soup at position 2 of 2 in Monday lunch.')
  })

  it('announces a pointer drop at the spot under the release', () => {
    pointed.mockReturnValue({ date: '2026-01-06', mealType: 'dinner', index: 0 })
    const e = ev()
    ;(e as unknown as { nativeEvent: Event }).nativeEvent = new PointerEvent('pointerup')
    expect(run([mine, dinner('b')]).dragend(e)).toBe(
      'Dropped Soup at position 1 of 2 in Tuesday dinner.',
    )
  })

  it.each([
    ['cancelled', ev(true), { date: '2026-01-06', mealType: 'dinner' as const, index: 0 }],
    ['refused or never over a spot', ev(), null],
  ])('says the recipe stays when %s', (_, e, spot) => {
    expect(run([mine], spot).dragend(e)).toBe('Soup stays in Monday lunch.')
  })

  it('says the recipe stays when dropped back on its own spot', () => {
    const at = { date: '2026-01-05', mealType: 'lunch' as const, index: 0 }
    expect(run([mine], at).dragend(ev())).toBe('Soup stays in Monday lunch.')
  })

  describe('by keyboard', () => {
    // The target is the dragged card itself, still grouped with its old meal.
    const key = (canceled = false) =>
      ({
        canceled,
        operation: {
          activatorEvent: new KeyboardEvent('keydown'),
          source: { id: 'a', data: { slot: mine } },
          target: { id: 'a', group: '2026-01-05:lunch', data: { slot: mine } },
        },
      }) as unknown as Ev
    const stepTo = (date: string, mealType: MealType, index = 0) =>
      vi.spyOn(StepKeyboardSensor, 'placeOf').mockReturnValue({ date, mealType, index })

    it('announces each step by where it was stepped, not by its target', () => {
      stepTo('2026-01-06', 'dinner', 1)
      const week = [mine, dinner('b')]
      expect(run(week).dragmove(key())).toBe('Soup is position 2 of 2 in Tuesday dinner.')
    })

    it('announces a step within the meal as a reorder', () => {
      stepTo('2026-01-05', 'lunch', 1)
      expect(run([mine, slot('b', '2026-01-05', 'lunch')]).dragmove(key())).toBe(
        'Soup is position 2 of 2 in Monday lunch.',
      )
    })

    it('announces the drop where it was stepped', () => {
      stepTo('2026-01-06', 'dinner')
      expect(run().dragend(key())).toBe('Dropped Soup at position 1 of 1 in Tuesday dinner.')
      expect(run().dragend(key(true))).toBe('Soup stays in Monday lunch.')
    })

    it('says it stays when the step is refused', () => {
      stepTo('2026-01-06', 'dinner')
      expect(run([mine, dinner('b', 'r1')]).dragend(key())).toBe('Soup stays in Monday lunch.')
    })
  })
})

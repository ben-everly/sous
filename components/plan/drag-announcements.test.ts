import { describe, expect, it } from 'vitest'
import { dragAnnouncements } from './drag-announcements'
import type { Slot } from '@/lib/plan/queries'
import { MAX_SLOTS_PER_DAY, type MealType } from '@/lib/plan/week'

const slot = (id: string, date: string, meal_type: MealType, recipe_id = id) =>
  ({ id, date, meal_type, recipe_id, recipes: { name: 'Soup' } }) as Slot

// 2026-01-05 is a Monday.
const mine = slot('a', '2026-01-05', 'lunch', 'r1')

type Ev = never
const ev = (target: unknown, canceled = false) =>
  ({
    canceled,
    operation: { source: { data: { slot: mine } }, target: target && { data: target } },
  }) as unknown as Ev

const over = (date: string, mealType: MealType) => ({ date, mealType })

describe('dragAnnouncements', () => {
  const run = (week: Slot[] = [mine]) => {
    const a = dragAnnouncements(() => week)
    const call = (f?: (e: never, m: never) => string | undefined) => (e: Ev) =>
      f?.(e, null as never)
    return {
      dragstart: call(a.dragstart),
      dragover: call(a.dragover),
      dragend: call(a.dragend),
    }
  }

  it('announces the pick-up by recipe and meal', () => {
    expect(run().dragstart(ev(null))).toBe('Picked up Soup from Monday lunch.')
  })

  it('announces a droppable target', () => {
    expect(run().dragover(ev(over('2026-01-06', 'dinner')))).toBe('Soup is over Tuesday dinner.')
  })

  it('gives the reason when the target is blocked', () => {
    const a = run([mine, slot('b', '2026-01-06', 'dinner', 'r1')]).dragover
    expect(a(ev(over('2026-01-06', 'dinner')))).toBe(
      'Soup is over Tuesday dinner. Already in this meal.',
    )
    expect(a(ev(over('2026-01-05', 'lunch')))).toBe(
      'Soup is over Monday lunch. Already in this meal.',
    )
    const full = Array.from({ length: MAX_SLOTS_PER_DAY }, (_, i) =>
      slot(`f${i}`, '2026-01-07', 'breakfast'),
    )
    expect(run([mine, ...full]).dragover(ev(over('2026-01-07', 'dinner')))).toBe(
      'Soup is over Wednesday dinner. Day full.',
    )
  })

  it('announces the drop, leaving its outcome to the move toast', () => {
    expect(run().dragend(ev(over('2026-01-06', 'dinner')))).toBe('Dropped Soup on Tuesday dinner.')
  })

  it.each([
    ['cancelled', ev(over('2026-01-06', 'dinner'), true)],
    ['same meal', ev(over('2026-01-05', 'lunch'))],
    ['no target', ev(null)],
    ['non-meal target', ev({ date: '2026-01-06', collapsed: true })],
  ])('says the recipe stays when %s', (_, e) => {
    expect(run().dragend(e)).toBe('Soup stays in Monday lunch.')
  })

  it('blocked drop stays', () => {
    const week = [mine, slot('b', '2026-01-06', 'dinner', 'r1')]
    expect(run(week).dragend(ev(over('2026-01-06', 'dinner')))).toBe('Soup stays in Monday lunch.')
  })

  it('says it left the meals on dragover with no target', () => {
    expect(run().dragover(ev(null))).toBe('Soup is not over a meal.')
  })

  it('says holding over a folded day opens it', () => {
    expect(run().dragover(ev({ date: '2026-01-06', collapsed: true }))).toBe(
      'Soup is over Tuesday. Hold to open it.',
    )
  })
})

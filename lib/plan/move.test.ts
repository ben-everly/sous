import { describe, expect, it } from 'vitest'
import { moveBlock, movedRows, stepPlace, type Meal, type Place } from './move'
import type { Slot } from './queries'
import { MAX_SLOTS_PER_DAY, type MealType } from './week'

const slot = (id: string, date: string, meal_type: MealType, recipe_id = id) =>
  ({ id, date, meal_type, recipe_id }) as Slot

const mine = slot('a', '2026-01-05', 'lunch', 'r1')

describe('moveBlock', () => {
  it('blocks the slot own meal', () => {
    expect(moveBlock(mine, '2026-01-05', 'lunch', [mine])).toBe('same-meal')
  })

  it('blocks a meal already holding the recipe', () => {
    const week = [mine, slot('b', '2026-01-06', 'dinner', 'r1')]
    expect(moveBlock(mine, '2026-01-06', 'dinner', week)).toBe('in-meal')
  })

  it('blocks another full day', () => {
    const full = Array.from({ length: MAX_SLOTS_PER_DAY }, (_, i) =>
      slot(`f${i}`, '2026-01-06', 'breakfast'),
    )
    expect(moveBlock(mine, '2026-01-06', 'dinner', [mine, ...full])).toBe('day-full')
  })

  it('blames a full day before a meal already holding the recipe', () => {
    const full = Array.from({ length: MAX_SLOTS_PER_DAY - 1 }, (_, i) =>
      slot(`f${i}`, '2026-01-06', 'breakfast'),
    )
    const week = [mine, slot('b', '2026-01-06', 'dinner', 'r1'), ...full]
    expect(moveBlock(mine, '2026-01-06', 'dinner', week)).toBe('day-full')
  })

  it('allows a same-day move onto a full day', () => {
    const full = Array.from({ length: MAX_SLOTS_PER_DAY - 1 }, (_, i) =>
      slot(`f${i}`, '2026-01-05', 'breakfast'),
    )
    expect(moveBlock(mine, '2026-01-05', 'dinner', [mine, ...full])).toBeNull()
  })

  it('allows a free meal', () => {
    const week = [mine, slot('b', '2026-01-06', 'dinner', 'r2')]
    expect(moveBlock(mine, '2026-01-06', 'dinner', week)).toBeNull()
  })
})

describe('stepPlace', () => {
  const dates = ['2026-01-05', '2026-01-06', '2026-01-07']
  // Two cards in every meal besides the dragged one, so indexes run 0..2.
  const size = () => 2
  const at = (mealType: MealType, index: number, date = '2026-01-06'): Place => ({
    date,
    mealType,
    index,
  })

  it.each([
    ['left', at('lunch', 1), at('lunch', 0)],
    ['right', at('lunch', 1), at('lunch', 2)],
  ] as const)('steps %s one card slot within the meal', (dir, from, to) => {
    expect(stepPlace(from, dir, false, dates, size)).toEqual(to)
  })

  it('steps right past the last slot to the start of the next meal', () => {
    expect(stepPlace(at('lunch', 2), 'right', false, dates, size)).toEqual(at('dinner', 0))
  })

  it("steps left past the first slot to the previous meal's last slot", () => {
    const sizes = (m: Meal) => (m.mealType === 'breakfast' ? 3 : 2)
    expect(stepPlace(at('lunch', 0), 'left', false, dates, sizes)).toEqual(at('breakfast', 3))
  })

  it.each([
    ['left', at('breakfast', 0)],
    ['right', at('dinner', 2)],
  ] as const)('stops past the %s end of the day', (dir, from) => {
    expect(stepPlace(from, dir, false, dates, size)).toBeNull()
  })

  it.each([
    ['left', at('lunch', 2), at('breakfast', 2)],
    ['right', at('lunch', 0), at('dinner', 2)],
  ] as const)('jumps %s to the end of the next meal', (dir, from, to) => {
    expect(stepPlace(from, dir, true, dates, size)).toEqual(to)
  })

  it.each([
    ['left', at('breakfast', 2)],
    ['right', at('dinner', 0)],
  ] as const)('stops a %s jump at the end of the day', (dir, from) => {
    expect(stepPlace(from, dir, true, dates, size)).toBeNull()
  })

  it.each([
    ['up', at('lunch', 0, '2026-01-05')],
    ['down', at('lunch', 0, '2026-01-07')],
  ] as const)('steps %s to the end of the same meal on the next day', (dir, to) => {
    const sizes = (m: Meal) => (m.date === '2026-01-06' ? 2 : 0)
    expect(stepPlace(at('lunch', 1), dir, false, dates, sizes)).toEqual(to)
  })

  it.each([
    ['up', at('lunch', 1, '2026-01-05')],
    ['down', at('lunch', 1, '2026-01-07')],
  ] as const)('stops %s at the edge of the week', (dir, from) => {
    expect(stepPlace(from, dir, false, dates, size)).toBeNull()
  })
})

describe('movedRows', () => {
  const at = (id: string, meal_type: MealType, position: number) =>
    ({ ...slot(id, '2026-01-05', meal_type), position }) as Slot
  const week = [at('a', 'lunch', 1), at('b', 'lunch', 2), at('c', 'lunch', 3), at('d', 'dinner', 1)]
  const moved = (id: string, meal_type: MealType, position: number) =>
    movedRows(week, { ...week.find((s) => s.id === id)!, meal_type, position }).map(
      (s) => `${s.id}${s.meal_type[0]}${s.position}`,
    )

  it('reorders within a meal, numbering it 1..n', () => {
    expect(moved('c', 'lunch', 1)).toEqual(['cl1', 'al2', 'bl3'])
  })

  it('moves to another meal and closes the gap it leaves', () => {
    expect(moved('a', 'dinner', 2)).toEqual(['ad2', 'bl1', 'cl2'])
  })

  it('clamps an index past the end', () => {
    expect(moved('a', 'dinner', 9)).toEqual(['ad2', 'bl1', 'cl2'])
  })

  it('numbers a meal with gaps 1..n', () => {
    const gapped = [at('a', 'lunch', 1), at('b', 'lunch', 5)]
    expect(movedRows(gapped, { ...gapped[0], meal_type: 'dinner', position: 1 })).toEqual([
      { ...gapped[0], meal_type: 'dinner', position: 1 },
      { ...gapped[1], position: 1 },
    ])
  })

  it('places a slot from outside the week', () => {
    const outside = { ...at('x', 'lunch', 2), date: '2026-01-01' }
    expect(movedRows(week, { ...outside, date: '2026-01-05' }).map((s) => s.id)).toEqual([
      'x',
      'b',
      'c',
    ])
  })
})

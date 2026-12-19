import { describe, expect, it } from 'vitest'
import { landingIndex, moveBlock, stepMeal } from './move'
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

describe('landingIndex', () => {
  const at = (id: string, position: number, created_at = '2026-01-01') => ({
    ...slot(id, '2026-01-06', 'dinner'),
    position,
    created_at,
  })
  const meal = [at('b', 1, '2026-01-09'), at('d', 2, '2026-01-02')]

  it.each([
    ['before higher positions', at('a', 0.5), 0],
    ['between', at('c', 1.5), 1],
    ['after lower positions', at('e', 3), 2],
    ['by created_at on a position tie', at('c', 2, '2026-01-01'), 1],
    ['by id on a position and created_at tie', at('c', 2, '2026-01-02'), 1],
  ])('places it %s', (_, moved, index) => {
    expect(landingIndex(moved, meal)).toBe(index)
  })
})

describe('stepMeal', () => {
  const dates = ['2026-01-05', '2026-01-06', '2026-01-07']
  const at = { date: '2026-01-06', mealType: 'lunch' as const }

  it.each([
    ['left', { date: '2026-01-06', mealType: 'breakfast' }],
    ['right', { date: '2026-01-06', mealType: 'dinner' }],
    ['up', { date: '2026-01-05', mealType: 'lunch' }],
    ['down', { date: '2026-01-07', mealType: 'lunch' }],
  ] as const)('steps %s to the neighbouring meal', (dir, next) => {
    expect(stepMeal(at, dir, dates)).toEqual(next)
  })

  it.each([
    ['left', { date: '2026-01-06', mealType: 'breakfast' }],
    ['right', { date: '2026-01-06', mealType: 'dinner' }],
    ['up', { date: '2026-01-05', mealType: 'lunch' }],
    ['down', { date: '2026-01-07', mealType: 'lunch' }],
  ] as const)('stops at the %s edge', (dir, edge) => {
    expect(stepMeal(edge, dir, dates)).toBeNull()
  })
})

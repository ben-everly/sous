import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Slot } from '@/lib/plan/queries'
import { MAX_SLOTS_PER_DAY } from '@/lib/plan/week'
import { MovePanel } from './move-panel'

afterEach(cleanup)

const mk = (id: string, date: string, meal_type: Slot['meal_type'], recipe = id): Slot => ({
  id,
  kitchen_id: 'k',
  date,
  meal_type,
  recipe_id: recipe,
  position: 1,
  created_at: '2026-10-01T00:00:00Z',
  recipes: { id: recipe, slug: recipe, name: `Pie ${recipe}` },
})

const dates = ['2026-10-12', '2026-10-13', '2026-10-14']
const slot = mk('s1', '2026-10-13', 'dinner')

const setup = (week: Slot[] = [slot], s: Slot | null = slot) => {
  const onPick = vi.fn()
  const onClose = vi.fn()
  render(<MovePanel slot={s} dates={dates} week={week} onPick={onPick} onClose={onClose} />)
  return { onPick, onClose }
}

const btn = (name: string) => screen.getByRole('button', { name })

describe('MovePanel', () => {
  it('renders nothing when slot is null', () => {
    setup([], null)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('names the recipe and lists a row per date, past included', () => {
    setup()
    expect(screen.getByRole('dialog', { name: /Pie s1/ })).toBeTruthy()
    expect(screen.getAllByRole('listitem')).toHaveLength(dates.length)
    expect(screen.getAllByRole('button')).toHaveLength(dates.length * 3)
  })

  it('picks an open meal', () => {
    const { onPick, onClose } = setup()
    fireEvent.click(btn('Monday lunch'))
    expect(onPick).toHaveBeenCalledWith(slot, { date: '2026-10-12', mealType: 'lunch' })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('closes on the current meal without picking', () => {
    const { onPick, onClose } = setup()
    const b = btn('Tuesday dinner')
    expect(b.getAttribute('aria-current')).toBe('true')
    expect(b).toHaveProperty('disabled', false)
    expect(b.textContent).toContain('Current')
    fireEvent.click(b)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onPick).not.toHaveBeenCalled()
  })

  it('closes on Escape', () => {
    const { onClose } = setup()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })

  it('disables a full other day and says so once', () => {
    const full = Array.from({ length: MAX_SLOTS_PER_DAY }, (_, i) =>
      mk(`f${i}`, '2026-10-14', 'lunch'),
    )
    const { onPick } = setup([slot, ...full])
    const b = btn('Wednesday breakfast')
    expect(b).toHaveProperty('disabled', true)
    expect(document.getElementById(b.getAttribute('aria-describedby')!)?.textContent).toBe(
      'Day full',
    )
    expect(screen.getAllByText('Day full')).toHaveLength(1)
    fireEvent.click(b)
    expect(onPick).not.toHaveBeenCalled()
  })

  it("does not refuse the recipe's own full day", () => {
    const full = Array.from({ length: MAX_SLOTS_PER_DAY - 1 }, (_, i) =>
      mk(`f${i}`, '2026-10-13', 'lunch'),
    )
    const { onPick } = setup([slot, ...full])
    expect(screen.queryByText('Day full')).toBeNull()
    fireEvent.click(btn('Tuesday breakfast'))
    expect(onPick).toHaveBeenCalled()
  })

  it('disables a meal that already has the recipe', () => {
    const { onPick } = setup([slot, mk('s2', '2026-10-12', 'lunch', slot.recipe_id)])
    const b = btn('Monday lunch')
    expect(b).toHaveProperty('disabled', true)
    expect(b.textContent).toContain('Already in this meal')
    expect(document.getElementById(b.getAttribute('aria-describedby')!)?.textContent).toBe(
      'Already in this meal',
    )
    fireEvent.click(b)
    expect(onPick).not.toHaveBeenCalled()
  })
})

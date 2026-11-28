import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WeekPicker } from './week-picker'

afterEach(cleanup)

const setup = (start: string, today = '2026-10-16') => {
  const go = vi.fn()
  render(
    <WeekPicker start={start} today={today} go={go}>
      <h1>Pick</h1>
    </WeekPicker>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Choose week' }))
  return go
}

const cells = () => document.querySelectorAll<HTMLElement>('td[data-day]')

describe('WeekPicker', () => {
  it('opens on the start month', () => {
    setup('2026-10-11')
    expect(screen.getByRole('grid', { name: 'October 2026' })).toBeTruthy()
  })

  it('follows a start change while open', () => {
    const go = vi.fn()
    const picker = (start: string) => (
      <WeekPicker start={start} today="2026-10-16" go={go}>
        <h1>Pick</h1>
      </WeekPicker>
    )
    const { rerender } = render(picker('2026-10-11'))
    fireEvent.click(screen.getByRole('button', { name: 'Choose week' }))
    rerender(picker('2026-09-13'))
    expect(screen.getByRole('grid', { name: 'September 2026' })).toBeTruthy()
  })

  it('keeps nav focus across a parent re-render', () => {
    const picker = () => (
      <WeekPicker start="2026-10-11" today="2026-10-16" go={vi.fn()}>
        <h1>Pick</h1>
      </WeekPicker>
    )
    const { rerender } = render(picker())
    fireEvent.click(screen.getByRole('button', { name: 'Choose week' }))
    const next = screen.getByRole('button', { name: /next month/i })
    next.focus()
    rerender(picker())
    expect(document.activeElement).toBe(next)
  })

  it('keeps the trigger out of the heading', () => {
    setup('2026-10-11')
    const heading = screen.getByRole('heading', { name: 'Pick' })
    expect(within(heading).queryByRole('button')).toBeNull()
  })

  it('focuses a day of the viewed week on open', () => {
    setup('2026-10-11')
    expect(document.activeElement?.closest('td')?.getAttribute('aria-selected')).toBe('true')
  })

  it('marks exactly the seven days of the viewed week selected', () => {
    setup('2026-10-11')
    const selected = [...cells()].filter((c) => c.getAttribute('aria-selected') === 'true')
    expect(selected.map((c) => c.dataset.day)).toEqual([
      '2026-10-11',
      '2026-10-12',
      '2026-10-13',
      '2026-10-14',
      '2026-10-15',
      '2026-10-16',
      '2026-10-17',
    ])
  })

  it('goes to the clicked day’s week and closes', () => {
    const go = setup('2026-10-11')
    fireEvent.click(screen.getAllByRole('button', { name: /^Next week, Oct 18\s–\s24/ })[4])
    expect(go).toHaveBeenCalledWith('2026-10-18')
    expect(screen.queryByRole('grid')).toBeNull()
  })

  it('keeps a misaligned start’s weekday alignment', () => {
    const go = setup('2026-10-21')
    expect(screen.getAllByRole('columnheader', { hidden: true })[0].textContent).toMatch(/^Wed/)
    fireEvent.click(screen.getAllByRole('button', { name: /^Oct 14\s–\s20/ })[6])
    expect(go).toHaveBeenCalledWith('2026-10-14')
  })

  it('closes without go for a day in the viewed week', () => {
    const go = setup('2026-10-11')
    fireEvent.click(
      screen.getAllByRole('button', { name: /^This week, Oct 11\s–\s17, selected/ })[2],
    )
    expect(go).not.toHaveBeenCalled()
    expect(screen.queryByRole('grid')).toBeNull()
  })

  it('labels each day with its week', () => {
    setup('2026-10-11')
    expect(document.activeElement?.getAttribute('aria-label')?.replace(/\s/g, ' ')).toBe(
      'This week, Oct 11 – 17, selected',
    )
  })

  it.each(['ArrowLeft', 'ArrowRight', 'Home', 'End'])('keeps focus in place on %s', (key) => {
    setup('2026-10-11')
    const focused = document.activeElement
    fireEvent.keyDown(focused!, { key })
    expect(document.activeElement).toBe(focused)
  })

  it('moves focus a week on ArrowDown', () => {
    setup('2026-10-11')
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^Next week, Oct 18/)
  })

  it('disables the previous month at the lower bound', () => {
    setup('0001-01-01')
    expect(
      screen.getByRole('button', { name: /previous month/i }).getAttribute('aria-disabled'),
    ).toBe('true')
  })
})

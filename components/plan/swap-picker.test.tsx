import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeWrapper } from '@/test/query-wrapper'
import { mockSupabase, resetMockSupabase } from '@/test/supabase-mock'
import { SwapPicker } from './swap-picker'

vi.mock('@/lib/supabase/client')

const hits = [
  { id: 'r2', slug: 'z-soup', name: 'Zesty Soup' },
  { id: 'r1', slug: 'a-pie', name: 'Apple Pie' },
]

const setup = () => {
  const onPick = vi.fn()
  const onCloseAutoFocus = vi.fn()
  const Harness = () => {
    const [open, setOpen] = useState(true)
    return (
      <SwapPicker
        open={open}
        onOpenChange={setOpen}
        planned={[]}
        onPick={onPick}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <li>card</li>
      </SwapPicker>
    )
  }
  render(<Harness />, { wrapper: makeWrapper().wrapper })
  return { onPick, onCloseAutoFocus }
}
const input = () => screen.getByPlaceholderText('Search recipes...')
const search = async () => {
  fireEvent.change(input(), { target: { value: 'pie' } })
  await act(() => vi.advanceTimersByTimeAsync(300))
}

beforeEach(() => {
  vi.useFakeTimers()
  resetMockSupabase()
  mockSupabase.results.rpc = { data: hits, error: null }
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('SwapPicker', () => {
  it('shows the search with focus in its input', () => {
    setup()
    expect(input()).toHaveFocus()
  })

  it('picking calls onPick with the hit, then closes', async () => {
    const { onPick } = setup()
    await search()
    fireEvent.click(screen.getByText('Apple Pie'))
    expect(onPick).toHaveBeenCalledWith(hits[1])
    expect(screen.queryByPlaceholderText('Search recipes...')).not.toBeInTheDocument()
  })

  it('Escape closes without picking and calls onCloseAutoFocus', async () => {
    const { onPick, onCloseAutoFocus } = setup()
    fireEvent.keyDown(input(), { key: 'Escape' })
    expect(screen.queryByPlaceholderText('Search recipes...')).not.toBeInTheDocument()
    expect(onPick).not.toHaveBeenCalled()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(onCloseAutoFocus).toHaveBeenCalled()
  })
})

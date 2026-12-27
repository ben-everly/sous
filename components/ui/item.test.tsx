import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ItemGroup } from './item'

afterEach(cleanup)

describe('ItemGroup', () => {
  it('draws no box by default', () => {
    render(<ItemGroup />)
    const list = screen.getByRole('list')
    expect(list).not.toHaveClass('bg-card')
    expect(list).not.toHaveClass('border')
    expect(list).toHaveAttribute('data-variant', 'default')
  })

  it('draws one white bordered box for outline', () => {
    render(<ItemGroup variant="outline" className="extra" />)
    const list = screen.getByRole('list')
    expect(list).toHaveClass('bg-card', 'border', 'extra')
    expect(list).toHaveAttribute('data-variant', 'outline')
  })
})

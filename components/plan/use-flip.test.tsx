import { render } from '@testing-library/react'
import { useEffect, useRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { useFlip } from './use-flip'

const at = new Map<string, number>()
let animate: MockInstance<Element['animate']>
let reduced = false
const handle: { measure?: () => void } = {}

beforeEach(() => {
  at.clear()
  reduced = false
  animate = vi.spyOn(Element.prototype, 'animate')
  vi.spyOn(window, 'matchMedia').mockImplementation(() => ({ matches: reduced }) as MediaQueryList)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return { left: at.get((this as HTMLElement).dataset.flip!) ?? 0, top: 0 } as DOMRect
  })
})
afterEach(() => vi.restoreAllMocks())

const slides = () =>
  animate.mock.calls.map(([frames]) => (frames as PropertyIndexedKeyframes).transform)

function List({ ids, inner = false }: { ids: string[]; inner?: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  const measure = useFlip(root)
  useEffect(() => void (handle.measure = measure))
  return (
    <div ref={root}>
      {ids.map((id) => (
        <div key={id} data-flip={id}>
          {inner && <div data-flip={`${id}.in`} />}
        </div>
      ))}
    </div>
  )
}

const layout = (ids: string[]) => ids.forEach((id, i) => at.set(id, i * 100))

describe('useFlip', () => {
  it('slides each moved element from where it was measured', () => {
    const { rerender } = render(<List ids={['a', 'b']} />)
    layout(['a', 'b'])
    handle.measure!()
    layout(['b', 'a'])
    rerender(<List ids={['b', 'a']} />)
    expect(slides()).toEqual([
      ['matrix(1, 0, 0, 1, 100, 0)', 'matrix(1, 0, 0, 1, 0, 0)'],
      ['matrix(1, 0, 0, 1, -100, 0)', 'matrix(1, 0, 0, 1, 0, 0)'],
    ])
  })

  it('slides an element inside a sliding one only by its move within it', () => {
    const { rerender } = render(<List ids={['a']} inner />)
    at.set('a', 0).set('a.in', 10)
    handle.measure!()
    at.set('a', 100).set('a.in', 140)
    rerender(<List ids={['a']} inner />)
    expect(slides()).toEqual([
      ['matrix(1, 0, 0, 1, -100, 0)', 'matrix(1, 0, 0, 1, 0, 0)'],
      ['matrix(1, 0, 0, 1, -30, 0)', 'matrix(1, 0, 0, 1, 0, 0)'],
    ])
  })

  it('leaves an element that moved to another parent alone', () => {
    const Nest = ({ into }: { into: string }) => {
      const root = useRef<HTMLDivElement>(null)
      const measure = useFlip(root)
      useEffect(() => void (handle.measure = measure))
      return (
        <div ref={root}>
          {['p', 'q'].map((p) => (
            <div key={p} data-flip={p}>
              {p === into && <div data-flip="c" />}
            </div>
          ))}
        </div>
      )
    }
    const { rerender } = render(<Nest into="p" />)
    at.set('c', 0)
    handle.measure!()
    at.set('c', 300)
    rerender(<Nest into="q" />)
    expect(animate).not.toHaveBeenCalled()
  })

  it('leaves a render without a measure alone', () => {
    const { rerender } = render(<List ids={['a', 'b']} />)
    layout(['b', 'a'])
    rerender(<List ids={['b', 'a']} />)
    expect(animate).not.toHaveBeenCalled()
  })

  it('leaves an element that did not move alone', () => {
    const { rerender } = render(<List ids={['a', 'b']} />)
    layout(['a', 'b'])
    handle.measure!()
    rerender(<List ids={['a', 'b', 'c']} />)
    expect(animate).not.toHaveBeenCalled()
  })

  it('does not slide under reduced motion', () => {
    reduced = true
    const { rerender } = render(<List ids={['a', 'b']} />)
    layout(['a', 'b'])
    handle.measure!()
    layout(['b', 'a'])
    rerender(<List ids={['b', 'a']} />)
    expect(animate).not.toHaveBeenCalled()
  })
})

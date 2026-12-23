import { KeyboardSensor } from '@dnd-kit/dom'
import type { DragDropManager, Draggable } from '@dnd-kit/dom'
import { isSortable } from '@dnd-kit/dom/sortable'
import { mealKey, stepPlace, type Meal, type Place } from '@/lib/plan/move'
import type { Slot } from '@/lib/plan/queries'
import { track } from './drop-spot'

type Options = ConstructorParameters<typeof KeyboardSensor>[1]

const DIRECTIONS = ['up', 'down', 'left', 'right'] as const
const key = (k: string) => ([' ', 'Spacebar'].includes(k) ? 'space' : k.toLowerCase())

// The centre of a meal's card slot, where its tray slides to.
function aim(cell: Element, index: number) {
  const { first, top, gap, pitch, height } = track(cell)
  if (first === undefined || top === undefined || !pitch) {
    const r = cell.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }
  return { x: first + index * pitch + (pitch - gap) / 2, y: top + height / 2 }
}

// Arrow keys step the card from slot to slot and meal to meal instead of nudging it by pixels, so a
// keyboard drag is never over a gap.
export class StepKeyboardSensor extends KeyboardSensor {
  // Where the card was last stepped to. Collision detection may briefly report another target, so
  // a keyboard drag's drop spot is read from here.
  private at: Place | null = null

  static placeOf(manager: DragDropManager) {
    return manager.sensors.find((s) => s instanceof StepKeyboardSensor)?.at ?? null
  }

  protected handleStart(event: KeyboardEvent, source: Draggable, options: Options) {
    const { slot } = source.data as { slot: Slot }
    const index = isSortable(source) ? source.index : 0
    this.at = { date: slot.date, mealType: slot.meal_type, index }
    super.handleStart(event, source, options)
  }

  protected handleKeyDown(event: KeyboardEvent, source: Draggable, options: Options) {
    const codes = { ...KeyboardSensor.defaults.keyboardCodes, ...options?.keyboardCodes }
    // By key, as dnd-kit matches: with NumLock off the numpad sends arrows under digit codes.
    const is = (names: string[]) => names.some((n) => key(n) === key(event.key))
    const direction = DIRECTIONS.find((d) => is(codes[d]))
    if (!direction) return super.handleKeyDown(event, source, options)
    event.preventDefault()
    this.step(direction, event)
  }

  // A meal's cards besides the dragged one, in order; the drop spot may have spliced it in anywhere.
  private cards(meal: Meal) {
    const { dragOperation, registry } = this.manager
    return [...registry.droppables]
      .filter((d) => isSortable(d))
      .filter((d) => d.group === mealKey(meal) && d.id !== dragOperation.source?.id)
      .sort((a, b) => a.index - b.index)
  }

  private step(direction: (typeof DIRECTIONS)[number], event: KeyboardEvent) {
    const { dragOperation, registry } = this.manager
    if (!this.at || dragOperation.status.idle) return
    const dates = [...registry.droppables]
      .map((d) => (d.data as Partial<Meal>).date)
      .filter((d) => d !== undefined)
    const size = (m: Meal) => this.cards(m).length
    const next = stepPlace(this.at, direction, event.shiftKey, [...new Set(dates)].sort(), size)
    if (!next) return
    const cell = registry.droppables.get(mealKey(next))?.element
    if (!cell) return
    this.at = next
    // The first move draws the drop spot, which the planner does at once; the second aims at it
    // once it is scrolled into view.
    this.manager.actions.move({ event, to: aim(cell, next.index) })
    const list = cell.querySelector('ul')
    ;(list?.children[next.index] ?? cell).scrollIntoView({ block: 'nearest', inline: 'nearest' })
    this.manager.actions.move({ event, to: aim(cell, next.index), propagate: false })
  }
}

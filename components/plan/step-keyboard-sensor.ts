import { KeyboardSensor } from '@dnd-kit/dom'
import type { DragDropManager, Draggable } from '@dnd-kit/dom'
import { isSortable } from '@dnd-kit/dom/sortable'
import { mealKey, stepMeal, type Meal, type Place } from '@/lib/plan/move'
import type { Slot } from '@/lib/plan/queries'

type Options = ConstructorParameters<typeof KeyboardSensor>[1]

const DIRECTIONS = ['up', 'down', 'left', 'right'] as const
const key = (k: string) => ([' ', 'Spacebar'].includes(k) ? 'space' : k.toLowerCase())

// Arrow keys jump from meal to meal instead of nudging the card by pixels, so a keyboard drag is
// never over a gap.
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

  // A meal's cards besides the dragged one.
  private cards(meal: Meal) {
    const { dragOperation, registry } = this.manager
    return [...registry.droppables]
      .filter((d) => isSortable(d))
      .filter((d) => d.group === mealKey(meal) && d.id !== dragOperation.source?.id)
  }

  private step(direction: (typeof DIRECTIONS)[number], event: KeyboardEvent) {
    const { dragOperation, registry } = this.manager
    if (!this.at || dragOperation.status.idle) return
    const dates = [...registry.droppables]
      .map((d) => (d.data as Partial<Meal>).date)
      .filter((d) => d !== undefined)
    const meal = stepMeal(this.at, direction, [...new Set(dates)].sort())
    if (!meal) return
    const cell = registry.droppables.get(mealKey(meal))?.element
    if (!cell) return
    // A step lands at the end of the meal.
    this.at = { ...meal, index: this.cards(meal).length }
    cell.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const { left, top, width, height } = cell.getBoundingClientRect()
    // Near the cell's start: a full meal runs past the strip's visible edge.
    this.manager.actions.move({
      event,
      to: { x: left + Math.min(width / 2, 40), y: top + height / 2 },
    })
  }
}

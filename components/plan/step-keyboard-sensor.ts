import { KeyboardSensor } from '@dnd-kit/dom'
import type { Draggable } from '@dnd-kit/dom'
import { reportClientError } from '@/lib/data/report-client-error'
import { stepMeal, type Meal } from '@/lib/plan/move'
import type { Slot } from '@/lib/plan/queries'

type Options = ConstructorParameters<typeof KeyboardSensor>[1]
type Target = Partial<Meal> & { open?: () => void }

const DIRECTIONS = ['up', 'down', 'left', 'right'] as const
const key = (k: string) => ([' ', 'Spacebar'].includes(k) ? 'space' : k.toLowerCase())
const frame = () => new Promise((r) => requestAnimationFrame(r))

// Arrow keys jump from meal to meal instead of nudging the card by pixels, so a keyboard drag is
// never over a gap, and a folded day opens as soon as the card steps into it.
export class StepKeyboardSensor extends KeyboardSensor {
  // Where the card was last stepped to; collision detection may briefly report another target.
  private at: Meal | null = null
  // Opening a folded day takes frames, so each key waits for the step before it.
  private queue = Promise.resolve()

  protected handleStart(event: KeyboardEvent, source: Draggable, options: Options) {
    const { slot } = source.data as { slot: Slot }
    this.at = { date: slot.date, mealType: slot.meal_type }
    this.queue = Promise.resolve()
    super.handleStart(event, source, options)
  }

  protected handleKeyDown(event: KeyboardEvent, source: Draggable, options: Options) {
    const codes = { ...KeyboardSensor.defaults.keyboardCodes, ...options?.keyboardCodes }
    // By key, as dnd-kit matches: with NumLock off the numpad sends arrows under digit codes.
    const is = (names: string[]) => names.some((n) => key(n) === key(event.key))
    const direction = DIRECTIONS.find((d) => is(codes[d]))
    const known = direction || is([...codes.end, ...codes.cancel])
    // Now, not when its turn comes: Space would scroll, Enter follow the link, Tab move focus.
    if (known) event.preventDefault()
    // Caught, so one failed key can't swallow the rest of the drag, Escape included.
    this.queue = this.queue
      .then(() =>
        direction ? this.step(direction, event) : super.handleKeyDown(event, source, options),
      )
      .catch(reportClientError)
  }

  private async step(direction: (typeof DIRECTIONS)[number], event: KeyboardEvent) {
    const { dragOperation, registry } = this.manager
    if (!this.at || dragOperation.status.idle) return
    const dates = [...registry.droppables]
      .map((d) => (d.data as Target).date)
      .filter((d) => d !== undefined)
    const next = stepMeal(this.at, direction, [...new Set(dates)].sort())
    if (!next) return
    const { date, mealType } = next
    ;(registry.droppables.get(`${date}:collapsed`)?.data as Target | undefined)?.open?.()
    let cell = registry.droppables.get(`${date}:${mealType}`)?.element
    // An opening day registers its meals a render later.
    for (let i = 0; !cell && i < 10; i++) {
      await frame()
      cell = registry.droppables.get(`${date}:${mealType}`)?.element
    }
    if (!cell || dragOperation.status.idle) return
    this.at = next
    // Honours the strip's scroll padding, so the cell's start clears the sticky date.
    cell.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const { left, top, width, height } = cell.getBoundingClientRect()
    // Near the cell's start: a full meal runs past the strip's visible edge.
    this.manager.actions.move({
      event,
      to: { x: left + Math.min(width / 2, 40), y: top + height / 2 },
    })
  }
}

import 'client-only'

import { useId, type ComponentProps } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { Slot } from '@/lib/plan/queries'
import { moveBlock, REASON, type Meal } from '@/lib/plan/move'
import { dayLabel, mealLabel, MEAL_TYPES } from '@/lib/plan/week'
import { cn } from '@/lib/utils'

const REASON_TEXT = 'text-muted-foreground text-xs'

export function MovePanel({
  slot,
  dates,
  week,
  onPick,
  onClose,
  onCloseAutoFocus,
}: {
  slot: Slot | null
  dates: string[]
  week: Slot[]
  onPick: (slot: Slot, to: Meal) => void
  onClose: () => void
  onCloseAutoFocus?: ComponentProps<typeof DialogContent>['onCloseAutoFocus']
}) {
  const id = useId()
  return (
    <Dialog open={slot !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>Move {slot?.recipes.name}</DialogTitle>
          <DialogDescription className="sr-only">Pick a meal to move it to.</DialogDescription>
        </DialogHeader>
        {slot && (
          <ul className="flex flex-col gap-2">
            {dates.map((date) => {
              const blocks = MEAL_TYPES.map((m) => moveBlock(slot, date, m, week))
              const full = `${id}-${date}`
              const { weekday, day } = dayLabel(date)
              return (
                <li key={date} className="bg-foreground/2 flex items-center gap-2 rounded-xl p-1">
                  <div className="w-14 shrink-0 pl-2 text-sm font-medium">
                    {weekday} {day}
                    {blocks.includes('day-full') && (
                      <p id={full} className={REASON_TEXT}>
                        {REASON['day-full']}
                      </p>
                    )}
                  </div>
                  {MEAL_TYPES.map((mealType, i) => {
                    const block = blocks[i]
                    const note = `${full}-${mealType}`
                    const same = block === 'same-meal'
                    const disabled = block === 'day-full' || block === 'in-meal'
                    const reason = same ? 'Current' : block === 'in-meal' && REASON[block]
                    return (
                      <button
                        key={mealType}
                        type="button"
                        disabled={disabled}
                        aria-label={mealLabel(date, mealType)}
                        aria-current={same || undefined}
                        aria-describedby={block === 'day-full' ? full : block ? note : undefined}
                        onClick={() =>
                          block === null ? onPick(slot, { date, mealType }) : onClose()
                        }
                        className={cn(
                          'bg-card ring-foreground/10 flex min-h-12 flex-1 flex-col items-center justify-center rounded-lg px-1 text-xs capitalize shadow-xs ring-1 ring-inset outline-none',
                          'focus-visible:ring-ring/50 focus-visible:ring-[3px] enabled:hover:bg-accent disabled:opacity-50',
                          same && 'ring-foreground/40 font-semibold',
                        )}
                      >
                        {mealType}
                        {reason && (
                          <span id={note} className={cn(REASON_TEXT, 'normal-case')}>
                            {reason}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </li>
              )
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}

import 'client-only'

import { getDay, parseISO, type Day } from 'date-fns'
import { ChevronDown } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Week, type CustomComponents } from 'react-day-picker'
import { Calendar, CalendarDayButton } from '@/components/ui/calendar'
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import {
  dayNumber,
  fullDate,
  monthYear,
  weekButtonLabel,
  weekDates,
  weekOf,
  weekdayLong,
  weekdayShort,
} from '@/lib/plan/week'

const STUCK_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'Home', 'End'])

const WeekRow: CustomComponents['Week'] = ({ className, ...props }) => (
  <Week
    className={cn(
      'group/week relative after:pointer-events-none after:absolute after:inset-x-0 after:inset-y-[5px] after:z-10 after:rounded-lg after:opacity-0 after:ring-2 after:ring-ring has-[:focus-visible]:after:opacity-100 [&>td:first-child_button]:rounded-l-lg! [&>td:last-child_button]:rounded-r-lg!',
      className,
    )}
    {...props}
  />
)

// Focus moves a week at a time; sideways keys would move it unseen within the row.
const WeekDayButton: CustomComponents['DayButton'] = ({ className, onKeyDown, ...props }) => (
  <CalendarDayButton
    data-today={props.modifiers.today}
    className={cn(
      'relative min-w-12 rounded-none bg-clip-content px-0 py-[5px] focus-visible:border-transparent focus-visible:ring-0 group-data-[focused=true]/day:border-transparent group-data-[focused=true]/day:ring-0 not-data-[range-middle=true]:group-hover/week:bg-accent not-data-[range-middle=true]:group-hover/week:text-accent-foreground data-[range-middle=true]:bg-[color-mix(in_oklab,var(--primary)_12%,var(--accent))] data-[today=true]:font-semibold data-[today=true]:after:absolute data-[today=true]:after:bottom-2.5 data-[today=true]:after:size-1 data-[today=true]:after:rounded-full data-[today=true]:after:bg-primary dark:not-data-[range-middle=true]:group-hover/week:bg-accent/50',
      className,
    )}
    onKeyDown={(e) => (STUCK_KEYS.has(e.key) ? e.preventDefault() : onKeyDown?.(e))}
    {...props}
  />
)

export function WeekPicker({
  start,
  today,
  go,
  children,
}: {
  start: string
  today: string
  go: (start: string) => void
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  // Remount on a week change only while open: during the exit animation a remount's
  // autoFocus would pull focus into the closing popover and drop it on <body>.
  const [shown, setShown] = useState(start)
  if (open && shown !== start) setShown(start)
  const dates = weekDates(start).map((d) => parseISO(d))

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor className="hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50 has-[:focus-visible]:ring-ring/50 relative -my-1 -ml-2 flex items-center gap-2 rounded-md px-2 py-1 transition-all has-[:focus-visible]:ring-[3px]">
        {children}
        {/* The overlay stretches the click target over the heading without nesting the control inside it. */}
        <PopoverTrigger
          aria-label="Choose week"
          className="cursor-pointer outline-none after:absolute after:inset-0 after:rounded-md"
        >
          <ChevronDown className="size-4" />
        </PopoverTrigger>
      </PopoverAnchor>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          key={shown}
          autoFocus
          mode="multiple"
          selected={dates}
          onSelect={() => {}}
          weekStartsOn={getDay(parseISO(start)) as Day}
          defaultMonth={parseISO(start)}
          today={parseISO(today)}
          startMonth={parseISO('0001-01-01')}
          endMonth={parseISO('9999-12-01')}
          disabled={(d) => weekOf(d, start) === null}
          modifiers={{ range_middle: dates }}
          formatters={{
            formatCaption: (d) => monthYear(d),
            formatDay: (d) => dayNumber(d),
            formatWeekdayName: (d) => weekdayShort(d),
          }}
          labels={{
            labelGrid: (d) => monthYear(d),
            labelWeekday: (d) => weekdayLong(d),
            labelDayButton: (d, m) => {
              const week = weekOf(d, start)
              return week ? weekButtonLabel(week, today, m.selected) : fullDate(d)
            },
          }}
          classNames={{ today: '' }}
          components={{ Week: WeekRow, DayButton: WeekDayButton }}
          onDayClick={(day) => {
            const next = weekOf(day, start)
            setOpen(false)
            if (next && next !== start) go(next)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

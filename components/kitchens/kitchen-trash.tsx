import 'client-only'

import { Fragment, useState } from 'react'
import { formatDistanceToNowStrict } from 'date-fns'
import { ChevronRight } from 'lucide-react'
import { kitchenLabel } from '@/lib/kitchens/kitchen-label'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemSeparator,
  ItemTitle,
} from '@/components/ui/item'
import type { Kitchen } from '@/lib/kitchens/types'

export function KitchenTrash({
  deleted,
  onLoad,
  onRestore,
  onPurge,
}: {
  deleted: Kitchen[]
  onLoad: () => void
  onRestore: (kitchen: Kitchen) => void
  onPurge: (kitchen: Kitchen) => void
}) {
  const [open, setOpen] = useState(false)
  const [pendingPurge, setPendingPurge] = useState<Kitchen | null>(null)

  const toggle = () => {
    const next = !open
    setOpen(next)
    // Refetch on every open so a reopen reflects restores/purges from another tab and fresh timestamps.
    if (next) onLoad()
  }

  const hasItems = deleted.length > 0

  return (
    <section className="space-y-3">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls="kitchen-trash-panel"
        className={cn(
          'hover:text-foreground flex items-center gap-1 text-sm',
          hasItems ? 'text-foreground' : 'text-muted-foreground',
        )}
      >
        <ChevronRight aria-hidden className={`transition-transform ${open ? 'rotate-90' : ''}`} />
        {hasItems ? `Trash (${deleted.length})` : 'Trash'}
      </button>

      {open && (
        <div id="kitchen-trash-panel" className="space-y-3">
          {deleted.length === 0 && (
            <p role="status" className="text-muted-foreground text-sm">
              Trash is empty.
            </p>
          )}
          {deleted.length > 0 && (
            <ItemGroup variant="outline">
              {deleted.map((k, i) => {
                const label = kitchenLabel(k.name)
                return (
                  <Fragment key={k.id}>
                    {i > 0 && <ItemSeparator />}
                    <Item role="listitem" size="sm">
                      <ItemContent>
                        <ItemTitle>{label}</ItemTitle>
                        <ItemDescription>
                          deleted{' '}
                          {k.deleted_at
                            ? formatDistanceToNowStrict(k.deleted_at, { addSuffix: true })
                            : ''}
                        </ItemDescription>
                      </ItemContent>
                      <ItemActions>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Restore ${label}`}
                          onClick={() => onRestore(k)}
                        >
                          Restore
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Delete ${label} permanently`}
                          onClick={() => setPendingPurge(k)}
                        >
                          Delete permanently
                        </Button>
                      </ItemActions>
                    </Item>
                  </Fragment>
                )
              })}
            </ItemGroup>
          )}
        </div>
      )}

      <AlertDialog open={pendingPurge !== null} onOpenChange={(o) => !o && setPendingPurge(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Permanently delete kitchen?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes {pendingPurge && kitchenLabel(pendingPurge.name)}. This
              can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingPurge) onPurge(pendingPurge)
                setPendingPurge(null)
              }}
            >
              Delete permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}

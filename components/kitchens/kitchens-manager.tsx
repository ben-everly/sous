'use client'

import { Fragment, useState } from 'react'
import { Plus } from 'lucide-react'
import { useKitchens } from './use-kitchens'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription } from '@/components/ui/empty'
import { LoadError } from '@/components/load-error'
import { Item, ItemActions, ItemContent, ItemGroup, ItemSeparator } from '@/components/ui/item'
import { KitchenRow } from './kitchen-row'
import { KitchenNameForm } from './kitchen-name-form'
import { KitchenTrash } from './kitchen-trash'

export function KitchensManager() {
  const { kitchens, status, retry, create, rename, softDelete, deleted, refresh, restore, purge } =
    useKitchens()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftOpen, setDraftOpen] = useState(false)

  if (status === 'error') {
    return <LoadError message="Could not load your kitchens." onRetry={retry} />
  }

  if (status === 'loading') {
    return (
      <ItemGroup variant="outline" className="mt-6" aria-busy="true" aria-label="Loading kitchens">
        <Item role="listitem" size="sm" aria-hidden>
          <ItemContent>
            <div className="bg-muted h-4 w-40 animate-pulse rounded" />
          </ItemContent>
          <ItemActions>
            <div className="bg-muted size-8 animate-pulse rounded" />
            <div className="bg-muted size-8 animate-pulse rounded" />
          </ItemActions>
        </Item>
      </ItemGroup>
    )
  }

  return (
    <div className="mt-6 space-y-6">
      {kitchens.length === 0 && !draftOpen ? (
        <Empty className="border">
          <EmptyDescription>You have no kitchens yet.</EmptyDescription>
          <EmptyContent>
            <Button onClick={() => setDraftOpen(true)}>
              <Plus /> Add kitchen
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <>
          <ItemGroup variant="outline">
            {kitchens.map((k, i) => (
              <Fragment key={k.id}>
                {i > 0 && <ItemSeparator />}
                <KitchenRow
                  kitchen={k}
                  isEditing={editingId === k.id}
                  onEdit={() => setEditingId(k.id)}
                  onCancelEdit={() => setEditingId(null)}
                  onRename={async (name) => {
                    const ok = await rename(k.id, name)
                    if (ok) setEditingId(null)
                    return ok
                  }}
                  onRequestDelete={() => softDelete(k)}
                />
              </Fragment>
            ))}
            {draftOpen && (
              <>
                {kitchens.length > 0 && <ItemSeparator />}
                <Item role="listitem" size="sm">
                  <KitchenNameForm
                    initialValue=""
                    inputLabel="New kitchen name"
                    submitLabel="Add"
                    placeholder="Name your kitchen"
                    onSubmit={async (name) => {
                      const ok = await create(name)
                      if (ok) setDraftOpen(false)
                      return ok
                    }}
                    onCancel={() => setDraftOpen(false)}
                  />
                </Item>
              </>
            )}
          </ItemGroup>

          {!draftOpen && (
            <Button onClick={() => setDraftOpen(true)}>
              <Plus /> Add kitchen
            </Button>
          )}
        </>
      )}

      <KitchenTrash deleted={deleted} onLoad={refresh} onRestore={restore} onPurge={purge} />
    </div>
  )
}

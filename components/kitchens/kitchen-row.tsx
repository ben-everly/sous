'use client'

import { Pencil, Trash2 } from 'lucide-react'
import { kitchenLabel } from '@/lib/kitchens/kitchen-label'
import { Button } from '@/components/ui/button'
import { Item, ItemActions, ItemContent, ItemTitle } from '@/components/ui/item'
import { KitchenNameForm } from './kitchen-name-form'
import type { Kitchen } from '@/lib/kitchens/types'

// White against the tinted page, like the cards elsewhere.
export const LIST = 'bg-card divide-y rounded-md border'

export function KitchenRow({
  kitchen,
  isEditing,
  onEdit,
  onCancelEdit,
  onRename,
  onRequestDelete,
}: {
  kitchen: Kitchen
  isEditing: boolean
  onEdit: () => void
  onCancelEdit: () => void
  onRename: (name: string) => Promise<boolean>
  onRequestDelete: () => void
}) {
  const label = kitchenLabel(kitchen.name)

  return (
    <Item role="listitem" size="sm">
      {isEditing ? (
        <KitchenNameForm
          initialValue={kitchen.name ?? ''}
          inputLabel="Kitchen name"
          submitLabel="Save"
          onSubmit={onRename}
          onCancel={onCancelEdit}
        />
      ) : (
        <>
          <ItemContent>
            <ItemTitle>{label}</ItemTitle>
          </ItemContent>
          <ItemActions>
            <Button size="sm" variant="ghost" aria-label={`Rename ${label}`} onClick={onEdit}>
              <Pencil />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Delete ${label}`}
              onClick={onRequestDelete}
            >
              <Trash2 />
            </Button>
          </ItemActions>
        </>
      )}
    </Item>
  )
}

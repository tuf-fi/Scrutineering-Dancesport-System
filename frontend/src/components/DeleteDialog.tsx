import type { DeleteImpactItem, DeleteKind } from '@bis/shared'
import { useDeleteImpact } from '../hooks/index.ts'
import { Button, Dialog, ErrorState, SkeletonList, toast } from './ui/index.ts'

interface Remove {
  mutate: (vars: { id: string; cascade?: boolean }, options: { onSuccess: () => void; onError: (e: Error) => void }) => void
  isPending: boolean
}

// The button when the record is kept for past results (retired, not erased)
const KEPT_LABEL: Partial<Record<DeleteKind, string>> = {
  adjudicator: 'Delete adjudicator',
  athlete: 'Delete athlete',
  competitor: 'Delete athlete',
  team: 'Delete team',
  coach: 'Delete coach',
}

// Every record that goes, one line each, under the name of what it is
function Group({ title, items }: { title: string; items: DeleteImpactItem[] }) {
  if (items.length === 0) return null
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="border-b border-neutral-200 pb-2 font-mono text-xs uppercase text-neutral-500">{title}</h3>
      <ul>
        {items.map((i) => (
          <li key={i.label} className="flex flex-col gap-1 border-t border-neutral-200 py-3 first:border-t-0 first:pt-1">
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-small font-medium text-neutral-900">{i.label}</span>
              <span className="font-mono text-small tabular-nums text-neutral-900">{i.count}</span>
            </div>
            {i.hint && <p className="text-xs italic text-neutral-500">{i.hint}</p>}
            {i.groups && i.groups.length > 0 && (
              <div className="mt-1 flex flex-col gap-4 border-l-2 border-neutral-200 pl-3">
                {i.groups.map((g) => (
                  <section key={g.title} aria-label={g.title} className="flex flex-col gap-1.5">
                    <h4 className="text-small font-medium text-neutral-900">{g.title}</h4>
                    <ul className="flex flex-col gap-1.5">
                      {g.lines.map((line, n) => {
                        const [event, detail] = line.split('\n')
                        return (
                          <li key={n} className="flex flex-col text-xs text-neutral-700">
                            <span>{event}</span>
                            {detail && <span className="capitalize text-neutral-500">{detail}</span>}
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            )}
            {i.lines.length > 0 && (
              <ul className={`flex flex-col gap-0.5 ${i.hint ? "mt-1 border-l-2 border-neutral-200 pl-3" : ""}`}>
                {i.lines.map((line, n) => (
                  <li key={n} className="whitespace-pre-wrap text-xs text-neutral-600">
                    {line}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

// One confirmation for every delete: when the record has related data it lists exactly what goes with it
export function DeleteDialog({ kind, target, remove, onClose }: { kind: DeleteKind; target: { id: string; label: string } | null; remove: Remove; onClose: () => void }) {
  const impact = useDeleteImpact(kind, target?.id)
  const items = impact.data?.items ?? []
  const deleted = items.filter((i) => i.effect === 'delete')
  const kept = items.filter((i) => i.effect === 'change')
  const blocked = impact.data?.blocked ?? null
  const related = items.length > 0

  function confirm() {
    if (!target) return
    remove.mutate(
      { id: target.id, cascade: related },
      {
        onSuccess: () => {
          toast.success(`Deleted ${target.label}`)
          onClose()
        },
        onError: (e) => {
          onClose()
          toast.error(e.message)
        },
      },
    )
  }

  const description = blocked ?? impact.data?.note ?? (deleted.length > 0 ? "This also deletes the records listed below. This can't be undone." : related ? 'Nobody and nothing else is deleted. This can\'t be undone.' : "This can't be undone.")

  return (
    <Dialog
      open={target !== null}
      onClose={onClose}
      title={`Delete ${target?.label ?? ''}?`}
      description={description}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {blocked ? 'Close' : 'Cancel'}
          </Button>
          {!blocked && (
            <Button variant="danger" disabled={remove.isPending || !impact.isSuccess} onClick={confirm}>
              {remove.isPending ? 'Deleting…' : deleted.length > 0 ? 'Delete everything' : impact.data?.note && KEPT_LABEL[kind] ? KEPT_LABEL[kind] : 'Delete'}
            </Button>
          )}
        </>
      }
    >
      {impact.isLoading && <SkeletonList rows={3} />}
      {impact.isError && <ErrorState title="Couldn't check what is connected" onRetry={() => void impact.refetch()} />}
      {impact.isSuccess && related && (
        <div className="flex flex-col gap-6">
          <Group title="Will be deleted" items={deleted} />
          <Group title="Stays, only taken off" items={kept} />
        </div>
      )}
    </Dialog>
  )
}

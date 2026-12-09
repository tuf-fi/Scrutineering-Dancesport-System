// A couple's or group's names, one under the other in a table row. A long group stops after a few and ends in "…";
// the row's side panel shows everyone with NameList.
export function NameStack({ names, max = 2 }: { names: string[]; max?: number }) {
  return (
    <span className="flex max-w-56 flex-col">
      {names.slice(0, max).map((name) => (
        <span key={name} className="truncate">
          {name}
        </span>
      ))}
      {names.length > max && <span aria-label={`and ${names.length - max} more`}>…</span>}
    </span>
  )
}

export function NameList({ names, label = 'Dancers' }: { names: string[]; label?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="font-mono text-xs uppercase text-neutral-500">{label}</span>
      <ul className="flex flex-col gap-1 text-small font-medium text-neutral-900">
        {names.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </ul>
    </div>
  )
}

// A side panel's title: everyone for a couple, the first name and a count for a group
export const namesTitle = (names: string[]) => (names.length > 2 ? `${names[0]} +${names.length - 1} more` : names.join(' & '))

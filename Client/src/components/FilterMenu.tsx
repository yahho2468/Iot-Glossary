import { useEffect, useRef, useState } from 'react'
import { Icon } from './ui'

type FilterMenuProps = {
  label: string
  options: Array<{ name: string; count: number }>
  selected: string[]
  onChange: (selected: string[]) => void
  prefix?: string
}

export const FilterMenu = ({ label, options, selected, onChange, prefix = '' }: FilterMenuProps) => {
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const rootRef = useRef<HTMLDivElement | null>(null)
  const buttonRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!isOpen) return
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as globalThis.Node)) setIsOpen(false)
    }
    window.addEventListener('pointerdown', closeOnOutsidePointer)
    return () => window.removeEventListener('pointerdown', closeOnOutsidePointer)
  }, [isOpen])

  const search = query.trim().toLocaleLowerCase()
  const visible = options.filter(option => !search || option.name.toLocaleLowerCase().includes(search))

  return (
    <div ref={rootRef} className="relative" onKeyDown={event => {
      if (event.key === 'Escape' && isOpen) { event.stopPropagation(); setIsOpen(false); buttonRef.current?.focus() }
    }}>
      <button ref={buttonRef} type="button" aria-expanded={isOpen} onClick={() => { setIsOpen(value => !value); setQuery('') }} className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold transition-colors ${selected.length ? 'border-accent bg-accent-soft text-accent-ink' : 'border-field bg-page text-soft hover:bg-hover hover:text-ink'}`}>
        {label}{selected.length > 0 && ` ${selected.length}`}
        <Icon name="down" className="h-4 w-4" />
      </button>
      {isOpen && (
        <div className="absolute left-0 top-full z-20 mt-1.5 flex max-h-80 w-64 flex-col rounded-xl border border-line bg-raised p-1.5 shadow-popover max-sm:fixed max-sm:inset-x-3 max-sm:bottom-3 max-sm:top-auto max-sm:max-h-[60dvh] max-sm:w-auto">
          {options.length > 8 && <input value={query} onChange={event => setQuery(event.target.value)} aria-label={`${label} 찾기`} placeholder={`${label} 찾기`} className="field mb-1.5 shrink-0" />}
          <div className="min-h-0 overflow-y-auto">
            {visible.map(({ name, count }) => (
              <label key={name} className="touch-row flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm hover:bg-hover">
                <input type="checkbox" checked={selected.includes(name)} onChange={event => onChange(event.target.checked ? [...selected, name] : selected.filter(value => value !== name))} className="h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{prefix}{name}</span>
                <span className="text-xs tabular-nums text-soft">{count}</span>
              </label>
            ))}
            {visible.length === 0 && <p className="px-2.5 py-3 text-sm text-soft">{options.length ? '맞는 항목이 없습니다.' : '아직 등록된 항목이 없습니다.'}</p>}
          </div>
        </div>
      )}
    </div>
  )
}

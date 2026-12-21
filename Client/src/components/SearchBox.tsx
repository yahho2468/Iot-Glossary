import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react'
import { getTermPreviewText, parseTags, type TermDetail } from '../lib/document'
import { CategoryDot, Icon } from './ui'

type SearchBoxProps = {
  terms: TermDetail[]
  getColor: (category?: string | null) => string
  onOpen: (slug: string) => void
  onCreate: (title: string) => void
}

const MAX_RESULTS = 12

// 어느 화면에서나 쓰는 문서 찾기. 제목이 맞는 문서를 먼저, 본문에만 있는 문서를 나중에 보여 준다.
export const SearchBox = ({ terms, getColor, onOpen, onCreate }: SearchBoxProps) => {
  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const listId = useId()
  const search = useDeferredValue(query.trim().toLocaleLowerCase())

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return
      event.preventDefault()
      inputRef.current?.focus()
      inputRef.current?.select()
    }
    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [])

  const searchIndex = useMemo(() => isOpen ? terms.map(term => ({
    term,
    title: term.title.toLocaleLowerCase(),
    labels: [term.slug, term.category || '', ...parseTags(term.tags)].join(' ').toLocaleLowerCase(),
    body: getTermPreviewText(term.content),
  })) : [], [terms, isOpen])

  const results = useMemo(() => {
    if (!search) return []
    return searchIndex.flatMap(({ term, title, labels, body }) => {
      const position = body.toLocaleLowerCase().indexOf(search)
      const rank = title.startsWith(search) ? 0 : title.includes(search) ? 1 : labels.includes(search) ? 2 : position >= 0 ? 3 : -1
      if (rank < 0) return []
      const start = Math.max(0, position - 20)
      return [{ term, rank, excerpt: rank === 3 ? `${start > 0 ? '…' : ''}${body.slice(start, start + 80)}` : '' }]
    }).sort((a, b) => a.rank - b.rank || a.term.title.localeCompare(b.term.title, 'ko')).slice(0, MAX_RESULTS)
  }, [searchIndex, search])

  const canCreate = Boolean(search) && results.length === 0
  const showPanel = isOpen && Boolean(search)
  const close = () => { setIsOpen(false); setQuery(''); inputRef.current?.blur() }
  const choose = (index: number) => {
    const title = query.trim()
    if (!title) return
    if (canCreate) { close(); onCreate(title); return }
    const result = results[index]
    if (result) { close(); onOpen(result.term.slug) }
  }

  return (
    <div className="relative min-w-0 flex-1 md:max-w-[420px]">
      <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
      <input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-label="문서 찾기"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-activedescendant={showPanel && results.length ? `${listId}-${activeIndex}` : undefined}
        autoComplete="off"
        placeholder="문서 찾기"
        value={query}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        onChange={event => { setQuery(event.target.value); setActiveIndex(0); setIsOpen(true) }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return
          if (event.key === 'Escape') { event.preventDefault(); close() }
          else if (event.key === 'Enter') { event.preventDefault(); choose(activeIndex) }
          else if (results.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
            event.preventDefault()
            setActiveIndex(current => (current + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
          }
        }}
        className="field !pl-10 [&::-webkit-search-cancel-button]:hidden"
      />
      {!query && <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 font-sans text-xs text-muted lg:block">Ctrl K</kbd>}
      {showPanel && (
        <div className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-[min(420px,60dvh)] overflow-y-auto rounded-xl border border-line bg-raised p-1.5 shadow-popover max-sm:fixed max-sm:inset-x-3 max-sm:top-[3.75rem]" onMouseDown={event => event.preventDefault()}>
          <ul id={listId} role="listbox" aria-label="찾은 문서">
            {results.map(({ term, excerpt }, index) => (
              <li
                key={term.slug}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === activeIndex}
                onMouseMove={() => setActiveIndex(index)}
                onClick={() => choose(index)}
                className={`touch-row cursor-pointer rounded-lg px-3 py-2 ${index === activeIndex ? 'bg-hover' : ''}`}
              >
                <span className="flex items-center gap-2">
                  <CategoryDot color={getColor(term.category)} />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{term.title}</span>
                  <span className="shrink-0 text-xs text-soft">{term.category}</span>
                </span>
                {excerpt && <span className="mt-0.5 block truncate pl-4 text-xs text-soft">{excerpt}</span>}
              </li>
            ))}
          </ul>
          {canCreate && (
            <div className="p-2">
              <p className="px-1 text-sm text-soft">맞는 문서가 없습니다.</p>
              <button type="button" onClick={() => choose(0)} className="mt-2 flex w-full items-center gap-2 rounded-lg bg-hover px-3 py-2 text-left text-sm font-semibold">
                <Icon name="plus" />
                <span className="min-w-0 truncate">‘{query.trim()}’ 문서 만들기</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

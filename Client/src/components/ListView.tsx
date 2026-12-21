import { formatKoreanDateTime, getTermPreviewText, parseTags, type TermDetail } from '../lib/document'
import { FilterMenu } from './FilterMenu'
import { Button, CategoryDot, Icon } from './ui'

export type ListFilter = { query: string; categories: string[]; tags: string[]; sort: 'newest' | 'oldest' | 'title'; limit: number }
type Facet = { name: string; count: number }

type ListViewProps = {
  terms: TermDetail[]
  status: 'loading' | 'ready' | 'error'
  onRetry: () => void
  filter: ListFilter
  onFilterChange: (change: Partial<ListFilter>) => void
  categories: Facet[]
  tags: Facet[]
  getColor: (category?: string | null) => string
  onOpen: (slug: string) => void
  onOpenGraph: () => void
}

export const ListView = ({ terms, status, onRetry, filter, onFilterChange, categories, tags, getColor, onOpen, onOpenGraph }: ListViewProps) => {
  const isFiltered = Boolean(filter.query || filter.categories.length || filter.tags.length)
  const chips = [
    ...filter.categories.map(name => ({ key: `c-${name}`, label: name, remove: () => onFilterChange({ categories: filter.categories.filter(value => value !== name) }) })),
    ...filter.tags.map(name => ({ key: `t-${name}`, label: `#${name}`, remove: () => onFilterChange({ tags: filter.tags.filter(value => value !== name) }) })),
  ]

  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 pb-16 pt-6 sm:px-8 sm:pt-10">
      <div className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 text-2xl font-extrabold tracking-tight sm:text-3xl">
          {filter.categories.length === 1 ? filter.categories[0] : '모든 문서'} <span className="text-base font-normal tracking-normal text-muted">{terms.length}개</span>
        </h1>
        <Button icon="graph" onClick={onOpenGraph} disabled={terms.length === 0}>그래프뷰</Button>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <input type="search" value={filter.query} onChange={event => onFilterChange({ query: event.target.value })} aria-label="이 목록에서 찾기" placeholder="이 목록에서 찾기" className="field sm:!w-64" />
        <FilterMenu label="카테고리" options={categories} selected={filter.categories} onChange={value => onFilterChange({ categories: value })} />
        <FilterMenu label="태그" prefix="#" options={tags} selected={filter.tags} onChange={value => onFilterChange({ tags: value })} />
        <select aria-label="정렬" value={filter.sort} onChange={event => onFilterChange({ sort: event.target.value as ListFilter['sort'] })} className="field !w-auto sm:ml-auto">
          <option value="newest">최근 수정 순</option>
          <option value="oldest">오래된 수정 순</option>
          <option value="title">제목 가나다순</option>
        </select>
      </div>

      {chips.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {chips.map(chip => (
            <button key={chip.key} type="button" onClick={chip.remove} aria-label={`${chip.label} 조건 빼기`} className="inline-flex h-8 items-center gap-1 rounded-lg bg-accent-soft px-2.5 text-xs font-semibold text-accent-ink">
              {chip.label}<Icon name="close" className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>
      )}

      {terms.length > 0 ? (
        <ul className="mt-5 border-t border-line">
          {terms.slice(0, filter.limit).map(term => (
            <li key={term.slug} className="border-b border-line">
              <button type="button" onClick={() => onOpen(term.slug)} className="grid w-full gap-x-6 gap-y-1 px-2 py-3 text-left transition-colors hover:bg-rail md:grid-cols-[minmax(0,1fr)_minmax(0,220px)_110px] md:items-center">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{term.title}</span>
                  <span className="block truncate text-sm text-muted">{getTermPreviewText(term.content).slice(0, 120) || '아직 작성된 내용이 없습니다.'}</span>
                </span>
                <span className="flex min-w-0 items-center gap-2 text-sm text-soft">
                  {term.category && <><CategoryDot color={getColor(term.category)} /><span className="max-w-[60%] shrink-0 truncate">{term.category}</span></>}
                  <span className="min-w-0 truncate text-muted">{parseTags(term.tags).map(tag => `#${tag}`).join(' ')}</span>
                  <span className="ml-auto shrink-0 text-xs tabular-nums text-muted md:hidden">{formatKoreanDateTime(term.updated_at).slice(0, 8)}</span>
                </span>
                <span className="hidden text-right text-sm tabular-nums text-muted md:block">{formatKoreanDateTime(term.updated_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-5 border-t border-line py-12 text-center">
          <p className="text-soft">{status === 'loading' ? '문서를 불러오는 중입니다.' : status === 'error' && !isFiltered ? '문서를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.' : isFiltered ? '조건에 맞는 문서가 없습니다.' : '아직 문서가 없습니다.'}</p>
          {status === 'error' && !isFiltered && <Button className="mt-4" onClick={onRetry}>다시 불러오기</Button>}
          {isFiltered && <Button className="mt-4" onClick={() => onFilterChange({ query: '', categories: [], tags: [] })}>조건 모두 지우기</Button>}
        </div>
      )}

      {terms.length > filter.limit && (
        <div className="mt-6 text-center">
          <Button onClick={() => onFilterChange({ limit: filter.limit + 50 })}>{Math.min(50, terms.length - filter.limit)}개 더 보기</Button>
        </div>
      )}
    </div>
  )
}

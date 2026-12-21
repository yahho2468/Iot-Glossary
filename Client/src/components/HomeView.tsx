import type { ReactNode } from 'react'
import { compareNewest, formatKoreanDateTime, type TermDetail } from '../lib/document'
import { Button, CategoryDot, Icon } from './ui'

type HomeViewProps = {
  terms: TermDetail[]
  recentTerms: TermDetail[]
  categories: Array<{ name: string; count: number }>
  status: 'loading' | 'ready' | 'error'
  getColor: (category?: string | null) => string
  onOpen: (slug: string) => void
  onList: (category?: string) => void
  onCreate: () => void
  onRetry: () => void
}

const Skeleton = () => (
  <div role="status" aria-label="문서를 불러오는 중" className="mt-10 grid gap-10 md:grid-cols-2">
    {[0, 1].map(column => (
      <div key={column} className="flex flex-col gap-3">
        {[70, 52, 64, 46, 58].map(width => <div key={width} className="h-5 animate-pulse rounded bg-hover motion-reduce:animate-none" style={{ width: `${width}%` }} />)}
      </div>
    ))}
  </div>
)

export const HomeView = ({ terms, recentTerms, categories, status, getColor, onOpen, onList, onCreate, onRetry }: HomeViewProps) => {
  const updatedTerms = [...terms].sort(compareNewest).slice(0, 8)

  const section = (title: string, items: TermDetail[], detail: (term: TermDetail) => ReactNode) => (
    <section>
      <h2 className="text-lg font-bold">{title}</h2>
      <ul className="mt-2 border-t border-line">
        {items.map(term => (
          <li key={term.slug} className="border-b border-line">
            <button type="button" onClick={() => onOpen(term.slug)} className="group flex w-full items-center gap-3 px-1 py-2.5 text-left">
              <CategoryDot color={getColor(term.category)} />
              <span className="min-w-0 flex-1 truncate font-semibold group-hover:text-accent">{term.title}</span>
              <span className="shrink-0 text-xs tabular-nums text-muted">{detail(term)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )

  return (
    <div className="mx-auto w-full max-w-[1000px] px-4 pb-16 pt-8 sm:px-8 sm:pt-14">
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-[2.375rem] sm:leading-tight">IoT 지식 용어 사전</h1>
      <p className="mt-2 max-w-[60ch] text-soft">위 검색창에서 제목, 태그, 본문으로 찾거나 아래에서 이어 볼 문서를 고르세요.</p>

      {terms.length === 0 && status === 'loading' && <Skeleton />}

      {terms.length === 0 && status === 'error' && (
        <div className="mt-10 rounded-xl border border-line p-6">
          <h2 className="font-bold">문서를 불러오지 못했습니다</h2>
          <p className="mt-1 text-sm text-soft">인터넷 연결을 확인한 뒤 다시 시도해 주세요.</p>
          <Button className="mt-4" onClick={onRetry}>다시 불러오기</Button>
        </div>
      )}

      {terms.length === 0 && status === 'ready' && (
        <div className="mt-10 max-w-[60ch] rounded-xl border border-line p-6">
          <h2 className="font-bold">첫 문서를 만들어 보세요</h2>
          <p className="mt-1 text-sm text-soft">템플릿을 고르면 빈칸만 채우면 됩니다. 본문에 [[문서 제목]]을 적으면 문서끼리 이어지고, NRF26-67 같은 Jira 이슈 번호는 제목이 붙은 링크가 됩니다.</p>
          <Button variant="primary" icon="plus" className="mt-4" onClick={onCreate}>새 문서</Button>
        </div>
      )}

      {terms.length > 0 && (
        <>
          <div className={`mt-10 grid grid-cols-1 gap-x-12 gap-y-10 ${recentTerms.length ? 'md:grid-cols-2' : ''}`}>
            {recentTerms.length > 0 && section('최근 방문', recentTerms, term => term.category)}
            {section('최근 수정', updatedTerms, term => formatKoreanDateTime(term.updated_at).slice(0, 8))}
          </div>
          {categories.length > 0 && (
            <section className="mt-10 lg:hidden">
              <h2 className="text-lg font-bold">카테고리</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {categories.map(({ name, count }) => (
                  <button key={name} type="button" onClick={() => onList(name)} className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-3 text-sm hover:bg-hover">
                    <CategoryDot color={getColor(name)} />{name}<span className="text-xs tabular-nums text-muted">{count}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
          <button type="button" onClick={() => onList()} className="mt-8 inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline">
            모든 문서 {terms.length}개 보기<Icon name="right" className="h-4 w-4" />
          </button>
        </>
      )}
    </div>
  )
}

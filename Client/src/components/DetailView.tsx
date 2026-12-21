import { lazy, Suspense, useMemo } from 'react'
import { formatKoreanDateTime, isTouchDevice, parseTags, renderDocumentHtml, type JiraIssues, type Link, type Node, type TermDetail } from '../lib/document'
import type { EditFocus } from './DocumentEditor'
import { Button, CategoryDot, IconButton } from './ui'

const GraphView = lazy(() => import('./GraphView'))

type RelatedPanelProps = {
  nodes: Node[]
  links: Link[]
  activeSlug: string
  getColor: (category?: string | null) => string
  onOpen: (slug: string) => void
  onExpand: () => void
}

// 본문 옆의 연결 그래프와 연결된 문서 목록
export const RelatedPanel = ({ nodes, links, activeSlug, getColor, onOpen, onExpand }: RelatedPanelProps) => {
  const linkedNodes = nodes.filter(node => node.slug !== activeSlug)
  return (
    <aside aria-label="연결된 문서" className="min-w-0 max-xl:border-t max-xl:border-line max-xl:pt-8">
      {linkedNodes.length > 0 && (
        <div className="relative mb-6 h-[290px] overflow-hidden rounded-xl border border-line bg-rail">
          <Suspense fallback={null}>
            <GraphView nodes={nodes} links={links} activeSlug={activeSlug} getColor={getColor} onSelect={node => node.slug !== activeSlug && onOpen(node.slug)} yieldsTouchToPage={isTouchDevice()} className="h-full w-full touch-pan-y" />
          </Suspense>
          <div className="absolute right-1.5 top-1.5"><IconButton icon="graph" label="그래프 크게 보기" onClick={onExpand} /></div>
        </div>
      )}
      <h2 className="font-bold">연결된 문서</h2>
      {linkedNodes.length > 0 ? (
        <ul className="mt-1">
          {linkedNodes.map(node => (
            <li key={node.slug} className="border-b border-line">
              <button type="button" onClick={() => onOpen(node.slug)} className="group flex w-full items-center gap-2.5 py-2.5 text-left">
                <CategoryDot color={getColor(node.category)} />
                <span className="min-w-0 flex-1 truncate group-hover:text-accent">{node.title}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="mt-1.5 text-sm text-soft">아직 없습니다. 본문에 [[문서 제목]]을 적으면 두 문서가 이어집니다.</p>}
    </aside>
  )
}

// 화면에만 붙는 Jira 제목을 빼고 원문에 있는 번호만 남긴다.
const getSourceText = (block: Element) => {
  const copy = block.cloneNode(true) as Element
  copy.querySelectorAll('.jira-issue-link').forEach(link => { link.textContent = (link.textContent || '').split(':')[0] })
  return copy.textContent || ''
}

const BLOCKS = 'p,li,h1,h2,h3,h4,h5,h6,td,th,pre'

type DetailViewProps = {
  term: TermDetail
  terms: TermDetail[]
  jiraIssues: JiraIssues
  getColor: (category?: string | null) => string
  onOpen: (slug: string) => void
  onOpenCategory: (category: string) => void
  canEdit: boolean
  onEdit: (focus?: EditFocus) => void
  onHistory: () => void
  onDelete: () => void
  onToggleTask: (lineIndex: number, isDone: boolean, undo: () => void) => void
}

export const DetailView = ({ term, terms, jiraIssues, getColor, onOpen, onOpenCategory, canEdit, onEdit, onHistory, onDelete, onToggleTask }: DetailViewProps) => {
  const html = useMemo(() => renderDocumentHtml(term.content || '', terms, jiraIssues), [term.content, terms, jiraIssues])
  const tags = parseTags(term.tags)

  const handleBodyClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement
    const task = target.closest('input[data-task-line]') as HTMLInputElement | null
    if (task) { onToggleTask(Number(task.dataset.taskLine), task.checked, () => { task.checked = !task.checked }); return }
    const slug = target.closest('a[data-wikilink-slug]')?.getAttribute('data-wikilink-slug')
    if (slug) {
      // Ctrl을 누르고 클릭하면 브라우저처럼 새 탭에서 연다.
      if (event.ctrlKey || event.metaKey) return
      event.preventDefault()
      onOpen(slug)
      return
    }
    if (target.closest('a[href],button,input')) return
    const spoiler = target.closest('[data-spoiler="true"]') as HTMLElement | null
    if (spoiler) {
      spoiler.style.background = 'transparent'
      spoiler.style.color = 'inherit'
      return
    }
    // 터치 화면에서는 읽다가 실수로 건드리기 쉬우므로 '수정' 버튼으로만 편집을 시작한다. 글을 드래그해 고른 경우도 읽는 중으로 본다.
    if (!canEdit || isTouchDevice() || window.getSelection()?.toString()) return
    const block = target.closest(BLOCKS)
    const text = block ? getSourceText(block) : ''
    // 같은 글이 여러 번 나와도 누른 자리를 찾을 수 있게 몇 번째인지 함께 넘긴다.
    const order = [...event.currentTarget.querySelectorAll(BLOCKS)].filter(item => getSourceText(item) === text).indexOf(block as Element)
    onEdit(block ? { text, order, isCode: block.tagName === 'PRE' } : undefined)
  }

  return (
    <article className="min-w-0">
      <h1 className="break-words text-[1.75rem] font-extrabold leading-tight tracking-tight sm:text-[2.375rem]">{term.title}</h1>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          {term.category && (
            <button type="button" onClick={() => onOpenCategory(term.category || '')} className="inline-flex items-center gap-1.5 text-soft hover:text-accent"><CategoryDot color={getColor(term.category)} />{term.category}</button>
          )}
          {tags.length > 0 && <span>{tags.map(tag => `#${tag}`).join(' ')}</span>}
          <span>{term.editor_name || '작업자 기록 없음'}</span>
          <time className="tabular-nums">{formatKoreanDateTime(term.updated_at)}</time>
        </div>
        <div className="-ml-1 flex items-center gap-1">
          <Button icon="edit" onClick={() => onEdit()}>수정</Button>
          <Button variant="ghost" icon="history" onClick={onHistory}>변경 이력</Button>
          <Button variant="danger-ghost" icon="trash" onClick={onDelete}>삭제</Button>
        </div>
      </div>
      <div className={`prose mt-8 min-h-40 ${canEdit ? 'cursor-text' : ''}`} onClick={handleBodyClick} dangerouslySetInnerHTML={{ __html: html }} />
    </article>
  )
}

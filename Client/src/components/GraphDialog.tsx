import { lazy, Suspense, useState } from 'react'
import { getTermPreviewText, isTouchDevice, parseTags, type Link, type Node, type TermDetail } from '../lib/document'
import { Button, CategoryDot, Dialog, IconButton } from './ui'

const GraphView = lazy(() => import('./GraphView'))

type GraphDialogProps = {
  nodes: Node[]
  links: Link[]
  terms: TermDetail[]
  activeSlug: string
  getColor: (category?: string | null) => string
  onOpen: (slug: string) => void
  onClose: () => void
}

export const GraphDialog = ({ nodes, links, terms, activeSlug, getColor, onOpen, onClose }: GraphDialogProps) => {
  const [previewSlug, setPreviewSlug] = useState('')
  const preview = terms.find(term => term.slug === previewSlug)
  const previewText = preview ? getTermPreviewText(preview.content) : ''
  const categories = [...new Set(nodes.map(node => (node.category || '').trim()))].sort((a, b) => a.localeCompare(b, 'ko'))

  return (
    <Dialog
      title="그래프뷰"
      onClose={onClose}
      className="h-[calc(100dvh-1.5rem)] max-w-none"
      description={`문서 ${nodes.length}개. ${isTouchDevice() ? '노드를 누르면 미리보기가 열리고, 두 손가락으로 확대합니다.' : '노드를 누르면 미리보기가 열리고, 끌어서 옮기거나 휠로 확대합니다.'}`}
    >
      <div className="relative min-h-0 flex-1 border-t border-line bg-rail">
        {nodes.length === 0 && <p className="absolute inset-0 flex items-center justify-center text-soft">표시할 문서가 없습니다.</p>}
        <Suspense fallback={<p className="absolute inset-0 flex items-center justify-center text-soft">그래프를 그리는 중입니다.</p>}>
          <GraphView nodes={nodes} links={links} activeSlug={previewSlug || activeSlug} getColor={getColor} onSelect={node => setPreviewSlug(node.slug)} className="block h-full w-full cursor-grab touch-none active:cursor-grabbing" />
        </Suspense>
        {preview && (
          <aside aria-label="문서 미리보기" className="absolute inset-x-2 bottom-2 flex max-h-[60%] flex-col rounded-xl border border-line bg-raised shadow-popover md:inset-x-auto md:bottom-auto md:right-4 md:top-4 md:max-h-[calc(100%-2rem)] md:w-[340px]">
            <div className="flex items-start justify-between gap-2 px-4 pt-3">
              <h3 className="min-w-0 break-words pt-1.5 text-lg font-bold leading-snug">{preview.title}</h3>
              <IconButton icon="close" label="미리보기 닫기" onClick={() => setPreviewSlug('')} className="-mr-2" />
            </div>
            <div className="min-h-0 overflow-y-auto px-4 pb-3">
              <p className="mt-1 flex items-center gap-2 text-sm text-muted">
                <CategoryDot color={getColor(preview.category)} />
                <span className="min-w-0">{[preview.category || '카테고리 없음', ...parseTags(preview.tags).map(tag => `#${tag}`)].join(' ')}</span>
              </p>
              <p className="mt-3 break-words text-sm leading-relaxed text-soft">{previewText ? `${previewText.slice(0, 320)}${previewText.length > 320 ? '…' : ''}` : '아직 작성된 내용이 없습니다.'}</p>
            </div>
            <div className="border-t border-line p-3"><Button variant="primary" className="w-full" onClick={() => onOpen(preview.slug)}>문서 열기</Button></div>
          </aside>
        )}
      </div>
      <ul aria-label="카테고리 색" className="flex max-h-20 shrink-0 flex-wrap gap-x-4 gap-y-1 overflow-y-auto border-t border-line px-5 py-3 text-xs text-soft">
        {categories.slice(0, 24).map(category => <li key={category} className="inline-flex items-center gap-1.5"><CategoryDot color={getColor(category)} />{category || '카테고리 없음'}</li>)}
        {categories.length > 24 && <li>외 {categories.length - 24}개</li>}
      </ul>
    </Dialog>
  )
}

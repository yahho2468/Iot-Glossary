import { useRef, useState, type RefObject } from 'react'
import { findJiraKeys, getJiraTitle, JIRA_BASE_URL, renderDocumentHtml, type JiraIssue, type JiraIssues, type TermDetail } from '../lib/document'
import { DocumentEditor, type EditFocus, type EditorHandle } from './DocumentEditor'
import { Button, CategoryDot } from './ui'

export type Draft = { slug: string; title: string; content: string; category: string; tags: string[]; isNew: boolean }

const JIRA_STATUS_TEXT: Record<JiraIssue['status'], string> = {
  ok: '',
  missing: 'Jira에서 찾을 수 없는 번호라 링크하지 않습니다.',
  locked: '로그인하면 제목이 표시됩니다.',
  unset: '서버에 Jira 연결 정보가 없어 번호만 링크합니다.',
  error: '지금은 제목을 불러올 수 없어 번호만 링크합니다.',
}

// 본문에서 찾은 Jira 이슈와 제목. 저장하면 어떻게 보일지 쓰는 동안 확인할 수 있다.
const JiraIssueList = ({ content, issues }: { content: string; issues: JiraIssues }) => {
  const keys = findJiraKeys(content).slice(0, 40)
  if (keys.length === 0) return null
  return (
    <section aria-label="본문의 Jira 이슈" className="mt-4">
      <h2 className="text-sm font-bold">Jira 이슈</h2>
      <ul className="mt-1 text-sm">
        {keys.map(key => {
          const title = getJiraTitle(key, issues)
          const status = issues[key]?.status
          return (
            <li key={key} className="flex flex-wrap gap-x-2 border-b border-line py-2">
              {status === 'missing' && !title
                ? <span className="font-semibold">{key}</span>
                : <a href={`${JIRA_BASE_URL}/browse/${key}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline underline-offset-2">{title ? `${key}: ${title}` : key}</a>}
              {!title && <span className="text-muted">{status ? JIRA_STATUS_TEXT[status] : '제목을 불러오는 중입니다.'}</span>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

type EditViewProps = {
  draft: Draft
  editorRef: RefObject<EditorHandle | null>
  liveContent: string
  initialFocus: EditFocus | null
  terms: TermDetail[]
  jiraIssues: JiraIssues
  isSaving: boolean
  getColor: (category?: string | null) => string
  onTitleChange: (title: string) => void
  onContentChange: (content: string) => void
  onSave: () => void
  onCancel: () => void
  onOpenTemplates: () => void
  onOpenSettings: () => void
  onError: (message: string) => void
}

export const EditView = ({ draft, editorRef, liveContent, initialFocus, terms, jiraIssues, isSaving, getColor, onTitleChange, onContentChange, onSave, onCancel, onOpenTemplates, onOpenSettings, onError }: EditViewProps) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const isPreviewing = preview !== null

  return (
    <div className="min-w-0" onKeyDown={event => {
      if (!event.defaultPrevented && (event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); onSave() }
    }}>
      <div className="sticky top-0 z-20 -mx-4 flex items-center gap-1 border-b border-line bg-page px-4 py-2.5 sm:-mx-2 sm:px-2">
        <Button variant="ghost" icon="template" onClick={onOpenTemplates} disabled={isPreviewing} aria-label="템플릿 넣기" title="템플릿 넣기" className="max-md:w-11 max-md:px-0"><span className="max-md:hidden">템플릿</span></Button>
        <Button variant="ghost" icon="image" onClick={() => fileInputRef.current?.click()} disabled={isPreviewing} aria-label="이미지 넣기" title="이미지 넣기" className="max-md:w-11 max-md:px-0"><span className="max-md:hidden">이미지</span></Button>
        <Button variant="ghost" icon="eye" aria-pressed={isPreviewing} aria-label={isPreviewing ? '계속 쓰기' : '미리보기'} title={isPreviewing ? '계속 쓰기' : '미리보기'} onClick={() => setPreview(isPreviewing ? null : editorRef.current?.getContent() ?? '')} className={`max-md:w-11 max-md:px-0 ${isPreviewing ? 'bg-accent-soft !text-accent-ink' : ''}`}><span className="max-md:hidden">{isPreviewing ? '계속 쓰기' : '미리보기'}</span></Button>
        <input ref={fileInputRef} type="file" accept="image/*" aria-label="이미지 파일" className="hidden" onChange={event => {
          const file = event.target.files?.[0]
          if (file) editorRef.current?.insertImage(file)
          event.target.value = ''
        }} />
        <div className="ml-auto flex items-center gap-2">
          <Button onClick={onCancel} disabled={isSaving}>취소</Button>
          <Button variant="primary" onClick={onSave} disabled={isSaving}>{isSaving ? '저장 중' : '저장'}</Button>
        </div>
      </div>

      <textarea
        aria-label="문서 제목"
        rows={1}
        value={draft.title}
        onChange={event => onTitleChange(event.target.value.replace(/\n/g, ' '))}
        onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing && !event.ctrlKey && !event.metaKey) event.preventDefault() }}
        placeholder="제목을 입력하세요"
        className="title-field mt-6 block w-full resize-none rounded-md bg-transparent !text-[1.75rem] font-extrabold leading-tight tracking-tight [field-sizing:content] sm:!text-[2.375rem]"
      />
      <button type="button" onClick={onOpenSettings} className="mb-5 mt-2 inline-flex max-w-full items-center gap-2 rounded-lg px-1 py-1 text-left text-sm text-soft hover:bg-hover hover:text-ink">
        <CategoryDot color={getColor(draft.category)} />
        <span className="min-w-0 truncate">{[draft.category || '카테고리 없음', ...draft.tags.map(tag => `#${tag}`)].join(' ')}</span>
        <span className="shrink-0 font-semibold text-accent">바꾸기</span>
      </button>

      {isPreviewing && <div className="prose min-h-[50dvh]" inert dangerouslySetInnerHTML={{ __html: renderDocumentHtml(preview, terms, jiraIssues) }} />}
      <DocumentEditor
        key={draft.slug}
        ref={editorRef}
        initialContent={draft.content}
        initialFocus={initialFocus}
        terms={terms}
        selfSlug={draft.slug}
        isHidden={isPreviewing}
        getColor={getColor}
        onChange={onContentChange}
        onSave={onSave}
        onOpenTemplates={onOpenTemplates}
        onError={onError}
      />
      <JiraIssueList content={liveContent} issues={jiraIssues} />
    </div>
  )
}

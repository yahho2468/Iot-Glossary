import { useEffect, useEffectEvent, useState } from 'react'
import { getErrorMessage, requestApi, type ApiOptions } from '../lib/api'
import { formatKoreanDateTime, getTermPreviewText, type AppUser, type TermDetail, type TermHistoryEntry } from '../lib/document'
import { DOCUMENT_TEMPLATES, fillTemplate } from '../lib/templates'
import { CategoryTagFields } from './CategoryTagFields'
import { TemplatePicker } from './TemplatePicker'
import { Button, Dialog, Notice } from './ui'

type Api = (path: string, options: ApiOptions) => Promise<any>

export type CategoryTagContext = {
  categories: string[]
  suggestTags: (category: string, query: string, selected: string[]) => string[]
  getColor: (category?: string | null) => string
}

const Actions = ({ children }: { children: React.ReactNode }) => (
  <div className="flex shrink-0 justify-end gap-2 border-t border-line px-5 py-3">{children}</div>
)

const LABEL = 'mb-1.5 block text-sm font-semibold'

// Ctrl+Enter로 보낼 때도 입력 중이던 태그가 확정되도록 먼저 초점을 뺀다.
const submitOnCtrlEnter = (event: React.KeyboardEvent<HTMLFormElement>) => {
  if (!(event.ctrlKey || event.metaKey) || event.key !== 'Enter') return
  event.preventDefault()
  const form = event.currentTarget
  ;(document.activeElement as HTMLElement | null)?.blur()
  window.setTimeout(() => form.requestSubmit(), 0)
}

export const AuthDialog = ({ message, onLogin, onClose }: { message: string; onLogin: (token: string, user: AppUser) => void; onClose: () => void }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setIsBusy(true)
    setError('')
    try {
      const data = await requestApi(mode === 'register' ? '/api/auth/register' : '/api/auth/login', {
        method: 'POST',
        body: { username: username.trim(), password, ...(mode === 'register' ? { display_name: displayName.trim() } : {}) },
        fallback: '계정 요청에 실패했습니다.',
      })
      if (!data?.token || !data?.user) throw new Error('계정 응답이 올바르지 않습니다. 잠시 뒤 다시 시도해 주세요.')
      onLogin(String(data.token), data.user as AppUser)
    } catch (caught) {
      setError(getErrorMessage(caught, '계정 요청에 실패했습니다.'))
      setIsBusy(false)
    }
  }

  return (
    <Dialog title={mode === 'login' ? '로그인' : '계정 만들기'} description={message} onClose={onClose}>
      <form onSubmit={submit} className="flex min-h-0 flex-col">
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-5 pb-5">
          {mode === 'register' && <label><span className={LABEL}>표시 이름</span><input required maxLength={24} value={displayName} onChange={event => setDisplayName(event.target.value)} autoComplete="name" placeholder="문서에 표시할 이름" className="field" /></label>}
          <label><span className={LABEL}>아이디</span><input data-autofocus required minLength={3} maxLength={24} value={username} onChange={event => setUsername(event.target.value)} autoComplete="username" autoCapitalize="none" placeholder="영문, 숫자, _ . - 3자 이상" className="field" /></label>
          <label><span className={LABEL}>비밀번호</span><input required minLength={10} maxLength={128} type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder="10자 이상" className="field" /></label>
          {error && <Notice tone="danger">{error}</Notice>}
          <Button type="submit" variant="primary" disabled={isBusy} className="!h-11">{isBusy ? '확인 중' : mode === 'login' ? '로그인' : '계정 만들기'}</Button>
          <p className="text-center text-sm text-soft">
            {mode === 'login' ? '계정이 없나요?' : '이미 계정이 있나요?'}{' '}
            <button type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }} className="font-semibold text-accent hover:underline">{mode === 'login' ? '계정 만들기' : '로그인'}</button>
          </p>
        </div>
      </form>
    </Dialog>
  )
}

export const FeedbackDialog = ({ api, onSent, onClose }: { api: Api; onSent: () => void; onClose: () => void }) => {
  const [message, setMessage] = useState('')
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setIsBusy(true)
    setError('')
    try {
      await api('/api/feedback', { method: 'POST', body: { message }, fallback: '피드백을 보내지 못했습니다.' })
      onSent()
    } catch (caught) {
      setError(getErrorMessage(caught, '피드백을 보내지 못했습니다.'))
      setIsBusy(false)
    }
  }

  return (
    <Dialog title="피드백 보내기" description="관리자만 볼 수 있습니다." onClose={onClose} className="max-w-lg">
      <form onSubmit={submit} onKeyDown={submitOnCtrlEnter} className="flex min-h-0 flex-col">
        <div className="min-h-0 overflow-y-auto px-5 pb-4">
          <textarea data-autofocus required minLength={5} maxLength={3000} rows={7} value={message} onChange={event => setMessage(event.target.value)} aria-label="피드백 내용" placeholder="어떤 화면에서 무엇을 했을 때 어떤 문제가 있었는지 적어 주세요." className="field resize-y" />
          <p className="mt-1 text-right text-xs tabular-nums text-muted">{message.length} / 3000</p>
          {error && <Notice tone="danger">{error}</Notice>}
        </div>
        <Actions>
          <Button onClick={onClose}>취소</Button>
          <Button type="submit" variant="primary" disabled={isBusy}>{isBusy ? '보내는 중' : '보내기'}</Button>
        </Actions>
      </form>
    </Dialog>
  )
}

export const HistoryDialog = ({ api, term, onClose }: { api: Api; term: TermDetail; onClose: () => void }) => {
  const [entries, setEntries] = useState<TermHistoryEntry[] | null>(null)
  const [error, setError] = useState('')
  const load = useEffectEvent(async () => {
    try {
      const data = await api(`/api/terms/${encodeURIComponent(term.slug)}/history`, { fallback: '변경 이력을 불러오지 못했습니다.' })
      setEntries(data.history || [])
    } catch (caught) { setError(getErrorMessage(caught, '변경 이력을 불러오지 못했습니다.')) }
  })
  useEffect(() => { void load() }, [])

  return (
    <Dialog title="변경 이력" description={term.title} onClose={onClose} className="max-w-2xl">
      <div className="min-h-0 overflow-y-auto px-5 pb-5">
        {error && <Notice tone="danger">{error}</Notice>}
        {!error && entries === null && <p className="py-6 text-center text-soft">불러오는 중입니다.</p>}
        {entries?.length === 0 && <p className="py-6 text-center text-soft">저장된 변경 이력이 없습니다.</p>}
        <ul>
          {entries?.map(entry => (
            <li key={entry.id} className="border-t border-line py-2">
              <details className="group">
                <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-3 gap-y-0.5 rounded-lg py-1.5">
                  <span className="font-semibold">{entry.editor_name}</span>
                  <span className="text-sm text-soft">{entry.action === 'create' ? '처음 작성' : '수정'}</span>
                  <time className="ml-auto text-sm tabular-nums text-muted">{formatKoreanDateTime(entry.created_at)}</time>
                  <span className="w-full truncate text-sm text-muted group-open:hidden">{getTermPreviewText(entry.content || '').slice(0, 140) || '내용 없음'}</span>
                </summary>
                <p className="mt-1 font-semibold">{entry.title}</p>
                <p className="mt-1 max-h-80 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-rail p-3 text-sm leading-relaxed text-soft">{entry.content || '내용 없음'}</p>
              </details>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  )
}

export const DeleteDialog = ({ term, onDelete, onClose }: { term: TermDetail; onDelete: () => Promise<void>; onClose: () => void }) => {
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState('')
  const confirm = async () => {
    setIsBusy(true)
    setError('')
    try { await onDelete() } catch (caught) {
      setError(getErrorMessage(caught, '문서를 삭제하지 못했습니다.'))
      setIsBusy(false)
    }
  }
  return (
    <Dialog title="문서를 삭제할까요?" onClose={() => { if (!isBusy) onClose() }} className="max-w-sm">
      <div className="px-5 pb-5">
        <p className="break-words text-soft"><strong className="font-semibold text-ink">{term.title}</strong> 문서를 삭제하면 되돌릴 수 없습니다.</p>
        {error && <div className="mt-3"><Notice tone="danger">{error}</Notice></div>}
      </div>
      <Actions>
        <Button onClick={onClose} disabled={isBusy}>취소</Button>
        <Button data-autofocus variant="danger" onClick={() => void confirm()} disabled={isBusy}>{isBusy ? '삭제 중' : '삭제'}</Button>
      </Actions>
    </Dialog>
  )
}

type CreateDialogProps = CategoryTagContext & {
  initialTitle: string
  initialCategory: string
  terms: TermDetail[]
  onCreate: (draft: { title: string; category: string; tags: string[]; content: string }) => void
  onOpenTerm: (slug: string) => void
  onClose: () => void
}

export const CreateDialog = ({ initialTitle, initialCategory, terms, onCreate, onOpenTerm, onClose, ...context }: CreateDialogProps) => {
  const [title, setTitle] = useState(initialTitle)
  const [templateId, setTemplateId] = useState('basic')
  const [category, setCategory] = useState(initialCategory)
  const [tags, setTags] = useState<string[]>([])
  const normalizedTitle = title.trim().toLocaleLowerCase()
  const duplicate = normalizedTitle ? terms.find(term => term.title.trim().toLocaleLowerCase() === normalizedTitle) : undefined

  return (
    <Dialog title="새 문서" onClose={onClose} className="max-w-3xl">
      <form onKeyDown={submitOnCtrlEnter} onSubmit={event => {
        event.preventDefault()
        if (!title.trim()) return
        const template = DOCUMENT_TEMPLATES.find(item => item.id === templateId)
        onCreate({ title: title.trim(), category: category.trim(), tags, content: template ? fillTemplate(template) : '' })
      }} className="flex min-h-0 flex-col">
        <div className="flex min-h-0 flex-col gap-5 overflow-y-auto px-5 pb-5">
          <div>
            <label htmlFor="new-title" className={LABEL}>제목</label>
            <input id="new-title" data-autofocus required maxLength={200} value={title} onChange={event => setTitle(event.target.value)} autoComplete="off" placeholder="예: MQTT 프로토콜" className="field" />
            {duplicate && <p className="mt-1.5 text-sm text-soft">같은 제목의 문서가 있습니다. <button type="button" onClick={() => onOpenTerm(duplicate.slug)} className="font-semibold text-accent hover:underline">그 문서 열기</button></p>}
          </div>
          <TemplatePicker value={templateId} onChange={setTemplateId} />
          <CategoryTagFields category={category} tags={tags} onCategoryChange={setCategory} onTagsChange={setTags} {...context} />
        </div>
        <Actions>
          <Button onClick={onClose}>취소</Button>
          <Button type="submit" variant="primary">내용 쓰기</Button>
        </Actions>
      </form>
    </Dialog>
  )
}

export const InsertTemplateDialog = ({ onInsert, onClose }: { onInsert: (markdown: string) => void; onClose: () => void }) => {
  const [templateId, setTemplateId] = useState('basic')
  return (
    <Dialog title="템플릿 넣기" description="지금 쓴 내용은 그대로 두고 커서 자리에 넣습니다." onClose={onClose} className="max-w-3xl">
      <div className="min-h-0 overflow-y-auto px-5 pb-5"><TemplatePicker value={templateId} onChange={setTemplateId} includeBlank={false} /></div>
      <Actions>
        <Button onClick={onClose}>취소</Button>
        <Button variant="primary" onClick={() => {
          const template = DOCUMENT_TEMPLATES.find(item => item.id === templateId)
          if (template) onInsert(fillTemplate(template))
        }}>넣기</Button>
      </Actions>
    </Dialog>
  )
}

type SettingsDialogProps = CategoryTagContext & { category: string; tags: string[]; onApply: (category: string, tags: string[]) => void; onClose: () => void }

export const SettingsDialog = ({ category: initialCategory, tags: initialTags, onApply, onClose, ...context }: SettingsDialogProps) => {
  const [category, setCategory] = useState(initialCategory)
  const [tags, setTags] = useState(initialTags)
  return (
    <Dialog title="카테고리와 태그" description="문서를 저장할 때 함께 저장됩니다." onClose={onClose} className="max-w-xl">
      <form onKeyDown={submitOnCtrlEnter} onSubmit={event => { event.preventDefault(); onApply(category.trim(), tags) }} className="flex min-h-0 flex-col">
        <div className="min-h-0 overflow-y-auto px-5 pb-5"><CategoryTagFields category={category} tags={tags} onCategoryChange={setCategory} onTagsChange={setTags} {...context} /></div>
        <Actions>
          <Button onClick={onClose}>취소</Button>
          <Button type="submit" variant="primary">적용</Button>
        </Actions>
      </form>
    </Dialog>
  )
}

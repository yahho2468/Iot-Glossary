import { useEffect, useEffectEvent, useState } from 'react'
import { formatKoreanDateTime, type DocumentDeletionLog, type FeedbackEntry } from '../lib/document'
import { getErrorMessage, type ApiOptions } from '../lib/api'
import { Button, Notice } from './ui'

type AdminViewProps = {
  api: (path: string, options: ApiOptions) => Promise<any>
  onDataChange: () => Promise<void>
}

const TABS = [['load-test', '과부하 테스트'], ['feedback', '피드백 수신함'], ['deletions', '문서 삭제 로그']] as const
const FEEDBACK_STATUS = { new: '신규', reviewing: '확인 중', resolved: '처리 완료' }

export const AdminView = ({ api, onDataChange }: AdminViewProps) => {
  const [tab, setTab] = useState<typeof TABS[number][0]>('load-test')
  const [feedback, setFeedback] = useState<FeedbackEntry[]>([])
  const [deletions, setDeletions] = useState<DocumentDeletionLog[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [count, setCount] = useState('100')
  const [linkGroups, setLinkGroups] = useState(false)
  const [isBusy, setIsBusy] = useState(false)
  const [result, setResult] = useState('')

  const load = async () => {
    if (tab === 'load-test') return
    setIsLoading(true)
    setError('')
    try {
      if (tab === 'feedback') setFeedback((await api('/api/admin/feedback', { fallback: '피드백 목록을 불러오지 못했습니다.' })).feedback || [])
      else setDeletions((await api('/api/admin/deletion-logs', { fallback: '문서 삭제 로그를 불러오지 못했습니다.' })).logs || [])
    } catch (caught) {
      setError(getErrorMessage(caught, '목록을 불러오지 못했습니다.'))
    } finally { setIsLoading(false) }
  }
  const loadTab = useEffectEvent(load)
  useEffect(() => { void loadTab() }, [tab])

  const runTestNodes = async (work: () => Promise<string>) => {
    setIsBusy(true)
    setResult('')
    setError('')
    try {
      const message = await work()
      await onDataChange()
      setResult(message)
    } catch (caught) {
      setError(getErrorMessage(caught, '테스트 노드 작업에 실패했습니다.'))
    } finally { setIsBusy(false) }
  }

  const generate = () => {
    const amount = Number(count)
    if (!Number.isInteger(amount) || amount < 1 || amount > 10000) { setError('생성할 노드 수는 1부터 10,000 사이의 정수로 입력해 주세요.'); return }
    void runTestNodes(async () => {
      const data = await api('/api/test-nodes', { method: 'POST', body: { count: amount, linkGroups, groupSize: 20 }, fallback: '테스트 노드 생성에 실패했습니다.' })
      return linkGroups
        ? `테스트 노드 ${data.created ?? amount}개를 ${data.linked_groups ?? Math.ceil(amount / 20)}개 그룹으로 연결했습니다.`
        : `테스트 노드 ${data.created ?? amount}개를 만들었습니다.`
    })
  }

  const removeAll = () => {
    if (!window.confirm('자동 생성한 테스트 노드를 모두 삭제할까요? 일반 문서는 삭제되지 않습니다.')) return
    void runTestNodes(async () => {
      const data = await api('/api/test-nodes', { method: 'DELETE', fallback: '테스트 노드 정리에 실패했습니다.' })
      return `테스트 노드 ${data.deleted ?? 0}개를 삭제했습니다.`
    })
  }

  const updateStatus = async (id: number, status: 'reviewing' | 'resolved') => {
    setError('')
    try {
      await api(`/api/admin/feedback/${id}/status`, { method: 'POST', body: { status }, fallback: '피드백 상태를 바꾸지 못했습니다.' })
      setFeedback(items => items.map(item => item.id === id ? { ...item, status } : item))
    } catch (caught) { setError(getErrorMessage(caught, '피드백 상태를 바꾸지 못했습니다.')) }
  }

  const refreshBar = (note: string) => (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="max-w-[65ch] text-sm text-soft">{note}</p>
      <Button onClick={() => void load()} disabled={isLoading}>{isLoading ? '불러오는 중' : '새로고침'}</Button>
    </div>
  )

  return (
    <div className="mx-auto w-full max-w-[900px] px-4 pb-16 pt-6 sm:px-8 sm:pt-10">
      <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">관리자 페이지</h1>
      <div role="group" aria-label="관리 항목" className="mt-5 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => { setTab(id); setError('') }} className={`shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold ${tab === id ? 'border-accent text-accent' : 'border-transparent text-soft hover:text-ink'}`}>{label}</button>
        ))}
      </div>

      <div className="mt-6 flex flex-col gap-5">
        {error && <Notice tone="danger">{error}</Notice>}

        {tab === 'load-test' && (
          <>
            <p className="max-w-[65ch] text-sm text-soft">문서가 많을 때 그래프와 목록이 버티는지 확인하는 도구입니다. 테스트 노드는 일반 문서와 구분되며 한 번에 지울 수 있습니다.</p>
            <div>
              <label htmlFor="test-node-count" className="mb-1.5 block text-sm font-semibold">생성할 노드 수 (최대 10,000)</label>
              <input id="test-node-count" type="number" min="1" max="10000" step="1" value={count} onChange={event => setCount(event.target.value)} className="field max-w-60" />
            </div>
            <label className="touch-row flex max-w-md cursor-pointer items-center gap-2.5 text-sm">
              <input type="checkbox" checked={linkGroups} onChange={event => setLinkGroups(event.target.checked)} className="h-4 w-4 shrink-0" />
              20개씩 묶어 서로 연결하기
            </label>
            {result && <Notice tone="info">{result}</Notice>}
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" disabled={isBusy} onClick={generate}>{isBusy ? '처리 중' : `테스트 노드 ${count || 0}개 생성`}</Button>
              <Button variant="danger-ghost" disabled={isBusy} onClick={removeAll}>테스트 노드 전체 삭제</Button>
            </div>
          </>
        )}

        {tab === 'feedback' && (
          <>
            {refreshBar('사용자가 보낸 의견입니다. 상태를 바꾸면 바로 저장됩니다.')}
            {!isLoading && !error && feedback.length === 0 && <p className="py-8 text-center text-soft">접수된 피드백이 없습니다.</p>}
            <ul className={feedback.length ? 'border-t border-line' : ''}>
              {feedback.map(entry => (
                <li key={entry.id} className="border-b border-line py-4">
                  <p className="flex flex-wrap items-baseline gap-x-3 text-sm"><span className="font-semibold">{entry.reporter_name}</span><span className="text-xs tabular-nums text-muted">{formatKoreanDateTime(entry.created_at)}</span></p>
                  <p className="mt-1.5 max-w-[70ch] whitespace-pre-wrap break-words">{entry.message}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="mr-1 text-sm text-soft">{FEEDBACK_STATUS[entry.status]}</span>
                    {entry.status !== 'reviewing' && <Button onClick={() => void updateStatus(entry.id, 'reviewing')}>확인 중으로</Button>}
                    {entry.status !== 'resolved' && <Button onClick={() => void updateStatus(entry.id, 'resolved')}>처리 완료로</Button>}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}

        {tab === 'deletions' && (
          <>
            {refreshBar('최근 삭제된 일반 문서를 300건까지 보여 줍니다. 테스트 노드 일괄 삭제는 제외됩니다.')}
            {!isLoading && !error && deletions.length === 0 && <p className="py-8 text-center text-soft">삭제된 문서가 없습니다.</p>}
            <ul className={deletions.length ? 'border-t border-line' : ''}>
              {deletions.map(entry => (
                <li key={entry.id} className="flex flex-col gap-x-6 gap-y-1 border-b border-line py-3 sm:flex-row sm:items-center">
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{entry.term_title}</span><span className="block truncate text-xs text-muted">{entry.term_slug}</span></span>
                  <span className="text-sm text-soft">{entry.deleted_by_name}</span>
                  <time className="text-sm tabular-nums text-muted">{formatKoreanDateTime(entry.deleted_at)}</time>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}

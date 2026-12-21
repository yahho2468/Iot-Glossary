import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { ApiError, getErrorMessage, requestApi, type ApiOptions } from './lib/api'
import {
  buildCategoryColorMap, compareNewest, extractWikiLinkedSlugs, normalizeTerm, parseTags,
  type AppUser, type Link, type Node, type TermDetail,
} from './lib/document'
import { useJiraIssues } from './lib/useJiraIssues'
import { AdminView } from './components/AdminView'
import { DetailView, RelatedPanel } from './components/DetailView'
import { AuthDialog, CreateDialog, DeleteDialog, FeedbackDialog, HistoryDialog, InsertTemplateDialog, SettingsDialog } from './components/dialogs'
import type { EditFocus, EditorHandle } from './components/DocumentEditor'
import { EditView, type Draft } from './components/EditView'
import { GraphDialog } from './components/GraphDialog'
import { HomeView } from './components/HomeView'
import { ListView, type ListFilter } from './components/ListView'
import { SearchBox } from './components/SearchBox'
import { Sidebar } from './components/Sidebar'
import { Button, Dialog, Icon, IconButton } from './components/ui'

type View = 'home' | 'list' | 'detail' | 'edit' | 'admin'
type OpenDialog =
  | { type: 'create'; title: string; category: string }
  | { type: 'graph'; scope: 'all' | 'list' | 'document' }
  | { type: 'history' | 'delete' | 'feedback' | 'settings' | 'templates' }

const EMPTY_FILTER: ListFilter = { query: '', categories: [], tags: [], sort: 'newest', limit: 50 }
const HISTORY_MAX_KEY = 'iot_glossary_history_max_index'

// 저장소 사용이 막힌 환경에서도 화면은 동작해야 하므로 읽기와 쓰기 실패를 무시한다.
const readStorage = (key: string) => { try { return localStorage.getItem(key) } catch { return null } }
const writeStorage = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch { /* 이번 화면에서만 적용된다. */ }
}
const readRecentSlugs = () => {
  try {
    const saved: unknown = JSON.parse(readStorage('iot_recent_slugs') || '[]')
    return Array.isArray(saved) ? saved.filter((slug): slug is string => typeof slug === 'string').slice(0, 5) : []
  } catch { return [] }
}
const countValues = (values: string[]) => {
  const counts = new Map<string, number>()
  values.forEach(value => counts.set(value, (counts.get(value) || 0) + 1))
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name, 'ko'))
}
const getNodeId = (value: number | Node) => typeof value === 'object' ? value.id : value

// 서버의 linked_slugs에는 양방향 연결이 섞여 있다. 본문에서 나간 링크를 빼면 다른 문서에서 들어온 링크만 남는다.
const getIncomingSlugs = (term: TermDetail | undefined, terms: TermDetail[]) => {
  if (!term) return []
  const outgoing = new Set(extractWikiLinkedSlugs(term.content, terms, term.slug))
  return (term.linked_slugs || []).filter(slug => !outgoing.has(slug))
}

export default function App() {
  const mainRef = useRef<HTMLElement | null>(null)
  const editorRef = useRef<EditorHandle | null>(null)
  const listScrollRef = useRef(0)
  const detailRequestRef = useRef(0)
  const taskBusyRef = useRef(false)
  const historyIndexRef = useRef(0)
  const maxHistoryIndexRef = useRef(0)
  const lastHistoryKeyRef = useRef('home:')
  const ignoreNextPopRef = useRef(false)

  const [nodes, setNodes] = useState<Node[]>([])
  const [links, setLinks] = useState<Link[]>([])
  const [allTerms, setAllTerms] = useState<TermDetail[]>([])
  const [loadStatus, setLoadStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  const [view, setView] = useState<View>('home')
  const [previousView, setPreviousView] = useState<'home' | 'list'>('home')
  const [selectedTerm, setSelectedTerm] = useState<TermDetail | null>(null)
  const [canGoBack, setCanGoBack] = useState(false)
  const [canGoForward, setCanGoForward] = useState(false)
  const [recentSlugs, setRecentSlugs] = useState(readRecentSlugs)
  const [listFilter, setListFilter] = useState(EMPTY_FILTER)

  const [draft, setDraft] = useState<Draft | null>(null)
  const [savedDraft, setSavedDraft] = useState<Draft | null>(null)
  const [editFocus, setEditFocus] = useState<EditFocus | null>(null)
  const [liveContent, setLiveContent] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  const [authToken, setAuthToken] = useState(() => readStorage('iot_auth_token') || '')
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null)
  const [authMessage, setAuthMessage] = useState<string | null>(null)
  const [dialog, setDialog] = useState<OpenDialog | null>(null)
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [toast, setToast] = useState<{ kind: 'error' | 'success'; message: string } | null>(null)
  const [isDarkMode, setIsDarkMode] = useState(() => readStorage('iot_theme') === 'dark')

  const api = (path: string, options: ApiOptions) => requestApi(path, { token: authToken, ...options })
  const showError = (message: string) => setToast({ kind: 'error', message })
  const closeDialog = () => setDialog(null)

  const colorMap = useMemo(() => buildCategoryColorMap(allTerms.map(term => term.category || '')), [allTerms])
  const getColor = useCallback((category?: string | null) => colorMap.get((category || '').trim()) || '#8a94a6', [colorMap])
  const categoryFacets = useMemo(() => countValues(allTerms.map(term => (term.category || '').trim()).filter(Boolean)), [allTerms])
  const tagFacets = useMemo(() => countValues(allTerms.flatMap(term => parseTags(term.tags))), [allTerms])
  const recentTerms = useMemo(() => recentSlugs.flatMap(slug => allTerms.find(term => term.slug === slug) || []), [recentSlugs, allTerms])

  // 같은 카테고리에서 자주 쓴 태그를 먼저 권한다.
  const suggestTags = (category: string, query: string, selected: string[]) => {
    const search = query.trim().toLocaleLowerCase()
    const taken = new Set(selected.map(tag => tag.toLocaleLowerCase()))
    const inCategory = new Map(countValues(allTerms.filter(term => category && term.category === category).flatMap(term => parseTags(term.tags))).map(({ name, count }) => [name, count]))
    return tagFacets
      .filter(({ name }) => !taken.has(name.toLocaleLowerCase()) && name.toLocaleLowerCase().includes(search))
      .sort((a, b) => (inCategory.get(b.name) || 0) - (inCategory.get(a.name) || 0) || b.count - a.count)
      .map(({ name }) => name)
  }
  const categoryTagContext = { categories: categoryFacets.map(({ name }) => name), suggestTags, getColor }

  const jiraIssues = useJiraIssues(view === 'edit' ? liveContent : view === 'detail' ? selectedTerm?.content || '' : '', authToken)

  // 테마: 다음 화면을 그리기 전에 적용한다.
  useLayoutEffect(() => {
    const theme = isDarkMode ? 'dark' : 'light'
    document.documentElement.dataset.appTheme = theme
    document.documentElement.style.colorScheme = theme
    writeStorage('iot_theme', theme)
  }, [isDarkMode])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), toast.kind === 'error' ? 7000 : 4000)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (!authToken) return
    let active = true
    requestApi('/api/auth/me', { token: authToken, fallback: '로그인 정보를 확인하지 못했습니다.' })
      .then(data => { if (active) setCurrentUser(data.user as AppUser) })
      .catch(error => {
        // 인터넷이 잠시 끊긴 것만으로 로그아웃시키지 않는다.
        if (!active || !(error instanceof ApiError) || error.status !== 401) return
        setAuthToken('')
        setCurrentUser(null)
        writeStorage('iot_auth_token', null)
      })
    return () => { active = false }
  }, [authToken])

  const requireLogin = (message: string) => {
    if (currentUser || authToken) return true
    setAuthMessage(message)
    return false
  }

  // 문서 목록과 그래프 데이터를 불러온다. 데이터베이스가 준비되지 않은 첫 실행에서만 초기화를 요청하고 다시 시도한다.
  const loadTerms = async () => {
    const options = { fallback: '문서 목록을 불러오지 못했습니다.' }
    try {
      const data = await requestApi('/api/terms', options).catch(async error => {
        if (!(error instanceof ApiError)) throw error
        await requestApi('/api/init', { fallback: '데이터베이스를 준비하지 못했습니다.' })
        return requestApi('/api/terms', options)
      })
      setAllTerms((data.terms || []).map(normalizeTerm))
      setNodes(data.nodes || [])
      setLinks(data.links || [])
      setLoadStatus('ready')
    } catch (error) {
      setLoadStatus('error')
      showError(getErrorMessage(error, options.fallback))
    }
  }

  const retryLoad = () => { setLoadStatus('loading'); void loadTerms() }

  const rememberRecent = (slug: string) => {
    const next = [slug, ...recentSlugs.filter(item => item !== slug)].slice(0, 5)
    setRecentSlugs(next)
    writeStorage('iot_recent_slugs', JSON.stringify(next))
  }

  const hasUnsavedChanges = () => Boolean(view === 'edit' && draft && savedDraft && (
    editorRef.current?.isDirty() || draft.title !== savedDraft.title || draft.category !== savedDraft.category || draft.tags.join() !== savedDraft.tags.join()
  ))
  const confirmLeave = () => !hasUnsavedChanges() || window.confirm('저장하지 않은 내용이 있습니다. 저장하지 않고 나갈까요?')

  const goTo = (next: 'home' | 'list' | 'admin') => {
    if (!confirmLeave()) return false
    detailRequestRef.current++
    setDraft(null)
    setSelectedTerm(null)
    setView(next)
    setIsDrawerOpen(false)
    return true
  }

  // 목록에서 받아 둔 내용을 먼저 보여 주고, 서버의 최신 내용으로 조용히 바꾼다.
  const showTerm = async (slug: string) => {
    const request = ++detailRequestRef.current
    const show = (term: TermDetail) => {
      if (view === 'home' || view === 'list') setPreviousView(view)
      setSelectedTerm(term)
      setDraft(null)
      setView('detail')
      rememberRecent(slug)
    }
    const cached = allTerms.find(term => term.slug === slug)
    if (cached) show(cached)
    setIsDrawerOpen(false)
    setDialog(null)
    try {
      const data = await requestApi(`/api/terms/${encodeURIComponent(slug)}`, { fallback: '문서를 불러오지 못했습니다.' })
      if (request !== detailRequestRef.current || !data.term) return
      if (cached) setSelectedTerm(normalizeTerm(data.term))
      else show(normalizeTerm(data.term))
    } catch (error) {
      if (request === detailRequestRef.current) showError(getErrorMessage(error, '문서를 불러오지 못했습니다.'))
    }
  }
  const openTerm = (slug: string) => { if (confirmLeave()) void showTerm(slug) }

  const openList = (category?: string) => {
    if (!goTo('list')) return
    listScrollRef.current = 0
    setListFilter({ ...EMPTY_FILTER, categories: category ? [category] : [] })
  }

  const start = useEffectEvent(() => {
    // 주소에 문서가 있으면 그 문서를 첫 화면으로 삼는다.
    const slug = new URLSearchParams(window.location.search).get('term') || ''
    const index = Number(window.history.state?.historyIndex) || 0
    let maxIndex = index
    if (window.history.state?.iotGlossary) {
      try { maxIndex = Math.max(index, Number(sessionStorage.getItem(HISTORY_MAX_KEY)) || 0) } catch { /* 앞으로 가기만 꺼진다. */ }
    }
    historyIndexRef.current = index
    maxHistoryIndexRef.current = maxIndex
    lastHistoryKeyRef.current = slug ? `detail:${slug}` : 'home:'
    window.history.replaceState({ iotGlossary: true, view: slug ? 'detail' : 'home', slug, historyIndex: index }, '', window.location.pathname + window.location.search)
    setCanGoBack(index > 0)
    setCanGoForward(index < maxIndex)
    void loadTerms()
    if (slug) void showTerm(slug)
  })

  const handlePopState = useEffectEvent((event: PopStateEvent) => {
    if (ignoreNextPopRef.current) { ignoreNextPopRef.current = false; return }
    const route = event.state?.iotGlossary ? event.state : { view: 'home', slug: '', historyIndex: 0 }
    const nextIndex = Number(route.historyIndex) || 0
    if (!confirmLeave()) {
      ignoreNextPopRef.current = true
      window.history.go(historyIndexRef.current - nextIndex)
      return
    }
    historyIndexRef.current = nextIndex
    setCanGoBack(nextIndex > 0)
    setCanGoForward(nextIndex < maxHistoryIndexRef.current)
    setDialog(null)
    setIsDrawerOpen(false)
    // 편집 화면은 되살리지 않고 저장된 문서로 보낸다.
    if ((route.view === 'detail' || route.view === 'edit') && route.slug) {
      lastHistoryKeyRef.current = `detail:${route.slug}`
      if (route.view === 'edit') window.history.replaceState({ ...route, view: 'detail' }, '')
      if (view !== 'detail' || selectedTerm?.slug !== route.slug) void showTerm(String(route.slug))
      return
    }
    const next = route.view === 'list' || (route.view === 'admin' && currentUser?.role === 'admin') ? route.view : 'home'
    lastHistoryKeyRef.current = `${next}:`
    detailRequestRef.current++
    setDraft(null)
    setSelectedTerm(null)
    setView(next)
  })

  const handleShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (event.ctrlKey && event.key === 'Delete' && view === 'detail' && selectedTerm && !dialog && authMessage === null) {
      event.preventDefault()
      if (requireLogin('문서를 삭제하려면 로그인해 주세요.')) setDialog({ type: 'delete' })
    }
  })
  const handleBeforeUnload = useEffectEvent((event: BeforeUnloadEvent) => { if (hasUnsavedChanges()) event.preventDefault() })

  useEffect(() => {
    start()
    const popState = (event: PopStateEvent) => handlePopState(event)
    const keyDown = (event: KeyboardEvent) => handleShortcut(event)
    const beforeUnload = (event: BeforeUnloadEvent) => handleBeforeUnload(event)
    window.addEventListener('popstate', popState)
    window.addEventListener('keydown', keyDown)
    window.addEventListener('beforeunload', beforeUnload)
    return () => {
      window.removeEventListener('popstate', popState)
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('beforeunload', beforeUnload)
    }
  }, [])

  // 화면이 바뀌면 브라우저 방문 기록에 남겨 뒤로 가기가 동작하게 한다.
  const routeSlug = view === 'detail' ? selectedTerm?.slug || '' : view === 'edit' && draft && !draft.isNew ? draft.slug : ''
  useEffect(() => {
    const key = `${view}:${routeSlug}`
    const lastKey = lastHistoryKeyRef.current
    if (lastKey === key) return
    lastHistoryKeyRef.current = key
    // 수정을 마치면 편집 화면 기록을 남기지 않고 원래 문서 기록으로 돌아간다.
    if (view === 'detail' && lastKey === `edit:${routeSlug}`) { window.history.back(); return }
    const url = routeSlug ? `?term=${encodeURIComponent(routeSlug)}` : window.location.pathname
    const isDraftSaved = view === 'detail' && lastKey === 'edit:'
    if (!isDraftSaved) {
      historyIndexRef.current++
      maxHistoryIndexRef.current = historyIndexRef.current
    }
    const state = { iotGlossary: true, view, slug: routeSlug, historyIndex: historyIndexRef.current }
    if (isDraftSaved) window.history.replaceState(state, '', url)
    else window.history.pushState(state, '', url)
    try { sessionStorage.setItem(HISTORY_MAX_KEY, String(maxHistoryIndexRef.current)) } catch { /* 새로 고친 뒤 앞으로 가기만 꺼진다. */ }
    setCanGoBack(historyIndexRef.current > 0)
    setCanGoForward(historyIndexRef.current < maxHistoryIndexRef.current)
  }, [view, routeSlug])

  useEffect(() => {
    const title = view === 'detail' ? selectedTerm?.title : view === 'edit' ? draft?.title : view === 'list' ? '모든 문서' : ''
    document.title = title ? `${title} | IoT Glossary` : 'IoT Glossary'
  }, [view, selectedTerm?.title, draft?.title])

  // 문서를 열면 맨 위부터, 목록으로 돌아오면 보던 위치부터 보여 준다.
  useLayoutEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = view === 'list' ? listScrollRef.current : 0
  }, [view, routeSlug])

  const startEditing = (next: Draft) => {
    detailRequestRef.current++
    setSavedDraft(next)
    setDraft(next)
    setLiveContent(next.content)
    setDialog(null)
    setView('edit')
  }

  const editSelectedTerm = (focus: EditFocus | null = null) => {
    if (!selectedTerm || !requireLogin('문서를 수정하려면 로그인해 주세요.')) return
    setEditFocus(focus)
    startEditing({ slug: selectedTerm.slug, title: selectedTerm.title, content: selectedTerm.content, category: selectedTerm.category || '', tags: parseTags(selectedTerm.tags), isNew: false })
  }

  const openCreate = (title = '') => {
    if (!requireLogin('새 문서를 만들려면 로그인해 주세요.')) return
    const category = view === 'list' && listFilter.categories.length === 1 ? listFilter.categories[0] : view === 'detail' ? selectedTerm?.category || '' : ''
    setDialog({ type: 'create', title, category })
  }

  const createDraft = ({ title, category, tags, content }: { title: string; category: string; tags: string[]; content: string }) => {
    if (!confirmLeave()) return
    if (view === 'home' || view === 'list') setPreviousView(view)
    const base = title.toLowerCase().replace(/[^a-z0-9가-힣]+/g, '-').replace(/^-+|-+$/g, '') || 'term'
    // 서버에는 처음 저장할 때 만든다. 쓰다 취소해도 빈 문서가 남지 않는다.
    setEditFocus(null)
    startEditing({ slug: `${base}-${Date.now()}`, title, content, category, tags, isNew: true })
  }

  const cancelEditing = () => {
    if (!draft || !confirmLeave()) return
    setDraft(null)
    if (!draft.isNew) { setView('detail'); return }
    // 저장하지 않은 새 문서는 방문 기록에서도 지우고 만들기 전 화면으로 돌아간다.
    lastHistoryKeyRef.current = selectedTerm ? `detail:${selectedTerm.slug}` : `${previousView}:`
    setView(selectedTerm ? 'detail' : previousView)
    window.history.back()
  }

  const saveTerm = async (term: { slug: string; title: string; content: string; category: string; tags: string[] }) => {
    const linkedSlugs = extractWikiLinkedSlugs(term.content, allTerms, term.slug)
    const data = await api('/api/terms', { method: 'POST', body: { ...term, category: term.category.trim() || null, linked_slugs: linkedSlugs }, fallback: '문서를 저장하지 못했습니다.' })
    const existing = allTerms.find(item => item.slug === term.slug)
    const saved = normalizeTerm({
      ...existing, ...term, id: existing?.id ?? 0,
      linked_slugs: [...new Set([...linkedSlugs, ...getIncomingSlugs(existing, allTerms)])],
      editor_name: data.editor_name || currentUser?.display_name, updated_at: new Date().toISOString(),
    })
    setAllTerms(current => existing ? current.map(item => item.slug === saved.slug ? saved : item) : [saved, ...current])
    void loadTerms()
    return saved
  }

  const saveDraft = async () => {
    if (!draft || isSaving || !requireLogin('문서를 저장하려면 로그인해 주세요. 쓰던 내용은 그대로 있습니다.')) return
    if (!draft.title.trim()) { showError('제목을 입력한 뒤 저장해 주세요.'); return }
    setIsSaving(true)
    try {
      const saved = await saveTerm({ slug: draft.slug, title: draft.title.trim(), content: editorRef.current?.getContent() ?? draft.content, category: draft.category, tags: draft.tags })
      detailRequestRef.current++
      setSelectedTerm(saved)
      setDraft(null)
      setView('detail')
      rememberRecent(saved.slug)
    } catch (error) {
      showError(getErrorMessage(error, '문서를 저장하지 못했습니다.'))
    } finally { setIsSaving(false) }
  }

  const toggleTask = async (lineIndex: number, isDone: boolean, undo: () => void) => {
    if (!selectedTerm) return
    const before = selectedTerm
    const lines = before.content.replace(/\r\n?/g, '\n').split('\n')
    const match = lines[lineIndex]?.match(/^(\s*(?:[-*+]|\d+[.)])\s+\[)[ xX](\]\s+.*)$/)
    if (taskBusyRef.current || !match || !requireLogin('할 일 상태를 저장하려면 로그인해 주세요.')) { undo(); return }
    lines[lineIndex] = `${match[1]}${isDone ? 'x' : ' '}${match[2]}`
    const content = lines.join('\n')
    taskBusyRef.current = true
    detailRequestRef.current++
    setSelectedTerm({ ...before, content })
    try {
      const saved = await saveTerm({ slug: before.slug, title: before.title, content, category: before.category || '', tags: parseTags(before.tags) })
      setSelectedTerm(current => current?.slug === saved.slug ? saved : current)
    } catch (error) {
      setSelectedTerm(current => current?.slug === before.slug ? before : current)
      showError(getErrorMessage(error, '할 일 상태를 저장하지 못했습니다.'))
    } finally { taskBusyRef.current = false }
  }

  const openDelete = () => { if (requireLogin('문서를 삭제하려면 로그인해 주세요.')) setDialog({ type: 'delete' }) }
  const deleteSelectedTerm = async () => {
    if (!selectedTerm) return
    const { slug, title } = selectedTerm
    await api(`/api/terms/${encodeURIComponent(slug)}`, { method: 'DELETE', fallback: '문서를 삭제하지 못했습니다.' })
    setAllTerms(current => current.filter(term => term.slug !== slug))
    setDialog(null)
    goTo(previousView)
    setToast({ kind: 'success', message: `‘${title}’ 문서를 삭제했습니다.` })
    void loadTerms()
  }

  const openFeedback = () => {
    setIsDrawerOpen(false)
    if (requireLogin('피드백을 보내려면 로그인해 주세요.')) setDialog({ type: 'feedback' })
  }
  const logout = () => {
    if (!confirmLeave()) return
    void api('/api/auth/logout', { method: 'POST', fallback: '' }).catch(() => {})
    setAuthToken('')
    setCurrentUser(null)
    writeStorage('iot_auth_token', null)
    setIsDrawerOpen(false)
    if (view === 'admin' || view === 'edit') goTo('home')
  }

  const { query: listQuery, categories: listCategories, tags: listTags, sort: listSort } = listFilter
  const listTerms = useMemo(() => {
    const query = listQuery.trim().toLocaleLowerCase()
    const tags = listTags.map(tag => tag.toLocaleLowerCase())
    const found = allTerms.filter(term => {
      const termTags = parseTags(term.tags)
      return (listCategories.length === 0 || listCategories.includes((term.category || '').trim())) &&
        tags.every(tag => termTags.some(item => item.toLocaleLowerCase() === tag)) &&
        (!query || [term.title, term.slug, term.category || '', term.content.slice(0, 500), ...termTags].join(' ').toLocaleLowerCase().includes(query))
    })
    return found.sort(listSort === 'title' ? (a, b) => a.title.localeCompare(b.title, 'ko') : listSort === 'oldest' ? (a, b) => compareNewest(b, a) : compareNewest)
  }, [allTerms, listQuery, listCategories, listTags, listSort])

  // 지금 보고 있거나 쓰고 있는 문서와 직접 이어진 문서들. 쓰는 중에는 [[링크]]를 적는 대로 바뀐다.
  const activeSlug = view === 'edit' ? draft?.slug || '' : view === 'detail' ? selectedTerm?.slug || '' : ''
  const activeTitle = (view === 'edit' ? draft?.title : selectedTerm?.title) || ''
  const activeCategory = (view === 'edit' ? draft?.category : selectedTerm?.category) || ''
  const linkedKey = useMemo(() => {
    if (!activeSlug) return ''
    const listed = allTerms.find(term => term.slug === activeSlug)
    const linked = view === 'edit'
      ? [...extractWikiLinkedSlugs(liveContent, allTerms, activeSlug), ...getIncomingSlugs(listed, allTerms)]
      : (listed || selectedTerm)?.linked_slugs || []
    return [...new Set(linked)].join('\n')
  }, [view, activeSlug, selectedTerm, liveContent, allTerms])
  const relatedGraph = useMemo(() => {
    if (!activeSlug) return { nodes: [], links: [] }
    const linkedSlugs = new Set(linkedKey.split('\n').filter(Boolean))
    const active: Node = { ...(nodes.find(node => node.slug === activeSlug) || { id: -1, slug: activeSlug }), title: activeTitle, category: activeCategory }
    const related = nodes.filter(node => linkedSlugs.has(node.slug) && node.slug !== activeSlug)
    const relatedIds = new Set(related.map(node => node.id))
    return {
      nodes: [active, ...related],
      links: [
        ...related.map(node => ({ source: active.id, target: node.id })),
        ...links.filter(link => relatedIds.has(getNodeId(link.source)) && relatedIds.has(getNodeId(link.target))),
      ],
    }
  }, [activeSlug, activeTitle, activeCategory, linkedKey, nodes, links])

  const graphScope = dialog?.type === 'graph' ? dialog.scope : null
  const dialogGraph = useMemo(() => {
    if (graphScope === 'document') return relatedGraph
    if (graphScope !== 'list') return { nodes, links }
    const slugs = new Set(listTerms.map(term => term.slug))
    const visible = nodes.filter(node => slugs.has(node.slug))
    const ids = new Set(visible.map(node => node.id))
    return { nodes: visible, links: links.filter(link => ids.has(getNodeId(link.source)) && ids.has(getNodeId(link.target))) }
  }, [graphScope, nodes, links, listTerms, relatedGraph])

  const sidebar = (
    <Sidebar
      view={view}
      activeSlug={activeSlug}
      categories={categoryFacets}
      selectedCategories={listCategories}
      recentTerms={recentTerms}
      user={currentUser}
      isDarkMode={isDarkMode}
      getColor={getColor}
      onHome={() => goTo('home')}
      onList={openList}
      onGraph={() => { setIsDrawerOpen(false); setDialog({ type: 'graph', scope: 'all' }) }}
      onOpenTerm={openTerm}
      onFeedback={openFeedback}
      onAdmin={() => goTo('admin')}
      onLogin={() => { setIsDrawerOpen(false); setAuthMessage('') }}
      onLogout={logout}
      onToggleDarkMode={() => setIsDarkMode(value => !value)}
    />
  )

  return (
    <div className="app-shell flex h-dvh w-full overflow-hidden bg-page font-sans text-ink">
      <div className="hidden w-[250px] shrink-0 border-r border-line bg-rail lg:block">{sidebar}</div>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[62px] shrink-0 items-center gap-1.5 border-b border-line px-3 sm:gap-2 lg:px-7">
          <IconButton icon="menu" label="메뉴" onClick={() => setIsDrawerOpen(true)} className="lg:hidden" />
          <div className="-ml-2 hidden items-center sm:flex">
            <IconButton icon="back" label="뒤로" disabled={!canGoBack} onClick={() => window.history.back()} />
            <IconButton icon="forward" label="앞으로" disabled={!canGoForward} onClick={() => window.history.forward()} />
          </div>
          <SearchBox terms={allTerms} getColor={getColor} onOpen={openTerm} onCreate={openCreate} />
          <Button variant="primary" icon="plus" onClick={() => openCreate()} aria-label="새 문서" className="ml-auto max-sm:w-11 max-sm:px-0"><span className="max-sm:hidden">새 문서</span></Button>
        </header>

        <main ref={mainRef} className="relative min-h-0 flex-1 overflow-y-auto" onScroll={event => { if (view === 'list') listScrollRef.current = event.currentTarget.scrollTop }}>
          {view === 'home' && (
            <HomeView terms={allTerms} recentTerms={recentTerms} categories={categoryFacets} status={loadStatus} getColor={getColor} onOpen={openTerm} onList={openList} onCreate={() => openCreate()} onRetry={retryLoad} />
          )}
          {view === 'list' && (
            <ListView
              terms={listTerms}
              status={loadStatus}
              onRetry={retryLoad}
              filter={listFilter}
              onFilterChange={change => setListFilter(current => ({ ...current, limit: 50, ...change }))}
              categories={categoryFacets}
              tags={tagFacets}
              getColor={getColor}
              onOpen={openTerm}
              onOpenGraph={() => setDialog({ type: 'graph', scope: 'list' })}
            />
          )}
          {view === 'admin' && currentUser?.role === 'admin' && <AdminView api={api} onDataChange={loadTerms} />}
          {((view === 'detail' && selectedTerm) || (view === 'edit' && draft)) && (
            <div className={`mx-auto grid w-full max-w-[820px] grid-cols-1 gap-x-14 gap-y-10 px-4 pb-16 sm:px-8 xl:max-w-[1150px] xl:grid-cols-[minmax(0,1fr)_310px] ${view === 'detail' ? 'pt-6 sm:pt-9' : ''}`}>
              {view === 'edit' && draft ? (
                <EditView
                  draft={draft}
                  editorRef={editorRef}
                  liveContent={liveContent}
                  initialFocus={editFocus}
                  terms={allTerms}
                  jiraIssues={jiraIssues}
                  isSaving={isSaving}
                  getColor={getColor}
                  onTitleChange={title => setDraft({ ...draft, title })}
                  onContentChange={setLiveContent}
                  onSave={() => void saveDraft()}
                  onCancel={cancelEditing}
                  onOpenTemplates={() => setDialog({ type: 'templates' })}
                  onOpenSettings={() => setDialog({ type: 'settings' })}
                  onError={showError}
                />
              ) : selectedTerm && (
                <DetailView
                  term={selectedTerm}
                  terms={allTerms}
                  jiraIssues={jiraIssues}
                  getColor={getColor}
                  onOpen={openTerm}
                  onOpenCategory={openList}
                  canEdit={Boolean(currentUser || authToken)}
                  onEdit={editSelectedTerm}
                  onHistory={() => { if (requireLogin('변경 이력을 보려면 로그인해 주세요.')) setDialog({ type: 'history' }) }}
                  onDelete={openDelete}
                  onToggleTask={(lineIndex, isDone, undo) => void toggleTask(lineIndex, isDone, undo)}
                />
              )}
              <div className={view === 'edit' ? 'xl:pt-7' : ''}>
                <div className="xl:sticky xl:top-7">
                  <RelatedPanel nodes={relatedGraph.nodes} links={relatedGraph.links} activeSlug={activeSlug} getColor={getColor} onOpen={openTerm} onExpand={() => setDialog({ type: 'graph', scope: 'document' })} />
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {isDrawerOpen && <Dialog drawer title="메뉴" onClose={() => setIsDrawerOpen(false)}>{sidebar}</Dialog>}

      {dialog?.type === 'create' && <CreateDialog initialTitle={dialog.title} initialCategory={dialog.category} terms={allTerms} onCreate={createDraft} onOpenTerm={openTerm} onClose={closeDialog} {...categoryTagContext} />}
      {dialog?.type === 'settings' && draft && (
        <SettingsDialog category={draft.category} tags={draft.tags} onApply={(category, tags) => { setDraft({ ...draft, category, tags }); closeDialog() }} onClose={closeDialog} {...categoryTagContext} />
      )}
      {dialog?.type === 'templates' && (
        <InsertTemplateDialog
          onInsert={markdown => {
            // 대화상자가 떠 있는 동안에는 편집기에 초점을 줄 수 없어 먼저 닫는다.
            flushSync(closeDialog)
            editorRef.current?.insertMarkdown(markdown)
          }}
          onClose={closeDialog}
        />
      )}
      {graphScope && <GraphDialog nodes={dialogGraph.nodes} links={dialogGraph.links} terms={allTerms} activeSlug={activeSlug} getColor={getColor} onOpen={openTerm} onClose={closeDialog} />}
      {dialog?.type === 'history' && selectedTerm && <HistoryDialog api={api} term={selectedTerm} onClose={closeDialog} />}
      {dialog?.type === 'delete' && selectedTerm && <DeleteDialog term={selectedTerm} onDelete={deleteSelectedTerm} onClose={closeDialog} />}
      {dialog?.type === 'feedback' && <FeedbackDialog api={api} onSent={() => { closeDialog(); setToast({ kind: 'success', message: '피드백을 보냈습니다. 고맙습니다.' }) }} onClose={closeDialog} />}
      {authMessage !== null && (
        <AuthDialog
          message={authMessage}
          onLogin={(token, user) => {
            setAuthToken(token)
            setCurrentUser(user)
            writeStorage('iot_auth_token', token)
            setAuthMessage(null)
          }}
          onClose={() => setAuthMessage(null)}
        />
      )}

      {toast && (
        <div role={toast.kind === 'error' ? 'alert' : 'status'} className="fixed bottom-4 left-1/2 z-50 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2.5 rounded-xl border border-line bg-raised py-1.5 pl-4 pr-1.5 text-sm font-semibold shadow-popover sm:max-w-lg">
          <span className={toast.kind === 'error' ? 'text-danger' : 'text-success'}><Icon name={toast.kind === 'error' ? 'alert' : 'check'} /></span>
          <span className="min-w-0 break-words">{toast.message}</span>
          <IconButton icon="close" label="알림 닫기" onClick={() => setToast(null)} />
        </div>
      )}
    </div>
  )
}

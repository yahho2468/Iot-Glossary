import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState } from 'react'
import {
  JIRA_BASE_URL, createMarkdownCodeEditor, getTextBeforeEditorCaret, getVisibleBottom, hydrateMarkdownEditor, parseTags, serializeMarkdownEditor,
  type TermDetail,
} from '../lib/document'
import { readImageForDocument } from '../lib/image'
import { CategoryDot } from './ui'

export type EditorHandle = {
  getContent: () => string
  isDirty: () => boolean
  insertMarkdown: (markdown: string) => void
  insertImage: (file: File) => void
}

// 읽던 화면에서 누른 글. 편집을 시작할 때 그 줄로 커서를 옮긴다.
export type EditFocus = { text: string; order: number; isCode: boolean }

type DocumentEditorProps = {
  ref: React.Ref<EditorHandle>
  initialContent: string
  initialFocus: EditFocus | null
  terms: TermDetail[]
  selfSlug: string
  isHidden: boolean
  getColor: (category?: string | null) => string
  onChange: (content: string) => void
  onSave: () => void
  onOpenTemplates: () => void
  onError: (message: string) => void
}

type SlashCommand = { key: string; label: string; description: string; insert: string; caret: number }
type Menu = { kind: 'slash' | 'wiki'; query: string; top: number; left: number }

const SLASH_COMMANDS: SlashCommand[] = [
  { key: 'template', label: '템플릿', description: '준비된 틀 넣기', insert: '', caret: 0 },
  { key: 'h1', label: '제목 1', description: '큰 제목', insert: '# ', caret: 2 },
  { key: 'h2', label: '제목 2', description: '중간 제목', insert: '## ', caret: 3 },
  { key: 'h3', label: '제목 3', description: '작은 제목', insert: '### ', caret: 4 },
  { key: 'ul', label: '글머리 기호', description: '순서 없는 목록', insert: '- ', caret: 2 },
  { key: 'ol', label: '번호 목록', description: '순서 있는 목록', insert: '1. ', caret: 3 },
  { key: 'task', label: '할 일 목록', description: '체크박스 항목', insert: '- [ ] ', caret: 6 },
  { key: 'table', label: '표', description: '두 칸짜리 표', insert: '', caret: 0 },
  { key: 'codeblock', label: '코드 블록', description: '구문 색이 있는 코드', insert: '', caret: 0 },
  { key: 'quote', label: '인용문', description: '인용 문단', insert: '> ', caret: 2 },
  { key: 'bold', label: '굵게', description: '강조 텍스트', insert: '**굵게**', caret: 2 },
  { key: 'italic', label: '기울임', description: '기울인 텍스트', insert: '*기울임*', caret: 1 },
  { key: 'strike', label: '취소선', description: '취소선 텍스트', insert: '~~취소선~~', caret: 2 },
  { key: 'code', label: '인라인 코드', description: '짧은 코드', insert: '`코드`', caret: 1 },
  { key: 'link', label: '링크', description: '텍스트 링크', insert: '[링크 텍스트](https://)', caret: 1 },
  { key: 'divider', label: '구분선', description: '수평 구분선', insert: '---', caret: 3 },
]
const SLASH_PATTERN = /^\/([a-z0-9가-힣ㄱ-ㅎㅏ-ㅣ-]*)$/i
const TABLE_MARKDOWN = '| 항목 | 값 |\n| --- | --- |\n|  |  |\n'
// 기호를 뺀 글자만 남겨, 화면에 보이는 글과 Markdown 원문을 비교할 수 있게 한다.
const toPlain = (value: string) => value.replace(/^\s*\d+[.)]\s+/, '').replaceAll(`${JIRA_BASE_URL}/browse/`, '').replace(/\]\([^)]*\)/g, '').replace(/[^\p{L}\p{N}]/gu, '')
const findFocusNode = (editor: HTMLElement, focus: EditFocus) => {
  if (focus.isCode) return [...editor.querySelectorAll<HTMLElement>('[data-markdown-code-block="true"]')].filter(panel => panel.querySelector('textarea')?.value === focus.text)[focus.order]
  const start = toPlain(focus.text).slice(0, 12)
  if (!start) return undefined
  const lines = [...editor.childNodes].filter(node => node.nodeType === 3)
  const matches = lines.filter(node => toPlain(node.nodeValue || '').replace(/^x(?=\S)/, '').startsWith(start) || toPlain(node.nodeValue || '').startsWith(start))
  return matches[focus.order] || matches[0] || lines.find(node => toPlain(node.nodeValue || '').includes(start))
}
const CODE_PANEL = '[data-markdown-code-block="true"]'

export const DocumentEditor = ({ ref, initialContent, initialFocus, terms, selfSlug, isHidden, getColor, onChange, onSave, onOpenTemplates, onError }: DocumentEditorProps) => {
  const editorRef = useRef<HTMLDivElement | null>(null)
  const rangeRef = useRef<Range | null>(null)
  const savedContentRef = useRef('')
  const changeTimerRef = useRef<number | undefined>(undefined)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [menuIndex, setMenuIndex] = useState(0)

  const menuQuery = menu?.query.trim().toLocaleLowerCase() || ''
  const slashOptions = menu?.kind === 'slash'
    ? SLASH_COMMANDS.filter(item => item.key.includes(menuQuery) || item.label.replaceAll(' ', '').includes(menuQuery))
    : []
  const wikiOptions = menu?.kind === 'wiki'
    ? terms.filter(term => term.slug !== selfSlug && (!menuQuery || [term.title, term.slug, term.category || '', ...parseTags(term.tags)].join(' ').toLocaleLowerCase().includes(menuQuery))).slice(0, 8)
    : []
  const optionCount = menu?.kind === 'wiki' ? wikiOptions.length : slashOptions.length
  const activeIndex = Math.min(menuIndex, Math.max(0, optionCount - 1))

  const getContent = () => editorRef.current ? serializeMarkdownEditor(editorRef.current) : initialContent

  // 편집기 커서를 기억해 버튼이나 대화상자를 거친 뒤에도 같은 자리에 넣는다.
  const rememberSelection = () => {
    const editor = editorRef.current
    const selection = window.getSelection()
    if (!editor || !selection || selection.rangeCount === 0) return
    const range = selection.getRangeAt(0)
    if (editor.contains(range.commonAncestorContainer)) rangeRef.current = range.cloneRange()
  }

  // 글자마다 전체 화면을 다시 계산하지 않도록 입력이 잠시 멈췄을 때만 바깥에 알린다.
  const reportChange = () => {
    rememberSelection()
    window.clearTimeout(changeTimerRef.current)
    changeTimerRef.current = window.setTimeout(() => onChange(getContent()), 300)
  }

  const placeCaret = (range: Range) => {
    const editor = editorRef.current
    // 브라우저는 맨 끝의 줄바꿈 하나를 빈 줄로 보여 주지 않는다. 하나를 더 두어야 새 줄에 커서가 놓인다.
    if (editor?.contains(range.startContainer) && getTextBeforeEditorCaret(editor, range).endsWith('\n')) {
      const rest = range.cloneRange()
      rest.setEnd(editor, editor.childNodes.length)
      const isLast = ![...rest.cloneContents().childNodes].some(node => node.nodeType !== 3 || node.nodeValue)
      if (isLast) editor.append(document.createElement('br'))
    }
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    rangeRef.current = range.cloneRange()
  }

  const insertNode = (node: globalThis.Node) => {
    const editor = editorRef.current
    if (!editor) return
    editor.focus()
    const selection = window.getSelection()
    const liveRange = selection?.rangeCount ? selection.getRangeAt(0) : null
    let range = liveRange && editor.contains(liveRange.commonAncestorContainer) ? liveRange.cloneRange() : rangeRef.current?.cloneRange() || null
    if (!range || !editor.contains(range.commonAncestorContainer)) {
      range = document.createRange()
      range.selectNodeContents(editor)
      range.collapse(false)
    }
    range.deleteContents()
    const lastNode = node.nodeType === 11 ? node.lastChild : node
    range.insertNode(node)
    if (lastNode?.nodeType === 3) range.setStart(lastNode, (lastNode as Text).length)
    else if (lastNode?.parentNode) range.setStartAfter(lastNode)
    else range.selectNodeContents(editor)
    range.collapse(true)
    placeCaret(range)
    reportChange()
  }

  const insertText = (value: string) => {
    const fragment = document.createDocumentFragment()
    value.replace(/\r\n?/g, '\n').split('\n').forEach((part, index) => {
      if (index > 0) fragment.append(document.createElement('br'))
      if (part) fragment.append(document.createTextNode(part))
    })
    if (fragment.childNodes.length) insertNode(fragment)
  }

  // 코드 블록까지 편집 가능한 모양으로 바꿔 커서 자리에 넣는다.
  const insertMarkdown = (markdown: string) => {
    const editor = editorRef.current
    if (!editor) return
    if (!getContent().trim()) {
      hydrateMarkdownEditor(editor, markdown)
      editor.focus()
      const range = document.createRange()
      range.setStart(editor, 0)
      placeCaret(range)
      reportChange()
      return
    }
    const range = rangeRef.current && editor.contains(rangeRef.current.commonAncestorContainer) ? rangeRef.current : null
    const before = range ? getTextBeforeEditorCaret(editor, range) : getContent()
    const holder = document.createElement('div')
    hydrateMarkdownEditor(holder, `${before && !before.endsWith('\n') ? '\n\n' : ''}${markdown}`)
    const fragment = document.createDocumentFragment()
    fragment.append(...holder.childNodes)
    insertNode(fragment)
  }

  const insertImage = async (file: File, altText = file.name) => {
    try {
      const image = document.createElement('img')
      image.src = await readImageForDocument(file)
      image.alt = altText.replace(/[[\]]/g, '')
      insertNode(image)
    } catch (error) {
      onError(error instanceof Error ? error.message : '이미지를 읽지 못했습니다.')
    }
  }

  useImperativeHandle(ref, () => ({
    getContent,
    isDirty: () => getContent() !== savedContentRef.current,
    insertMarkdown,
    insertImage: (file: File) => void insertImage(file),
  }))

  // 자동완성 중인 글자만 새 내용으로 바꾼다.
  const replaceToken = (textNode: Text, start: number, end: number, node: globalThis.Node, caretOffset?: number) => {
    const parent = textNode.parentNode
    if (!parent) return
    const value = textNode.nodeValue || ''
    const suffix = value.slice(end)
    const fragment = document.createDocumentFragment()
    if (start > 0) fragment.append(document.createTextNode(value.slice(0, start)))
    fragment.append(node)
    const suffixNode = suffix ? document.createTextNode(suffix) : null
    if (suffixNode) fragment.append(suffixNode)
    parent.replaceChild(fragment, textNode)
    const range = document.createRange()
    if (caretOffset !== undefined && node.nodeType === 3) range.setStart(node, Math.min(caretOffset, (node as Text).length))
    else if (suffixNode) range.setStart(suffixNode, 0)
    else range.setStartAfter(node)
    range.collapse(true)
    placeCaret(range)
    reportChange()
  }

  const getCaretText = () => {
    const editor = editorRef.current
    const selection = window.getSelection()
    if (!editor || !selection || selection.rangeCount === 0 || !selection.isCollapsed) return null
    const range = selection.getRangeAt(0)
    if (range.startContainer.nodeType !== 3 || !editor.contains(range.startContainer)) return null
    const textNode = range.startContainer as Text
    return { range, textNode, before: (textNode.nodeValue || '').slice(0, range.startOffset) }
  }

  // 커서 앞 글자가 '/명령'이나 '[[제목'이면 자동완성 목록을 연다.
  const updateMenu = () => {
    const caret = getCaretText()
    const slash = caret?.before.slice(caret.before.lastIndexOf('\n') + 1).match(SLASH_PATTERN)
    const openIndex = caret?.before.lastIndexOf('[[') ?? -1
    const isWiki = Boolean(caret && openIndex >= 0 && !caret.before.slice(openIndex + 2).includes(']]'))
    if (!caret || (!slash && !isWiki)) { setMenu(null); return }
    const kind = slash ? 'slash' : 'wiki'
    const query = slash ? slash[1] : caret.before.slice(openIndex + 2)
    if (menu?.kind !== kind || menu.query !== query) setMenuIndex(0)
    const rect = caret.range.getBoundingClientRect()
    const height = 280
    setMenu({
      kind,
      query,
      left: Math.max(12, Math.min(rect.left, window.innerWidth - Math.min(340, window.innerWidth - 24) - 12)),
      top: getVisibleBottom() - rect.bottom > height + 16 ? rect.bottom + 6 : Math.max(12, rect.top - height - 6),
    })
  }

  const chooseOption = (index: number) => {
    const caret = getCaretText()
    if (!caret) return
    if (menu?.kind === 'wiki') {
      const term = wikiOptions[index]
      const openIndex = caret.before.lastIndexOf('[[')
      if (!term || openIndex < 0) return
      const label = `[[${term.title}]]`
      // 이미 닫는 괄호가 있으면 두 번 붙지 않게 함께 바꾼다.
      const after = (caret.textNode.nodeValue || '').slice(caret.range.startOffset)
      replaceToken(caret.textNode, openIndex, caret.range.startOffset + (after.startsWith(']]') ? 2 : 0), document.createTextNode(label), label.length)
    } else {
      const item = slashOptions[index]
      const lineStart = caret.before.lastIndexOf('\n') + 1
      if (!item || !SLASH_PATTERN.test(caret.before.slice(lineStart))) return
      if (item.key === 'codeblock') {
        const panel = createMarkdownCodeEditor()
        replaceToken(caret.textNode, lineStart, caret.range.startOffset, panel)
        panel.after(document.createElement('br'))
        panel.querySelector('textarea')?.focus()
      } else {
        replaceToken(caret.textNode, lineStart, caret.range.startOffset, document.createTextNode(item.insert), item.caret)
        if (item.key === 'table') insertText(TABLE_MARKDOWN)
        if (item.key === 'template') onOpenTemplates()
      }
    }
    setMenu(null)
  }

  // 목록과 인용문 안에서 줄을 바꾸면 다음 줄에도 같은 기호를 이어 준다. 빈 항목에서 누르면 목록을 끝낸다.
  const breakLine = () => {
    const editor = editorRef.current
    const selection = window.getSelection()
    if (!editor || !selection || selection.rangeCount === 0) return
    const range = selection.getRangeAt(0)
    if (!editor.contains(range.commonAncestorContainer)) return
    if (!range.collapsed) { insertText('\n'); return }

    const line = getTextBeforeEditorCaret(editor, range).split('\n').pop() || ''
    const bullet = line.match(/^(\s*)([-*+])\s+(?:\[([ xX])\]\s+)?(.*)$/)
    const ordered = line.match(/^(\s*)(\d+)([.)])\s+(.*)$/)
    const quote = line.match(/^(\s*)>\s?(.*)$/)
    let marker = ''
    let next = ''
    let body = ''
    if (bullet) {
      marker = next = `${bullet[1]}${bullet[2]} ${bullet[3] === undefined ? '' : '[ ] '}`
      body = bullet[4]
    } else if (ordered) {
      marker = `${ordered[1]}${ordered[2]}${ordered[3]} `
      next = `${ordered[1]}${Number(ordered[2]) + 1}${ordered[3]} `
      body = ordered[4]
    } else if (quote) {
      marker = next = `${quote[1]}> `
      body = quote[2]
    }

    if (marker && !body.trim()) {
      const caret = getCaretText()
      if (caret?.before.endsWith(marker)) {
        replaceToken(caret.textNode, caret.range.startOffset - marker.length, caret.range.startOffset, document.createTextNode(''), 0)
        return
      }
      next = ''
    }
    insertText('\n' + next)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault()
      event.stopPropagation()
      onSave()
      return
    }
    const target = event.target as HTMLElement
    if (target.closest(CODE_PANEL)) {
      if (target instanceof HTMLTextAreaElement && event.key === 'Tab' && !event.shiftKey) {
        event.preventDefault()
        target.setRangeText('  ', target.selectionStart, target.selectionEnd, 'end')
        target.dispatchEvent(new Event('input', { bubbles: true }))
      }
      return
    }
    // 한글을 조합하는 중에 누른 키는 입력기가 먼저 처리하게 둔다.
    if (event.nativeEvent.isComposing) return
    if (menu) {
      if (event.key === 'Escape') { event.preventDefault(); setMenu(null); return }
      if (optionCount > 0 && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        event.preventDefault()
        setMenuIndex((activeIndex + (event.key === 'ArrowDown' ? 1 : -1) + optionCount) % optionCount)
        return
      }
      if (optionCount > 0 && (event.key === 'Tab' || event.key === 'Enter')) {
        event.preventDefault()
        chooseOption(activeIndex)
        return
      }
    }
    if (event.key !== 'Enter') return
    event.preventDefault()
    breakLine()
    updateMenu()
  }

  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest(CODE_PANEL)) return
    event.preventDefault()
    const image = Array.from(event.clipboardData.items).find(item => item.type.startsWith('image/'))?.getAsFile()
    if (image) { void insertImage(image, '붙여넣은 이미지'); return }
    // 외부 HTML이 그대로 들어오지 않도록 일반 텍스트만 붙여넣는다.
    insertText(event.clipboardData.getData('text/plain'))
  }

  const setUp = useEffectEvent((editor: HTMLDivElement) => {
    hydrateMarkdownEditor(editor, initialContent)
    savedContentRef.current = serializeMarkdownEditor(editor)
    editor.focus({ preventScroll: true })
    const target = initialFocus ? findFocusNode(editor, initialFocus) : undefined
    const range = document.createRange()
    range.selectNodeContents(editor)
    if (target?.nodeType === 3) range.selectNodeContents(target)
    range.collapse(false)
    placeCaret(range)
    if (!target) return
    const scroller = editor.closest('main')
    if (scroller) scroller.scrollTop += (target.nodeType === 3 ? range : target as HTMLElement).getBoundingClientRect().top - window.innerHeight * 0.4
    if (target.nodeType === 1) (target as HTMLElement).querySelector('textarea')?.focus({ preventScroll: true })
  })
  // 휴대폰 키보드처럼 Enter 키 이벤트 없이 줄바꿈만 들어오는 경우도 같은 규칙으로 처리한다.
  const handleBeforeInput = useEffectEvent((event: InputEvent) => {
    if (!['insertParagraph', 'insertLineBreak'].includes(event.inputType) || (event.target as HTMLElement).closest?.(CODE_PANEL)) return
    event.preventDefault()
    breakLine()
  })

  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    setUp(editor)
    const listener = (event: InputEvent) => handleBeforeInput(event)
    editor.addEventListener('beforeinput', listener)
    return () => {
      editor.removeEventListener('beforeinput', listener)
      window.clearTimeout(changeTimerRef.current)
    }
  }, [])

  useEffect(() => {
    document.getElementById(`editor-option-${activeIndex}`)?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  const optionClass = (index: number) => `flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm ${index === activeIndex ? 'bg-hover' : 'hover:bg-hover'}`

  return (
    <div className={isHidden ? 'hidden' : ''}>
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="본문"
        data-placeholder="내용을 입력하세요. / 를 누르면 서식과 템플릿, [[ 를 누르면 문서 링크를 넣을 수 있습니다."
        onInput={event => {
          reportChange()
          if ((event.target as HTMLElement).closest(CODE_PANEL)) setMenu(null)
          else if (!(event.nativeEvent as InputEvent).isComposing) updateMenu()
        }}
        onKeyDown={handleKeyDown}
        onKeyUp={event => { rememberSelection(); if (event.key !== 'Escape') updateMenu() }}
        onMouseUp={() => { rememberSelection(); updateMenu() }}
        onBlur={() => setMenu(null)}
        onPaste={handlePaste}
        className="document-editor min-h-[50dvh] w-full whitespace-pre-wrap rounded-lg border border-line bg-page p-4 leading-relaxed"
      />
      {menu && (
        <div className="fixed z-40 flex max-h-[280px] w-[340px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-xl border border-line bg-raised p-1.5 shadow-popover" style={{ top: menu.top, left: menu.left }} onMouseDown={event => event.preventDefault()}>
          <div role="listbox" aria-label={menu.kind === 'wiki' ? '연결할 문서' : '넣을 서식'} className="min-h-0 overflow-y-auto">
            {menu.kind === 'wiki'
              ? wikiOptions.map((term, index) => (
                <button key={term.slug} id={`editor-option-${index}`} type="button" role="option" aria-selected={index === activeIndex} onClick={() => chooseOption(index)} className={optionClass(index)}>
                  <CategoryDot color={getColor(term.category)} />
                  <span className="min-w-0 flex-1 truncate font-semibold">{term.title}</span>
                  <span className="shrink-0 text-xs text-soft">{term.category}</span>
                </button>
              ))
              : slashOptions.map((item, index) => (
                <button key={item.key} id={`editor-option-${index}`} type="button" role="option" aria-selected={index === activeIndex} onClick={() => chooseOption(index)} className={optionClass(index)}>
                  <span className="flex-1 font-semibold">{item.label}</span>
                  <span className="text-xs text-soft">{item.description}</span>
                </button>
              ))}
          </div>
          {optionCount === 0 && <p className="px-3 py-2.5 text-sm text-soft">{menu.kind === 'wiki' ? '맞는 문서가 없습니다.' : '맞는 서식이 없습니다.'}</p>}
        </div>
      )}
    </div>
  )
}

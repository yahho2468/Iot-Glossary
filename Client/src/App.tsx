import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as d3 from 'd3'

interface Node {
  id: number
  slug: string
  title: string
  category?: string
  tags?: string[]
  linked_slugs?: string[]
  x?: number
  y?: number
  vx?: number
  vy?: number
  fx?: number | null
  fy?: number | null
}

interface Link {
  source: number | Node
  target: number | Node
}

interface TermDetail {
  id: number
  slug: string
  title: string
  content: string
  linked_slugs?: string[]
  category?: string | null
  tags?: string[] | string | null
  updated_at: string
  editor_name?: string | null
}

type AppUser = { id: number; username: string; display_name: string; role: 'admin' | 'user' }
type TermHistoryEntry = { id: number; title: string; content: string; category?: string | null; tags?: string | null; editor_name: string; action: 'create' | 'update'; created_at: string }
type FeedbackEntry = { id: number; user_id: number; reporter_name: string; message: string; status: 'new' | 'reviewing' | 'resolved'; created_at: string }
type DocumentDeletionLog = { id: number; term_slug: string; term_title: string; deleted_by_user_id: number | null; deleted_by_name: string; deleted_at: string }

const NODE_RADIUS = 14

// 마우스 없이 손가락으로 쓰는 기기인지 확인한다. 화면 폭이 아니라 입력 방식으로 판단한다.
const isTouchDevice = () => window.matchMedia('(hover: none)').matches

// 화면 키보드가 가린 부분을 뺀, 실제로 보이는 영역의 아래쪽 경계
const getVisibleBottom = () => {
  const viewport = window.visualViewport
  return viewport ? viewport.offsetTop + viewport.height : window.innerHeight
}

// 카테고리 이름별 색상을 안정적으로 배정한다. 서로 다른 카테고리는 가능한 한 다른 색조를 사용한다.
const buildCategoryColorMap = (values: string[]) => {
  const categories = [...new Set(values.map(value => value.trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'ko'))
  const usedHues = new Set<number>()
  const colors = new Map<string, string>()

  categories.forEach(category => {
    let hash = 0
    for (let index = 0; index < category.length; index++) {
      hash = (hash * 31 + category.charCodeAt(index)) | 0
    }
    let hue = Math.abs(hash) % 360
    let attempts = 0
    while (usedHues.has(Math.round(hue)) && attempts < 360) {
      hue = (hue + 137.508) % 360
      attempts++
    }
    hue = Math.round(hue)
    usedHues.add(hue)
    colors.set(category, `hsl(${hue}, 68%, 43%)`)
  })

  return colors
}

const parseTags = (value?: string[] | string | null): string[] => {
  let values: string[] = []
  if (Array.isArray(value)) {
    values = value
  } else if (typeof value === 'string' && value.trim()) {
    try {
      const parsed: unknown = JSON.parse(value)
      values = Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : value.split(',')
    } catch {
      values = value.split(',')
    }
  }
  return [...new Set(values.map(tag => tag.trim()).filter(Boolean))]
}

const normalizeTerm = (term: any): TermDetail => ({
  ...term,
  category: typeof term.category === 'string' ? term.category : '',
  tags: parseTags(term.tags),
  linked_slugs: Array.isArray(term.linked_slugs) ? term.linked_slugs : [],
})

// Markdown Guide 형식의 문서 렌더링. 기존 HTML 저장 문서는 호환 처리한다.
const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

const formatKoreanDateTime = (value?: string | null) => {
  if (!value) return '기록 없음'
  const normalized = value.trim().replace(' ', 'T')
  // Cloudflare D1의 구형 CURRENT_TIMESTAMP 문자열은 UTC로 간주하고, ISO 문자열은 명시된 시간대를 존중한다.
  const hasTimeZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized)
  const date = new Date(hasTimeZone ? normalized : `${normalized}Z`)
  if (!Number.isFinite(date.getTime())) return value
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Seoul', year: '2-digit', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(date)
  const part = (type: string) => parts.find(item => item.type === type)?.value || '00'
  return `${part('year')}.${part('month')}.${part('day')} ${part('hour')}:${part('minute')}`
}

const safeExternalUrl = (value: string) => {
  const normalized = value.startsWith('www.') ? `https://${value}` : value
  return /^(https?:\/\/|data:image\/(png|jpeg|gif|webp|svg\+xml);base64,)/i.test(normalized) ? normalized : ''
}

const JIRA_BASE_URL = 'https://suholab.atlassian.net'
const JIRA_ISSUE_TITLE_OVERRIDES: Record<string, string> = {
  'NRF26-67': 'IoT 용어 사전 개발 기획'
}
const DOCUMENT_TEMPLATES = [
  { id: 'blank', label: '빈 문서', description: '내용 없이 새 문서를 시작합니다.', content: '' },
  {
    id: 'basic',
    label: '기본 문서',
    description: '개요, 주요 내용, 참고 자료로 구성된 기본 틀입니다.',
    content: '## 개요\n\n문서의 목적과 핵심 내용을 간단히 작성합니다.\n\n## 주요 내용\n\n- 주요 내용을 입력하세요.\n\n## 참고 자료\n\n- '
  },
  {
    id: 'iot-term',
    label: '기술 / IoT 용어 정리',
    description: '기술 개념을 정의, 원리, 특징, 활용 사례 순서로 정리합니다.',
    content: '## 정의\n\n용어의 의미를 설명합니다.\n\n## 목적 및 필요성\n\n이 기술이 필요한 이유를 작성합니다.\n\n## 동작 원리\n\n기술이 작동하는 과정을 설명합니다.\n\n## 주요 특징\n\n- 특징 1\n- 특징 2\n\n## 활용 사례\n\n## 관련 용어\n\n- '
  },
  {
    id: 'project',
    label: '프로젝트 / 기획',
    description: '목표, 범위, 추진 계획, 기대 효과를 정리합니다.',
    content: '## 배경 및 문제 정의\n\n## 프로젝트 목표\n\n## 범위 및 주요 요구사항\n\n- 요구사항 1\n- 요구사항 2\n\n## 추진 계획\n\n1. 준비 및 조사\n2. 설계 및 구현\n3. 테스트 및 개선\n\n## 기대 효과\n\n## 참고 자료\n\n- '
  },
  {
    id: 'meeting',
    label: '회의록',
    description: '회의 정보, 안건, 결정 사항, 후속 작업을 정리합니다.',
    content: '## 회의 정보\n\n- 일시:\n- 참석자:\n- 장소 / 방식:\n\n## 회의 안건\n\n1. \n\n## 논의 내용\n\n## 결정 사항\n\n- \n\n## 후속 작업\n\n- [ ] 작업 내용 · 담당자 · 기한\n'
  },
  {
    id: 'troubleshooting',
    label: '문제 해결 / 트러블슈팅',
    description: '증상, 환경, 원인, 해결 방법과 검증 결과를 기록합니다.',
    content: '## 문제 증상\n\n## 발생 환경\n\n- 시스템 / 버전:\n- 발생 조건:\n\n## 원인 분석\n\n## 해결 방법\n\n1. \n\n## 검증 결과\n\n## 재발 방지 및 참고 사항\n\n'
  }
] as const
const resolveWikiTarget = (target: string, terms: TermDetail[]) => {
  const normalized = target.trim().toLocaleLowerCase()
  return terms.find(term => term.slug.toLocaleLowerCase() === normalized || term.title.trim().toLocaleLowerCase() === normalized)
}

const renderInlineMarkdown = (source: string, terms: TermDetail[] = [], jiraIssueTitles: Record<string, string> = {}) => {
  let text = escapeHtml(source)
  const tokens: string[] = []
  const keep = (html: string) => {
    const key = `\u0000DISCORD${tokens.length}\u0000`
    tokens.push(html)
    return key
  }

  // 코드, 이미지, 일반 링크, 위키 링크, Jira 이슈 링크를 먼저 보호한다.
  text = text.replace(/`([^`\n]+)`/g, (_match, code) => keep(`<code>${code}</code>`))
  text = text.replace(/!\[([^\]]*)\]\(([^\s)]+)\)/g, (_match, alt, rawUrl) => {
    const url = safeExternalUrl(rawUrl)
    return url ? keep(`<img src="${escapeHtml(url)}" alt="${alt}" style="max-width:100%;max-height:450px;border-radius:12px;margin:12px 0" />`) : alt
  })
  text = text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_match, rawTarget, rawAlias) => {
    const term = resolveWikiTarget(rawTarget, terms)
    if (!term) return _match
    const label = escapeHtml((rawAlias || term.title).trim())
    return keep(`<a href="?term=${encodeURIComponent(term.slug)}" data-wikilink-slug="${escapeHtml(term.slug)}" class="wiki-link" style="color:#2563eb;text-decoration:underline;font-weight:600">${label}</a>`)
  })
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|www\.[^\s)]+)\)/g, (_match, label, rawUrl) => {
    const url = safeExternalUrl(rawUrl)
    return url ? keep(`<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" style="color:#2563eb;text-decoration:underline">${label}</a>`) : label
  })
  text = text.replace(/\b([A-Z][A-Z0-9]{0,19}-\d+)\b/g, (_match, issueKey) => {
    const url = `${JIRA_BASE_URL}/browse/${issueKey}`
    const title = jiraIssueTitles[issueKey] || JIRA_ISSUE_TITLE_OVERRIDES[issueKey]
    const label = title ? `${issueKey}: ${escapeHtml(title)}` : issueKey
    return keep(`<a href="${url}" target="_blank" rel="noopener noreferrer" class="jira-issue-link" style="color:#2563eb;text-decoration:underline;font-weight:600">${label}</a>`)
  })

  text = text.replace(/__\*\*\*(.+?)\*\*\*__/g, '<u><strong><em>$1</em></strong></u>')
  text = text.replace(/__\*\*(.+?)\*\*__/g, '<u><strong>$1</strong></u>')
  text = text.replace(/__\*(.+?)\*__/g, '<u><em>$1</em></u>')
  text = text.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
  text = text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  text = text.replace(/__([^_\n]+)__/g, '<u>$1</u>')
  text = text.replace(/~~(.+?)~~/g, '<del>$1</del>')
  text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
  text = text.replace(/(^|[^_])_([^_\n]+)_(?!_)/g, '$1<em>$2</em>')
  return text.replace(/\u0000DISCORD(\d+)\u0000/g, (_match, index) => tokens[Number(index)] || '')
}

const formatCodeLanguageLabel = (language: string) => {
  const labels: Record<string, string> = {
    javascript: 'JavaScript', typescript: 'TypeScript', python: 'Python', sql: 'SQL',
    bash: 'Bash', json: 'JSON', html: 'HTML', css: 'CSS', yaml: 'YAML', java: 'Java', cpp: 'C++'
  }
  return labels[language.toLowerCase()] || (language ? language.toUpperCase() : '일반 코드')
}

const highlightCodeSource = (source: string) => {
  const tokenPattern = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\x60(?:\\.|[^\x60\\])*\x60|\b(?:const|let|var|function|return|if|else|for|while|class|new|import|from|export|default|async|await|try|catch|throw|true|false|null|undefined|def|self|print|in|and|or|not|pass|SELECT|FROM|WHERE|INSERT|UPDATE|DELETE|CREATE|TABLE|JOIN|ON|AS|NULL|PRIMARY|KEY|VALUES)\b|\b\d+(?:\.\d+)?\b)/gi
  let output = ''
  let lastIndex = 0
  for (const match of source.matchAll(tokenPattern)) {
    const token = match[0]
    const start = match.index ?? 0
    output += escapeHtml(source.slice(lastIndex, start))
    const className = /^(?:\/\/|#|\/\*)/.test(token)
      ? 'code-token-comment'
      : /^(?:["'\x60])/.test(token)
        ? 'code-token-string'
        : /^\d/.test(token)
          ? 'code-token-number'
          : 'code-token-keyword'
    output += '<span class="' + className + '">' + escapeHtml(token) + '</span>'
    lastIndex = start + token.length
  }
  output += escapeHtml(source.slice(lastIndex))
  return output
}

const appendTextWithLineBreaks = (parent: HTMLElement, value: string) => {
  const lines = value.split('\n')
  lines.forEach((line, index) => {
    if (index > 0) parent.append(document.createElement('br'))
    if (line) parent.append(document.createTextNode(line))
  })
}

const createMarkdownCodeEditor = (language = '', code = '') => {
  const wrapper = document.createElement('div')
  wrapper.className = 'markdown-editor-code-panel'
  wrapper.dataset.markdownCodeBlock = 'true'
  wrapper.contentEditable = 'false'

  const toolbar = document.createElement('div')
  toolbar.className = 'markdown-editor-code-toolbar'

  const label = document.createElement('span')
  label.className = 'markdown-editor-code-label'

  const languageSelect = document.createElement('select')
  languageSelect.className = 'markdown-editor-code-language'
  languageSelect.setAttribute('aria-label', '코드 언어')
  const languages = ['', 'javascript', 'typescript', 'python', 'sql', 'bash', 'json', 'html', 'css', 'yaml', 'java', 'cpp']
  if (language && !languages.includes(language)) languages.push(language)
  languages.forEach(value => {
    const option = document.createElement('option')
    option.value = value
    option.textContent = value || '일반 코드'
    languageSelect.append(option)
  })
  languageSelect.value = language
  label.textContent = formatCodeLanguageLabel(languageSelect.value)
  languageSelect.addEventListener('change', () => {
    label.textContent = formatCodeLanguageLabel(languageSelect.value)
    wrapper.dispatchEvent(new Event('input', { bubbles: true }))
  })
  toolbar.append(label, languageSelect)

  const surface = document.createElement('div')
  surface.className = 'markdown-editor-code-surface'

  const highlightPre = document.createElement('pre')
  highlightPre.className = 'markdown-editor-code-highlight'
  highlightPre.setAttribute('aria-hidden', 'true')
  const highlightCode = document.createElement('code')
  highlightCode.innerHTML = highlightCodeSource(code)
  highlightPre.append(highlightCode)

  const textarea = document.createElement('textarea')
  textarea.className = 'markdown-editor-code-input'
  textarea.value = code
  textarea.placeholder = '코드를 입력하세요...'
  textarea.spellcheck = false
  textarea.setAttribute('aria-label', '코드 입력 영역')
  const syncHighlight = () => {
    highlightCode.innerHTML = highlightCodeSource(textarea.value)
    highlightPre.scrollTop = textarea.scrollTop
    highlightPre.scrollLeft = textarea.scrollLeft
  }
  textarea.addEventListener('input', syncHighlight)
  textarea.addEventListener('scroll', () => {
    highlightPre.scrollTop = textarea.scrollTop
    highlightPre.scrollLeft = textarea.scrollLeft
  })
  surface.append(highlightPre, textarea)
  wrapper.append(toolbar, surface)
  return wrapper
}

const hydrateMarkdownEditor = (editor: HTMLElement, markdown: string) => {
  editor.replaceChildren()
  const fencePattern = /\x60{3}([a-zA-Z0-9+#._-]*)[ \t]*\n([\s\S]*?)\n\x60{3}(?:\n|$)/g
  let lastIndex = 0
  for (const match of markdown.matchAll(fencePattern)) {
    const start = match.index ?? 0
    appendTextWithLineBreaks(editor, markdown.slice(lastIndex, start))
    editor.append(createMarkdownCodeEditor(match[1] || '', match[2] || ''))
    lastIndex = start + match[0].length
    if (lastIndex >= markdown.length) editor.append(document.createElement('br'))
  }
  appendTextWithLineBreaks(editor, markdown.slice(lastIndex))
}

const serializeMarkdownEditor = (editor: HTMLElement) => {
  const fence = String.fromCharCode(96, 96, 96)
  const serialize = (node: globalThis.Node): string => {
    if (node.nodeType === 3) return node.nodeValue || ''
    if (node.nodeType !== 1) return ''
    const element = node as HTMLElement
    if (element.tagName === 'BR') return '\n'
    if (element.matches('[data-markdown-code-block="true"]')) {
      const language = element.querySelector('select')?.value || ''
      const code = element.querySelector('textarea')?.value || ''
      return fence + language + '\n' + code + '\n' + fence + '\n'
    }
    if (element.tagName === 'IMG') {
      const image = element as HTMLImageElement
      return '![' + (image.alt || 'image') + '](' + image.src + ')'
    }
    return Array.from(element.childNodes).map(serialize).join('')
  }
  return Array.from(editor.childNodes).map(serialize).join('').replace(/^\n+/, '').replace(/\n+$/, '')
}

const getEditorPlainText = (root: globalThis.Node): string => {
  if (root.nodeType === 3) return root.nodeValue || ''
  if (root.nodeType !== 1 && root.nodeType !== 11) return ''
  const element = root.nodeType === 1 ? root as HTMLElement : null
  if (element?.tagName === 'BR') return '\n'
  if (element?.matches('[data-markdown-code-block="true"]')) {
    const code = element.querySelector('textarea')?.value || ''
    return code ? '\n' + code + '\n' : '\n'
  }
  return Array.from(root.childNodes).map(getEditorPlainText).join('')
}

const getTextBeforeEditorCaret = (editor: HTMLElement, range: Range) => {
  const beforeRange = range.cloneRange()
  beforeRange.selectNodeContents(editor)
  beforeRange.setEnd(range.startContainer, range.startOffset)
  return getEditorPlainText(beforeRange.cloneContents())
}

const markdownToHtml = (source: string, terms: TermDetail[] = [], jiraIssueTitles: Record<string, string> = {}) => {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const output: string[] = []
  let index = 0
  while (index < lines.length) {
    const line = lines[index]
    if (!line.trim()) { index++; continue }

    const codeStart = line.match(/^\s*```([a-zA-Z0-9+#._-]+)?\s*$/)
    if (codeStart) {
      index++
      const codeLines: string[] = []
      while (index < lines.length && !/^\s*```\s*$/.test(lines[index])) codeLines.push(lines[index++])
      if (index < lines.length) index++
      const code = codeLines.join('\n')
      const language = codeStart[1] || ''
      output.push(`<section class="markdown-code-panel"><div class="markdown-code-toolbar"><span class="markdown-code-tab-label">${escapeHtml(formatCodeLanguageLabel(language))}</span></div><pre><code class="language-${escapeHtml(language || 'text')}">${highlightCodeSource(code)}</code></pre></section>`)
      continue
    }

    if (/^\s*>>>\s?/.test(line)) {
      const quoteLines: string[] = [line.replace(/^\s*>>>\s?/, '')]
      index++
      while (index < lines.length && lines[index].trim()) quoteLines.push(lines[index++])
      output.push(`<blockquote><p>${quoteLines.map(item => renderInlineMarkdown(item, terms, jiraIssueTitles)).join('<br />')}</p></blockquote>`)
      continue
    }
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = []
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) quoteLines.push(lines[index++].replace(/^\s*>\s?/, ''))
      output.push(`<blockquote><p>${quoteLines.map(item => renderInlineMarkdown(item, terms, jiraIssueTitles)).join('<br />')}</p></blockquote>`)
      continue
    }

    const heading = line.match(/^\s*(#{1,6})\s+(.+)$/)
    if (heading) {
      const level = heading[1].length
      const headingSizes = ['2em', '1.6em', '1.3em', '1.15em', '1.05em', '0.95em']
      output.push(`<h${level} style="font-size:${headingSizes[level - 1]};font-weight:750;line-height:1.25;margin:0.85em 0 0.4em">${renderInlineMarkdown(heading[2], terms, jiraIssueTitles)}</h${level}>`)
      index++
      continue
    }
    if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
      output.push('<hr />')
      index++
      continue
    }

    if (/^\s*(?:[-*+]\s+|\d+[.)]\s+)/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line)
      const pattern = ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/
      const items: string[] = []
      while (index < lines.length && pattern.test(lines[index])) {
        const sourceLineIndex = index
        const itemText = lines[index++].replace(pattern, '')
        const taskMatch = itemText.match(/^\[([ xX])\]\s+(.*)$/)
        items.push(taskMatch
          ? `<li class="markdown-task-item"><input type="checkbox" data-task-line="${sourceLineIndex}" aria-label="할 일 완료 상태 변경" ${taskMatch[1].toLowerCase() === 'x' ? 'checked' : ''} />${renderInlineMarkdown(taskMatch[2], terms, jiraIssueTitles)}</li>`
          : `<li>${renderInlineMarkdown(itemText, terms, jiraIssueTitles)}</li>`)
      }
      output.push(`<${ordered ? 'ol' : 'ul'}>${items.join('')}</${ordered ? 'ol' : 'ul'}>`)
      continue
    }

    const paragraph: string[] = []
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^\s*```/.test(lines[index]) &&
      !/^\s*>>>\s?/.test(lines[index]) &&
      !/^\s*>\s?/.test(lines[index]) &&
      !/^\s*#{1,6}\s+/.test(lines[index]) &&
      !/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(lines[index]) &&
      !/^\s*(?:[-*+]\s+|\d+[.)]\s+)/.test(lines[index])
    ) paragraph.push(lines[index++])
    output.push(`<p>${paragraph.map(line => renderInlineMarkdown(line, terms, jiraIssueTitles)).join('<br />')}</p>`)
  }
  return output.join('\n')
}

const extractWikiLinkedSlugs = (html: string, terms: TermDetail[], selfSlug = '') => {
  const doc = new DOMParser().parseFromString(html || '', 'text/html')
  const linked = new Set<string>()
  const add = (target: string) => {
    const term = resolveWikiTarget(target, terms)
    if (term && term.slug !== selfSlug) linked.add(term.slug)
  }

  doc.querySelectorAll('a[data-wikilink-slug]').forEach(anchor => {
    const slug = anchor.getAttribute('data-wikilink-slug') || ''
    if (slug && slug !== selfSlug && terms.some(term => term.slug === slug)) linked.add(slug)
  })
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
  const textNodes: Text[] = []
  while (walker.nextNode()) textNodes.push(walker.currentNode as Text)
  textNodes.forEach(node => {
    if (node.parentElement?.closest('a,code,pre')) return
    for (const match of (node.nodeValue || '').matchAll(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g)) add(match[1])
  })
  return [...linked]
}

// 예전 에디터가 저장한 HTML을 유지하되 허용된 태그/속성만 남겨 안전하게 표시한다.
const sanitizeLegacyHtml = (html: string, jiraIssueTitles: Record<string, string> = {}) => {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const allowedTags = new Set(['P','DIV','BR','H1','H2','H3','H4','H5','H6','STRONG','B','EM','I','U','S','DEL','SUP','SUB','UL','OL','LI','BLOCKQUOTE','PRE','CODE','A','IMG','HR','TABLE','THEAD','TBODY','TR','TH','TD','SPAN','SMALL'])
  const removeTags = new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','FORM','INPUT','BUTTON','SVG','MATH'])
  Array.from(doc.body.querySelectorAll('*')).reverse().forEach(element => {
    if (removeTags.has(element.tagName)) { element.remove(); return }
    if (!allowedTags.has(element.tagName)) { element.replaceWith(...Array.from(element.childNodes)); return }
    Array.from(element.attributes).forEach(attribute => {
      const name = attribute.name.toLowerCase()
      const value = attribute.value
      const allowed = ['href','src','alt','title','width','height','colspan','rowspan','class','data-wikilink-slug','data-spoiler'].includes(name)
      if (!allowed || name.startsWith('on')) { element.removeAttribute(attribute.name); return }
      if (
        (name === 'href' && !/^https?:\/\//i.test(value) && !/^\?term=[A-Za-z0-9%._~-]+$/.test(value)) ||
        (name === 'src' && !safeExternalUrl(value))
      ) element.removeAttribute(attribute.name)
    })
    if (element.tagName === 'A') {
      element.setAttribute('target', '_blank')
      element.setAttribute('rel', 'noopener noreferrer')
      element.setAttribute('style', 'color:#2563eb;text-decoration:underline;cursor:pointer')
      const jiraMatch = element.getAttribute('href')?.match(/\/browse\/([A-Z][A-Z0-9]{0,19}-\d+)$/)
      const jiraTitle = jiraMatch ? jiraIssueTitles[jiraMatch[1]] || JIRA_ISSUE_TITLE_OVERRIDES[jiraMatch[1]] : ''
      if (jiraMatch && jiraTitle && element.textContent?.trim() === jiraMatch[1]) {
        element.textContent = `${jiraMatch[1]}: ${jiraTitle}`
      }
    }
    if (element.tagName === 'IMG') element.setAttribute('style', 'max-width:100%;max-height:450px;border-radius:12px')
    if (element.tagName === 'SPAN' && element.getAttribute('data-spoiler') === 'true') {
      element.setAttribute('style', 'background:#111827;color:#111827;border-radius:3px;padding:0 3px;cursor:pointer')
    }
    if (element.tagName === 'SMALL') {
      element.setAttribute('style', 'display:block;font-size:0.8em;color:#64748b')
    }
  })
  // 기존 HTML 본문에 있던 Jira 이슈 키도 자동 링크 처리한다(코드 블록과 이미 링크된 텍스트는 제외).
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
  const textNodes: Text[] = []
  while (walker.nextNode()) textNodes.push(walker.currentNode as Text)
  const issuePattern = /\b([A-Z][A-Z0-9]{0,19}-\d+)\b/g
  textNodes.forEach(textNode => {
    const parent = textNode.parentElement
    if (!parent || parent.closest('a, code, pre')) return
    const value = textNode.nodeValue || ''
    issuePattern.lastIndex = 0
    if (!issuePattern.test(value)) return
    issuePattern.lastIndex = 0
    const fragment = doc.createDocumentFragment()
    let lastIndex = 0
    for (const match of value.matchAll(issuePattern)) {
      const issueKey = match[1]
      const start = match.index ?? 0
      fragment.append(doc.createTextNode(value.slice(lastIndex, start)))
      const anchor = doc.createElement('a')
      anchor.href = `${JIRA_BASE_URL}/browse/${issueKey}`
      anchor.target = '_blank'
      anchor.rel = 'noopener noreferrer'
      anchor.className = 'jira-issue-link'
      const issueTitle = jiraIssueTitles[issueKey] || JIRA_ISSUE_TITLE_OVERRIDES[issueKey]
      anchor.textContent = issueTitle ? `${issueKey}: ${issueTitle}` : issueKey
      anchor.setAttribute('style', 'color:#2563eb;text-decoration:underline;font-weight:600')
      fragment.append(anchor)
      lastIndex = start + issueKey.length
    }
    fragment.append(doc.createTextNode(value.slice(lastIndex)))
    textNode.replaceWith(fragment)
  })
  return doc.body.innerHTML
}

const renderDocumentHtml = (content: string, terms: TermDetail[] = [], jiraIssueTitles: Record<string, string> = {}) => {
  if (!content) return '<p class="text-slate-400 italic">작성된 내용이 없습니다.</p>'
  const markdownWithoutCode = content
    .replace(/```[a-zA-Z0-9+#._-]*[ \t]*\n[\s\S]*?\n```/g, '')
    .replace(/`[^`\n]*`/g, '')
  const containsLegacyHtml = /<\/?(p|div|h[1-6]|ul|ol|li|br|img|strong|em|u|del|s|sup|sub|code|small|hr|a|span|table|blockquote|pre)\b/i.test(markdownWithoutCode)
  return containsLegacyHtml ? sanitizeLegacyHtml(content, jiraIssueTitles) : markdownToHtml(content, terms, jiraIssueTitles)
}

const getTermPreviewText = (content: string) => {
  if (!content?.trim()) return ''
  const doc = new DOMParser().parseFromString(content, 'text/html')
  return (doc.body.textContent || content)
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_match, target, alias) => alias || target)
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*(?:[-*+]\s+|\d+[.)]\s+)/gm, '')
    .replace(new RegExp(String.fromCharCode(96) + '{3}[\\s\\S]*?' + String.fromCharCode(96) + '{3}', 'g'), ' 코드 블록 ')
    .replace(/(\*\*|__|~~|\*|_)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

// 상시 가동 중인 Cloudflare Worker 백엔드 주소
const API_BASE_URL = 'https://iot-glossary.smh13918957.workers.dev'

export default function App() {
  const minimapRef = useRef<SVGSVGElement | null>(null)
  const largeGraphRef = useRef<SVGSVGElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const editorRef = useRef<HTMLDivElement | null>(null)
  const taskToggleBusyRef = useRef(false)
  const editorRangeRef = useRef<Range | null>(null)
  const graphPositionsRef = useRef<Map<string, { x: number; y: number }>>(new Map())
  const jiraIssueRequestsRef = useRef<Map<string, Promise<string | null>>>(new Map())
  const accountMenuRef = useRef<HTMLDivElement | null>(null)
  const navMenuRef = useRef<HTMLDivElement | null>(null)
  const historyIndexRef = useRef(0)
  const maxHistoryIndexRef = useRef(0)

  const [nodes, setNodes] = useState<Node[]>([])
  const [links, setLinks] = useState<Link[]>([])
  const [allTerms, setAllTerms] = useState<TermDetail[]>([])
  const [selectedTerm, setSelectedTerm] = useState<TermDetail | null>(null)
  const [jiraIssueTitles, setJiraIssueTitles] = useState<Record<string, string>>({})
  const [isDarkMode, setIsDarkMode] = useState(() => {
    try {
      return localStorage.getItem('iot_theme') === 'dark'
    } catch {
      return false
    }
  })
  
  // 화면 뷰 상태 ('home' | 'list' | 'detail' | 'edit')
  const [currentView, setCurrentView] = useState<'home' | 'list' | 'detail' | 'edit' | 'admin'>('home')
  const [previousView, setPreviousView] = useState<'home' | 'list'>('home')
  const [canGoBack, setCanGoBack] = useState(false)
  const [canGoForward, setCanGoForward] = useState(false)
  const skipNextHistoryPushRef = useRef(false)
  const lastHistoryKeyRef = useRef('home:')
  
  // 최근 방문 페이지 슬러그 목록 관리 (최대 4개)
  const [recentSlugs, setRecentSlugs] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('iot_recent_slugs')
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })
  
  // 신규 문서 작성 중 취소 시 삭제 판별을 위한 플래그
  const [isNewDraft, setIsNewDraft] = useState(false)
  
  // 검색 및 목록 필터 상태 (제목·카테고리·태그 통합 검색)
  const [searchQuery, setSearchQuery] = useState('')
  const [isHomeSearchFocused, setIsHomeSearchFocused] = useState(false)
  const [listSearchQuery, setListSearchQuery] = useState('')
  const [selectedListCategories, setSelectedListCategories] = useState<string[]>([])
  const [selectedListTags, setSelectedListTags] = useState<string[]>([])
  const [isListFilterOpen, setIsListFilterOpen] = useState(false)
  const [listSortOrder, setListSortOrder] = useState<'newest' | 'oldest' | 'title'>('newest')
  
  // 문서 생성 모달 상태
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isGraphModalOpen, setIsGraphModalOpen] = useState(false)
  const [graphPreviewTerm, setGraphPreviewTerm] = useState<TermDetail | null>(null)
  const [wikiLinkQuery, setWikiLinkQuery] = useState<string | null>(null)
  const [wikiLinkPosition, setWikiLinkPosition] = useState<{ top: number; left: number } | null>(null)
  const [markdownQuery, setMarkdownQuery] = useState<string | null>(null)
  const markdownQueryRef = useRef<string | null>(null)
  const [markdownPosition, setMarkdownPosition] = useState<{ top: number; left: number } | null>(null)
  const [markdownSelectedIndex, setMarkdownSelectedIndex] = useState(0)
  const [adminTab, setAdminTab] = useState<'load-test' | 'feedback' | 'deletions'>('load-test')
  const [testNodeCount, setTestNodeCount] = useState('100')
  const [isTestNodeBusy, setIsTestNodeBusy] = useState(false)
  const [testNodeFeedback, setTestNodeFeedback] = useState('')
  const [linkTestNodeGroups, setLinkTestNodeGroups] = useState(false)

  const [authToken, setAuthToken] = useState(() => {
    try { return localStorage.getItem('iot_auth_token') || '' } catch { return '' }
  })
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null)
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false)
  const [isNavMenuOpen, setIsNavMenuOpen] = useState(false)
  const [isAuthOpen, setIsAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [authUsername, setAuthUsername] = useState('')
  const [authDisplayName, setAuthDisplayName] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false)
  const [feedbackMessage, setFeedbackMessage] = useState('')
  const [feedbackBusy, setFeedbackBusy] = useState(false)
  const [feedbackEntries, setFeedbackEntries] = useState<FeedbackEntry[]>([])
  const [deletionLogEntries, setDeletionLogEntries] = useState<DocumentDeletionLog[]>([])
  const [deletionLogsBusy, setDeletionLogsBusy] = useState(false)
  const [isHistoryOpen, setIsHistoryOpen] = useState(false)
  const [historyEntries, setHistoryEntries] = useState<TermHistoryEntry[]>([])
  const [historyBusy, setHistoryBusy] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newTemplate, setNewTemplate] = useState('basic')
  const [newCategory, setNewCategory] = useState('')
  const [newTagsText, setNewTagsText] = useState('')
  const [createCategorySearch, setCreateCategorySearch] = useState('')
  const [createTagSearch, setCreateTagSearch] = useState('')

  // 문서 편집/작성 상태
  const [editSlug, setEditSlug] = useState('')
  const [editTitle, setEditTitle] = useState('')
  const [editContent, setEditContent] = useState('')
  const [editLinkedSlugs, setEditLinkedSlugs] = useState<string[]>([])
  const [editCategory, setEditCategory] = useState('')
  const [editTagsText, setEditTagsText] = useState('')

  // 문서 설정 변경 모달 상태
  const [isMetaModalOpen, setIsMetaModalOpen] = useState(false)
  const [tempTitle, setTempTitle] = useState('')
  const [tempCategory, setTempCategory] = useState('')
  const [tempTagsText, setTempTagsText] = useState('')
  const [metaTagSearch, setMetaTagSearch] = useState('')

  // 삭제 확인 모달 상태
  const [deleteTargetSlug, setDeleteTargetSlug] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [errorTabMessage, setErrorTabMessage] = useState('')
  const [successTabMessage, setSuccessTabMessage] = useState('')
  const errorTabTimerRef = useRef<number | null>(null)
  const successTabTimerRef = useRef<number | null>(null)
  const deleteConfirmButtonRef = useRef<HTMLButtonElement | null>(null)

  const apiFetch = (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers || {})
    if (authToken) headers.set('Authorization', `Bearer ${authToken}`)
    if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
    return fetch(`${API_BASE_URL}${path}`, { ...init, headers })
  }

  const categoryColorMap = useMemo(
    () => buildCategoryColorMap(allTerms.map(term => (term.category || '').trim())),
    [allTerms]
  )
  const getCategoryColor = (category?: string | null) => {
    const normalized = (category || '').trim()
    return normalized ? categoryColorMap.get(normalized) || '#64748b' : '#94a3b8'
  }

  const showErrorTab = (message: string) => {
    setErrorTabMessage(message)
    setSuccessTabMessage('')
    if (errorTabTimerRef.current !== null) window.clearTimeout(errorTabTimerRef.current)
    errorTabTimerRef.current = window.setTimeout(() => setErrorTabMessage(''), 7000)
  }

  const showSuccessTab = (message: string) => {
    setSuccessTabMessage(message)
    setErrorTabMessage('')
    if (successTabTimerRef.current !== null) window.clearTimeout(successTabTimerRef.current)
    successTabTimerRef.current = window.setTimeout(() => setSuccessTabMessage(''), 5000)
  }

  useLayoutEffect(() => {
    const root = document.documentElement
    const theme = isDarkMode ? 'dark' : 'light'

    // 브라우저가 다음 화면을 그리기 전에 테마를 적용하고, 이 순간에만 CSS 전환을 막는다.
    root.classList.add('theme-switching')
    root.dataset.appTheme = theme
    root.style.colorScheme = theme
    void root.offsetHeight
    root.classList.remove('theme-switching')

    try {
      localStorage.setItem('iot_theme', theme)
    } catch {
      // 저장소 사용이 제한된 환경에서는 현재 화면 테마만 적용한다.
    }
  }, [isDarkMode])

  useEffect(() => {
    const issueSource = currentView === 'edit'
      ? editContent
      : currentView === 'detail' ? selectedTerm?.content || '' : ''
    const issueKeys = [...new Set(
      [...issueSource.matchAll(/\b([A-Z][A-Z0-9]{0,19}-\d+)\b/g)].map(match => match[1])
    )].filter(key => !jiraIssueTitles[key] && !JIRA_ISSUE_TITLE_OVERRIDES[key]).slice(0, 40)
    if (issueKeys.length === 0) return

    let active = true
    void Promise.all(issueKeys.map(async issueKey => {
      let pending = jiraIssueRequestsRef.current.get(issueKey)
      if (!pending) {
        pending = apiFetch('/api/jira/issues/' + encodeURIComponent(issueKey))
          .then(async response => response.ok ? response.json() : null)
          .then(data => typeof data?.summary === 'string' && data.summary.trim() ? data.summary.trim() : null)
          .catch(() => null)
        jiraIssueRequestsRef.current.set(issueKey, pending)
      }
      return [issueKey, await pending] as const
    })).then(results => {
      if (!active) return
      const resolved = Object.fromEntries(results.filter((entry): entry is readonly [string, string] => Boolean(entry[1])))
      if (Object.keys(resolved).length > 0) setJiraIssueTitles(current => ({ ...current, ...resolved }))
    })

    return () => { active = false }
  }, [currentView, selectedTerm?.slug, selectedTerm?.content, editContent, jiraIssueTitles])

  useEffect(() => () => {
    if (errorTabTimerRef.current !== null) window.clearTimeout(errorTabTimerRef.current)
    if (successTabTimerRef.current !== null) window.clearTimeout(successTabTimerRef.current)
  }, [])

  useEffect(() => {
    if (!isAccountMenuOpen && !isNavMenuOpen) return
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!accountMenuRef.current?.contains(event.target as globalThis.Node)) setIsAccountMenuOpen(false)
      if (!navMenuRef.current?.contains(event.target as globalThis.Node)) setIsNavMenuOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setIsAccountMenuOpen(false); setIsNavMenuOpen(false) }
    }
    window.addEventListener('pointerdown', closeOnOutsidePointer)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      window.removeEventListener('pointerdown', closeOnOutsidePointer)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [isAccountMenuOpen, isNavMenuOpen])

  useEffect(() => {
    if (!authToken) { setCurrentUser(null); return }
    let active = true
    fetch(`${API_BASE_URL}/api/auth/me`, { headers: { Authorization: `Bearer ${authToken}` } })
      .then(async response => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.error || '로그인 정보를 확인하지 못했습니다.')
        return data.user as AppUser
      })
      .then(user => { if (active) setCurrentUser(user) })
      .catch(() => {
        if (!active) return
        setAuthToken('')
        setCurrentUser(null)
        try { localStorage.removeItem('iot_auth_token') } catch {}
      })
    return () => { active = false }
  }, [authToken])

  useEffect(() => {
    if (!window.history.state?.iotGlossary) {
      try { window.sessionStorage.removeItem('iot_glossary_history_max_index') } catch {}
      window.history.replaceState({ iotGlossary: true, view: 'home', slug: '', historyIndex: 0 }, '', window.location.pathname + window.location.search)
    } else if (!Number.isInteger(window.history.state.historyIndex)) {
      window.history.replaceState({ ...window.history.state, historyIndex: 0 }, '', window.location.pathname + window.location.search)
    }
    const initialIndex = Number(window.history.state?.historyIndex) || 0
    historyIndexRef.current = initialIndex
    let storedMaxIndex = initialIndex
    try { storedMaxIndex = Number(window.sessionStorage.getItem('iot_glossary_history_max_index')) || initialIndex } catch {}
    maxHistoryIndexRef.current = Math.max(initialIndex, Number(window.history.state?.historyMaxIndex) || initialIndex, storedMaxIndex)
    try { window.sessionStorage.setItem('iot_glossary_history_max_index', String(maxHistoryIndexRef.current)) } catch {}
    setCanGoBack(initialIndex > 0)
    setCanGoForward(initialIndex < maxHistoryIndexRef.current)

    const handlePopState = (event: PopStateEvent) => {
      const route = event.state
      skipNextHistoryPushRef.current = true
      if (route?.iotGlossary) {
        const nextIndex = Number.isInteger(route.historyIndex)
          ? Number(route.historyIndex)
          : Math.max(0, historyIndexRef.current - 1)
        historyIndexRef.current = nextIndex
        setCanGoBack(nextIndex > 0)
        setCanGoForward(nextIndex < maxHistoryIndexRef.current)
        const view = ['home', 'list', 'detail', 'edit', 'admin'].includes(route.view) ? route.view as typeof currentView : 'home'
        lastHistoryKeyRef.current = `${view}:${route.slug || ''}`
        if (view === 'detail' && route.slug) void fetchTermDetail(String(route.slug))
        else {
          setCurrentView(view)
          if (view !== 'detail') setSelectedTerm(null)
        }
      } else {
        historyIndexRef.current = 0
        setCanGoBack(false)
        setCanGoForward(maxHistoryIndexRef.current > 0)
        lastHistoryKeyRef.current = 'home:'
        setCurrentView('home')
        setSelectedTerm(null)
      }
    }
    const handleMouseBack = (event: MouseEvent) => {
      if (event.button === 3 && window.history.state?.iotGlossary && historyIndexRef.current > 0) {
        event.preventDefault()
        window.history.back()
      }
    }
    window.addEventListener('popstate', handlePopState)
    window.addEventListener('auxclick', handleMouseBack, true)
    return () => {
      window.removeEventListener('popstate', handlePopState)
      window.removeEventListener('auxclick', handleMouseBack, true)
    }
  }, [])

  useEffect(() => {
    const slug = currentView === 'detail' ? selectedTerm?.slug || '' : currentView === 'edit' ? editSlug : ''
    const key = `${currentView}:${slug}`
    if (skipNextHistoryPushRef.current) {
      skipNextHistoryPushRef.current = false
      lastHistoryKeyRef.current = key
      return
    }
    if (lastHistoryKeyRef.current === key) return
    lastHistoryKeyRef.current = key
    const nextIndex = historyIndexRef.current + 1
    historyIndexRef.current = nextIndex
    maxHistoryIndexRef.current = nextIndex
    try { window.sessionStorage.setItem('iot_glossary_history_max_index', String(nextIndex)) } catch {}
    setCanGoBack(nextIndex > 0)
    setCanGoForward(false)
    const currentHistoryState = window.history.state
    if (currentHistoryState?.iotGlossary) {
      window.history.replaceState({ ...currentHistoryState, historyMaxIndex: nextIndex }, '', window.location.href)
    }
    window.history.pushState({ iotGlossary: true, view: currentView, slug, historyIndex: nextIndex, historyMaxIndex: nextIndex }, '', slug ? `?term=${encodeURIComponent(slug)}` : window.location.pathname)
  }, [currentView, selectedTerm?.slug, editSlug])

  // 삭제 확인 모달이 열리면 삭제 버튼에 포커스를 둔다. 키보드 사용자는 Enter로 확인할 수 있다.
  useEffect(() => {
    if (deleteTargetSlug) deleteConfirmButtonRef.current?.focus()
  }, [deleteTargetSlug])

  // 문서 목록과 그래프 데이터 로드
  const fetchData = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/terms`)
      if (!res.ok) throw new Error(`용어 목록을 불러오지 못했습니다. (${res.status})`)
      const data = await res.json()
      if (data && data.nodes) {
        const normalizedTerms: TermDetail[] = (data.terms || []).map(normalizeTerm)
        const termsBySlug = new Map(normalizedTerms.map(term => [term.slug, term]))
        const rawNodes: Node[] = data.nodes
        const rawLinks: Link[] = data.links || []
        const processedNodes = rawNodes.map(node => {
          const term = termsBySlug.get(node.slug)
          return {
            ...node,
            category: term?.category || node.category || '',
            tags: term ? parseTags(term.tags) : parseTags(node.tags as any),
          }
        })
        setNodes(processedNodes)
        setLinks(rawLinks)
        setAllTerms(normalizedTerms.length ? normalizedTerms : processedNodes.map(normalizeTerm))
      }
    } catch (err) {
      console.error("데이터 로드 실패:", err)
      showErrorTab(err instanceof Error ? err.message : "용어 목록을 불러오지 못했습니다.")
    }
  }

  useEffect(() => {
    const initialize = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/api/init`)
        if (!response.ok) throw new Error('데이터베이스 초기화에 실패했습니다.')
      } catch (error) { console.error('서비스 초기화 실패:', error) }
      await fetchData()
    }
    void initialize()
  }, [])

  useEffect(() => {
    const slug = new URLSearchParams(window.location.search).get('term')
    if (slug) void fetchTermDetail(slug)
  }, [])

  // 상세 보기 화면에서 Ctrl + Delete 키 입력 시 문서 삭제 단축키 처리
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && (e.key === 'Delete' || e.code === 'Delete')) {
        if (currentView === 'detail' && selectedTerm) {
          e.preventDefault()
          handleDelete(selectedTerm.slug)
        }
      }
    }
    window.addEventListener('keydown', handleGlobalKeyDown)
    return () => window.removeEventListener('keydown', handleGlobalKeyDown)
  }, [currentView, selectedTerm])

  // 편집 화면 진입 시 저장된 Markdown 원문을 편집기에 채우고 커서를 끝에 둔다.
  useEffect(() => {
    if (currentView !== 'edit' || !editorRef.current) return
    const editor = editorRef.current
    hydrateMarkdownEditor(editor, editContent || '')
    editor.focus()
    const selection = window.getSelection()
    if (selection) {
      const range = document.createRange()
      range.selectNodeContents(editor)
      range.collapse(false)
      selection.removeAllRanges()
      selection.addRange(range)
      editorRangeRef.current = range.cloneRange()
    }
  }, [currentView, editSlug, allTerms])

  // 최근 방문 페이지 기록 함수
  const addRecentSlug = (slug: string) => {
    setRecentSlugs(prev => {
      const filtered = prev.filter(s => s !== slug)
      const updated = [slug, ...filtered].slice(0, 4)
      try {
        localStorage.setItem('iot_recent_slugs', JSON.stringify(updated))
      } catch {}
      return updated
    })
  }

  useEffect(() => {
    if (currentView === 'admin' && currentUser?.role !== 'admin') setCurrentView('home')
  }, [currentView, currentUser?.role])

  const goBack = () => {
    if (currentView === 'edit' && isNewDraft) { void handleCancelEdit(); return }
    if (historyIndexRef.current > 0 && window.history.state?.iotGlossary) { window.history.back(); return }
    if (currentView === 'detail' || currentView === 'edit') setCurrentView(previousView)
    else setCurrentView('home')
  }

  const goForward = () => {
    if (historyIndexRef.current < maxHistoryIndexRef.current) window.history.forward()
  }

  const completeLogin = (data: any) => {
    if (!data?.token || !data?.user) throw new Error('계정 응답이 올바르지 않습니다.')
    setAuthToken(String(data.token))
    setCurrentUser(data.user as AppUser)
    try { localStorage.setItem('iot_auth_token', String(data.token)) } catch {}
    setIsAuthOpen(false)
    setAuthError('')
    setAuthPassword('')
  }

  const handleAuthSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setAuthBusy(true)
    setAuthError('')
    try {
      const endpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login'
      const body: Record<string, string> = { username: authUsername.trim(), password: authPassword }
      if (authMode === 'register') body.display_name = authDisplayName.trim()
      const response = await fetch(`${API_BASE_URL}${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || `계정 요청에 실패했습니다. (${response.status})`)
      completeLogin(data)
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : '계정 요청에 실패했습니다.')
    } finally { setAuthBusy(false) }
  }

  const handleLogout = async () => {
    try { await apiFetch('/api/auth/logout', { method: 'POST' }) } catch {}
    setAuthToken('')
    setCurrentUser(null)
    setIsAccountMenuOpen(false)
    setIsNavMenuOpen(false)
    try { localStorage.removeItem('iot_auth_token') } catch {}
  }

  const loadTermHistory = async (slug: string) => {
    if (!currentUser) { setIsAuthOpen(true); setAuthError('변경 이력을 보려면 로그인해주세요.'); return }
    setHistoryBusy(true)
    setIsHistoryOpen(true)
    try {
      const response = await apiFetch(`/api/terms/${encodeURIComponent(slug)}/history`)
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '변경 이력을 불러오지 못했습니다.')
      setHistoryEntries(data.history || [])
    } catch (error) {
      showErrorTab(error instanceof Error ? error.message : '변경 이력을 불러오지 못했습니다.')
      setIsHistoryOpen(false)
    } finally { setHistoryBusy(false) }
  }

  const submitFeedback = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!currentUser) { setIsAuthOpen(true); setAuthError('피드백을 보내려면 로그인해주세요.'); return }
    setFeedbackBusy(true)
    try {
      const response = await apiFetch('/api/feedback', { method: 'POST', body: JSON.stringify({ message: feedbackMessage }) })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '피드백 접수에 실패했습니다.')
      setFeedbackMessage('')
      setIsFeedbackOpen(false)
      showSuccessTab('피드백이 접수되었습니다.')
    } catch (error) {
      showErrorTab(error instanceof Error ? error.message : '피드백 접수에 실패했습니다.')
    } finally { setFeedbackBusy(false) }
  }

  const loadFeedbackInbox = async () => {
    if (currentUser?.role !== 'admin') return
    try {
      const response = await apiFetch('/api/admin/feedback')
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '피드백 목록을 불러오지 못했습니다.')
      setFeedbackEntries(data.feedback || [])
    } catch (error) { showErrorTab(error instanceof Error ? error.message : '피드백 목록을 불러오지 못했습니다.') }
  }

  const loadDeletionLogs = async () => {
    if (currentUser?.role !== 'admin') return
    setDeletionLogsBusy(true)
    try {
      const response = await apiFetch('/api/admin/deletion-logs')
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '문서 삭제 로그를 불러오지 못했습니다.')
      setDeletionLogEntries(data.logs || [])
    } catch (error) {
      showErrorTab(error instanceof Error ? error.message : '문서 삭제 로그를 불러오지 못했습니다.')
    } finally {
      setDeletionLogsBusy(false)
    }
  }

  const openAdminPage = () => {
    if (currentUser?.role !== 'admin') return
    setAdminTab('load-test')
    setCurrentView('admin')
    setSelectedTerm(null)
    setGraphPreviewTerm(null)
    setIsGraphModalOpen(false)
    void loadFeedbackInbox()
    void loadDeletionLogs()
  }

  const updateFeedbackStatus = async (id: number, status: 'reviewing' | 'resolved') => {
    try {
      const response = await apiFetch(`/api/admin/feedback/${id}/status`, { method: 'POST', body: JSON.stringify({ status }) })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '피드백 상태 변경에 실패했습니다.')
      setFeedbackEntries(items => items.map(item => item.id === id ? { ...item, status } : item))
    } catch (error) { showErrorTab(error instanceof Error ? error.message : '피드백 상태 변경에 실패했습니다.') }
  }

  // 특정 용어 상세 조회
  const fetchTermDetail = async (slug: string) => {
    if (currentView !== 'detail' && currentView !== 'edit') {
      setPreviousView(currentView === 'list' ? 'list' : 'home')
    }
    try {
      const res = await fetch(`${API_BASE_URL}/api/terms/${encodeURIComponent(slug)}`)
      if (!res.ok) throw new Error(`문서를 불러오지 못했습니다. (${res.status})`)
      const data = await res.json()
      if (data.term) {
        setSelectedTerm(normalizeTerm(data.term))
        setCurrentView('detail')
        setSearchQuery('')
        setIsHomeSearchFocused(false)
        if (new URLSearchParams(window.location.search).has('term')) {
          window.history.replaceState({ ...(window.history.state || {}), iotGlossary: true }, '', window.location.pathname)
        }
        addRecentSlug(slug)
      }
    } catch (err) {
      console.error("상세 조회 실패:", err)
      showErrorTab(err instanceof Error ? err.message : "문서 상세 정보를 불러오지 못했습니다.")
    }
  }

  const filteredListTerms = useMemo(() => {
    const query = listSearchQuery.trim().toLocaleLowerCase()
    return allTerms.filter(term => {
      const categoryMatches = selectedListCategories.length === 0 || selectedListCategories.includes(term.category?.trim() || '')
      const tagMatches = selectedListTags.every(tag => parseTags(term.tags).some(item => item.toLocaleLowerCase() === tag.toLocaleLowerCase()))
      const searchable = [term.title, term.slug, term.category || '', term.content.slice(0, 500), ...parseTags(term.tags)].join(' ').toLocaleLowerCase()
      return categoryMatches && tagMatches && (!query || searchable.includes(query))
    })
  }, [allTerms, selectedListCategories, selectedListTags, listSearchQuery])
  const sortedListTerms = useMemo(() => {
    const items = [...filteredListTerms]
    if (listSortOrder === 'title') return items.sort((a, b) => a.title.localeCompare(b.title, 'ko'))
    if (listSortOrder === 'oldest') return items.sort((a, b) => new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime())
    return items.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
  }, [filteredListTerms, listSortOrder])
  const filteredListSlugs = useMemo(() => new Set(filteredListTerms.map(term => term.slug)), [filteredListTerms])

  // 그래프뷰: 좌표 캐시, 필터 일치 노드만 렌더링하고 노드 수에 따라 시뮬레이션 비용을 조정한다.
  useEffect(() => {
    const graphElement = isGraphModalOpen ? largeGraphRef.current : minimapRef.current
    if (!graphElement) return

    const svg = d3.select(graphElement)
    svg.selectAll('*').remove()
    if (currentView === 'home' || nodes.length === 0) return

    const graphBounds = graphElement.getBoundingClientRect()
    const width = isGraphModalOpen ? Math.max(320, Math.round(graphBounds.width)) : Math.round(graphBounds.width) || 340
    const height = isGraphModalOpen ? Math.max(320, Math.round(graphBounds.height)) : Math.round(graphBounds.height) || 340
    graphElement.setAttribute('viewBox', `0 0 ${width} ${height}`)
    // 본문 옆 작은 그래프에서는 한 손가락 동작을 페이지 스크롤에 양보한다. 노드 탭과 두 손가락 확대는 그대로 동작한다.
    const yieldsTouchToPage = !isGraphModalOpen && isTouchDevice()
    const activeSlug = isGraphModalOpen && graphPreviewTerm
      ? graphPreviewTerm.slug
      : currentView === 'detail' ? selectedTerm?.slug || ''
      : currentView === 'edit' ? editSlug
      : ''
    let relevantNodes = nodes
    let relevantLinks = links

    if ((currentView === 'detail' || currentView === 'edit') && activeSlug) {
      const activeTerm = allTerms.find(term => term.slug === activeSlug)
      const linkedSlugs = new Set(
        currentView === 'edit' && editSlug === activeSlug
          ? editLinkedSlugs
          : activeTerm?.linked_slugs || []
      )
      relevantNodes = nodes.filter(node => node.slug === activeSlug || linkedSlugs.has(node.slug))
      const relevantNodeIds = new Set(relevantNodes.map(node => node.id))
      relevantLinks = links.filter(link => {
        const sourceId = typeof link.source === 'object' ? link.source.id : link.source
        const targetId = typeof link.target === 'object' ? link.target.id : link.target
        return relevantNodeIds.has(sourceId) && relevantNodeIds.has(targetId)
      })
    }
    else if (currentView === 'list') {
      const visibleSlugs = filteredListSlugs
      relevantNodes = nodes.filter(node => visibleSlugs.has(node.slug))
      const visibleIds = new Set(relevantNodes.map(node => node.id))
      relevantLinks = links.filter(link => {
        const sourceId = typeof link.source === 'object' ? link.source.id : link.source
        const targetId = typeof link.target === 'object' ? link.target.id : link.target
        return visibleIds.has(sourceId) && visibleIds.has(targetId)
      })
    }

    if (relevantNodes.length === 0) return

    // React 상태 객체를 D3가 직접 변경하지 않도록 복사하고, 이전 위치는 slug 기준으로 재사용한다.
    const simulationNodes: Node[] = relevantNodes.map((node, index) => {
      const cached = graphPositionsRef.current.get(node.slug)
      const seedIndex = graphPositionsRef.current.size + index
      const seedAngle = seedIndex * Math.PI * (3 - Math.sqrt(5))
      const seedRadius = (NODE_RADIUS * 2 + 18) * Math.sqrt(seedIndex)
      return {
        ...node,
        // 저장된 좌표가 없는 신규 노드도 D3 기본 원점 근처에 겹쳐 생성되지 않도록 분산한다.
        x: cached?.x ?? node.x ?? Math.cos(seedAngle) * seedRadius,
        y: cached?.y ?? node.y ?? Math.sin(seedAngle) * seedRadius,
        vx: 0,
        vy: 0,
        fx: null,
        fy: null
      }
    })
    const simulationLinks: Array<{ source: number | Node; target: number | Node }> = relevantLinks.map(link => ({
      source: typeof link.source === 'object' ? link.source.id : link.source,
      target: typeof link.target === 'object' ? link.target.id : link.target
    }))

    const nodeCount = simulationNodes.length
    const largeGraph = nodeCount > 1200
    const veryLargeGraph = nodeCount > 2500

    const container = svg.append('g')
    const labelThreshold = 160
    const maxLabelCount = nodeCount > 5000 ? 250 : nodeCount > 2500 ? 400 : nodeCount > 1200 ? 600 : nodeCount
    const labelStep = Math.max(1, Math.ceil(nodeCount / Math.max(1, maxLabelCount)))
    const labelableSlugs = new Set(simulationNodes.filter((node, index) => index % labelStep === 0 || node.slug === activeSlug).map(node => node.slug))
    let nodeGroups: any = null
    let allLabelsCreated = nodeCount <= labelThreshold

    const ensureLabels = (includeAll: boolean) => {
      if (!nodeGroups) return
      nodeGroups.each(function(this: SVGGElement, d: Node) {
        if (!includeAll && d.slug !== activeSlug) return
        if (includeAll && !labelableSlugs.has(d.slug)) return
        const group = d3.select(this)
        if (!group.select('text').empty()) return
        group.append('text')
          .text(d.title)
          .attr('x', NODE_RADIUS + 5)
          .attr('y', 4)
          .attr('fill', '#1e293b')
          .attr('font-size', '11px')
          .attr('font-family', '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif')
          .attr('font-weight', 500)
          .style('pointer-events', 'none')
      })
    }

    const zoom = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.05, 4])
      .filter(event => (!event.ctrlKey || event.type === 'wheel') && !event.button && !(yieldsTouchToPage && event.touches?.length === 1))
      .on('zoom', event => {
        container.attr('transform', event.transform)
        const showLabels = nodeCount <= labelThreshold || event.transform.k >= 1.25
        if (showLabels && !allLabelsCreated) {
          ensureLabels(true)
          allLabelsCreated = true
        }
        nodeGroups?.select('text').style('display', (d: Node) => showLabels || d.slug === activeSlug ? null : 'none')
      })
    svg.call(zoom as any)

    const connectedNodeIds = new Set<number>()
    simulationLinks.forEach(link => {
      connectedNodeIds.add(typeof link.source === 'object' ? link.source.id : link.source)
      connectedNodeIds.add(typeof link.target === 'object' ? link.target.id : link.target)
    })
    const isolatedNodes = simulationNodes.filter(node => !connectedNodeIds.has(node.id))

    // 연결되지 않은 노드가 기존 연결선 위에 놓이지 않도록 선분과의 간격을 확보한다.
    const avoidLinkOverlap = (alpha: number) => {
      if (!isolatedNodes.length || !simulationLinks.length || isolatedNodes.length * simulationLinks.length > 12000) return
      const clearance = NODE_RADIUS * 2 + 8

      isolatedNodes.forEach(node => {
        const nodeX = node.x ?? width / 2
        const nodeY = node.y ?? height / 2
        let pushX = 0
        let pushY = 0

        simulationLinks.forEach((link: any) => {
          const source = link.source as Node
          const target = link.target as Node
          if (!source || !target || typeof source !== 'object' || typeof target !== 'object') return

          const startX = source.x ?? width / 2
          const startY = source.y ?? height / 2
          const segmentX = (target.x ?? width / 2) - startX
          const segmentY = (target.y ?? height / 2) - startY
          const segmentLengthSquared = segmentX * segmentX + segmentY * segmentY
          const projection = segmentLengthSquared > 0
            ? Math.max(0, Math.min(1, ((nodeX - startX) * segmentX + (nodeY - startY) * segmentY) / segmentLengthSquared))
            : 0
          const closestX = startX + projection * segmentX
          const closestY = startY + projection * segmentY
          let offsetX = nodeX - closestX
          let offsetY = nodeY - closestY
          let distance = Math.sqrt(offsetX * offsetX + offsetY * offsetY)

          if (distance >= clearance) return
          if (distance < 0.001) {
            const angle = ((node.id * 37 + (source.id + target.id) * 13) % 360) * Math.PI / 180
            offsetX = Math.cos(angle)
            offsetY = Math.sin(angle)
            distance = 1
          }

          const strength = (clearance - distance) * alpha * 0.16
          pushX += (offsetX / distance) * strength
          pushY += (offsetY / distance) * strength
        })

        node.vx = (node.vx ?? 0) + pushX
        node.vy = (node.vy ?? 0) + pushY
      })
    }

    const nodeDegrees = new Map<number, number>()
    simulationLinks.forEach(link => {
      const sourceId = typeof link.source === 'object' ? link.source.id : link.source
      const targetId = typeof link.target === 'object' ? link.target.id : link.target
      nodeDegrees.set(sourceId, (nodeDegrees.get(sourceId) || 0) + 1)
      nodeDegrees.set(targetId, (nodeDegrees.get(targetId) || 0) + 1)
    })

    const linkStrength = (link: any) => {
      const sourceId = typeof link.source === 'object' ? link.source.id : link.source
      const targetId = typeof link.target === 'object' ? link.target.id : link.target
      const sourceDegree = nodeDegrees.get(sourceId) || 1
      const targetDegree = nodeDegrees.get(targetId) || 1
      const defaultStrength = 1 / Math.min(sourceDegree, targetDegree)
      const softenedStrength = defaultStrength * 0.7
      return largeGraph ? Math.max(0.08, softenedStrength) : softenedStrength
    }

    const simulation = d3.forceSimulation(simulationNodes as d3.SimulationNodeDatum[])
      .alpha(largeGraph ? 0.3 : 0.5)
      .alphaMin(largeGraph ? 0.02 : 0.008)
      .alphaDecay(largeGraph ? 0.1 : 0.12)
      .velocityDecay(largeGraph ? 0.68 : 0.64)
      .force('link', d3.forceLink(simulationLinks as any).id((d: any) => d.id).distance(largeGraph ? 96 : 112).strength(linkStrength).iterations(1))
      .force('charge', d3.forceManyBody().strength(largeGraph ? -28 : -105).distanceMax(largeGraph ? 150 : 220).theta(largeGraph ? 1.15 : 0.9))
      .force('center', d3.forceCenter(width / 2, height / 2))
      .force('collide', d3.forceCollide().radius(NODE_RADIUS + (largeGraph ? 8 : 11)).iterations(1))
      .force('avoid-links', nodeCount <= 300 ? avoidLinkOverlap as any : null)

    const linkSelection = container.append('g')
      .attr('class', 'graph-links')
      .attr('stroke', '#cbd5e1')
      .attr('stroke-opacity', 0.8)
      .attr('stroke-width', 1.35)
      .selectAll('line')
      .data(simulationLinks)
      .join('line')

    nodeGroups = container.append('g')
      .selectAll<SVGGElement, Node>('g')
      .data(simulationNodes)
      .join('g')
      .attr('class', 'graph-node')
      .style('cursor', 'grab')

    // 노드 수와 관계없이 드래그를 허용하고, 드래그 중에는 주변 링크의 장력도 다시 활성화한다.
    nodeGroups
      .style('pointer-events', 'all')
      .call(d3.drag<SVGGElement, Node>()
        .filter(event => !event.ctrlKey && !event.button && !(yieldsTouchToPage && event.touches))
        .on('start', (event, d) => {
          if (!event.active) simulation.alphaTarget(largeGraph ? 0.06 : 0.1).restart()
          d.fx = d.x ?? 0
          d.fy = d.y ?? 0
          d3.select(event.sourceEvent.target.closest('g') || event.sourceEvent.target.parentNode).raise()
        })
        .on('drag', (event, d) => {
          d.fx = event.x
          d.fy = event.y
          if (typeof d.fx === 'number' && typeof d.fy === 'number') {
            graphPositionsRef.current.set(d.slug, { x: d.fx, y: d.fy })
          }
        })
        .on('end', (_event, d) => {
          d.fx = null
          d.fy = null
          if (typeof d.x === 'number' && typeof d.y === 'number') graphPositionsRef.current.set(d.slug, { x: d.x, y: d.y })
          simulation.alphaTarget(0).alpha(Math.max(simulation.alpha(), largeGraph ? 0.05 : 0.07)).restart()
        })
      )

    // 눈에 보이는 원보다 큰 투명 원을 먼저 두어 클릭 가능한 영역을 확보한다.
    nodeGroups.append('circle')
      .attr('r', NODE_RADIUS + 8)
      .attr('fill', 'transparent')
      .style('pointer-events', 'all')

    const nodeCircles = nodeGroups.append('circle')
      .attr('r', NODE_RADIUS)
      .attr('fill', (d: Node) => getCategoryColor(d.category))
      .attr('stroke', '#ffffff')
      .attr('stroke-width', (d: Node) => d.slug === activeSlug ? 4 : 1.75)
    if (!veryLargeGraph) {
      nodeCircles.append('title')
        .text((d: Node) => `${d.title} · ${d.category || '카테고리 없음'}`)
    }

    ensureLabels(nodeCount <= labelThreshold)

    const selectGraphNode = (node: Node) => {
      if (isGraphModalOpen) {
        const existingTerm = allTerms.find(term => term.slug === node.slug)
        setGraphPreviewTerm(existingTerm || {
          id: node.id,
          slug: node.slug,
          title: node.title,
          content: '',
          linked_slugs: node.linked_slugs || [],
          category: node.category || '',
          tags: parseTags(node.tags),
          updated_at: ''
        })
        return
      }
      void fetchTermDetail(node.slug)
    }

    // 각 노드의 클릭을 직접 처리해 확대 상태에서도 바로 문서를 선택한다.
    nodeGroups.on('click.graph-node', (event: any, d: Node) => {
      event.stopPropagation()
      selectGraphNode(d)
    })

    // 노드 경계 근처를 클릭한 경우, 현재 좌표로 새 인덱스를 만들어 가장 가까운 노드를 찾는다.
    svg.on('click.graph-node', (event: any) => {
      const target = event.target as Element | null
      if (target?.closest?.('.graph-node')) return
      const screenPoint = d3.pointer(event, graphElement)
      const transform = d3.zoomTransform(graphElement)
      const graphPoint = transform.invert(screenPoint)
      const hitRadius = Math.max(NODE_RADIUS + 9, 16 / Math.max(0.08, transform.k))
      const index = d3.quadtree<Node>()
        .x(node => node.x ?? 0)
        .y(node => node.y ?? 0)
        .addAll(simulationNodes)
      const nearestNode = index.find(graphPoint[0], graphPoint[1], hitRadius)
      if (!nearestNode) return
      event.stopPropagation()
      selectGraphNode(nearestNode)
    })

    const fitView = () => {
      const positioned = simulationNodes.filter(node => Number.isFinite(node.x) && Number.isFinite(node.y))
      if (!positioned.length) return
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
      positioned.forEach(node => {
        x0 = Math.min(x0, node.x as number)
        x1 = Math.max(x1, node.x as number)
        y0 = Math.min(y0, node.y as number)
        y1 = Math.max(y1, node.y as number)
      })
      const boundsWidth = Math.max(1, x1 - x0)
      const boundsHeight = Math.max(1, y1 - y0)
      const padding = NODE_RADIUS * 2 + 12
      const availableWidth = Math.max(1, width - padding * 2)
      const availableHeight = Math.max(1, height - padding * 2)
      const scale = Math.min(1.2, Math.max(0.05, 0.9 / Math.max(boundsWidth / availableWidth, boundsHeight / availableHeight)))
      const midX = (x0 + x1) / 2
      const midY = (y0 + y1) / 2
      svg.call(zoom.transform as any, d3.zoomIdentity
        .translate(width / 2 - scale * midX, height / 2 - scale * midY)
        .scale(scale))
    }

    const renderGraphPositions = () => {
      linkSelection
        .attr('x1', (d: any) => d.source.x)
        .attr('y1', (d: any) => d.source.y)
        .attr('x2', (d: any) => d.target.x)
        .attr('y2', (d: any) => d.target.y)
      nodeGroups.attr('transform', (d: Node) => `translate(${d.x ?? width / 2}, ${d.y ?? height / 2})`)
    }

    simulation.on('tick', renderGraphPositions)
    simulation.on('end', () => {
      simulationNodes.forEach(node => {
        if (typeof node.x === 'number' && typeof node.y === 'number') {
          graphPositionsRef.current.set(node.slug, { x: node.x, y: node.y })
        }
      })
    })

    // 화면을 전환한 직후 초기 배치와 전체 화면 맞춤을 끝내고, 뒤늦은 자동 확대 변경을 방지한다.
    simulation.stop()
    const initialTicks = nodeCount > 5000 ? 0 : nodeCount > 1200 ? 8 : nodeCount > 300 ? 36 : 120
    simulation.tick(initialTicks)
    renderGraphPositions()
    fitView()
    // 첫 화면을 먼저 그린 뒤 제한된 시간 동안 물리 엔진을 실행해 연결선 장력이 실제 배치를 정돈한다.
    simulation.alpha(largeGraph ? 0.22 : 0.1).restart()

    return () => {
      simulation.stop()
      simulationNodes.forEach(node => {
        if (typeof node.x === 'number' && typeof node.y === 'number') {
          graphPositionsRef.current.set(node.slug, { x: node.x, y: node.y })
        }
      })
      svg.on('.zoom', null)
      svg.on('click.graph-node', null)
      svg.selectAll('*').remove()
    }
  }, [nodes, links, currentView, selectedTerm?.slug, graphPreviewTerm?.slug, editSlug, editLinkedSlugs, allTerms, categoryColorMap, filteredListSlugs, isGraphModalOpen])

  // 내용 작성 탭 진입 시점에 정식 노드 생성
  const handleProceedToEdit = async () => {
    if (!currentUser) { setIsAuthOpen(true); setAuthError('문서를 만들려면 먼저 로그인해주세요.'); return }
    if (!newTitle.trim()) {
      showErrorTab('문서 제목을 입력해주세요.')
      return
    }

    const pendingCategory = createCategorySearch.trim()
    const categoryToSave = pendingCategory
      ? categories.find(category => category.toLocaleLowerCase() === pendingCategory.toLocaleLowerCase()) || pendingCategory
      : newCategory.trim()
    const pendingTags = parseTags(createTagSearch).map(tag => tag.replace(/^#+/, ''))
    const tagsToSave = parseTags([...parseTags(newTagsText), ...pendingTags])

    let baseSlug = newTitle.trim().toLowerCase().replace(/[^a-z0-9가-힣]+/g, '-')
    if (!baseSlug || baseSlug === '-') {
      baseSlug = 'term'
    }
    const slug = baseSlug + '-' + Date.now()
    const initialContent = DOCUMENT_TEMPLATES.find(template => template.id === newTemplate)?.content ?? ''

    try {
      const res = await apiFetch('/api/terms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: slug,
          title: newTitle,
          content: initialContent,
          category: categoryToSave || null,
          tags: tagsToSave,
          linked_slugs: []
        })
      })

      if (res.ok) {
        setIsModalOpen(false)
        setIsNewDraft(true)
        await fetchData()
        
        const detailRes = await fetch(`${API_BASE_URL}/api/terms/${encodeURIComponent(slug)}`)
        if (!detailRes.ok) throw new Error(`생성한 문서를 불러오지 못했습니다. (${detailRes.status})`)
        const detailData = await detailRes.json()
        if (detailData.term) {
          const term = normalizeTerm(detailData.term)
          setSelectedTerm(term)
          setEditSlug(term.slug)
          setEditTitle(term.title)
          setEditContent(term.content)
          setEditLinkedSlugs(term.linked_slugs || [])
          setEditCategory(term.category || '')
          setEditTagsText(parseTags(term.tags).join(', '))
          setCurrentView('edit')
        }
      } else {
        const errData = await res.json().catch(() => ({}))
        showErrorTab("문서 생성에 실패했습니다: " + (errData.error || res.statusText))
      }
    } catch (err) {
      console.error("생성 에러:", err)
      showErrorTab(err instanceof Error ? err.message : "서버 통신 중 오류가 발생했습니다.")
    }
  }

  // 문서 저장
  const handleSaveEdit = async () => {
    if (!currentUser) { setIsAuthOpen(true); setAuthError('문서를 저장하려면 먼저 로그인해주세요.'); return }

    try {
      const content = editorRef.current ? serializeMarkdownEditor(editorRef.current) : editContent
      const linkedSlugs = extractWikiLinkedSlugs(content, allTerms, editSlug)
      const res = await apiFetch('/api/terms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: editSlug,
          title: editTitle,
          content,
          category: editCategory.trim() || null,
          tags: parseTags(editTagsText),
          linked_slugs: linkedSlugs
        })
      })

      if (res.ok) {
        setEditLinkedSlugs(linkedSlugs)
        setIsNewDraft(false)
        await fetchData()
        await fetchTermDetail(editSlug)
      } else {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || `저장에 실패했습니다. (${res.status})`)
      }
    } catch (err) {
      console.error("저장 에러:", err)
      showErrorTab(err instanceof Error ? err.message : "문서 저장 중 오류가 발생했습니다.")
    }
  }

  const handleTaskCheckboxToggle = async (checkbox: HTMLInputElement) => {
    if (taskToggleBusyRef.current) {
      checkbox.checked = !checkbox.checked
      return
    }
    if (!currentUser) {
      checkbox.checked = !checkbox.checked
      setAuthMode('login')
      setAuthError('할 일 상태를 저장하려면 로그인해주세요.')
      setIsAuthOpen(true)
      return
    }
    if (!selectedTerm) return

    const lineIndex = Number(checkbox.dataset.taskLine)
    const sourceLines = selectedTerm.content.replace(/\r\n?/g, '\n').split('\n')
    if (!Number.isInteger(lineIndex) || lineIndex < 0 || lineIndex >= sourceLines.length) {
      checkbox.checked = !checkbox.checked
      showErrorTab('할 일 항목의 원본 위치를 찾을 수 없습니다.')
      return
    }
    const taskLine = sourceLines[lineIndex]
    const taskMatch = taskLine.match(/^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\]\s+.*)$/)
    if (!taskMatch) {
      checkbox.checked = !checkbox.checked
      showErrorTab('이 할 일 항목의 Markdown 형식을 확인할 수 없습니다.')
      return
    }

    const nextChecked = checkbox.checked
    sourceLines[lineIndex] = `${taskMatch[1]}${nextChecked ? 'x' : ' '}${taskMatch[3]}`
    const nextContent = sourceLines.join('\n')
    taskToggleBusyRef.current = true
    try {
      const response = await apiFetch('/api/terms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: selectedTerm.slug,
          title: selectedTerm.title,
          content: nextContent,
          category: selectedTerm.category || null,
          tags: parseTags(selectedTerm.tags),
          linked_slugs: extractWikiLinkedSlugs(nextContent, allTerms, selectedTerm.slug)
        })
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '할 일 상태를 저장하지 못했습니다.')
      await fetchData()
      await fetchTermDetail(selectedTerm.slug)
    } catch (error) {
      checkbox.checked = !nextChecked
      showErrorTab(error instanceof Error ? error.message : '할 일 상태를 저장하지 못했습니다.')
    } finally {
      taskToggleBusyRef.current = false
    }
  }

  // 작성 중 취소 처리
  const handleCancelEdit = async () => {
    if (isNewDraft) {
      try {
        const deleteRes = await apiFetch(`/api/terms/${encodeURIComponent(editSlug)}`, { method: 'DELETE' })
        if (!deleteRes.ok) throw new Error(`임시 문서 삭제에 실패했습니다. (${deleteRes.status})`)
        await fetchData()
      } catch (err) {
        console.error("임시 문서 삭제 실패:", err)
        showErrorTab(err instanceof Error ? err.message : "임시 문서 삭제에 실패했습니다.")
      }
      setIsNewDraft(false)
      setSelectedTerm(null)
      setCurrentView(previousView)
    } else {
      fetchTermDetail(editSlug)
    }
  }

  // 삭제 버튼을 누르면 브라우저 알림 대신 앱 내부 확인 모달을 연다.
  const handleDelete = (slug: string) => {
    if (!currentUser) { setIsAuthOpen(true); setAuthError('문서를 삭제하려면 먼저 로그인해주세요.'); return }
    setDeleteTargetSlug(slug)
    setDeleteError('')
  }

  const confirmDelete = async () => {
    if (!deleteTargetSlug || isDeleting) return
    setIsDeleting(true)
    setDeleteError('')
    try {
      const res = await apiFetch(`/api/terms/${encodeURIComponent(deleteTargetSlug)}`, {
        method: 'DELETE'
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || `삭제에 실패했습니다. (${res.status})`)
      }
      await fetchData()
      setDeleteTargetSlug(null)
      setSelectedTerm(null)
      setCurrentView(previousView)
    } catch (err) {
      console.error("삭제 에러:", err)
      const message = err instanceof Error ? err.message : '삭제 중 오류가 발생했습니다.'
      setDeleteError(message)
      showErrorTab(message)
    } finally {
      setIsDeleting(false)
    }
  }

  const handleGenerateTestNodes = async () => {
    if (currentUser?.role !== 'admin') { setIsAuthOpen(true); setAuthError('관리자 계정으로 로그인해야 합니다.'); return }
    const count = Number(testNodeCount)
    if (!Number.isInteger(count) || count < 1 || count > 10000) {
      showErrorTab('테스트 노드 생성 개수는 1~10,000 사이의 정수로 입력해주세요.')
      return
    }
    setIsTestNodeBusy(true)
    setTestNodeFeedback('')
    try {
      const response = await apiFetch('/api/test-nodes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ count, linkGroups: linkTestNodeGroups, groupSize: 20 })
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || `테스트 노드 생성에 실패했습니다. (${response.status})`)
      await fetchData()
      setTestNodeFeedback(`작업자: ${data.created_by || currentUser?.display_name || '확인 불가'} · ${linkTestNodeGroups
        ? `테스트 노드 ${data.created ?? count}개를 ${data.linked_groups ?? Math.ceil(count / 20)}개 그룹으로 연결했습니다. (그룹당 최대 20개)`
        : `테스트 노드 ${data.created ?? count}개를 생성했습니다.`}`)
    } catch (error) {
      const message = error instanceof Error ? error.message : '테스트 노드 생성에 실패했습니다.'
      setTestNodeFeedback(message)
      showErrorTab(message)
    } finally {
      setIsTestNodeBusy(false)
    }
  }

  const handleDeleteTestNodes = async () => {
    if (currentUser?.role !== 'admin') { setIsAuthOpen(true); setAuthError('관리자 계정으로 로그인해야 합니다.'); return }
    if (!window.confirm('자동 생성한 테스트 노드를 모두 삭제할까요? 일반 문서는 삭제되지 않습니다.')) return
    setIsTestNodeBusy(true)
    setTestNodeFeedback('')
    try {
      const response = await apiFetch('/api/test-nodes', { method: 'DELETE' })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || `테스트 노드 정리에 실패했습니다. (${response.status})`)
      await fetchData()
      setTestNodeFeedback(`작업자: ${data.deleted_by || currentUser?.display_name || '확인 불가'} · 테스트 노드 ${data.deleted ?? 0}개를 삭제했습니다.`)
    } catch (error) {
      const message = error instanceof Error ? error.message : '테스트 노드 정리에 실패했습니다.'
      setTestNodeFeedback(message)
      showErrorTab(message)
    } finally {
      setIsTestNodeBusy(false)
    }
  }

  const openFeedback = () => {
    if (!currentUser) { setIsAuthOpen(true); setAuthError('피드백을 보내려면 로그인해주세요.'); return }
    setIsFeedbackOpen(true)
  }

  const openLogin = () => { setAuthMode('login'); setAuthError(''); setIsAuthOpen(true) }

  const openDocumentList = () => {
    setSearchQuery('')
    setListSearchQuery('')
    setSelectedListCategories([])
    setSelectedListTags([])
    setSelectedTerm(null)
    setGraphPreviewTerm(null)
    setIsGraphModalOpen(false)
    setCurrentView('list')
  }

  // 수정 모드 진입
  const openEditView = () => {
    if (!currentUser) { setIsAuthOpen(true); setAuthError('문서를 수정하려면 먼저 로그인해주세요.'); return }
    if (!selectedTerm) return
    setIsNewDraft(false)
    setEditSlug(selectedTerm.slug)
    setEditTitle(selectedTerm.title)
    setEditContent(selectedTerm.content)
    setEditLinkedSlugs(selectedTerm.linked_slugs || [])
    setEditCategory(selectedTerm.category || '')
    setEditTagsText(parseTags(selectedTerm.tags).join(', '))
    setCurrentView('edit')
  }

  // 새 문서 모달 열기
  const openCreateModal = () => {
    if (!currentUser) { setIsAuthOpen(true); setAuthError('새 문서를 만들려면 먼저 로그인해주세요.'); return }
    setNewTitle('')
    setNewTemplate('basic')
    setNewCategory('')
    setNewTagsText('')
    setCreateCategorySearch('')
    setCreateTagSearch('')
    setIsModalOpen(true)
  }

  // 편집기 커서/선택 영역을 기억해 이미지 업로드 이후에도 삽입 위치를 유지한다.
  const rememberEditorSelection = () => {
    const editor = editorRef.current
    const selection = window.getSelection()
    if (!editor || !selection || selection.rangeCount === 0) return
    const range = selection.getRangeAt(0)
    if (editor.contains(range.commonAncestorContainer)) editorRangeRef.current = range.cloneRange()
  }

  const updateEditorContent = () => {
    if (editorRef.current) setEditContent(serializeMarkdownEditor(editorRef.current))
    rememberEditorSelection()
  }

  const insertNodeAtEditorCursor = (node: globalThis.Node) => {
    const editor = editorRef.current
    if (!editor) return
    editor.focus()
    const selection = window.getSelection()
    const liveRange = selection?.rangeCount ? selection.getRangeAt(0) : null
    const currentRange = liveRange && editor.contains(liveRange.commonAncestorContainer) ? liveRange.cloneRange() : null
    let range = currentRange || editorRangeRef.current?.cloneRange() || null
    if (!range || !editor.contains(range.commonAncestorContainer)) {
      range = document.createRange()
      range.selectNodeContents(editor)
      range.collapse(false)
    }
    range.deleteContents()
    const lastInsertedNode = node.nodeType === 11 ? node.lastChild : node
    range.insertNode(node)
    if (lastInsertedNode && lastInsertedNode.parentNode) range.setStartAfter(lastInsertedNode)
    else range.selectNodeContents(editor)
    range.collapse(true)
    selection?.removeAllRanges()
    selection?.addRange(range)
    editorRangeRef.current = range.cloneRange()
    setEditContent(serializeMarkdownEditor(editor))
  }

  const insertPlainTextAtEditorCursor = (value: string) => {
    const fragment = document.createDocumentFragment()
    const parts = value.replace(/\r\n?/g, '\n').split('\n')
    parts.forEach((part, index) => {
      if (index > 0) fragment.append(document.createElement('br'))
      if (part) fragment.append(document.createTextNode(part))
    })
    insertNodeAtEditorCursor(fragment)
  }

  // 편집 중에는 위키 링크 자동완성에 필요한 텍스트 범위만 바꾼다.
  const replaceEditorTextToken = (
    textNode: Text,
    startOffset: number,
    endOffset: number,
    node: globalThis.Node,
    caretOffset?: number
  ) => {
    const editor = editorRef.current
    const parent = textNode.parentNode
    if (!editor || !parent) return false
    const value = textNode.nodeValue || ''
    const prefix = value.slice(0, startOffset)
    const suffix = value.slice(endOffset)
    const fragment = document.createDocumentFragment()
    if (prefix) fragment.append(document.createTextNode(prefix))
    fragment.append(node)
    const suffixNode = suffix ? document.createTextNode(suffix) : null
    if (suffixNode) fragment.append(suffixNode)
    parent.replaceChild(fragment, textNode)

    const selection = window.getSelection()
    if (selection) {
      const range = document.createRange()
      if (caretOffset !== undefined && node.nodeType === 3) {
        const insertedText = node as Text
        range.setStart(insertedText, Math.min(caretOffset, insertedText.length))
      } else if (suffixNode) range.setStart(suffixNode, 0)
      else range.setStartAfter(node)
      range.collapse(true)
      selection.removeAllRanges()
      selection.addRange(range)
      editorRangeRef.current = range.cloneRange()
    }
    setEditContent(serializeMarkdownEditor(editor))
    return true
  }

  const updateWikiLinkQueryAtCaret = () => {
    const editor = editorRef.current
    const selection = window.getSelection()
    if (!editor || !selection || selection.rangeCount === 0 || !selection.isCollapsed) {
      setWikiLinkQuery(null)
      setWikiLinkPosition(null)
      return
    }
    const range = selection.getRangeAt(0)
    if (range.startContainer.nodeType !== 3 || !editor.contains(range.startContainer)) {
      setWikiLinkQuery(null)
      setWikiLinkPosition(null)
      return
    }
    const textNode = range.startContainer as Text
    const before = (textNode.nodeValue || '').slice(0, range.startOffset)
    const openIndex = before.lastIndexOf('[[')
    if (openIndex < 0 || before.slice(openIndex + 2).includes(']]')) {
      setWikiLinkQuery(null)
      setWikiLinkPosition(null)
      return
    }
    const caretRect = range.getBoundingClientRect()
    const dropdownWidth = Math.min(360, window.innerWidth - 24)
    const dropdownHeight = 220
    const left = Math.max(12, Math.min(caretRect.left, window.innerWidth - dropdownWidth - 12))
    const top = getVisibleBottom() - caretRect.bottom > dropdownHeight + 16
      ? caretRect.bottom + 8
      : Math.max(12, caretRect.top - dropdownHeight - 8)
    setWikiLinkPosition({ top, left })
    setWikiLinkQuery(before.slice(openIndex + 2))
  }

  const insertWikiLinkSuggestion = (term: TermDetail) => {
    const editor = editorRef.current
    const selection = window.getSelection()
    if (!editor || !selection || selection.rangeCount === 0 || !selection.isCollapsed) return
    const range = selection.getRangeAt(0)
    if (range.startContainer.nodeType !== 3) return
    const textNode = range.startContainer as Text
    const before = (textNode.nodeValue || '').slice(0, range.startOffset)
    const openIndex = before.lastIndexOf('[[')
    if (openIndex < 0) return
    replaceEditorTextToken(textNode, openIndex, range.startOffset, document.createTextNode(`[[${term.title}]]`))
    setWikiLinkQuery(null)
    setWikiLinkPosition(null)
  }

  const handleEditorInput = (event: React.FormEvent<HTMLDivElement>) => {
    updateEditorContent()
    const target = event.target as HTMLElement
    if (target.closest('[data-markdown-code-block="true"]')) {
      setMarkdownQuery(null)
      setMarkdownPosition(null)
      setWikiLinkQuery(null)
      setWikiLinkPosition(null)
      return
    }
    const nativeEvent = event.nativeEvent as InputEvent
    if (nativeEvent.isComposing) return
    updateWikiLinkQueryAtCaret()
    updateMarkdownQueryAtCaret()
  }

  const markdownAutocompleteOptions = [
    { key: 'h1', label: '제목 1', description: '큰 제목', insert: '# ', caret: 2 },
    { key: 'h2', label: '제목 2', description: '중간 제목', insert: '## ', caret: 3 },
    { key: 'h3', label: '제목 3', description: '작은 제목', insert: '### ', caret: 4 },
    { key: 'bold', label: '굵게', description: '강조 텍스트', insert: '**굵게**', caret: 2 },
    { key: 'italic', label: '기울임', description: '기울인 텍스트', insert: '*기울임*', caret: 1 },
    { key: 'strike', label: '취소선', description: '취소선 텍스트', insert: '~~취소선~~', caret: 2 },
    { key: 'code', label: '인라인 코드', description: '짧은 코드', insert: '`코드`', caret: 1 },
    { key: 'codeblock', label: '코드 블록', description: '코드블록 삽입', insert: '', caret: 0 },
    { key: 'quote', label: '인용문', description: '인용 문단', insert: '> ', caret: 2 },
    { key: 'ul', label: '글머리 기호', description: '순서 없는 목록', insert: '- ', caret: 2 },
    { key: 'ol', label: '번호 목록', description: '순서 있는 목록', insert: '1. ', caret: 3 },
    { key: 'task', label: '할 일 목록', description: '체크박스 항목', insert: '- [ ] ', caret: 6 },
    { key: 'link', label: '링크', description: '텍스트 링크', insert: '[링크 텍스트](https://)', caret: 1 },
    { key: 'divider', label: '구분선', description: '수평 구분선', insert: '---\n', caret: 4 },
  ]

  const visibleMarkdownOptions = markdownAutocompleteOptions.filter(item => item.key.includes(markdownQuery || ''))

  const updateMarkdownQueryAtCaret = () => {
    const editor = editorRef.current
    const selection = window.getSelection()
    if (!editor || !selection || selection.rangeCount === 0 || !selection.isCollapsed) {
      markdownQueryRef.current = null
      setMarkdownQuery(null)
      setMarkdownPosition(null)
      return
    }
    const range = selection.getRangeAt(0)
    if (range.startContainer.nodeType !== 3 || !editor.contains(range.startContainer)) {
      markdownQueryRef.current = null
      setMarkdownQuery(null)
      setMarkdownPosition(null)
      return
    }
    const textNode = range.startContainer as Text
    const before = (textNode.nodeValue || '').slice(0, range.startOffset)
    const lineStart = before.lastIndexOf('\n') + 1
    const match = before.slice(lineStart).match(/^\/([a-z0-9-]*)$/i)
    if (!match) {
      markdownQueryRef.current = null
      setMarkdownQuery(null)
      setMarkdownPosition(null)
      return
    }
    const caretRect = range.getBoundingClientRect()
    const dropdownWidth = Math.min(300, window.innerWidth - 24)
    const left = Math.max(12, Math.min(caretRect.left, window.innerWidth - dropdownWidth - 12))
    const top = getVisibleBottom() - caretRect.bottom > 250
      ? caretRect.bottom + 8
      : Math.max(12, caretRect.top - 230)
    setMarkdownPosition({ top, left })
    const nextMarkdownQuery = match[1].toLocaleLowerCase()
    if (markdownQueryRef.current !== nextMarkdownQuery) setMarkdownSelectedIndex(0)
    markdownQueryRef.current = nextMarkdownQuery
    setMarkdownQuery(nextMarkdownQuery)
    setWikiLinkQuery(null)
    setWikiLinkPosition(null)
  }

  const applyMarkdownSuggestion = (item: typeof markdownAutocompleteOptions[number]) => {
    const editor = editorRef.current
    const selection = window.getSelection()
    if (!editor || !selection || selection.rangeCount === 0 || !selection.isCollapsed) return
    const range = selection.getRangeAt(0)
    if (range.startContainer.nodeType !== 3) return
    const textNode = range.startContainer as Text
    const before = (textNode.nodeValue || '').slice(0, range.startOffset)
    const lineStart = before.lastIndexOf('\n') + 1
    if (!/^\/[a-z0-9-]*$/i.test(before.slice(lineStart))) return
    if (item.key === 'codeblock') {
      const codePanel = createMarkdownCodeEditor()
      if (!replaceEditorTextToken(textNode, lineStart, range.startOffset, codePanel)) return
      codePanel.after(document.createElement('br'))
      markdownQueryRef.current = null
      setMarkdownQuery(null)
      setMarkdownPosition(null)
      setWikiLinkQuery(null)
      setWikiLinkPosition(null)
      updateEditorContent()
      codePanel.querySelector('textarea')?.focus()
      return
    }
    replaceEditorTextToken(textNode, lineStart, range.startOffset, document.createTextNode(item.insert), item.caret)
    markdownQueryRef.current = null
    setMarkdownQuery(null)
    setMarkdownPosition(null)
    setWikiLinkQuery(null)
    setWikiLinkPosition(null)
    updateEditorContent()
  }

  const handleEditorKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement
    if (target.closest('[data-markdown-code-block="true"]')) {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        handleSaveEdit()
        return
      }
      if (target instanceof HTMLTextAreaElement && event.key === 'Tab') {
        event.preventDefault()
        const start = target.selectionStart
        const end = target.selectionEnd
        target.setRangeText('  ', start, end, 'end')
        target.dispatchEvent(new Event('input', { bubbles: true }))
      }
      return
    }
    if (markdownQuery !== null) {
      if (event.key === 'Escape') {
        event.preventDefault()
        markdownQueryRef.current = null
        setMarkdownQuery(null)
        setMarkdownPosition(null)
        return
      }
      if (visibleMarkdownOptions.length > 0 && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        event.preventDefault()
        setMarkdownSelectedIndex(current => event.key === 'ArrowDown'
          ? (current + 1) % visibleMarkdownOptions.length
          : (current - 1 + visibleMarkdownOptions.length) % visibleMarkdownOptions.length)
        return
      }
      if (visibleMarkdownOptions.length > 0 && (event.key === 'Tab' || (event.key === 'Enter' && !(event.ctrlKey || event.metaKey)))) {
        event.preventDefault()
        const selected = visibleMarkdownOptions[Math.min(markdownSelectedIndex, visibleMarkdownOptions.length - 1)]
        if (selected) applyMarkdownSuggestion(selected)
        return
      }
    }
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault()
      event.stopPropagation()
      handleSaveEdit()
      return
    }
    if (event.key !== 'Enter') return

    const editor = editorRef.current
    const selection = window.getSelection()
    if (!editor || !selection || selection.rangeCount === 0) return
    const range = selection.getRangeAt(0)
    if (!range.collapsed || !editor.contains(range.commonAncestorContainer)) return

    const textBeforeCaret = getTextBeforeEditorCaret(editor, range)
    const currentLine = textBeforeCaret.split('\n').pop() || ''
    const bulletMatch = currentLine.match(/^(\s*)([-*+])\s+(?:\[([ xX])\]\s+)?(.*)$/)
    const orderedMatch = currentLine.match(/^(\s*)(\d+)([.)])\s+(.*)$/)
    const quoteMatch = currentLine.match(/^(\s*)>\s?(.*)$/)
    let continuation = ''
    let lineContent = ''
    let emptyMarker = ''

    if (bulletMatch) {
      const taskPrefix = bulletMatch[3] !== undefined ? '[ ] ' : ''
      emptyMarker = bulletMatch[1] + bulletMatch[2] + ' ' + taskPrefix
      continuation = emptyMarker
      lineContent = bulletMatch[4]
    } else if (orderedMatch) {
      emptyMarker = orderedMatch[1] + orderedMatch[2] + orderedMatch[3] + ' '
      continuation = orderedMatch[1] + String(Number(orderedMatch[2]) + 1) + orderedMatch[3] + ' '
      lineContent = orderedMatch[4]
    } else if (quoteMatch) {
      emptyMarker = quoteMatch[1] + '> '
      continuation = emptyMarker
      lineContent = quoteMatch[2]
    }

    event.preventDefault()
    if (continuation && !lineContent.trim()) {
      if (range.startContainer.nodeType === 3) {
        const textNode = range.startContainer as Text
        const localBefore = (textNode.nodeValue || '').slice(0, range.startOffset)
        if (localBefore.endsWith(emptyMarker)) {
          replaceEditorTextToken(textNode, range.startOffset - emptyMarker.length, range.startOffset, document.createTextNode(''), 0)
        }
      }
      insertPlainTextAtEditorCursor('\n')
    } else {
      insertPlainTextAtEditorCursor('\n' + continuation)
    }
    updateEditorContent()
    updateWikiLinkQueryAtCaret()
    updateMarkdownQueryAtCaret()
  }

  // 이미지 업로드는 현재 커서 위치에 이미지 요소로 직접 삽입한다.
  const insertImageFile = (file: File, altText: string) => {
    if (!file.type.startsWith('image/')) {
      showErrorTab('이미지 파일만 업로드할 수 있습니다.')
      return
    }
    const reader = new FileReader()
    reader.onload = event => {
      const dataUrl = event.target?.result as string
      const image = document.createElement('img')
      image.src = dataUrl
      image.alt = altText
      image.style.maxWidth = '100%'
      image.style.maxHeight = '450px'
      image.style.borderRadius = '12px'
      insertNodeAtEditorCursor(image)
    }
    reader.onerror = () => showErrorTab('이미지를 읽지 못했습니다.')
    reader.readAsDataURL(file)
  }

  const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) insertImageFile(file, file.name)
    event.target.value = ''
  }

  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('[data-markdown-code-block="true"]')) return
    const imageItem = Array.from(event.clipboardData.items).find(item => item.type.startsWith('image/'))
    if (imageItem) {
      const file = imageItem.getAsFile()
      if (!file) return
      event.preventDefault()
      insertImageFile(file, '붙여넣은 이미지')
      return
    }
    // 외부 HTML이 에디터에 그대로 삽입되지 않도록 일반 텍스트만 붙여넣는다.
    event.preventDefault()
    insertPlainTextAtEditorCursor(event.clipboardData.getData('text/plain'))
  }

  // 작성/수정 페이지 단축키 (Ctrl + Enter) 핸들러
  const handleEditKeyDown = (e: React.KeyboardEvent) => {
    if (e.defaultPrevented) return
    if (e.ctrlKey && e.key === 'Enter') {
      e.preventDefault()
      handleSaveEdit()
    }
  }

  const normalizedSearch = searchQuery.trim().toLocaleLowerCase()
  const filteredTerms = normalizedSearch
    ? allTerms.filter(term => {
        const searchable = [term.title, term.slug, term.category || '', ...parseTags(term.tags)]
          .join(' ')
          .toLocaleLowerCase()
        return searchable.includes(normalizedSearch)
      })
    : []

  const categories = [...new Set(allTerms.map(term => (term.category || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'))

  const tagSuggestionStats = useMemo(() => {
    const stats = new Map<string, { count: number; categories: Map<string, number> }>()
    allTerms.forEach(term => {
      const category = (term.category || '').trim()
      parseTags(term.tags).forEach(tag => {
        const current = stats.get(tag) || { count: 0, categories: new Map<string, number>() }
        current.count++
        if (category) current.categories.set(category, (current.categories.get(category) || 0) + 1)
        stats.set(tag, current)
      })
    })
    return stats
  }, [allTerms])

  const getTagSuggestions = (category: string, query: string, selectedTags: string[]) => {
    const normalizedQuery = query.trim().toLocaleLowerCase()
    const selected = new Set(selectedTags.map(tag => tag.toLocaleLowerCase()))
    return [...tagSuggestionStats.entries()]
      .filter(([tag]) => !selected.has(tag.toLocaleLowerCase()) && (!normalizedQuery || tag.toLocaleLowerCase().includes(normalizedQuery)))
      .sort((a, b) => {
        const categoryA = a[1].categories.get(category) || 0
        const categoryB = b[1].categories.get(category) || 0
        return categoryB - categoryA || b[1].count - a[1].count || a[0].localeCompare(b[0], 'ko')
      })
      .slice(0, 10)
      .map(([tag]) => tag)
  }

  const appendTag = (current: string, tag: string) => {
    const values = parseTags(current)
    if (!values.some(value => value.toLocaleLowerCase() === tag.toLocaleLowerCase())) values.push(tag)
    return values.join(', ')
  }

  const listFacetCounts = useMemo(() => {
    const categoryCounts = new Map<string, number>()
    const tagCounts = new Map<string, number>()
    allTerms.forEach(term => {
      const category = term.category?.trim() || ''
      if (category) categoryCounts.set(category, (categoryCounts.get(category) || 0) + 1)
      parseTags(term.tags).forEach(tag => tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1))
    })
    return { categoryCounts, tagCounts }
  }, [allTerms])

  const createSelectedTags = parseTags(newTagsText)
  const metaSelectedTags = parseTags(tempTagsText)
  const normalizedCreateCategorySearch = createCategorySearch.trim().toLocaleLowerCase()
  const normalizedCreateTagSearch = createTagSearch.trim().toLocaleLowerCase()
  const createCategoryChoices = categories
    .filter(category => !normalizedCreateCategorySearch || category.toLocaleLowerCase().includes(normalizedCreateCategorySearch))
    .sort((a, b) => (listFacetCounts.categoryCounts.get(b) || 0) - (listFacetCounts.categoryCounts.get(a) || 0) || a.localeCompare(b, 'ko'))
    .slice(0, 8)
  const createTagChoices = getTagSuggestions(newCategory, createTagSearch, createSelectedTags)
  const createCategoryCanBeAdded = Boolean(createCategorySearch.trim()) &&
    !categories.some(category => category.toLocaleLowerCase() === normalizedCreateCategorySearch)
  const createTagCanBeAdded = Boolean(createTagSearch.trim()) &&
    ![...tagSuggestionStats.keys()].some(tag => tag.toLocaleLowerCase() === normalizedCreateTagSearch) &&
    !createSelectedTags.some(tag => tag.toLocaleLowerCase() === normalizedCreateTagSearch)

  const addCreateCategory = (category: string) => {
    const value = category.trim()
    if (!value) return
    const existing = categories.find(item => item.toLocaleLowerCase() === value.toLocaleLowerCase())
    setNewCategory(existing || value)
    setCreateCategorySearch('')
  }

  const addCreateTag = (tag: string) => {
    const value = tag.trim().replace(/^#+/, '')
    if (!value) return
    setNewTagsText(current => appendTag(current, value))
    setCreateTagSearch('')
  }
  const metaTagChoices = getTagSuggestions(tempCategory, metaTagSearch, metaSelectedTags)
  const activeGraphSlug = isGraphModalOpen && graphPreviewTerm
    ? graphPreviewTerm.slug
    : currentView === 'edit' ? editSlug
    : currentView === 'detail' ? selectedTerm?.slug || ''
    : ''
  const activeGraphLinks = currentView === 'edit'
    ? editLinkedSlugs
    : allTerms.find(term => term.slug === activeGraphSlug)?.linked_slugs || []
  const listTagOptions = [...listFacetCounts.tagCounts.keys()].sort((a,b)=>a.localeCompare(b,'ko'))
  const graphDisplayNodes = (currentView === 'detail' || currentView === 'edit') && activeGraphSlug
    ? nodes.filter(node => node.slug === activeGraphSlug || activeGraphLinks.includes(node.slug))
    : currentView === 'list'
      ? nodes.filter(node => filteredListSlugs.has(node.slug))
      : nodes
  const graphCategories = [...new Set(graphDisplayNodes.map(node => (node.category || '').trim()))].sort((a, b) => a.localeCompare(b, 'ko'))

  return (
    <div data-app-theme={isDarkMode ? 'dark' : 'light'} className="app-shell flex flex-col w-full h-dvh bg-slate-100 font-sans overflow-hidden">
      {/* 상단 네비게이션바 */}
      <header className="flex justify-between items-center gap-2 px-2 py-2 sm:px-4 lg:flex-wrap lg:gap-3 lg:px-5 lg:py-3 bg-white border-b border-slate-200 shadow-sm shrink-0">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1">
            <button type="button" onClick={goBack} disabled={!canGoBack && !(currentView === 'detail' || currentView === 'edit')} className="rounded-lg px-2 py-1 text-xl font-semibold text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-30" aria-label="이전 화면으로" title="뒤로">←</button>
            <button type="button" onClick={goForward} disabled={!canGoForward} className="rounded-lg px-2 py-1 text-xl font-semibold text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-30" aria-label="다음 화면으로" title="앞으로">→</button>
          </div>
          <h1 onClick={() => { setCurrentView('home'); setSearchQuery(''); }} className="whitespace-nowrap text-lg font-extrabold text-blue-600 cursor-pointer sm:text-xl">IoT Glossary</h1>
          <button type="button" onClick={openDocumentList} aria-label="전체 문서 목록 열기" aria-current={currentView === 'list' ? 'page' : undefined} className="ml-1 hidden shrink-0 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 lg:block">모든 문서 보기</button>
        </div>
        <div className="hidden flex-wrap items-center justify-end gap-2 lg:flex">
          <button onClick={openFeedback} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50">피드백 신고</button>
          {currentUser?.role === 'admin' && (
            <button type="button" onClick={openAdminPage} className={`rounded-xl border px-3 py-2 text-sm font-bold transition ${currentView === 'admin' ? 'border-blue-200 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>관리자 페이지</button>
          )}
          {currentUser ? (
            <div ref={accountMenuRef} className="relative">
              <button type="button" onClick={() => setIsAccountMenuOpen(value => !value)} aria-haspopup="menu" aria-expanded={isAccountMenuOpen} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100">
                {currentUser.username}{currentUser.role === 'admin' ? ' · 관리자' : ''} <span className="ml-1 text-slate-400">⌄</span>
              </button>
              {isAccountMenuOpen && (
                <div role="menu" className="absolute right-0 top-full z-[90] mt-2 w-56 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
                  <div className="border-b border-slate-100 pb-2">
                    <p className="text-xs font-bold text-slate-800">계정 설정</p>
                    <p className="mt-1 truncate text-[11px] text-slate-500">{currentUser.display_name} · @{currentUser.username}</p>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-3">
                    <span className="text-xs font-semibold text-slate-700">다크 모드</span>
                    <button type="button" role="switch" aria-checked={isDarkMode} aria-label="다크 모드 설정" onClick={() => setIsDarkMode(value => !value)} className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${isDarkMode ? 'bg-blue-600' : 'bg-slate-300'}`}>
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${isDarkMode ? 'translate-x-4' : 'translate-x-0.5'}`} />
                    </button>
                  </div>
                  <button type="button" role="menuitem" onClick={() => void handleLogout()} className="w-full rounded-lg border-t border-slate-100 pt-2 text-left text-xs font-semibold text-slate-500 hover:text-rose-600">로그아웃</button>
                </div>
              )}
            </div>
          ) : (
            <button type="button" onClick={openLogin} className="rounded-xl bg-slate-800 px-3 py-2 text-sm font-bold text-white hover:bg-slate-700">로그인 / 가입</button>
          )}
          <button onClick={openCreateModal} className="bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-bold shadow-md hover:bg-blue-700 transition">새 문서 생성</button>
        </div>

        {/* 좁은 화면: 자주 쓰는 '새 문서'만 남기고 나머지는 메뉴로 모은다. */}
        <div className="flex shrink-0 items-center gap-1 lg:hidden">
          <button type="button" onClick={openCreateModal} aria-label="새 문서 생성" className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 text-sm font-bold text-white transition hover:bg-blue-700">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            <span className="hidden sm:inline">새 문서 생성</span>
          </button>
          <div ref={navMenuRef} className="relative">
            <button type="button" onClick={() => setIsNavMenuOpen(value => !value)} aria-label="메뉴" aria-expanded={isNavMenuOpen} aria-controls="nav-menu" className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-700 transition hover:bg-slate-100">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={isNavMenuOpen ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'} /></svg>
            </button>
            {isNavMenuOpen && (
              <nav id="nav-menu" aria-label="주 메뉴" className="absolute right-0 top-full z-[90] mt-2 flex w-64 max-w-[calc(100vw-1rem)] flex-col rounded-xl border border-slate-200 bg-white p-2 text-sm font-semibold text-slate-700 shadow-xl">
                {currentUser && <p className="truncate px-3 pb-2 pt-1 text-xs font-normal text-slate-500">{currentUser.display_name} · @{currentUser.username}{currentUser.role === 'admin' ? ' · 관리자' : ''}</p>}
                <button type="button" onClick={() => { setIsNavMenuOpen(false); openDocumentList() }} aria-current={currentView === 'list' ? 'page' : undefined} className="rounded-lg px-3 text-left hover:bg-slate-100">모든 문서 보기</button>
                <button type="button" onClick={() => { setIsNavMenuOpen(false); openFeedback() }} className="rounded-lg px-3 text-left hover:bg-slate-100">피드백 신고</button>
                {currentUser?.role === 'admin' && <button type="button" onClick={() => { setIsNavMenuOpen(false); openAdminPage() }} aria-current={currentView === 'admin' ? 'page' : undefined} className="rounded-lg px-3 text-left hover:bg-slate-100">관리자 페이지</button>}
                {currentUser ? (
                  <>
                    <button type="button" role="switch" aria-checked={isDarkMode} onClick={() => setIsDarkMode(value => !value)} className="flex min-h-11 items-center justify-between rounded-lg px-3 text-left hover:bg-slate-100">
                      다크 모드
                      <span className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${isDarkMode ? 'bg-blue-600' : 'bg-slate-300'}`}>
                        <span className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${isDarkMode ? 'translate-x-4' : 'translate-x-0.5'}`} />
                      </span>
                    </button>
                    <button type="button" onClick={() => void handleLogout()} className="mt-1 border-t border-slate-100 px-3 text-left text-slate-500">로그아웃</button>
                  </>
                ) : (
                  <button type="button" onClick={() => { setIsNavMenuOpen(false); openLogin() }} className="rounded-lg px-3 text-left text-blue-700 hover:bg-slate-100">로그인 / 가입</button>
                )}
              </nav>
            )}
          </div>
        </div>
      </header>

      {errorTabMessage && (
        <div className="fixed top-20 right-5 z-[100] w-[min(420px,calc(100vw-2.5rem))] rounded-xl border border-rose-300 bg-white shadow-xl" role="alert" aria-live="assertive">
          <div className="flex items-start gap-3 p-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-700 font-bold">!</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-rose-800">작업 중 오류가 발생했습니다.</p>
              <p className="mt-1 break-words text-sm text-slate-700">{errorTabMessage}</p>
            </div>
            <button type="button" onClick={() => setErrorTabMessage('')} className="text-slate-400 hover:text-slate-700" aria-label="오류 알림 닫기">×</button>
          </div>
        </div>
      )}
      {successTabMessage && (
        <div className="fixed top-20 right-5 z-[100] w-[min(420px,calc(100vw-2.5rem))] rounded-xl border border-emerald-200 bg-white shadow-xl" role="status" aria-live="polite">
          <div className="flex items-center gap-3 p-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 font-bold">✓</span>
            <p className="min-w-0 flex-1 text-sm font-semibold text-emerald-800">{successTabMessage}</p>
            <button type="button" onClick={() => setSuccessTabMessage('')} className="text-slate-400 hover:text-slate-700" aria-label="완료 알림 닫기">×</button>
          </div>
        </div>
      )}

      {/* 메인 콘텐츠 영역 */}
      <main className="flex-1 overflow-y-auto p-3 sm:p-6 lg:p-8 relative flex items-start justify-center">
        {currentView === 'home' && (
          <div className="w-full max-w-xl flex flex-col items-center justify-center gap-6 text-center relative mt-8 sm:mt-20">
            <div className="flex flex-col gap-2">
              <h2 className="text-3xl font-black text-slate-800">IoT 지식 용어 사전</h2>
              <p className="text-sm text-slate-500">원하는 문서의 제목을 검색해 보세요.</p>
            </div>
            
            <div className="w-full relative">
              <input
                type="text"
                placeholder="검색할 문서 제목을 입력하세요..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setIsHomeSearchFocused(true)}
                onBlur={() => setIsHomeSearchFocused(false)}
                className="w-full bg-white border border-slate-400 rounded-xl px-4 py-3 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />

              {isHomeSearchFocused && filteredTerms.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-2 bg-white border border-slate-300 rounded-xl shadow-xl max-h-60 overflow-y-auto z-20 text-left">
                  {filteredTerms.map((term) => (
                    <div
                      key={term.slug}
                      onMouseDown={event => event.preventDefault()}
                      onClick={() => { setIsHomeSearchFocused(false); void fetchTermDetail(term.slug) }}
                      className="p-3 hover:bg-blue-50 cursor-pointer border-b border-slate-100 last:border-none transition flex justify-between items-center"
                    >
                      <div className="min-w-0">
                        <span className="block font-bold text-slate-800 text-sm">{term.title}</span>
                        {(term.category || parseTags(term.tags).length > 0) && (
                          <span className="block text-[11px] text-slate-400 truncate">{[term.category, ...parseTags(term.tags).map(tag => `#${tag}`)].filter(Boolean).join(' · ')}</span>
                        )}
                      </div>
                      <span className="hidden text-xs text-slate-400 font-mono shrink-0 sm:block">{term.slug}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 아래 최근 방문 페이지 4개 목록 영역 */}
            <div className="w-full flex flex-col gap-3 text-left mt-2">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">최근 방문 페이지</span>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {recentSlugs.map((slug) => {
                  const term = allTerms.find(t => t.slug === slug)
                  if (!term) return null
                  return (
                    <div
                      key={slug}
                      onClick={() => fetchTermDetail(slug)}
                      className="p-3 bg-white border border-slate-300 rounded-xl hover:bg-blue-50 cursor-pointer transition flex justify-between items-center shadow-sm"
                    >
                      <div className="min-w-0">
                        <span className="block font-bold text-slate-800 text-sm truncate">{term.title}</span>
                        <span className="block text-[11px] text-slate-400 truncate">{term.category || '카테고리 없음'}</span>
                      </div>
                      <span className="text-xs text-blue-600 font-bold shrink-0 ml-2">열기 &rarr;</span>
                    </div>
                  )
                })}
              </div>
              {recentSlugs.length === 0 && (
                <div className="p-4 bg-white border border-slate-300 rounded-xl text-center text-xs text-slate-400 italic shadow-sm">
                  최근 방문한 페이지가 없습니다.
                </div>
              )}
            </div>
          </div>
        )}

        {currentView === 'admin' && currentUser?.role === 'admin' && (
          <div className="w-full max-w-6xl flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-black text-slate-900">관리자 페이지</h2>
                <p className="mt-1 text-xs text-slate-500">과부하 테스트, 사용자 피드백, 문서 삭제 기록을 관리합니다.</p>
              </div>
              <span className="rounded-lg bg-violet-50 px-3 py-2 text-xs font-bold text-violet-700">{currentUser.display_name} · 관리자</span>
            </div>

            <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
              <button type="button" onClick={() => setAdminTab('load-test')} className={`rounded-xl px-4 py-2 text-sm font-bold transition ${adminTab === 'load-test' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-100'}`}>과부하 테스트</button>
              <button type="button" onClick={() => { setAdminTab('feedback'); void loadFeedbackInbox() }} className={`rounded-xl px-4 py-2 text-sm font-bold transition ${adminTab === 'feedback' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-100'}`}>피드백 수신함</button>
              <button type="button" onClick={() => { setAdminTab('deletions'); void loadDeletionLogs() }} className={`rounded-xl px-4 py-2 text-sm font-bold transition ${adminTab === 'deletions' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-100'}`}>문서 삭제 로그</button>
            </div>

            {adminTab === 'load-test' && (
              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                <div className="mb-4 border-b border-slate-100 pb-3">
                  <h3 className="text-lg font-bold text-slate-900">그래프 과부하 테스트</h3>
                  <p className="mt-1 text-xs text-slate-500">일반 문서와 구분되는 테스트 노드를 생성하고 정리합니다.</p>
                  <p className="mt-1 text-[11px] font-semibold text-violet-700">실행 계정: {currentUser.display_name}</p>
                </div>
                <div className="mb-4 rounded-xl border border-violet-100 bg-violet-50 p-3 text-xs leading-relaxed text-violet-900">
                  테스트 노드는 최대 10,000개까지 생성할 수 있습니다. 테스트 노드는 일반 문서 삭제 로그와 분리되어 관리됩니다.
                </div>
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
                  <input id="link-test-node-groups" type="checkbox" checked={linkTestNodeGroups} onChange={event => setLinkTestNodeGroups(event.target.checked)} className="mt-0.5 h-4 w-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500" />
                  <label htmlFor="link-test-node-groups" className="cursor-pointer">
                    <span className="block text-xs font-bold text-slate-700">테스트 노드를 그룹으로 연결</span>
                    <span className="mt-1 block text-[11px] leading-relaxed text-slate-500">체크하면 최대 20개씩 독립된 그룹으로 연결합니다.</span>
                  </label>
                </div>
                <div className="flex max-w-md flex-col gap-2">
                  <label className="text-xs font-bold text-slate-600" htmlFor="test-node-count">생성할 노드 수</label>
                  <input id="test-node-count" type="number" min="1" max="10000" step="1" value={testNodeCount} onChange={event => setTestNodeCount(event.target.value)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" />
                  <p className="text-[11px] text-slate-400">예: 500을 입력하면 테스트 노드 500개를 생성합니다.</p>
                </div>
                {testNodeFeedback && <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">{testNodeFeedback}</p>}
                <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                  <button type="button" disabled={isTestNodeBusy} onClick={handleGenerateTestNodes} className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50">{isTestNodeBusy ? '처리 중...' : `테스트 노드 ${testNodeCount || '0'}개 생성`}</button>
                  <button type="button" disabled={isTestNodeBusy} onClick={handleDeleteTestNodes} className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50">테스트 노드 전체 삭제</button>
                </div>
              </section>
            )}

            {adminTab === 'feedback' && (
              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div><h3 className="text-lg font-bold text-slate-900">피드백 수신함</h3><p className="mt-1 text-xs text-slate-500">피드백 데이터 초기화는 Cloudflare D1에서 SQL 명령으로만 할 수 있습니다.</p></div>
                  <button type="button" onClick={() => void loadFeedbackInbox()} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">새로고침</button>
                </div>
                {feedbackEntries.length === 0 && <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-400">접수된 피드백이 없습니다.</p>}
                <div className="flex flex-col gap-3">
                  {feedbackEntries.map(entry => (
                    <article key={entry.id} className="rounded-xl border border-slate-200 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-800">#{entry.id} · {entry.reporter_name}</span>
                        <span className="text-[11px] text-slate-400">{formatKoreanDateTime(entry.created_at)}</span>
                      </div>
                      <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700">{entry.message}</p>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                        <span className="text-[11px] font-semibold text-slate-500">상태: {entry.status === 'new' ? '신규' : entry.status === 'reviewing' ? '확인 중' : '처리 완료'}</span>
                        <div className="flex gap-2">
                          <button type="button" onClick={() => void updateFeedbackStatus(entry.id, 'reviewing')} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-bold text-amber-700">확인 중</button>
                          <button type="button" onClick={() => void updateFeedbackStatus(entry.id, 'resolved')} className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-700">처리 완료</button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {adminTab === 'deletions' && (
              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div><h3 className="text-lg font-bold text-slate-900">문서 삭제 로그</h3><p className="mt-1 text-xs text-slate-500">최근 삭제된 일반 문서 최대 300건을 표시합니다. 테스트 노드 일괄 삭제는 제외됩니다.</p></div>
                  <button type="button" onClick={() => void loadDeletionLogs()} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">새로고침</button>
                </div>
                {deletionLogsBusy && <p className="mb-3 text-xs text-slate-400">삭제 로그를 불러오는 중...</p>}
                {!deletionLogsBusy && deletionLogEntries.length === 0 && <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-400">기록된 문서 삭제 로그가 없습니다.</p>}
                <div className="flex flex-col gap-2">
                  {deletionLogEntries.map(entry => (
                    <article key={entry.id} className="flex flex-col gap-1 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-800">{entry.term_title}</p>
                        <p className="mt-1 truncate font-mono text-[11px] text-slate-400">{entry.term_slug}</p>
                        <p className="mt-1 text-xs text-rose-700">삭제 작업자: {entry.deleted_by_name}</p>
                      </div>
                      <time className="shrink-0 text-[11px] text-slate-400">{formatKoreanDateTime(entry.deleted_at)}</time>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {currentView === 'list' && (
          <div className="document-list-layout">
            <aside className="document-list-filter-panel rounded-2xl border border-slate-200 bg-white px-4 py-1 shadow-sm md:py-4">
              <div className="flex items-center justify-between gap-2 md:mb-5">
                <h2 className="hidden text-sm font-black text-slate-800 md:block">필터</h2>
                <button type="button" onClick={() => setIsListFilterOpen(value => !value)} aria-expanded={isListFilterOpen} aria-controls="list-filters" className="flex flex-1 items-center gap-2 text-left text-sm font-black text-slate-800 md:hidden">
                  <svg viewBox="0 0 24 24" className={`h-4 w-4 shrink-0 transition-transform ${isListFilterOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
                  필터{selectedListCategories.length + selectedListTags.length > 0 ? ` ${selectedListCategories.length + selectedListTags.length}개 적용` : ''}
                </button>
                {(selectedListCategories.length > 0 || selectedListTags.length > 0 || listSearchQuery) && (
                  <button type="button" onClick={() => { setSelectedListCategories([]); setSelectedListTags([]); setListSearchQuery('') }} className="text-[11px] font-semibold text-blue-600 hover:underline">초기화</button>
                )}
              </div>

              <div id="list-filters" className={`${isListFilterOpen ? 'mt-3' : 'hidden'} md:mt-0 md:block`}>
              <section className="mb-6">
                <h3 className="mb-3 text-xs font-bold text-slate-500">카테고리</h3>
                <div className="flex max-h-64 flex-col gap-2 overflow-y-auto pr-1">
                  {categories.map(category => (
                    <label key={category} className="touch-row flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                      <input type="checkbox" checked={selectedListCategories.includes(category)} onChange={event => setSelectedListCategories(current => event.target.checked ? [...current, category] : current.filter(value => value !== category))} className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
                      <span className="min-w-0 flex-1 truncate">{category}</span>
                      <span className="text-[10px] tabular-nums text-slate-400">{listFacetCounts.categoryCounts.get(category) || 0}</span>
                    </label>
                  ))}
                  {categories.length === 0 && <p className="text-[11px] text-slate-400">등록된 카테고리가 없습니다.</p>}
                </div>
              </section>

              <section>
                <h3 className="mb-3 text-xs font-bold text-slate-500">태그</h3>
                <div className="flex max-h-72 flex-col gap-2 overflow-y-auto pr-1">
                  {listTagOptions.map(tag => (
                    <label key={tag} className="touch-row flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                      <input type="checkbox" checked={selectedListTags.includes(tag)} onChange={event => setSelectedListTags(current => event.target.checked ? [...current, tag] : current.filter(value => value !== tag))} className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
                      <span className="min-w-0 flex-1 truncate">#{tag}</span>
                      <span className="text-[10px] tabular-nums text-slate-400">{listFacetCounts.tagCounts.get(tag) || 0}</span>
                    </label>
                  ))}
                  {listTagOptions.length === 0 && <p className="text-[11px] text-slate-400">등록된 태그가 없습니다.</p>}
                </div>
              </section>
              </div>
            </aside>

            <section className="min-w-0 flex-1">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-black text-slate-900">전체 문서</h2>
                  <p className="mt-1 text-xs text-slate-500">총 {filteredListTerms.length}개</p>
                </div>
                <div className="flex max-w-full flex-wrap items-center justify-end gap-2">
                  {(selectedListCategories.length > 0 || selectedListTags.length > 0) && (
                    <div className="flex max-w-full flex-wrap gap-1.5">
                      {selectedListCategories.map(category => <button key={category} type="button" onClick={() => setSelectedListCategories(items => items.filter(value => value !== category))} className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] text-blue-700">{category} ×</button>)}
                      {selectedListTags.map(tag => <button key={tag} type="button" onClick={() => setSelectedListTags(items => items.filter(value => value !== tag))} className="rounded-full bg-violet-50 px-2.5 py-1 text-[11px] text-violet-700">#{tag} ×</button>)}
                    </div>
                  )}
                  <button type="button" onClick={() => { setGraphPreviewTerm(null); setIsGraphModalOpen(true) }} className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700">
                    그래프뷰
                  </button>
                </div>
              </div>

              <div className="mb-3 flex flex-col gap-2 sm:flex-row">
                <div className="relative min-w-0 flex-1">
                  <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></svg>
                  <input value={listSearchQuery} onChange={event => setListSearchQuery(event.target.value)} placeholder="제목, 본문 요약, 카테고리, 태그 검색..." className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-800 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                </div>
                <select value={listSortOrder} onChange={event => setListSortOrder(event.target.value as typeof listSortOrder)} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500">
                  <option value="newest">최근 수정 순</option>
                  <option value="oldest">오래된 수정 순</option>
                  <option value="title">제목 가나다순</option>
                </select>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="hidden grid-cols-[64px_minmax(0,1fr)_170px_150px_28px] items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 text-[11px] font-semibold text-slate-500 lg:grid">
                  <span>번호</span><span>문서</span><span>카테고리 / 태그</span><span>최근 수정</span><span />
                </div>
                {sortedListTerms.map((term, index) => (
                  <button key={term.id || term.slug} type="button" onClick={() => void fetchTermDetail(term.slug)} className="grid w-full grid-cols-[42px_minmax(0,1fr)_22px] items-center gap-3 border-b border-slate-100 px-4 py-4 text-left transition last:border-b-0 hover:bg-blue-50/70 lg:grid-cols-[64px_minmax(0,1fr)_170px_150px_28px]">
                    <span className="text-[11px] font-mono text-slate-400">No.{term.id || index + 1}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-slate-800">{term.title}</span>
                      <span className="mt-1 block truncate text-[11px] text-slate-500">{getTermPreviewText(term.content).slice(0, 100) || term.slug}</span>
                      <span className="mt-2 flex flex-wrap items-center gap-1 lg:hidden">
                        {term.category && <span className="rounded-md border border-slate-200 px-2 py-0.5 text-[10px] text-slate-600">{term.category}</span>}
                        {parseTags(term.tags).map(tag => <span key={tag} className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500">#{tag}</span>)}
                        <span className="ml-1 text-[11px] tabular-nums text-slate-500">{formatKoreanDateTime(term.updated_at)}</span>
                      </span>
                    </span>
                    <span className="hidden min-w-0 lg:block">
                      {term.category && <span className="mb-1 block truncate rounded-full border border-slate-200 px-2 py-1 text-center text-[10px] text-slate-600">{term.category}</span>}
                      <span className="block truncate text-[10px] text-slate-400">{parseTags(term.tags).map(tag => `#${tag}`).join(' ') || '태그 없음'}</span>
                    </span>
                    <span className="hidden text-[11px] tabular-nums text-slate-400 lg:block">{formatKoreanDateTime(term.updated_at)}</span>
                    <span className="text-right text-lg text-slate-400">›</span>
                  </button>
                ))}
                {sortedListTerms.length === 0 && <p className="px-4 py-12 text-center text-sm text-slate-400">조건에 맞는 문서가 없습니다.</p>}
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
                <span>전체 {filteredListTerms.length}개 문서</span>
                <button type="button" onClick={() => setCurrentView('home')} className="font-semibold hover:text-blue-600">홈으로 돌아가기</button>
              </div>
            </section>
          </div>
        )}
        {(currentView === 'detail' || currentView === 'edit') && (
          <div className="w-full max-w-7xl flex flex-col gap-4 items-stretch lg:flex-row lg:gap-8 lg:items-start lg:justify-center">
            {/* 메인 컨텐츠 박스 */}
            <div className="min-w-0 flex-1 bg-white p-4 sm:p-6 lg:p-8 rounded-2xl shadow-sm border border-slate-200 flex flex-col lg:min-h-[750px]">
              {currentView === 'detail' && selectedTerm && (
                <div className="flex flex-col gap-6">
                  <div className="border-b border-slate-100 pb-4 flex flex-col gap-4 lg:flex-row lg:justify-between lg:items-center">
                    <div className="min-w-0">
                      <h3 className="break-words text-2xl font-black text-slate-900 mb-1 sm:text-3xl">{selectedTerm.title}</h3>
                      <div className="flex flex-wrap gap-2 items-center">
                        <span className="break-all text-xs bg-slate-100 text-slate-500 font-mono px-2.5 py-1 rounded-md">slug: {selectedTerm.slug}</span>
                        <span className="text-xs rounded-md bg-emerald-50 px-2.5 py-1 text-emerald-700">마지막 작업자: {selectedTerm.editor_name || '기록 없음'}</span>
                        {(selectedTerm.linked_slugs || []).length > 0 && <span className="text-xs bg-blue-50 text-blue-600 px-2.5 py-1 rounded-md">연결된 노드 {selectedTerm.linked_slugs?.length}개</span>}
                        {selectedTerm.category && <span className="text-xs bg-indigo-50 text-indigo-700 px-2.5 py-1 rounded-md">{selectedTerm.category}</span>}
                      </div>
                      {parseTags(selectedTerm.tags).length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {parseTags(selectedTerm.tags).map(tag => <span key={tag} className="text-xs bg-slate-100 text-slate-600 px-2 py-1 rounded-md">#{tag}</span>)}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                      <button type="button" onClick={openEditView} className="hidden rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white [@media(hover:none)]:inline-block">수정</button>
                      <button type="button" onClick={() => void loadTermHistory(selectedTerm.slug)} className="text-sm rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 font-bold text-blue-700 hover:bg-blue-100">변경 이력</button>
                      <button type="button" onClick={() => { setGraphPreviewTerm(null); setIsGraphModalOpen(true) }} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 lg:hidden">그래프뷰</button>
                      <button
                        onClick={() => handleDelete(selectedTerm.slug)}
                        className="text-sm bg-rose-50 text-rose-700 font-bold px-3 py-2 rounded-xl hover:bg-rose-100 transition border border-rose-200"
                      >
                        삭제
                      </button>
                      <button
                        onClick={() => setCurrentView('home')}
                        className="hidden text-sm bg-slate-100 text-slate-700 font-bold px-4 py-2 rounded-xl hover:bg-slate-200 transition sm:inline-block"
                      >
                        홈으로
                      </button>
                    </div>
                  </div>
                  <div
                    title="본문을 클릭하면 수정 모드로 전환됩니다."
                    className="prose max-w-none min-h-[400px] cursor-text text-base leading-relaxed text-slate-700 [&_a]:text-blue-600 [&_a]:underline"
                    onClick={event => {
                      const target = event.target as HTMLElement
                      const taskCheckbox = target.closest('input[data-task-line]') as HTMLInputElement | null
                      if (taskCheckbox) {
                        event.stopPropagation()
                        void handleTaskCheckboxToggle(taskCheckbox)
                        return
                      }
                      const anchor = target.closest('a[data-wikilink-slug]') as HTMLAnchorElement | null
                      const slug = anchor?.getAttribute('data-wikilink-slug')
                      if (slug) {
                        event.preventDefault()
                        fetchTermDetail(slug)
                        return
                      }
                      if (target.closest('a[href],button,input,textarea,select')) return
                      const spoiler = target.closest('[data-spoiler="true"]') as HTMLElement | null
                      if (spoiler) {
                        spoiler.style.background = 'transparent'
                        spoiler.style.color = 'inherit'
                        return
                      }
                      // 터치 화면에서는 읽다가 실수로 건드리기 쉬우므로 '수정' 버튼으로만 편집을 시작한다.
                      if (isTouchDevice()) return
                      openEditView()
                    }}
                    dangerouslySetInnerHTML={{ __html: renderDocumentHtml(selectedTerm.content || '', allTerms, jiraIssueTitles) }}
                  />
                  <div className="text-xs text-slate-400 border-t border-slate-100 pt-4 flex flex-wrap justify-between gap-2">
                    <span>최종 작업자: <strong className="font-semibold text-slate-600">{selectedTerm.editor_name || '기록 없음'}</strong></span>
                    <span className="font-mono">최종 수정일: {formatKoreanDateTime(selectedTerm.updated_at)}</span>
                  </div>
                </div>
              )}

              {currentView === 'edit' && (
                <div className="flex flex-col flex-1 gap-6" onKeyDown={handleEditKeyDown}>
                  <div className="sticky -top-3 z-10 -mx-4 -mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-t-2xl border-b border-slate-100 bg-white px-4 py-3 sm:-top-6 sm:-mx-6 sm:-mt-6 sm:px-6 lg:static lg:m-0 lg:flex-nowrap lg:rounded-none lg:px-0 lg:pb-4 lg:pt-0">
                    <div className="flex min-w-0 max-w-full items-center justify-between gap-4 max-sm:w-full">
                      <div className="min-w-0">
                        <h3 className="truncate text-lg lg:whitespace-normal lg:text-xl font-black text-slate-800">{editTitle}</h3>
                        <span className="text-xs text-slate-400">
                          {editLinkedSlugs.length ? `연결된 노드 ${editLinkedSlugs.length}개` : '연결된 노드 없음'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setTempTitle(editTitle)
                          setTempCategory(editCategory)
                          setTempTagsText(editTagsText)
                          setMetaTagSearch('')
                          setIsMetaModalOpen(true)
                        }}
                        className="shrink-0 text-xs bg-slate-100 text-slate-700 font-bold px-3 py-1.5 rounded-xl hover:bg-slate-200 transition border border-slate-200"
                      >
                        설정 변경
                      </button>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 max-sm:w-full lg:gap-3">
                      <button
                        type="button"
                        onClick={handleCancelEdit}
                        className="max-sm:flex-1 bg-slate-200 text-slate-700 px-4 py-2 rounded-xl text-sm font-bold hover:bg-slate-300 transition"
                      >
                        취소
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEdit()}
                        className="max-sm:flex-1 bg-emerald-600 text-white px-5 py-2 rounded-xl text-sm font-bold shadow-md hover:bg-emerald-700 transition"
                      >
                        저장하기
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col flex-1 gap-2 relative">
                    <div className="flex justify-between items-center">
                      <div className="flex flex-col gap-0.5">
                        <label className="block text-xs font-bold text-slate-500 uppercase">본문 내용</label>
                      </div>
                      <input
                        type="file"
                        ref={fileInputRef}
                        accept="image/*"
                        onChange={handleImageUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-xs bg-blue-50 text-blue-600 font-bold px-3 py-1 rounded-lg hover:bg-blue-100 transition border border-blue-200"
                      >
                        이미지 파일 업로드
                      </button>
                    </div>
                    {wikiLinkQuery !== null && (
                      <div className="fixed z-[80] w-[360px] max-w-[calc(100vw-24px)] rounded-xl border border-slate-200 bg-white shadow-xl max-h-52 overflow-y-auto" style={{ top: wikiLinkPosition?.top ?? 12, left: wikiLinkPosition?.left ?? 12 }}>
                        <div className="px-3 py-2 text-[10px] font-bold uppercase tracking-wide text-slate-400">문서 링크 · 선택하거나 제목을 계속 입력하세요</div>
                        {allTerms
                          .filter(term => term.slug !== editSlug && (!wikiLinkQuery.trim() || `${term.title} ${term.slug} ${term.category || ''} ${parseTags(term.tags).join(' ')}`.toLocaleLowerCase().includes(wikiLinkQuery.toLocaleLowerCase())))
                          .slice(0, 8)
                          .map(term => (
                            <button key={term.slug} type="button" onMouseDown={event => event.preventDefault()} onClick={() => insertWikiLinkSuggestion(term)}
                              className="w-full px-3 py-2 text-left hover:bg-blue-50 border-t border-slate-100">
                              <span className="block text-sm font-semibold text-slate-800">{term.title}</span>
                              <span className="block text-[10px] text-slate-400">{term.slug} · {term.category || '카테고리 없음'}</span>
                            </button>
                          ))}
                        {allTerms.filter(term => term.slug !== editSlug && (!wikiLinkQuery.trim() || `${term.title} ${term.slug}`.toLocaleLowerCase().includes(wikiLinkQuery.toLocaleLowerCase()))).length === 0 && (
                          <p className="px-3 py-3 text-xs text-slate-400">일치하는 문서가 없습니다.</p>
                        )}
                      </div>
                    )}
                    {markdownQuery !== null && (
                      <div className="fixed z-[85] w-[300px] max-w-[calc(100vw-24px)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl" style={{ top: markdownPosition?.top ?? 12, left: markdownPosition?.left ?? 12 }}>
                        <div className="border-b border-slate-100 px-3 py-2">
                          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Markdown 자동완성</p>
                          <p className="mt-0.5 text-[10px] text-slate-400">명령을 선택하거나 Enter로 첫 항목을 삽입하세요. Esc로 닫기</p>
                        </div>
                        <div className="max-h-60 overflow-y-auto p-1">
                          {visibleMarkdownOptions.map((item, index) => (
                            <button key={item.key} type="button" onMouseDown={event => event.preventDefault()} onClick={() => applyMarkdownSuggestion(item)} className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left ${index === markdownSelectedIndex ? 'bg-blue-50 ring-1 ring-inset ring-blue-200' : 'hover:bg-blue-50'}`}>
                              <span className="text-xs font-semibold text-slate-800">{item.label}</span>
                              <span className="text-[10px] text-slate-400">/{item.key} · {item.description}</span>
                            </button>
                          ))}
                          {visibleMarkdownOptions.length === 0 && <p className="px-3 py-3 text-xs text-slate-400">일치하는 Markdown 명령이 없습니다.</p>}
                        </div>
                      </div>
                    )}
                    <div
                      ref={editorRef}
                      contentEditable
                      suppressContentEditableWarning
                      onInput={handleEditorInput}
                      onKeyDown={handleEditorKeyDown}
                      onKeyUp={() => { rememberEditorSelection(); updateWikiLinkQueryAtCaret(); updateMarkdownQueryAtCaret() }}
                      onMouseUp={() => { rememberEditorSelection(); updateWikiLinkQueryAtCaret(); updateMarkdownQueryAtCaret() }}
                      onFocus={() => { rememberEditorSelection(); updateWikiLinkQueryAtCaret(); updateMarkdownQueryAtCaret() }}
                      onPaste={handlePaste}
                      onClick={event => {
                        const target = event.target as HTMLElement
                        const spoiler = target.closest('[data-spoiler="true"]') as HTMLElement | null
                        if (spoiler) {
                          spoiler.style.background = 'transparent'
                          spoiler.style.color = 'inherit'
                          return
                        }
                        const anchor = target.closest('a[href]') as HTMLAnchorElement | null
                        if (!anchor || !editorRef.current?.contains(anchor)) return
                        if (!event.ctrlKey && !event.metaKey) {
                          event.preventDefault()
                          return
                        }
                        event.preventDefault()
                        event.stopPropagation()
                        window.open(anchor.href, '_blank', 'noopener,noreferrer')
                      }}
                      className="prose prose-sm max-w-none w-full flex-1 min-h-[50dvh] lg:min-h-[550px] whitespace-pre-wrap overflow-y-auto bg-white border border-slate-300 rounded-xl p-4 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500 [&_a]:text-blue-600 [&_a]:underline"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 우측 그래프뷰 영역 (sticky top-8 적용하여 스크롤 시 화면 고정) */}
            <div className="w-full bg-white p-4 rounded-2xl shadow-sm border border-slate-200 flex flex-col items-center lg:w-[372px] lg:shrink-0 lg:sticky lg:top-8">
              <div className="flex w-full items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-400">그래프뷰</span>
                <button type="button" onClick={() => { setGraphPreviewTerm(null); setIsGraphModalOpen(true) }} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-blue-50 hover:text-blue-700">
                  확대
                </button>
              </div>
              <div className="w-full bg-slate-50 rounded-xl overflow-hidden border border-slate-100 lg:w-auto cursor-grab active:cursor-grabbing">
                <svg ref={minimapRef} width="340" height="340" className="h-[280px] w-full touch-pan-y lg:h-[340px] lg:w-[340px]"></svg>
                <div className="w-full max-h-20 overflow-y-auto flex flex-wrap gap-x-3 gap-y-1 px-1 pt-2">
                  {graphCategories.slice(0, 12).map(category => (
                    <span key={category || '__uncategorized__'} className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: getCategoryColor(category) }} />
                      {category || '카테고리 없음'}
                    </span>
                  ))}
                  {graphCategories.length > 12 && <span className="text-[10px] text-slate-400">외 {graphCategories.length - 12}개</span>}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {isAuthOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm">
          <form onSubmit={handleAuthSubmit} className="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div><h3 className="text-lg font-bold text-slate-900">{authMode === 'login' ? '계정 로그인' : '사용자 계정 만들기'}</h3></div>
              <button type="button" onClick={() => setIsAuthOpen(false)} className="text-xl font-bold text-slate-400 hover:text-slate-700">×</button>
            </div>
            <div className="flex gap-2 rounded-xl bg-slate-100 p-1">
              <button type="button" onClick={() => { setAuthMode('login'); setAuthError('') }} className={`flex-1 rounded-lg px-2 py-2 text-xs font-bold ${authMode === 'login' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500'}`}>로그인</button>
              <button type="button" onClick={() => { setAuthMode('register'); setAuthError('') }} className={`flex-1 rounded-lg px-2 py-2 text-xs font-bold ${authMode === 'register' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500'}`}>회원가입</button>
            </div>
            {authMode !== 'login' && <label className="flex flex-col gap-1 text-xs font-bold text-slate-600">표시 이름<input required maxLength={24} value={authDisplayName} onChange={event => setAuthDisplayName(event.target.value)} placeholder="문서에 표시할 이름" className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-normal text-slate-800" /></label>}
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-600">아이디<input required minLength={3} maxLength={24} value={authUsername} onChange={event => setAuthUsername(event.target.value)} autoComplete="username" placeholder="영문·숫자·_ . -" className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-normal text-slate-800" /></label>
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-600">비밀번호<input required minLength={10} maxLength={128} type="password" value={authPassword} onChange={event => setAuthPassword(event.target.value)} autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} placeholder="10자 이상" className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-normal text-slate-800" /></label>
            {authError && <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{authError}</p>}
            <button type="submit" disabled={authBusy} className="rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50">{authBusy ? '처리 중...' : authMode === 'login' ? '로그인' : '계정 만들기'}</button>
          </form>
        </div>
      )}

      {isFeedbackOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm">
          <form onSubmit={submitFeedback} className="flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between"><div><h3 className="text-lg font-bold text-slate-900">피드백 / 오류 신고</h3><p className="mt-1 text-xs text-slate-500">신고자: {currentUser?.display_name || '로그인 필요'}</p></div><button type="button" onClick={() => setIsFeedbackOpen(false)} className="text-xl font-bold text-slate-400">×</button></div>
            <textarea required minLength={5} maxLength={3000} rows={7} value={feedbackMessage} onChange={event => setFeedbackMessage(event.target.value)} placeholder="문제 상황이나 개선 의견을 자세히 적어주세요." className="w-full resize-y rounded-xl border border-slate-300 bg-slate-50 p-3 text-sm text-slate-800" />
            <div className="flex items-center justify-between text-[11px] text-slate-400"><span>접수 내용은 관리자 계정에서만 확인할 수 있습니다.</span><span>{feedbackMessage.length}/3000</span></div>
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setIsFeedbackOpen(false)} className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-bold text-slate-600">취소</button><button type="submit" disabled={feedbackBusy} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{feedbackBusy ? '접수 중...' : '신고 보내기'}</button></div>
          </form>
        </div>
      )}

      {isHistoryOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm">
          <div className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h3 className="text-lg font-bold text-slate-900">문서 변경 이력</h3><p className="text-xs text-slate-500">작업자와 저장 당시 본문 스냅샷을 확인할 수 있습니다.</p></div><button type="button" onClick={() => setIsHistoryOpen(false)} className="text-xl font-bold text-slate-400">×</button></div>
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {historyBusy && <p className="text-sm text-slate-500">변경 이력을 불러오는 중...</p>}
              {!historyBusy && historyEntries.length === 0 && <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-400">저장된 변경 이력이 없습니다.</p>}
              {historyEntries.map(entry => (
                <article key={entry.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2"><span className={`rounded-md px-2 py-1 text-[10px] font-bold ${entry.action === 'create' ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700'}`}>{entry.action === 'create' ? '최초 작성' : '수정 저장'}</span><time className="text-[11px] text-slate-400">{formatKoreanDateTime(entry.created_at)}</time></div>
                  <p className="mt-2 text-sm font-bold text-slate-800">{entry.title}</p>
                  <p className="mt-1 text-xs text-emerald-700">작업자: {entry.editor_name}</p>
                  <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-600">{(entry.content || '').slice(0, 700)}{entry.content.length > 700 ? '…' : ''}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}

      {isGraphModalOpen && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-slate-900/45 backdrop-blur-sm p-1.5 sm:p-2">
          <div className="flex h-[98dvh] max-h-[98dvh] w-[99vw] max-w-none flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-2 sm:px-5 sm:py-3">
              <div>
                <h3 className="text-sm font-bold text-slate-800">그래프뷰 확대</h3>
                <p className="text-[11px] text-slate-500">{currentView === 'list' ? `현재 검색 및 필터 결과 ${filteredListTerms.length}개 문서를 표시합니다. ` : ''}노드를 {isTouchDevice() ? '누르면 문서 미리보기가 열립니다. 두 손가락으로 확대·축소할 수 있습니다.' : '클릭하면 문서 미리보기가 열립니다. 드래그로 이동하고 휠로 확대·축소할 수 있습니다.'}</p>
              </div>
              <button type="button" onClick={() => { setIsGraphModalOpen(false); setGraphPreviewTerm(null) }} className="shrink-0 whitespace-nowrap rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200">닫기</button>
            </div>
            <div className="relative min-h-0 flex-1 overflow-hidden bg-slate-50">
              <svg ref={largeGraphRef} width="960" height="680" className="block h-full w-full touch-none rounded-lg bg-slate-50 cursor-grab active:cursor-grabbing"></svg>
              {graphPreviewTerm && (
                <aside className="absolute inset-x-2 bottom-2 z-10 flex max-h-[60%] flex-col md:inset-x-auto md:bottom-4 md:right-4 md:top-4 md:max-h-none md:w-[340px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl md:bg-white/95 md:backdrop-blur-sm">
                  <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-blue-600">문서 미리보기</p>
                      <h4 className="mt-1 break-words text-base font-bold text-slate-900">{graphPreviewTerm.title}</h4>
                    </div>
                    <button type="button" aria-label="미리보기 닫기" onClick={() => setGraphPreviewTerm(null)} className="shrink-0 rounded-lg px-2 py-1 text-lg font-bold text-slate-400 hover:bg-slate-100 hover:text-slate-700">×</button>
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
                    <div className="mb-3 flex flex-wrap gap-1.5">
                      <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-semibold" style={{ color: getCategoryColor(graphPreviewTerm.category) }}>{graphPreviewTerm.category || '카테고리 없음'}</span>
                      <span className="rounded-md border border-emerald-100 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-700">작업자: {graphPreviewTerm.editor_name || '기록 없음'}</span>
                      {parseTags(graphPreviewTerm.tags).map(tag => (
                        <span key={tag} className="rounded-md bg-violet-50 px-2 py-1 text-[10px] font-semibold text-violet-700">#{tag}</span>
                      ))}
                    </div>
                    <p className="whitespace-pre-wrap break-words text-xs leading-6 text-slate-600">
                      {(() => {
                        const preview = getTermPreviewText(graphPreviewTerm.content)
                        return preview ? `${preview.slice(0, 320)}${preview.length > 320 ? '…' : ''}` : '미리 볼 수 있는 본문 내용이 없습니다.'
                      })()}
                    </p>
                  </div>
                  <div className="shrink-0 border-t border-slate-100 p-3">
                    <button
                      type="button"
                      onClick={() => {
                        const slug = graphPreviewTerm.slug
                        setGraphPreviewTerm(null)
                        setIsGraphModalOpen(false)
                        void fetchTermDetail(slug)
                      }}
                      className="w-full rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-blue-700"
                    >
                      해당 문서로 이동
                    </button>
                  </div>
                </aside>
              )}
            </div>
            <div className="flex shrink-0 flex-wrap gap-3 border-t border-slate-200 px-5 py-3">
              {graphCategories.slice(0, 18).map(category => (
                <span key={category || '__uncategorized__'} className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: getCategoryColor(category) }} />
                  {category || '카테고리 없음'}
                </span>
              ))}
              {graphCategories.length > 18 && <span className="text-[10px] text-slate-400">외 {graphCategories.length - 18}개</span>}
            </div>
          </div>
        </div>
      )}

      {/* 새 문서 생성 모달 창 */}
      {isModalOpen && (
        <div 
          className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4"
        >
          <div
            className="bg-white w-full max-w-md p-5 sm:p-6 rounded-2xl shadow-2xl border border-slate-200 flex flex-col gap-4 max-h-[90dvh] overflow-y-auto"
            onKeyDown={event => {
              if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                event.preventDefault()
                void handleProceedToEdit()
              }
            }}
          >
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-lg font-bold text-slate-800">새 문서 생성</h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg"
              >
                &times;
              </button>
            </div>
            <div className="flex flex-col gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">문서 제목</label>
                <input
                  type="text"
                  placeholder="문서 제목을 입력하세요"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  autoFocus
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1" htmlFor="new-document-template">문서 템플릿</label>
                <select
                  id="new-document-template"
                  value={newTemplate}
                  onChange={event => setNewTemplate(event.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {DOCUMENT_TEMPLATES.map(template => <option key={template.id} value={template.id}>{template.label}</option>)}
                </select>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{DOCUMENT_TEMPLATES.find(template => template.id === newTemplate)?.description}</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">카테고리</label>
                <div className="rounded-xl border border-slate-300 bg-slate-50 p-3 flex flex-col gap-2">
                  {newCategory && (
                    <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                      <span className="text-xs font-semibold" style={{ color: getCategoryColor(newCategory) }}>선택됨 · {newCategory}</span>
                      <button type="button" onClick={() => setNewCategory('')} className="text-xs text-slate-400 hover:text-slate-700">선택 해제</button>
                    </div>
                  )}
                  <input
                    value={createCategorySearch}
                    onChange={e => setCreateCategorySearch(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && createCategorySearch.trim()) {
                        e.preventDefault()
                        addCreateCategory(createCategorySearch)
                      }
                    }}
                    placeholder="카테고리 검색 또는 새 카테고리 입력..."
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[10px] font-bold text-slate-400">{normalizedCreateCategorySearch ? '검색 결과' : '추천 카테고리'}</span>
                    <div className="max-h-28 overflow-y-auto flex flex-wrap gap-2">
                      {createCategoryChoices.map(category => (
                        <button key={category} type="button" onClick={() => addCreateCategory(category)}
                          className="rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold transition hover:bg-slate-100"
                          style={{ borderColor: getCategoryColor(category), color: getCategoryColor(category) }}>
                          {category}
                        </button>
                      ))}
                      {createCategoryCanBeAdded && (
                        <button type="button" onClick={() => addCreateCategory(createCategorySearch)}
                          className="rounded-lg border border-dashed border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100">
                          + 새 카테고리 "{createCategorySearch.trim()}"
                        </button>
                      )}
                      {createCategoryChoices.length === 0 && !createCategoryCanBeAdded && (
                        <span className="text-xs text-slate-400">표시할 카테고리가 없습니다.</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">태그 (복수 선택)</label>
                <div className="rounded-xl border border-slate-300 bg-slate-50 p-3 flex flex-col gap-2">
                  {createSelectedTags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {createSelectedTags.map(tag => (
                        <span key={tag} className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700">
                          #{tag}
                          <button type="button" onClick={() => setNewTagsText(current => parseTags(current).filter(item => item.toLocaleLowerCase() !== tag.toLocaleLowerCase()).join(', '))} className="text-blue-400 hover:text-blue-800" aria-label={`${tag} 태그 제거`}>×</button>
                        </span>
                      ))}
                    </div>
                  )}
                  <input
                    value={createTagSearch}
                    onChange={e => setCreateTagSearch(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && createTagSearch.trim()) {
                        e.preventDefault()
                        addCreateTag(createTagSearch)
                      }
                    }}
                    placeholder="태그 검색 또는 새 태그 입력..."
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[10px] font-bold text-slate-400">{normalizedCreateTagSearch ? '검색 결과' : '추천 태그'}</span>
                    <div className="max-h-28 overflow-y-auto flex flex-wrap gap-1.5">
                      {createTagChoices.map(tag => (
                        <button key={tag} type="button" onClick={() => addCreateTag(tag)} className="rounded-full bg-blue-50 text-blue-700 border border-blue-100 px-2.5 py-1 text-[11px] hover:bg-blue-100">+ {tag}</button>
                      ))}
                      {createTagCanBeAdded && (
                        <button type="button" onClick={() => addCreateTag(createTagSearch)}
                          className="rounded-full border border-dashed border-blue-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50">
                          + 새 태그 "{createTagSearch.trim()}"
                        </button>
                      )}
                      {createTagChoices.length === 0 && !createTagCanBeAdded && (
                        <span className="text-[11px] text-slate-400">추천 태그가 없습니다. 검색창에 새 태그를 입력해 추가할 수 있습니다.</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 mt-4 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="bg-slate-200 text-slate-700 px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-slate-300 transition"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={() => handleProceedToEdit()}
                  className="bg-blue-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold shadow-md hover:bg-blue-700 transition"
                >
                  내용 작성하기
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 문서 메타데이터 및 링크드 노드 설정 모달 */}
      {isMetaModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-md p-5 sm:p-6 rounded-2xl shadow-2xl border border-slate-200 flex flex-col gap-4 max-h-[90dvh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-lg font-bold text-slate-800">문서 설정 변경</h3>
              <button
                onClick={() => setIsMetaModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg"
              >
                &times;
              </button>
            </div>
            <div className="flex flex-col gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">문서 제목</label>
                <input
                  type="text"
                  value={tempTitle}
                  onChange={(e) => setTempTitle(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">카테고리</label>
                <input
                  list="meta-category-options"
                  value={tempCategory}
                  onChange={(e) => setTempCategory(e.target.value)}
                  placeholder="카테고리 입력"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <datalist id="meta-category-options">
                  {categories.map(category => <option key={category} value={category} />)}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">태그</label>
                <input
                  value={tempTagsText}
                  onChange={(e) => setTempTagsText(e.target.value)}
                  placeholder="쉼표로 구분해 입력"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <div className="mt-2 flex flex-col gap-1.5">
                  <input value={metaTagSearch} onChange={e => setMetaTagSearch(e.target.value)} placeholder="관련 태그 검색..." className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  <div className="flex flex-wrap gap-1.5">
                    {metaTagChoices.map(tag => <button key={tag} type="button" onClick={() => setTempTagsText(current => appendTag(current, tag))} className="rounded-full bg-blue-50 text-blue-700 border border-blue-100 px-2.5 py-1 text-[11px] hover:bg-blue-100">+ {tag}</button>)}
                    {metaTagChoices.length === 0 && <span className="text-[11px] text-slate-400">추천 태그가 없어. 새 태그를 직접 입력할 수 있어.</span>}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 mt-4 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setIsMetaModalOpen(false)}
                  className="bg-slate-200 text-slate-700 px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-slate-300 transition"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!tempTitle.trim()) {
                      showErrorTab("제목을 입력해주세요.")
                      return
                    }
                    try {
                      const content = editorRef.current ? serializeMarkdownEditor(editorRef.current) : editContent
                      const linkedSlugs = extractWikiLinkedSlugs(content, allTerms, editSlug)
                      const saveRes = await apiFetch('/api/terms', { method: 'POST', body: JSON.stringify({ slug: editSlug, title: tempTitle, content, category: tempCategory.trim() || null, tags: parseTags(tempTagsText), linked_slugs: linkedSlugs }) })
                      if (!saveRes.ok) { const data = await saveRes.json().catch(() => ({})); throw new Error(data.error || `설정을 저장하지 못했습니다. (${saveRes.status})`) }
                      setEditTitle(tempTitle)
                      setEditLinkedSlugs(linkedSlugs)
                      setEditCategory(tempCategory)
                      setEditTagsText(tempTagsText)
                      
                      await fetchData()
                      setIsMetaModalOpen(false)
                    } catch (err) {
                      console.error('문서 설정 저장 실패:', err)
                      showErrorTab(err instanceof Error ? err.message : '문서 설정을 저장하지 못했습니다.')
                    }
                  }}
                  className="bg-blue-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold shadow-md hover:bg-blue-700 transition"
                >
                  적용하기
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {deleteTargetSlug && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[70] p-4" role="presentation">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl border border-slate-200 p-6 flex flex-col gap-4" role="dialog" aria-modal="true" aria-labelledby="delete-dialog-title">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <span className="text-lg font-bold">!</span>
              </div>
              <div className="min-w-0">
                <h3 id="delete-dialog-title" className="text-lg font-bold text-slate-900">문서를 삭제할까요?</h3>
                <p className="mt-1 text-sm text-slate-500">삭제한 문서는 복구할 수 없습니다.</p>
                <p className="mt-2 text-xs font-mono text-slate-400 break-all">{deleteTargetSlug}</p>
              </div>
            </div>
            {deleteError && <p className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-lg p-3">{deleteError}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => { setDeleteTargetSlug(null); setDeleteError('') }}
                className="px-4 py-2 rounded-xl text-sm font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-50"
              >취소</button>
              <button
                ref={deleteConfirmButtonRef}
                type="button"
                disabled={isDeleting}
                onClick={confirmDelete}
                className="px-4 py-2 rounded-xl text-sm font-bold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50"
              >{isDeleting ? '삭제 중...' : '삭제하기'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
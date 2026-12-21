export interface Node {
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

export interface Link {
  source: number | Node
  target: number | Node
}

export interface TermDetail {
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

export type AppUser = { id: number; username: string; display_name: string; role: 'admin' | 'user' }
export type TermHistoryEntry = { id: number; title: string; content: string; category?: string | null; tags?: string | null; editor_name: string; action: 'create' | 'update'; created_at: string }
export type FeedbackEntry = { id: number; user_id: number; reporter_name: string; message: string; status: 'new' | 'reviewing' | 'resolved'; created_at: string }
export type DocumentDeletionLog = { id: number; term_slug: string; term_title: string; deleted_by_user_id: number | null; deleted_by_name: string; deleted_at: string }

export const NODE_RADIUS = 14

// 마우스 없이 손가락으로 쓰는 기기인지 확인한다. 화면 폭이 아니라 입력 방식으로 판단한다.
export const isTouchDevice = () => window.matchMedia('(hover: none)').matches

// 화면 키보드가 가린 부분을 뺀, 실제로 보이는 영역의 아래쪽 경계
export const getVisibleBottom = () => {
  const viewport = window.visualViewport
  return viewport ? viewport.offsetTop + viewport.height : window.innerHeight
}

// 서로 헷갈리지 않는 색조만 모았다. 카테고리가 이보다 많아지면 사이 색을 쓴다.
const CATEGORY_HUES = [217, 24, 160, 280, 45, 335, 190, 95, 0, 250]

// 이름으로 색을 정하고, 이미 쓴 색이면 다음 색으로 넘어간다.
export const buildCategoryColorMap = (values: string[]) => {
  const categories = [...new Set(values.map(value => value.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'))
  const used = new Set<number>()
  return new Map(categories.map((category, order) => {
    let slot = [...category].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0) % CATEGORY_HUES.length
    while (order < CATEGORY_HUES.length && used.has(slot)) slot = (slot + 1) % CATEGORY_HUES.length
    used.add(slot)
    const hue = order < CATEGORY_HUES.length ? CATEGORY_HUES[slot] : Math.round(order * 137.508) % 360
    return [category, `hsl(${hue}, 65%, 56%)`]
  }))
}

export const parseTags = (value?: string[] | string | null): string[] => {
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

export const normalizeTerm = (term: any): TermDetail => ({
  ...term,
  category: typeof term.category === 'string' ? term.category : '',
  tags: parseTags(term.tags),
  linked_slugs: Array.isArray(term.linked_slugs) ? term.linked_slugs : [],
})

// 저장 시각은 '2026-01-01 00:00:00'과 ISO 형식이 섞여 있어 모양을 맞춘 뒤 비교한다.
export const compareNewest = (a: TermDetail, b: TermDetail) =>
  (b.updated_at || '').replace(' ', 'T').localeCompare((a.updated_at || '').replace(' ', 'T'))

// Markdown Guide 형식의 문서 렌더링. 기존 HTML 저장 문서는 호환 처리한다.
const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

export const formatKoreanDateTime = (value?: string | null) => {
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

export const JIRA_BASE_URL = 'https://suholab.atlassian.net'

// ok: 제목 확인 / missing: 없는 이슈 / locked: 로그인하면 조회 가능 / unset: 서버에 Jira 연결 정보 없음 / error: 일시 오류
export type JiraIssue = { title: string | null; status: 'ok' | 'missing' | 'locked' | 'unset' | 'error' }
export type JiraIssues = Record<string, JiraIssue>

// Jira가 연결되기 전에도 제목을 보여 줄 이슈. 서버에서 받은 제목이 있으면 그쪽을 쓴다.
const KNOWN_JIRA_TITLES: Record<string, string> = { 'NRF26-67': 'IoT 용어 사전 개발 기획' }

const JIRA_KEY_SOURCE = '\\b([A-Z][A-Z0-9]{1,19}-\\d+)\\b'
// UTF-8, RS-485처럼 이슈 번호와 모양이 같은 기술 용어는 링크로 바꾸지 않는다.
const TECHNICAL_PREFIXES = new Set('AES ANSI BLE BT CAT CC CRC DES DHT EIA EN ESP ETSI FCC GPT HC HTTP IEC IEEE IP IPC ISO JEDEC KC KS LM LTE MD MIL MQ NFC PM RC RFC RS RSA SHA SSL STM TIA TLS UL USB UTF WPA'.split(' '))

const isJiraKey = (key: string) => !TECHNICAL_PREFIXES.has(key.slice(0, key.lastIndexOf('-')))

// 코드와 다른 사이트 주소에 우연히 들어 있는 번호는 이슈로 보지 않는다.
export const findJiraKeys = (text: string) =>
  [...new Set([...text
    .replace(/```[\s\S]*?\n```|`[^`\n]*`/g, ' ')
    .replace(/(?:https?:\/\/|data:)[^\s)]+/g, url => url.startsWith(`${JIRA_BASE_URL}/browse/`) ? url.slice(JIRA_BASE_URL.length) : ' ')
    .matchAll(new RegExp(JIRA_KEY_SOURCE, 'g'))].map(match => match[1]).filter(isJiraKey))]

export const getJiraTitle = (key: string, issues: JiraIssues) => issues[key]?.title || KNOWN_JIRA_TITLES[key] || null

// Jira에 없다고 확인된 번호는 일반 텍스트로 둔다.
const shouldLinkJiraKey = (key: string, issues: JiraIssues) =>
  isJiraKey(key) && (issues[key]?.status !== 'missing' || Boolean(getJiraTitle(key, issues)))

const getJiraLabel = (key: string, issues: JiraIssues) => {
  const title = getJiraTitle(key, issues)
  return title ? `${key}: ${title}` : key
}

const jiraLinkHtml = (key: string, issues: JiraIssues) =>
  `<a href="${JIRA_BASE_URL}/browse/${key}" target="_blank" rel="noopener noreferrer" class="jira-issue-link">${escapeHtml(getJiraLabel(key, issues))}</a>`

const resolveWikiTarget = (target: string, terms: TermDetail[]) => {
  const normalized = target.trim().toLocaleLowerCase()
  return terms.find(term => term.slug.toLocaleLowerCase() === normalized || term.title.trim().toLocaleLowerCase() === normalized)
}

const renderInlineMarkdown = (source: string, terms: TermDetail[] = [], jiraIssues: JiraIssues = {}) => {
  let text = escapeHtml(source.replaceAll('\u0000', ''))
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
    return url ? keep(`<img src="${escapeHtml(url)}" alt="${alt}" style="max-width:100%;max-height:450px;border-radius:8px;margin:12px 0" />`) : alt
  })
  text = text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_match, rawTarget, rawAlias) => {
    const term = resolveWikiTarget(rawTarget, terms)
    if (!term) return _match
    const label = escapeHtml((rawAlias || term.title).trim())
    return keep(`<a href="?term=${encodeURIComponent(term.slug)}" data-wikilink-slug="${escapeHtml(term.slug)}" class="wiki-link">${label}</a>`)
  })
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|www\.[^\s)]+)\)/g, (_match, label, rawUrl) => {
    const url = safeExternalUrl(rawUrl)
    return url ? keep(`<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`) : label
  })
  // 본문에 그대로 붙여 넣은 주소. Jira 이슈 주소라면 번호와 제목으로 바꿔 보여 준다.
  text = text.replace(/https?:\/\/(?:(?!&quot;|&lt;|&gt;)[^\s\u0000가-힣])+/g, rawUrl => {
    const url = rawUrl.replace(/(?:[.,!?)*~]|&#39;)+$/, '')
    const issueKey = url.startsWith(`${JIRA_BASE_URL}/browse/`) ? url.match(/\/browse\/([A-Z][A-Z0-9]{1,19}-\d+)\/?(?:[?#].*)?$/)?.[1] : undefined
    const link = issueKey ? jiraLinkHtml(issueKey, jiraIssues) : `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`
    return keep(link) + rawUrl.slice(url.length)
  })
  text = text.replace(new RegExp(JIRA_KEY_SOURCE, 'g'), key => shouldLinkJiraKey(key, jiraIssues) ? keep(jiraLinkHtml(key, jiraIssues)) : key)

  text = text.replace(/__\*\*\*(.+?)\*\*\*__/g, '<u><strong><em>$1</em></strong></u>')
  text = text.replace(/__\*\*(.+?)\*\*__/g, '<u><strong>$1</strong></u>')
  text = text.replace(/__\*(.+?)\*__/g, '<u><em>$1</em></u>')
  text = text.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
  text = text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  text = text.replace(/__([^_\n]+)__/g, '<u>$1</u>')
  text = text.replace(/~~(.+?)~~/g, '<del>$1</del>')
  text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
  text = text.replace(/(^|[^_])_([^_\n]+)_(?!_)/g, '$1<em>$2</em>')
  // 링크 이름 안의 코드처럼 보호한 조각이 겹칠 수 있어 남은 표시가 없을 때까지 되돌린다.
  const pattern = /\u0000DISCORD(\d+)\u0000/g
  while (text.includes('\u0000DISCORD')) text = text.replace(pattern, (_match, index) => tokens[Number(index)] || '')
  return text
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

export const createMarkdownCodeEditor = (language = '', code = '') => {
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
  textarea.placeholder = '코드를 입력하세요'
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

export const hydrateMarkdownEditor = (editor: HTMLElement, markdown: string) => {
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

export const serializeMarkdownEditor = (editor: HTMLElement) => {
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
    const text = Array.from(element.childNodes).map(serialize).join('')
    // 끌어다 놓기처럼 브라우저가 직접 만든 문단도 줄바꿈으로 남긴다.
    return /^(DIV|P)$/.test(element.tagName) && element.previousSibling && element.previousSibling.nodeName !== 'BR' ? '\n' + text : text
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

export const getTextBeforeEditorCaret = (editor: HTMLElement, range: Range) => {
  const beforeRange = range.cloneRange()
  beforeRange.selectNodeContents(editor)
  beforeRange.setEnd(range.startContainer, range.startOffset)
  return getEditorPlainText(beforeRange.cloneContents())
}

const splitTableRow = (line: string) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim())
const isTableStart = (lines: string[], index: number) =>
  lines[index].includes('|') && /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(lines[index + 1] || '') && (lines[index + 1] || '').includes('|')

const markdownToHtml = (source: string, terms: TermDetail[] = [], jiraIssues: JiraIssues = {}) => {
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
      output.push(`<blockquote><p>${quoteLines.map(item => renderInlineMarkdown(item, terms, jiraIssues)).join('<br />')}</p></blockquote>`)
      continue
    }
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = []
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) quoteLines.push(lines[index++].replace(/^\s*>\s?/, ''))
      output.push(`<blockquote><p>${quoteLines.map(item => renderInlineMarkdown(item, terms, jiraIssues)).join('<br />')}</p></blockquote>`)
      continue
    }

    const heading = line.match(/^\s*(#{1,6})\s+(.+)$/)
    if (heading) {
      const level = heading[1].length
      output.push(`<h${level}>${renderInlineMarkdown(heading[2], terms, jiraIssues)}</h${level}>`)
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
          ? `<li class="markdown-task-item"><input type="checkbox" data-task-line="${sourceLineIndex}" aria-label="할 일 완료 상태 변경" ${taskMatch[1].toLowerCase() === 'x' ? 'checked' : ''} />${renderInlineMarkdown(taskMatch[2], terms, jiraIssues)}</li>`
          : `<li>${renderInlineMarkdown(itemText, terms, jiraIssues)}</li>`)
      }
      output.push(`<${ordered ? 'ol' : 'ul'}>${items.join('')}</${ordered ? 'ol' : 'ul'}>`)
      continue
    }

    if (isTableStart(lines, index)) {
      const alignments = splitTableRow(lines[index + 1]).map(cell => cell.endsWith(':') ? (cell.startsWith(':') ? 'center' : 'right') : 'left')
      const row = (source: string, tag: 'th' | 'td') => {
        const cells = splitTableRow(source)
        return `<tr>${alignments.map((align, column) => `<${tag} style="text-align:${align}">${renderInlineMarkdown(cells[column] || '', terms, jiraIssues)}</${tag}>`).join('')}</tr>`
      }
      const head = row(line, 'th')
      index += 2
      const rows: string[] = []
      while (index < lines.length && lines[index].includes('|') && lines[index].trim()) rows.push(row(lines[index++], 'td'))
      output.push(`<table><thead>${head}</thead><tbody>${rows.join('')}</tbody></table>`)
      continue
    }

    const paragraph: string[] = []
    while (
      index < lines.length &&
      lines[index].trim() &&
      !isTableStart(lines, index) &&
      !/^\s*```/.test(lines[index]) &&
      !/^\s*>>>\s?/.test(lines[index]) &&
      !/^\s*>\s?/.test(lines[index]) &&
      !/^\s*#{1,6}\s+/.test(lines[index]) &&
      !/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(lines[index]) &&
      !/^\s*(?:[-*+]\s+|\d+[.)]\s+)/.test(lines[index])
    ) paragraph.push(lines[index++])
    output.push(`<p>${paragraph.map(line => renderInlineMarkdown(line, terms, jiraIssues)).join('<br />')}</p>`)
  }
  return output.join('\n')
}

export const extractWikiLinkedSlugs = (html: string, terms: TermDetail[], selfSlug = '') => {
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
const sanitizeLegacyHtml = (html: string, jiraIssues: JiraIssues = {}) => {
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
      const issueKey = element.getAttribute('href')?.match(/\/browse\/([A-Z][A-Z0-9]{1,19}-\d+)$/)?.[1]
      if (issueKey && [issueKey, element.getAttribute('href')].includes(element.textContent?.trim() || '')) {
        element.textContent = getJiraLabel(issueKey, jiraIssues)
      }
    }
    if (element.tagName === 'IMG') element.setAttribute('style', 'max-width:100%;max-height:450px;border-radius:8px')
    if (element.tagName === 'SPAN' && element.getAttribute('data-spoiler') === 'true') {
      element.setAttribute('style', 'background:rgb(var(--ink));color:rgb(var(--ink));border-radius:3px;padding:0 3px;cursor:pointer')
    }
    if (element.tagName === 'SMALL') {
      element.setAttribute('style', 'display:block;font-size:0.8em;opacity:0.75')
    }
  })
  // 기존 HTML 본문에 있던 Jira 이슈 키도 자동 링크 처리한다(코드 블록과 이미 링크된 텍스트는 제외).
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
  const textNodes: Text[] = []
  while (walker.nextNode()) textNodes.push(walker.currentNode as Text)
  textNodes.forEach(textNode => {
    const parent = textNode.parentElement
    if (!parent || parent.closest('a, code, pre')) return
    const value = textNode.nodeValue || ''
    const matches = [...value.matchAll(new RegExp(JIRA_KEY_SOURCE, 'g'))].filter(match => shouldLinkJiraKey(match[1], jiraIssues))
    if (matches.length === 0) return
    const fragment = doc.createDocumentFragment()
    let lastIndex = 0
    for (const match of matches) {
      const issueKey = match[1]
      const start = match.index ?? 0
      fragment.append(doc.createTextNode(value.slice(lastIndex, start)))
      const anchor = doc.createElement('a')
      anchor.href = `${JIRA_BASE_URL}/browse/${issueKey}`
      anchor.target = '_blank'
      anchor.rel = 'noopener noreferrer'
      anchor.className = 'jira-issue-link'
      anchor.textContent = getJiraLabel(issueKey, jiraIssues)
      fragment.append(anchor)
      lastIndex = start + issueKey.length
    }
    fragment.append(doc.createTextNode(value.slice(lastIndex)))
    textNode.replaceWith(fragment)
  })
  return doc.body.innerHTML
}

export const renderDocumentHtml = (content: string, terms: TermDetail[] = [], jiraIssues: JiraIssues = {}) => {
  if (!content) return '<p class="text-muted">아직 작성된 내용이 없습니다.</p>'
  const markdownWithoutCode = content
    .replace(/```[a-zA-Z0-9+#._-]*[ \t]*\n[\s\S]*?\n```/g, '')
    .replace(/`[^`\n]*`/g, '')
  const containsLegacyHtml = /<\/?(p|div|h[1-6]|ul|ol|li|br|img|strong|em|u|del|s|sup|sub|code|small|hr|a|span|table|blockquote|pre)\b[^>]*>/i.test(markdownWithoutCode)
  return containsLegacyHtml ? sanitizeLegacyHtml(content, jiraIssues) : markdownToHtml(content, terms, jiraIssues)
}

export const getTermPreviewText = (content: string) => {
  if (!content?.trim()) return ''
  // 목록에서 문서마다 호출되므로 앞부분만 보고, HTML 해석은 태그가 있을 때만 한다.
  const source = content.slice(0, 4000)
  const text = /<[a-z/]/i.test(source) ? new DOMParser().parseFromString(source, 'text/html').body.textContent || '' : source
  return text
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

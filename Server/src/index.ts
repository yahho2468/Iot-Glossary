/// <reference path="../worker-configuration.d.ts" />

import { Hono } from 'hono'
import { cors } from 'hono/cors'

const app = new Hono<{ Bindings: CloudflareBindings }>()
app.use('/api/*', cors({
  origin: ['https://iot-glossary.pages.dev', 'http://localhost:5173'],
  allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization'],
  maxAge: 86400,
}))

type AuthUser = { id: number; username: string; display_name: string; role: 'admin' | 'user' }
type AdminSecrets = { DB: D1Database; ADMIN_USERNAME?: string; ADMIN_PASSWORD?: string; ADMIN_DISPLAY_NAME?: string }
type JiraSecrets = { JIRA_EMAIL?: string; JIRA_API_TOKEN?: string }
type JiraLookup = { status: 'ok' | 'missing' | 'error'; summary: string | null }
const JIRA_BASE_URL = 'https://suholab.atlassian.net'
const jiraLookupCache = new Map<string, JiraLookup & { expiresAt: number }>()
const encoder = new TextEncoder()
const bytesToHex = (bytes: Uint8Array) => Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('')
const hexToBytes = (value: string) => new Uint8Array(value.match(/.{1,2}/g)?.map(part => Number.parseInt(part, 16)) || [])
const sha256 = async (value: string) => bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))))
const randomToken = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return bytesToHex(bytes)
}
const derivePasswordHash = async (password: string, salt: string) => {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: hexToBytes(salt), iterations: 100000, hash: 'SHA-256' },
    key,
    256,
  )
  return bytesToHex(new Uint8Array(bits))
}
const normalizeTags = (value: unknown): string[] => {
  if (Array.isArray(value)) return [...new Set(value.filter((tag): tag is string => typeof tag === 'string').map(tag => tag.trim()).filter(Boolean))]
  if (typeof value === 'string' && value.trim()) {
    try { const parsed: unknown = JSON.parse(value); if (Array.isArray(parsed)) return [...new Set(parsed.filter((tag): tag is string => typeof tag === 'string').map(tag => tag.trim()).filter(Boolean))] } catch {}
    return [...new Set(value.split(',').map(tag => tag.trim()).filter(Boolean))]
  }
  return []
}
const normalizeTerm = (term: any, linkedSlugs: string[] = []) => {
  const document = { ...term }
  delete document.aliases
  return { ...document, category: typeof term.category === 'string' ? term.category : '', tags: normalizeTags(term.tags), linked_slugs: linkedSlugs }
}

const createSchema = async (db: D1Database) => {
  await db.prepare(`CREATE TABLE IF NOT EXISTS terms (
    id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE NOT NULL, title TEXT NOT NULL,
    content TEXT NOT NULL, parent_slug TEXT, editor_name TEXT, category TEXT,
    tags TEXT NOT NULL DEFAULT '[]', updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`).run()
  const { results } = await db.prepare('PRAGMA table_info(terms)').all()
  const columns = (results || []).map((column: any) => column.name)
  if (!columns.includes('parent_slug')) await db.prepare('ALTER TABLE terms ADD COLUMN parent_slug TEXT').run()
  if (!columns.includes('editor_name')) await db.prepare('ALTER TABLE terms ADD COLUMN editor_name TEXT').run()
  if (!columns.includes('category')) await db.prepare('ALTER TABLE terms ADD COLUMN category TEXT').run()
  if (!columns.includes('tags')) await db.prepare("ALTER TABLE terms ADD COLUMN tags TEXT NOT NULL DEFAULT '[]'").run()
  if (!columns.includes('last_editor_user_id')) await db.prepare('ALTER TABLE terms ADD COLUMN last_editor_user_id INTEGER').run()
  if (!columns.includes('created_by_user_id')) await db.prepare('ALTER TABLE terms ADD COLUMN created_by_user_id INTEGER').run()
  if (!columns.includes('is_test_data')) await db.prepare('ALTER TABLE terms ADD COLUMN is_test_data INTEGER NOT NULL DEFAULT 0').run()
  await db.prepare(`CREATE TABLE IF NOT EXISTS term_links (
    source_slug TEXT NOT NULL, target_slug TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(source_slug, target_slug), CHECK(source_slug < target_slug)
  )`).run()
  await db.prepare('CREATE TABLE IF NOT EXISTS term_content_links (source_slug TEXT NOT NULL, target_slug TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(source_slug, target_slug))').run()
  await db.prepare(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name TEXT NOT NULL, password_salt TEXT NOT NULL, password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`).run()
  await db.prepare(`CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`).run()
  await db.prepare(`CREATE TABLE IF NOT EXISTS term_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT, term_slug TEXT NOT NULL, title TEXT NOT NULL,
    content TEXT NOT NULL, category TEXT, tags TEXT NOT NULL DEFAULT '[]',
    editor_user_id INTEGER, editor_name TEXT NOT NULL, action TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`).run()
  await db.prepare(`CREATE TABLE IF NOT EXISTS feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
    reporter_name TEXT NOT NULL, message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new', created_at TEXT NOT NULL
  )`).run()
  await db.prepare(`CREATE TABLE IF NOT EXISTS document_deletion_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    term_slug TEXT NOT NULL,
    term_title TEXT NOT NULL,
    deleted_by_user_id INTEGER,
    deleted_by_name TEXT NOT NULL,
    deleted_at TEXT NOT NULL
  )`).run()
}

// 스키마 점검은 Worker 인스턴스마다 한 번만 실행한다. 실패하면 다음 요청에서 다시 시도한다.
let schemaReady: Promise<void> | null = null
const ensureSchema = (db: D1Database) => {
  schemaReady ??= createSchema(db).catch(error => { schemaReady = null; throw error })
  return schemaReady
}

const getAuthenticatedUser = async (c: any): Promise<AuthUser | null> => {
  const authorization = c.req.header('Authorization') || ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : ''
  if (!token || token.length > 256) return null
  const tokenHash = await sha256(token)
  const now = new Date().toISOString()
  return await c.env.DB.prepare(`SELECT users.id, users.username, users.display_name, users.role
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?`)
    .bind(tokenHash, now).first() as AuthUser | null
}
const createSession = async (db: D1Database, user: AuthUser) => {
  const token = randomToken()
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
  await db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(await sha256(token), user.id, expiresAt).run()
  return { token, expires_at: expiresAt }
}
const publicUser = (user: AuthUser) => ({ id: user.id, username: user.username, display_name: user.display_name, role: user.role })

// 비밀값으로 지정한 기본 관리자 계정을 최초 초기화 시 자동으로 준비한다.
// 비밀번호는 평문으로 저장하지 않으며, 이미 다른 관리자 계정이 있으면 덮어쓰지 않는다.
const ensureDefaultAdmin = async (db: D1Database, secrets: AdminSecrets) => {
  const username = String(secrets.ADMIN_USERNAME || '').trim()
  const password = String(secrets.ADMIN_PASSWORD || '')
  if (!username || !password) return
  if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(username)) throw new Error('ADMIN_USERNAME은 영문·숫자·_ . - 조합의 3~24자여야 합니다.')
  if (password.length < 12 || password.length > 128) throw new Error('ADMIN_PASSWORD는 12~128자로 설정해야 합니다.')

  const existingUser: any = await db.prepare('SELECT id, role FROM users WHERE username = ? COLLATE NOCASE').bind(username).first()
  if (existingUser?.role === 'admin') return

  const salt = bytesToHex(crypto.getRandomValues(new Uint8Array(16)))
  const passwordHash = await derivePasswordHash(password, salt)
  const displayName = String(secrets.ADMIN_DISPLAY_NAME || '관리자').trim().slice(0, 24) || '관리자'
  if (existingUser) {
    await db.prepare("UPDATE users SET display_name = ?, password_salt = ?, password_hash = ?, role = 'admin' WHERE id = ?")
      .bind(displayName, salt, passwordHash, existingUser.id).run()
  } else {
    await db.prepare("INSERT OR IGNORE INTO users (username, display_name, password_salt, password_hash, role) VALUES (?, ?, ?, ?, 'admin')")
      .bind(username, displayName, salt, passwordHash).run()
  }
}

app.get('/api/init', async c => {
  try {
    const db = c.env.DB
    await ensureSchema(db)
    await ensureDefaultAdmin(db, c.env as AdminSecrets)
    const { results: legacyTerms } = await db.prepare("SELECT slug, parent_slug FROM terms WHERE parent_slug IS NOT NULL AND parent_slug != ''").all()
    for (const term of (legacyTerms || []) as any[]) {
      for (const parent of String(term.parent_slug).split(',').map((value: string) => value.trim()).filter(Boolean)) {
        if (parent === term.slug) continue
        const [source, target] = [parent, term.slug].sort()
        await db.prepare('INSERT OR IGNORE INTO term_links (source_slug, target_slug) VALUES (?, ?)').bind(source, target).run()
      }
    }
    await db.prepare("UPDATE terms SET parent_slug = NULL WHERE parent_slug IS NOT NULL AND parent_slug != ''").run()
    return c.json({ message: '데이터베이스 및 계정 서비스 초기화 완료' })
  } catch (error: any) {
    return c.json({ error: error.message || '초기화에 실패했습니다.' }, 500)
  }
})

app.post('/api/auth/register', async c => {
  try {
    const db = c.env.DB
    await ensureSchema(db)
    const body = await c.req.json()
    const username = String(body?.username || '').trim()
    const displayName = String(body?.display_name || '').trim()
    const password = String(body?.password || '')
    if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(username)) return c.json({ error: '아이디는 영문, 숫자, _ . - 를 사용해 3~24자로 입력해주세요.' }, 400)
    if (displayName.length < 1 || displayName.length > 24) return c.json({ error: '표시 이름은 1~24자로 입력해주세요.' }, 400)
    if (password.length < 10 || password.length > 128) return c.json({ error: '비밀번호는 10~128자로 입력해주세요.' }, 400)
    const salt = bytesToHex(crypto.getRandomValues(new Uint8Array(16)))
    const passwordHash = await derivePasswordHash(password, salt)
    const result = await db.prepare('INSERT INTO users (username, display_name, password_salt, password_hash, role) VALUES (?, ?, ?, ?, \'user\')')
      .bind(username, displayName, salt, passwordHash).run()
    const user: AuthUser = { id: Number(result.meta.last_row_id), username, display_name: displayName, role: 'user' }
    const session = await createSession(db, user)
    return c.json({ user: publicUser(user), ...session }, 201)
  } catch (error: any) {
    if (String(error?.message || '').toLowerCase().includes('unique')) return c.json({ error: '이미 사용 중인 아이디입니다.' }, 409)
    return c.json({ error: error.message || '계정 생성에 실패했습니다.' }, 500)
  }
})

app.post('/api/auth/login', async c => {
  try {
    const db = c.env.DB
    await ensureSchema(db)
    await ensureDefaultAdmin(db, c.env as AdminSecrets)
    const body = await c.req.json()
    const username = String(body?.username || '').trim()
    const password = String(body?.password || '')
    const record: any = await db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').bind(username).first()
    if (!record) return c.json({ error: '아이디 또는 비밀번호가 올바르지 않습니다.' }, 401)
    const suppliedHash = await derivePasswordHash(password, record.password_salt)
    if (suppliedHash !== record.password_hash) return c.json({ error: '아이디 또는 비밀번호가 올바르지 않습니다.' }, 401)
    const user: AuthUser = { id: record.id, username: record.username, display_name: record.display_name, role: record.role }
    const session = await createSession(db, user)
    return c.json({ user: publicUser(user), ...session })
  } catch (error: any) {
    return c.json({ error: error.message || '로그인에 실패했습니다.' }, 500)
  }
})

app.get('/api/auth/me', async c => {
  await ensureSchema(c.env.DB)
  const user = await getAuthenticatedUser(c)
  if (!user) return c.json({ error: '로그인이 필요합니다.' }, 401)
  return c.json({ user: publicUser(user) })
})

app.post('/api/auth/logout', async c => {
  const authorization = c.req.header('Authorization') || ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : ''
  if (token) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run()
  return c.json({ message: '로그아웃했습니다.' })
})

const lookupJiraIssue = async (issueKey: string, secrets: JiraSecrets): Promise<JiraLookup> => {
  const cached = jiraLookupCache.get(issueKey)
  if (cached && cached.expiresAt > Date.now()) return { status: cached.status, summary: cached.summary }

  let result: JiraLookup = { status: 'error', summary: null }
  try {
    const upstream = await fetch(JIRA_BASE_URL + '/rest/api/3/issue/' + encodeURIComponent(issueKey) + '?fields=summary', {
      headers: { Accept: 'application/json', Authorization: 'Basic ' + btoa(secrets.JIRA_EMAIL + ':' + secrets.JIRA_API_TOKEN) },
    })
    // 토큰이 만료되거나 틀리면 Jira는 비로그인으로 처리해 404를 줄 수 있으므로 인증 실패를 먼저 구분한다.
    const loginFailed = upstream.status === 401 || upstream.status === 403 || /FAILED|DENIED/.test(upstream.headers.get('X-Seraph-LoginReason') || '')
    if (loginFailed) console.error('Jira 인증 실패: JIRA_EMAIL과 JIRA_API_TOKEN을 확인하세요.')
    else if (upstream.status === 404) result = { status: 'missing', summary: null }
    else if (upstream.ok) {
      const payload = await upstream.json() as { fields?: { summary?: unknown } }
      const summary = typeof payload.fields?.summary === 'string' ? payload.fields.summary.trim() : ''
      if (summary) result = { status: 'ok', summary }
    }
  } catch (error) {
    console.error('Jira 조회 실패:', error)
  }

  if (jiraLookupCache.size >= 500) {
    const oldestKey = jiraLookupCache.keys().next().value
    if (oldestKey) jiraLookupCache.delete(oldestKey)
  }
  const lifetimeMinutes = result.status === 'ok' ? 30 : result.status === 'missing' ? 5 : 1
  jiraLookupCache.set(issueKey, { ...result, expiresAt: Date.now() + lifetimeMinutes * 60 * 1000 })
  return result
}

// 저장된 문서 본문에 이 이슈 번호가 실제로 적혀 있는지 확인한다. (NRF26-6이 NRF26-67에 걸리지 않게 경계를 본다)
const isIssueMentioned = async (db: D1Database, issueKey: string) => {
  const { results } = await db.prepare('SELECT content FROM terms WHERE instr(content, ?) > 0 LIMIT 50').bind(issueKey).all<{ content: string }>()
  const pattern = new RegExp('(^|[^A-Z0-9])' + issueKey + '(?![0-9])')
  return (results || []).some(row => pattern.test(row.content))
}

// 이슈 제목은 누구나 볼 수 있다. 단, 로그인하지 않은 방문자는 문서에 적힌 이슈만 조회할 수 있어 번호를 추측해 훑을 수 없다.
app.get('/api/jira/issues/:issueKey', async c => {
  const issueKey = c.req.param('issueKey').toUpperCase()
  if (!/^[A-Z][A-Z0-9]{0,19}-\d+$/.test(issueKey)) {
    return c.json({ key: issueKey, summary: null, status: 'missing', error: '올바른 Jira 이슈 번호가 아닙니다.' }, 400)
  }
  try {
    const secrets = c.env as CloudflareBindings & JiraSecrets
    if (!secrets.JIRA_EMAIL || !secrets.JIRA_API_TOKEN) return c.json({ key: issueKey, summary: null, status: 'unset' })
    if (!(await getAuthenticatedUser(c)) && !(await isIssueMentioned(c.env.DB, issueKey))) {
      return c.json({ key: issueKey, summary: null, status: 'locked' })
    }
    return c.json({ key: issueKey, ...await lookupJiraIssue(issueKey, secrets) })
  } catch (error) {
    console.error('Jira 요약 처리 실패:', error)
    return c.json({ key: issueKey, summary: null, status: 'error' })
  }
})

app.get('/api/terms', async c => {
  try {
    const db = c.env.DB
    const [{ results: rawTerms }, { results: legacyLinks }, { results: contentLinks }] = await Promise.all([
      db.prepare('SELECT * FROM terms ORDER BY id DESC').all(),
      db.prepare('SELECT source_slug, target_slug FROM term_links').all(),
      db.prepare('SELECT source_slug, target_slug FROM term_content_links').all(),
    ])
    const allLinks = [...(legacyLinks || []), ...(contentLinks || [])]
    // 링크를 한 번만 훑어 문서별 연결 목록을 만든다. 문서마다 전체 링크를 다시 훑으면 문서가 많을 때 급격히 느려진다.
    const linkedSlugs = new Map<string, Set<string>>()
    const addLink = (from: string, to: string) => {
      const linked = linkedSlugs.get(from)
      if (linked) linked.add(to)
      else linkedSlugs.set(from, new Set([to]))
    }
    allLinks.forEach((link: any) => { addLink(link.source_slug, link.target_slug); addLink(link.target_slug, link.source_slug) })
    const terms = (rawTerms || []).map((term: any) => normalizeTerm(term, [...(linkedSlugs.get(term.slug) || [])]))
    const slugToId = new Map(terms.map((term: any) => [term.slug, term.id]))
    const edgeKeys = new Set<string>()
    const links = allLinks.flatMap((link: any) => {
      const source = slugToId.get(link.source_slug)
      const target = slugToId.get(link.target_slug)
      if (source === undefined || target === undefined || source === target) return []
      const key = source < target ? source + ':' + target : target + ':' + source
      if (edgeKeys.has(key)) return []
      edgeKeys.add(key)
      return [{ source, target }]
    })
    const nodes = terms.map((term: any) => ({ id: term.id, slug: term.slug, title: term.title, category: term.category, tags: term.tags, linked_slugs: term.linked_slugs }))
    return c.json({ terms, nodes, links })
  } catch (error: any) {
    return c.json({ error: error.message || '문서 목록을 불러오지 못했습니다.' }, 500)
  }
})

app.get('/api/terms/:slug', async c => {
  try {
    const db = c.env.DB
    const slug = c.req.param('slug')
    const term: any = await db.prepare('SELECT * FROM terms WHERE slug = ?').bind(slug).first()
    if (!term) return c.json({ error: '문서를 찾을 수 없습니다.' }, 404)
    const [{ results: legacyLinks }, { results: contentLinks }] = await Promise.all([
      db.prepare('SELECT source_slug, target_slug FROM term_links WHERE source_slug = ? OR target_slug = ?').bind(slug, slug).all(),
      db.prepare('SELECT source_slug, target_slug FROM term_content_links WHERE source_slug = ? OR target_slug = ?').bind(slug, slug).all(),
    ])
    const linked = [...(legacyLinks || []), ...(contentLinks || [])].map((link: any) => link.source_slug === slug ? link.target_slug : link.source_slug)
    return c.json({ term: normalizeTerm(term, [...new Set(linked)]) })
  } catch (error: any) {
    return c.json({ error: error.message || '문서를 불러오지 못했습니다.' }, 500)
  }
})

app.get('/api/terms/:slug/history', async c => {
  const user = await getAuthenticatedUser(c)
  if (!user) return c.json({ error: '로그인이 필요합니다.' }, 401)
  const slug = c.req.param('slug')
  const { results } = await c.env.DB.prepare(`SELECT id, term_slug, title, content, category, tags,
    editor_user_id, editor_name, action, created_at FROM term_history
    WHERE term_slug = ? ORDER BY id DESC LIMIT 50`).bind(slug).all()
  return c.json({ history: results || [] })
})

app.post('/api/terms', async c => {
  try {
    const user = await getAuthenticatedUser(c)
    if (!user) return c.json({ error: '문서를 저장하려면 로그인해야 합니다.' }, 401)
    const db = c.env.DB
    const body = await c.req.json()
    const { slug, title, content, category, tags, linked_slugs } = body
    if (typeof slug !== 'string' || !slug.trim() || typeof title !== 'string' || !title.trim() || typeof content !== 'string') return c.json({ error: '문서 제목과 본문이 필요합니다.' }, 400)
    if (title.length > 200 || content.length > 250000) return c.json({ error: '문서 크기가 허용 범위를 초과했습니다.' }, 413)
    const existing: any = await db.prepare('SELECT slug, is_test_data FROM terms WHERE slug = ?').bind(slug).first()
    if (existing?.is_test_data && user.role !== 'admin') return c.json({ error: '테스트 문서는 관리자만 수정할 수 있습니다.' }, 403)
    const now = new Date().toISOString()
    const savedCategory = typeof category === 'string' && category.trim() ? category.trim() : null
    const savedTags = JSON.stringify(normalizeTags(tags))
    // 문서, 이력, 링크를 한 묶음으로 저장해 중간에 실패해도 일부만 남지 않게 한다.
    const statements = [
      db.prepare(`INSERT INTO terms (slug, title, content, editor_name, category, tags, updated_at, last_editor_user_id, created_by_user_id, is_test_data)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
        ON CONFLICT(slug) DO UPDATE SET title=excluded.title, content=excluded.content,
        editor_name=excluded.editor_name, category=excluded.category, tags=excluded.tags,
        updated_at=excluded.updated_at, last_editor_user_id=excluded.last_editor_user_id`)
        .bind(slug, title, content, user.display_name, savedCategory, savedTags, now, user.id, user.id),
      db.prepare(`INSERT INTO term_history (term_slug, title, content, category, tags, editor_user_id, editor_name, action, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(slug, title, content, savedCategory, savedTags, user.id, user.display_name, existing ? 'update' : 'create', now),
    ]
    if (Array.isArray(linked_slugs)) {
      statements.push(db.prepare('DELETE FROM term_content_links WHERE source_slug = ?').bind(slug))
      const unique = [...new Set(linked_slugs.filter((value: unknown): value is string => typeof value === 'string' && value.length > 0 && value !== slug))]
      for (const other of unique) {
        statements.push(db.prepare('INSERT OR IGNORE INTO term_content_links (source_slug, target_slug) SELECT ?, ? WHERE EXISTS (SELECT 1 FROM terms WHERE slug = ?)')
          .bind(slug, other, other))
      }
    }
    await db.batch(statements)
    return c.json({ message: '저장 완료', slug, editor_name: user.display_name })
  } catch (error: any) {
    return c.json({ error: error.message || '문서 저장에 실패했습니다.' }, 500)
  }
})

app.post('/api/feedback', async c => {
  const user = await getAuthenticatedUser(c)
  if (!user) return c.json({ error: '피드백을 보내려면 로그인해야 합니다.' }, 401)
  const body = await c.req.json()
  const message = String(body?.message || '').trim()
  if (message.length < 5 || message.length > 3000) return c.json({ error: '피드백은 5~3,000자로 입력해주세요.' }, 400)
  await c.env.DB.prepare('INSERT INTO feedback (user_id, reporter_name, message, created_at) VALUES (?, ?, ?, ?)')
    .bind(user.id, user.display_name, message, new Date().toISOString()).run()
  return c.json({ message: '피드백이 접수되었습니다.' }, 201)
})

app.get('/api/admin/feedback', async c => {
  const user = await getAuthenticatedUser(c)
  if (!user) return c.json({ error: '로그인이 필요합니다.' }, 401)
  if (user.role !== 'admin') return c.json({ error: '관리자만 피드백을 확인할 수 있습니다.' }, 403)
  const { results } = await c.env.DB.prepare(`SELECT id, user_id, reporter_name, message, status, created_at
    FROM feedback ORDER BY id DESC LIMIT 200`).all()
  return c.json({ feedback: results || [] })
})

app.get('/api/admin/deletion-logs', async c => {
  const user = await getAuthenticatedUser(c)
  if (!user) return c.json({ error: '로그인이 필요합니다.' }, 401)
  if (user.role !== 'admin') return c.json({ error: '관리자만 문서 삭제 로그를 확인할 수 있습니다.' }, 403)
  const { results } = await c.env.DB.prepare(`SELECT id, term_slug, term_title, deleted_by_user_id, deleted_by_name, deleted_at
    FROM document_deletion_logs ORDER BY id DESC LIMIT 300`).all()
  return c.json({ logs: results || [] })
})

app.post('/api/admin/feedback/:id/status', async c => {
  const user = await getAuthenticatedUser(c)
  if (!user) return c.json({ error: '로그인이 필요합니다.' }, 401)
  if (user.role !== 'admin') return c.json({ error: '관리자만 상태를 변경할 수 있습니다.' }, 403)
  const id = Number(c.req.param('id'))
  const body = await c.req.json()
  const status = body?.status === 'resolved' ? 'resolved' : 'reviewing'
  await c.env.DB.prepare('UPDATE feedback SET status = ? WHERE id = ?').bind(status, id).run()
  return c.json({ message: '피드백 상태를 변경했습니다.' })
})

app.post('/api/test-nodes', async c => {
  try {
    const user = await getAuthenticatedUser(c)
    if (!user) return c.json({ error: '관리자 로그인이 필요합니다.' }, 401)
    if (user.role !== 'admin') return c.json({ error: '관리자만 부하 테스트를 실행할 수 있습니다.' }, 403)
    const body = await c.req.json()
    const count = Number(body?.count)
    const linkGroups = body?.linkGroups === true
    const groupSize = Number(body?.groupSize ?? 20)
    if (!Number.isInteger(count) || count < 1 || count > 10000) return c.json({ error: '생성 개수는 1~10,000 사이의 정수여야 합니다.' }, 400)
    if (linkGroups && (!Number.isInteger(groupSize) || groupSize < 2 || groupSize > 200)) return c.json({ error: '그룹 크기는 2~200 사이의 정수여야 합니다.' }, 400)
    const db = c.env.DB
    const batchId = crypto.randomUUID().replace(/-/g, '').slice(0, 12)
    const now = new Date().toISOString()
    const slugs = Array.from({ length: count }, (_, index) => `test-node-${batchId}-${index + 1}`)
    const statements = slugs.map((slug, index) => db.prepare(
      'INSERT INTO terms (slug, title, content, editor_name, category, tags, updated_at, last_editor_user_id, created_by_user_id, is_test_data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)',
    ).bind(slug, `테스트 노드(${index + 1})`, '성능 테스트를 위해 자동 생성된 문서입니다.', user.display_name, '테스트 데이터', '[]', now, user.id, user.id))
    for (let index = 0; index < statements.length; index += 100) await db.batch(statements.slice(index, index + 100))
    let linkedEdges = 0
    if (linkGroups) {
      const linkStatements = slugs.flatMap((targetSlug, index) => {
        const groupStart = Math.floor(index / groupSize) * groupSize
        if (index === groupStart) return []
        return [db.prepare('INSERT OR IGNORE INTO term_content_links (source_slug, target_slug) VALUES (?, ?)').bind(slugs[groupStart], targetSlug)]
      })
      for (let index = 0; index < linkStatements.length; index += 100) await db.batch(linkStatements.slice(index, index + 100))
      linkedEdges = linkStatements.length
    }
    return c.json({ message: '테스트 노드 생성 완료', created: count, batch_id: batchId, linked_groups: linkGroups ? Math.ceil(count / groupSize) : 0, linked_edges: linkedEdges, created_by: user.display_name })
  } catch (error: any) {
    return c.json({ error: error.message || '테스트 노드 생성에 실패했습니다.' }, 500)
  }
})

app.delete('/api/test-nodes', async c => {
  try {
    const user = await getAuthenticatedUser(c)
    if (!user) return c.json({ error: '관리자 로그인이 필요합니다.' }, 401)
    if (user.role !== 'admin') return c.json({ error: '관리자만 테스트 노드를 삭제할 수 있습니다.' }, 403)
    const db = c.env.DB
    await db.prepare(`DELETE FROM term_links
      WHERE source_slug IN (SELECT slug FROM terms WHERE is_test_data = 1 OR editor_name = '__load_test__')
         OR target_slug IN (SELECT slug FROM terms WHERE is_test_data = 1 OR editor_name = '__load_test__')`).run()
    await db.prepare(`DELETE FROM term_content_links
      WHERE source_slug IN (SELECT slug FROM terms WHERE is_test_data = 1 OR editor_name = '__load_test__')
         OR target_slug IN (SELECT slug FROM terms WHERE is_test_data = 1 OR editor_name = '__load_test__')`).run()
    const result = await db.prepare("DELETE FROM terms WHERE is_test_data = 1 OR editor_name = '__load_test__'").run()
    return c.json({ message: '테스트 노드 정리 완료', deleted: result.meta.changes || 0, deleted_by: user.display_name })
  } catch (error: any) {
    return c.json({ error: error.message || '테스트 노드 정리에 실패했습니다.' }, 500)
  }
})

app.delete('/api/terms/:slug', async c => {
  try {
    const user = await getAuthenticatedUser(c)
    if (!user) return c.json({ error: '문서를 삭제하려면 로그인해야 합니다.' }, 401)
    const db = c.env.DB
    const slug = c.req.param('slug')
    const term: any = await db.prepare('SELECT slug, title, is_test_data FROM terms WHERE slug = ?').bind(slug).first()
    if (!term) return c.json({ error: '삭제할 문서를 찾을 수 없습니다.' }, 404)
    if (term.is_test_data && user.role !== 'admin') return c.json({ error: '테스트 문서는 관리자만 삭제할 수 있습니다.' }, 403)
    // 테스트 노드 정리는 성능 테스트 작업이므로 일반 문서 삭제 이력과 분리한다.
    if (!term.is_test_data) {
      await db.prepare(`INSERT INTO document_deletion_logs (term_slug, term_title, deleted_by_user_id, deleted_by_name, deleted_at)
        VALUES (?, ?, ?, ?, ?)`).bind(term.slug, term.title, user.id, user.display_name, new Date().toISOString()).run()
    }
    await db.prepare('DELETE FROM term_links WHERE source_slug = ? OR target_slug = ?').bind(slug, slug).run()
    await db.prepare('DELETE FROM term_content_links WHERE source_slug = ? OR target_slug = ?').bind(slug, slug).run()
    await db.prepare('DELETE FROM terms WHERE slug = ?').bind(slug).run()
    return c.json({ message: '삭제 완료', slug, deleted_by: user.display_name })
  } catch (error: any) {
    return c.json({ error: error.message || '문서 삭제에 실패했습니다.' }, 500)
  }
})

export default app

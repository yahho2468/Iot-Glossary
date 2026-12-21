import type { ReactNode } from 'react'
import type { AppUser, TermDetail } from '../lib/document'
import { CategoryDot, Icon, IconButton, type IconName } from './ui'

type SidebarProps = {
  view: string
  activeSlug: string
  categories: Array<{ name: string; count: number }>
  selectedCategories: string[]
  recentTerms: TermDetail[]
  user: AppUser | null
  isDarkMode: boolean
  getColor: (category?: string | null) => string
  onHome: () => void
  onList: (category?: string) => void
  onGraph: () => void
  onOpenTerm: (slug: string) => void
  onFeedback: () => void
  onAdmin: () => void
  onLogin: () => void
  onLogout: () => void
  onToggleDarkMode: () => void
}

const Row = ({ icon, isActive = false, onClick, children }: { icon?: IconName; isActive?: boolean; onClick: () => void; children: ReactNode }) => (
  <button type="button" onClick={onClick} aria-current={isActive ? 'page' : undefined} className={`flex min-h-9 w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-sm transition-colors ${isActive ? 'bg-accent-soft font-semibold text-accent-ink' : 'text-soft hover:bg-hover hover:text-ink'}`}>
    {icon && <Icon name={icon} />}
    {children}
  </button>
)

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mt-5">
    <h2 className="mb-1 px-3 text-xs font-semibold text-muted">{title}</h2>
    {children}
  </section>
)

export const Sidebar = (props: SidebarProps) => {
  const { view, activeSlug, categories, selectedCategories, recentTerms, user, isDarkMode, getColor } = props
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-[62px] shrink-0 items-center px-7">
        <button type="button" onClick={props.onHome} className="text-[1.375rem] font-extrabold tracking-tight">IoT Glossary</button>
      </div>
      <nav aria-label="주 메뉴" className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-2">
        <Row icon="home" isActive={view === 'home'} onClick={props.onHome}>홈</Row>
        <Row icon="document" isActive={view === 'list' && selectedCategories.length === 0} onClick={() => props.onList()}>모든 문서</Row>
        <Row icon="graph" onClick={props.onGraph}>그래프뷰</Row>

        {categories.length > 0 && (
          <Group title="카테고리">
            {categories.map(({ name, count }) => (
              <Row key={name} isActive={view === 'list' && selectedCategories.length === 1 && selectedCategories[0] === name} onClick={() => props.onList(name)}>
                <span className="flex w-[18px] justify-center"><CategoryDot color={getColor(name)} /></span>
                <span className="min-w-0 flex-1 truncate">{name}</span>
                <span className="text-xs tabular-nums">{count}</span>
              </Row>
            ))}
          </Group>
        )}

        {recentTerms.length > 0 && (
          <Group title="최근 방문">
            {recentTerms.map(term => (
              <Row key={term.slug} icon="document" isActive={activeSlug === term.slug} onClick={() => props.onOpenTerm(term.slug)}>
                <span className="min-w-0 flex-1 truncate">{term.title}</span>
              </Row>
            ))}
          </Group>
        )}
      </nav>
      <div className="shrink-0 border-t border-line px-4 py-3">
        <Row icon="message" onClick={props.onFeedback}>피드백 보내기</Row>
        {user?.role === 'admin' && <Row icon="admin" isActive={view === 'admin'} onClick={props.onAdmin}>관리자 페이지</Row>}
        <button type="button" role="switch" aria-checked={isDarkMode} onClick={props.onToggleDarkMode} className="flex min-h-9 w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-sm text-soft transition-colors hover:bg-hover hover:text-ink">
          <Icon name="moon" />
          <span className="flex-1">다크 모드</span>
          <span className={`inline-flex h-5 w-9 items-center rounded-full transition-colors ${isDarkMode ? 'bg-accent-fill' : 'bg-muted'}`}>
            <span className={`h-4 w-4 rounded-full bg-white transition-transform ${isDarkMode ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
          </span>
        </button>
        {user ? (
          <div className="flex items-center gap-2 pl-3">
            <p className="min-w-0 flex-1 truncate text-sm"><span className="font-semibold">{user.display_name}</span> <span className="text-muted">@{user.username}</span></p>
            <IconButton icon="logout" label="로그아웃" onClick={props.onLogout} />
          </div>
        ) : (
          <Row icon="login" onClick={props.onLogin}>로그인 / 가입</Row>
        )}
      </div>
    </div>
  )
}

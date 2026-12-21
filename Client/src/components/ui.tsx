import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'

// 24px 격자, 같은 굵기의 선으로만 그린 아이콘
const ICON_PATHS = {
  menu: 'M4 7h16M4 12h16M4 17h16',
  search: 'M10.8 4a6.8 6.8 0 1 1 0 13.6 6.8 6.8 0 0 1 0-13.6ZM15.8 15.8 20 20',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6 6 18',
  back: 'M19 12H5M11 6l-6 6 6 6',
  forward: 'M5 12h14M13 6l6 6-6 6',
  down: 'M6 9l6 6 6-6',
  right: 'M9 6l6 6-6 6',
  home: 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-6h4v6',
  document: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  graph: 'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5ZM5 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM19 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM12 18a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6ZM6.6 7.3l3.4 2.9M17.4 7.3 14 10.2M12 14.5V18',
  message: 'M4 5h16v11H10l-4 4v-4H4z',
  admin: 'M12 3l8 3v6c0 4.6-3.3 7.8-8 9-4.7-1.2-8-4.4-8-9V6zM9 12l2 2 4-4',
  login: 'M14 4h5v16h-5M4 12h11M11 8l4 4-4 4',
  logout: 'M10 4H5v16h5M9 12h11M16 8l4 4-4 4',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  alert: 'M12 4 2.8 20h18.4zM12 10v4.5M12 17.2v.3',
  edit: 'M4 20l1-4.5L16.5 4 20 7.5 8.5 19zM14 6.5l3.5 3.5',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  history: 'M4 12a8 8 0 1 0 2.6-5.9L4 8.5M4 4v4.5h4.5M12 8v4.5l3 2',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 8.5v.3',
  template: 'M4 4h16v5H4zM4 13h7v7H4zM15 13h5v7h-5z',
  tag: 'M4 4h8l8.5 8.5-8 8L4 12zM8 8v.3',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6Z',
} as const

export type IconName = keyof typeof ICON_PATHS

export const Icon = ({ name, className = 'h-[18px] w-[18px]' }: { name: IconName; className?: string }) => (
  <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={ICON_PATHS[name]} />
  </svg>
)

const BUTTON_VARIANTS = {
  primary: 'bg-accent-fill text-white hover:bg-accent-fill-hover',
  outline: 'border border-field bg-page text-soft hover:bg-hover hover:text-ink',
  ghost: 'text-soft hover:bg-hover hover:text-ink',
  danger: 'bg-danger-fill text-white hover:bg-danger-fill-hover',
  'danger-ghost': 'text-danger hover:bg-danger-soft',
} as const

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof BUTTON_VARIANTS
  icon?: IconName
  ref?: React.Ref<HTMLButtonElement>
}

export const Button = ({ variant = 'outline', icon, className = '', children, type = 'button', ...props }: ButtonProps) => (
  <button type={type} className={`inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${BUTTON_VARIANTS[variant]} ${className}`} {...props}>
    {icon && <Icon name={icon} />}
    {children}
  </button>
)

export const IconButton = ({ icon, label, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string }) => (
  <button type="button" aria-label={label} title={label} className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-soft transition-colors hover:bg-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-35 ${className}`} {...props}>
    <Icon name={icon} />
  </button>
)

export const CategoryDot = ({ color }: { color: string }) => (
  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
)

export const Notice = ({ tone, children }: { tone: 'danger' | 'info'; children: ReactNode }) => (
  <p role={tone === 'danger' ? 'alert' : undefined} className={`rounded-lg px-3 py-2.5 text-sm ${tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-rail text-soft'}`}>{children}</p>
)

type DialogProps = {
  title: string
  description?: ReactNode
  onClose: () => void
  className?: string
  drawer?: boolean
  children: ReactNode
}

// 브라우저의 dialog를 써서 초점 가두기, Esc 닫기, 닫은 뒤 원래 버튼으로 초점 되돌리기를 맡긴다.
export const Dialog = ({ title, description, onClose, className = 'max-w-md', drawer = false, children }: DialogProps) => {
  const ref = useRef<HTMLDialogElement | null>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    // 입력할 곳이 없으면 닫기 버튼 대신 대화상자 자체에 초점을 둔다.
    ;(dialog.querySelector<HTMLElement>('[data-autofocus]') || dialog).focus()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-label={title}
      onCancel={event => { if (event.target === ref.current) { event.preventDefault(); onClose() } }}
      onClose={event => { if (event.target === ref.current && !ref.current.open) onClose() }}
      onClick={event => { if (drawer && event.target === ref.current) onClose() }}
      className={`app-dialog text-ink open:flex open:flex-col ${drawer
        ? 'app-drawer m-0 h-dvh max-h-none w-[290px] max-w-[85vw] bg-rail'
        : `m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-line bg-raised shadow-dialog ${className}`}`}
    >
      {!drawer && (
        <div className="flex shrink-0 items-start justify-between gap-3 px-5 pb-3 pt-4">
          <div className="min-w-0 pt-1">
            <h2 className="text-lg font-bold leading-snug">{title}</h2>
            {description && <p className="mt-1 text-sm text-muted">{description}</p>}
          </div>
          <IconButton icon="close" label="닫기" onClick={onClose} className="-mr-2" />
        </div>
      )}
      {children}
    </dialog>
  )
}

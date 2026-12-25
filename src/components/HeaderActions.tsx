/**
 * 顶栏右侧的操作簇：语言、外观、后台入口。
 *
 * 校验锚点：外观按钮带 `title="外观"`，后台 / 登录链接带 `km-auth-entry`，
 * 检查脚本靠这些定位。
 */

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ReactNode } from 'react'

import { useAppearance } from '../hooks/useAppearance'
import { useLanguage } from '../hooks/useLanguage'
import { useThemeSettings } from '../hooks/useThemeSettings'
import { LANGUAGE_LABELS } from '../i18n'
import type { Appearance } from '../hooks/useAppearance'
import type { AuthEntry } from '../lib/auth'

const ICON = {
  globe: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="size-[18px]" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18" />
    </svg>
  ),
  system: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" className="size-[18px]" aria-hidden="true">
      <rect x="3" y="4" width="18" height="12.5" rx="2" />
      <path d="M8.5 20.5h7M12 16.5v4" />
    </svg>
  ),
  light: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="size-[18px]" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19" />
    </svg>
  ),
  dark: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="size-[18px]" aria-hidden="true">
      <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z" />
    </svg>
  ),
  gear: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="size-[18px]" aria-hidden="true">
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),
  user: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-[18px]" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="10" r="3" />
      <path d="M7 20.662V19a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1.662" />
    </svg>
  ),
}

interface HeaderMenuProps<T extends string> {
  title: string
  icon: ReactNode
  options: readonly { value: T; label: string }[]
  current: T
  onSelect: (value: T) => void
}

/** 图标按钮 + 下拉单选。点菜单外面关闭。 */
function HeaderMenu<T extends string>({
  title,
  icon,
  options,
  current,
  onSelect,
}: HeaderMenuProps<T>) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const onClick = (event: MouseEvent) => {
      if (ref.current?.contains(event.target as Node)) return
      setOpen(false)
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        className="km-iconbtn km-glass"
        title={title}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {icon}
      </button>
      {open && (
        <div className="km-menu">
          {options.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-current={value === current}
              onClick={() => {
                onSelect(value)
                setOpen(false)
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function LanguageMenu() {
  const { t } = useTranslation()
  const { language, setLanguage, available } = useLanguage()
  return (
    <HeaderMenu
      title={t('nav.language')}
      icon={ICON.globe}
      options={available.map((code) => ({ value: code, label: LANGUAGE_LABELS[code] }))}
      current={language}
      onSelect={setLanguage}
    />
  )
}

const APPEARANCES: readonly Appearance[] = ['system', 'light', 'dark']

export function AppearanceMenu() {
  const { t } = useTranslation()
  const { defaultAppearance } = useThemeSettings()
  const { appearance, setAppearance } = useAppearance(defaultAppearance)
  return (
    <HeaderMenu
      title={t('nav.appearance')}
      icon={ICON[appearance]}
      options={APPEARANCES.map((value) => ({ value, label: t(`appearance.${value}`) }))}
      current={appearance}
      onSelect={setAppearance}
    />
  )
}

/**
 * 后台 / 登录入口。两者都指向 /admin —— 内置 UI 自己处理认证，主题不实现登录
 * 表单。用 `<a>` 而不是路由 Link：/admin 是 Komari 内置 UI，走客户端路由会被
 * 主题的兜底路由拦回首页。`none` 表示访客身份还没问到，先不显示免得闪。
 */
export function AuthEntry({ entry }: { entry: AuthEntry }) {
  const { t } = useTranslation()
  if (entry === 'admin') {
    return (
      <a href="/admin" className="km-iconbtn km-glass km-auth-entry" title={t('nav.admin')}>
        {ICON.gear}
      </a>
    )
  }
  if (entry === 'login') {
    return (
      <a href="/admin" className="km-iconbtn km-glass km-auth-entry" title={t('nav.login')}>
        {ICON.user}
      </a>
    )
  }
  return null
}

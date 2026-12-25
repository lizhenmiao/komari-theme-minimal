/**
 * 顶栏：站点标识在左，操作在右。首页和详情页共用，详情页不传视图切换。
 *
 * 小屏上视图切换单独占第二行 —— 和标识、三个图标按钮挤在一行的话，站点名
 * 只剩十几像素。
 */

import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { AppearanceMenu, AuthEntry, LanguageMenu } from './HeaderActions'
import ViewToggle from './ViewToggle'
import type { View } from './ViewToggle'
import type { AuthEntry as AuthEntryKind } from '../lib/auth'

/** 服务端给没改过站点描述的实例填的默认值，见 index.html 的哨兵。 */
const SERVER_DEFAULT_DESCRIPTION = 'A simple server monitor tool.'

interface HeaderProps {
  sitename: string
  description: string
  authEntry: AuthEntryKind
  view?: View
  onViewChange?: (next: View) => void
}

export default function Header({
  sitename,
  description,
  authEntry,
  view,
  onViewChange,
}: HeaderProps) {
  const { t } = useTranslation()
  const own = description.trim()
  const tagline = own && own !== SERVER_DEFAULT_DESCRIPTION ? own : t('nav.tagline')

  return (
    // 语言菜单要压在卡片之上，而每块毛玻璃都会自成层叠上下文，所以顶栏得抬高。
    <header className="km-navbar km-wrap relative z-20 flex flex-wrap items-center gap-3 py-5 sm:py-6.5">
      <Link to="/" className="flex min-w-0 flex-1 items-center gap-3 md:flex-none">
        <span className="km-glass grid size-10 shrink-0 place-items-center rounded-xl">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-[22px]"
            aria-hidden="true"
          >
            <path d="M2 12h4l3-7 5 14 3-7h5" />
          </svg>
        </span>
        <span className="truncate text-[18px] font-[650] tracking-[-0.01em]">{sitename}</span>
      </Link>
      <span className="hidden min-w-0 flex-1 truncate border-l border-km-border pl-3 text-km-dim md:block">
        {tagline}
      </span>

      {view && onViewChange && (
        <div className="order-last w-full sm:order-none sm:w-auto">
          <ViewToggle view={view} onChange={onViewChange} />
        </div>
      )}
      <div className="flex items-center gap-2">
        <LanguageMenu />
        <AppearanceMenu />
        <AuthEntry entry={authEntry} />
      </div>
    </header>
  )
}

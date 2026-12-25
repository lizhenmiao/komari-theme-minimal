/**
 * 卡片 / 表格视图切换。
 *
 * 检查脚本靠按钮文字「卡片」「表格」定位并点击它们。
 */

import { useTranslation } from 'react-i18next'

export type View = 'grid' | 'table'

interface ViewToggleProps {
  view: View
  onChange: (next: View) => void
}

export default function ViewToggle({ view, onChange }: ViewToggleProps) {
  const { t } = useTranslation()
  return (
    <div
      className="km-seg km-glass"
      role="group"
      aria-label={`${t('nav.grid')} / ${t('nav.table')}`}
    >
      <button type="button" aria-pressed={view === 'grid'} onClick={() => onChange('grid')}>
        {t('nav.grid')}
      </button>
      <button type="button" aria-pressed={view === 'table'} onClick={() => onChange('table')}>
        {t('nav.table')}
      </button>
    </div>
  )
}

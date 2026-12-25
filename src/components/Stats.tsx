/** 首页顶部四格统计：服务器、在线、离线、网络。 */

import { useTranslation } from 'react-i18next'

import { formatBytes, formatSpeed } from '../lib/format'
import type { NodeTotals } from '../hooks/useNodes'
import type { Tone } from '../lib/tone'

interface StatsProps {
  totals: NodeTotals
  /** 还没拿到节点：数值位置画骨架，不显示一排 0。 */
  loading: boolean
}

export default function Stats({ totals, loading }: StatsProps) {
  const { t } = useTranslation()

  const count = (label: string, value: number, tone?: Tone) => (
    <div className="km-glass rounded-[18px] px-4 py-3.5 sm:px-[22px] sm:py-[18px]">
      <p className="text-km-dim">{label}</p>
      {loading ? (
        <span className="km-skeleton mt-2 h-6 w-16" />
      ) : (
        <b className="mt-1.5 flex items-center gap-2.5 text-[22px] leading-[1.3] font-semibold">
          <i className={`km-dot ${tone ? '' : 'bg-km-info-fill'}`} data-tone={tone} />
          {value}
        </b>
      )}
    </div>
  )

  return (
    <section className="km-index-summary grid grid-cols-3 gap-2.5 sm:gap-4 lg:grid-cols-4">
      {count(t('summary.servers'), totals.total)}
      {count(t('nav.online'), totals.online, 'ok')}
      {count(t('nav.offline'), totals.total - totals.online, 'bad')}
      {/* 网速加累计的字数多，窄屏上独占一行。 */}
      <div className="km-glass col-span-3 rounded-[18px] px-4 py-3.5 sm:px-[22px] sm:py-[18px] lg:col-span-1">
        <p className="text-km-dim">{t('summary.network')}</p>
        {loading ? (
          <span className="km-skeleton mt-2 h-6 w-28" />
        ) : (
          <>
            <b className="mt-1.5 flex flex-wrap gap-x-3.5 text-[16px] leading-[1.3] font-semibold whitespace-nowrap">
              <span>&uarr; {formatSpeed(totals.netOut)}</span>
              <span>&darr; {formatSpeed(totals.netIn)}</span>
            </b>
            <p className="flex flex-wrap gap-x-2.5 text-[13px] whitespace-nowrap text-km-dim">
              <span>
                {t('summary.total')} &uarr; {formatBytes(totals.trafficUp, true)}
              </span>
              <span>&darr; {formatBytes(totals.trafficDown, true)}</span>
            </p>
          </>
        )}
      </div>
    </section>
  )
}

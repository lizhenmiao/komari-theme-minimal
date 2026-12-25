/**
 * 一格指标：图标、名称、数值、细条、小字。
 *
 * 卡片用默认尺寸，详情页的当前值用 `large`。两处是同一个组件，同一台机器的
 * 占用条长相与档位才不会各说各话。
 */

import { usageTone } from '../lib/tone'
import type { ReactNode } from 'react'

export type MetricIcon = 'cpu' | 'mem' | 'swap' | 'disk' | 'quota' | 'net' | 'load' | 'link'

const ICONS: Record<MetricIcon, ReactNode> = {
  cpu: (
    <>
      <rect x="4" y="4" width="8" height="8" rx="1.5" />
      <path d="M6 1.5V4M10 1.5V4M6 12v2.5M10 12v2.5M1.5 6H4M1.5 10H4M12 6h2.5M12 10h2.5" />
    </>
  ),
  mem: (
    <>
      <rect x="1.5" y="4.5" width="13" height="7" rx="1.5" />
      <path d="M5 7v2M8 7v2M11 7v2" />
    </>
  ),
  swap: <path d="M2.5 5.5h10M10 3l2.5 2.5L10 8M13.5 10.5h-10M6 8l-2.5 2.5L6 13" />,
  disk: (
    <>
      <rect x="2" y="2.5" width="12" height="11" rx="2" />
      <path d="M2 9.5h12M11 11.5h.5" />
    </>
  ),
  quota: <path d="M5 13V3M2.5 5.5 5 3l2.5 2.5M11 3v10M8.5 10.5 11 13l2.5-2.5" />,
  net: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M2 8h12M8 2a10 10 0 0 1 0 12M8 2a10 10 0 0 0 0 12" />
    </>
  ),
  load: <path d="M2 13V9.5M6 13V6M10 13V8M14 13V3" />,
  link: (
    <>
      <circle cx="4" cy="8" r="2" />
      <circle cx="12" cy="3.5" r="2" />
      <circle cx="12" cy="12.5" r="2" />
      <path d="m5.8 7 4.4-2.5M5.8 9l4.4 2.5" />
    </>
  ),
}

interface MetricProps {
  icon: MetricIcon
  label: string
  /** 占用百分比，决定档位与条长。null 表示没有数据，只画空槽。 */
  percent: number | null
  /** 百分比以外的数值写法，例如「不限量」。不给就显示百分比。 */
  value?: ReactNode
  sub: ReactNode
  /** 悬停整格时的说明，格式见 TipLayer。 */
  hint?: string | undefined
  /** 主条下面的第二条细条，卡片的内存格用它画 Swap。不给就不画。 */
  thinPercent?: number | null
  /** 名称与数值之间的内容，卡片的 CPU 格在这里放折线。 */
  children?: ReactNode
  /** 不是占用类的指标没有条可画。 */
  bar?: boolean
  large?: boolean
}

export default function Metric({
  icon,
  label,
  percent,
  value,
  sub,
  hint,
  thinPercent = null,
  children,
  bar = true,
  large = false,
}: MetricProps) {
  const tone = usageTone(percent)
  const shown = value ?? (percent === null ? '—' : `${percent.toFixed(1)}%`)

  return (
    <div className="min-w-0" data-tip={hint}>
      <div className="flex h-[22px] items-center gap-[7px]">
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-3.5 shrink-0 text-km-faint"
          aria-hidden="true"
        >
          {ICONS[icon]}
        </svg>
        <span className="shrink-0 text-km-dim">{label}</span>
        {children}
        {!large && (
          <b className="km-value ml-auto shrink-0 text-[15px] font-semibold" data-tone={tone}>
            {shown}
          </b>
        )}
      </div>
      {large && (
        <b
          className="km-value mt-1.5 block truncate text-[24px] leading-[1.3] font-semibold tracking-[-0.01em]"
          data-tone={tone}
        >
          {shown}
        </b>
      )}
      {bar && (
        <span className={`km-track mt-1.5 ${thinPercent === null ? 'mb-1.5' : ''}`}>
          {percent !== null && (
            <span
              className="km-fill"
              data-tone={tone}
              // 条最多画到满格，超额多少由数值文字表达。
              style={{ width: `${Math.min(percent, 100).toFixed(1)}%` }}
            />
          )}
        </span>
      )}
      {thinPercent !== null && (
        <span className="km-track-thin">
          <span
            className="km-fill"
            data-tone={usageTone(thinPercent)}
            style={{ width: `${Math.min(thinPercent, 100).toFixed(1)}%` }}
          />
        </span>
      )}
      {/* 小屏一格只有一百四十多像素，放不下就换行，不截掉末尾的 Swap。 */}
      <p className="text-[11px] text-km-faint sm:truncate sm:text-[12px]">{sub}</p>
    </div>
  )
}

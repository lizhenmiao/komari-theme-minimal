/**
 * 历史图网格。图画什么由 `ChartSpec` 决定，这里只管容器。
 *
 * `km-instance-charts` 与 `km-load-chart` 是校验脚本的锚点，必须保留。
 */

import { useTranslation } from 'react-i18next'

import Chart from './Chart'
import { thresholdNote } from '../lib/nodeText'
import type { ChartSeries, ChartThresholds } from './Chart'

/** 一张历史图的声明。由详情页按当前区间与设置装配。 */
export interface ChartSpec {
  key: string
  title: string
  /** 标题后的补充说明，例如延迟图的「断口 = 丢包」。 */
  note?: string
  series: ChartSeries[]
  timestamps: number[]
  /** 十字准线读数的格式化。 */
  format: (value: number) => string
  /** y 轴刻度的格式化，缺省与 `format` 相同。 */
  axisFormat?: ((value: number) => string) | undefined
  /** 固定 y 轴范围，占用类图表传 [0, 100]。 */
  range?: [number, number] | undefined
  /** 占用类图表：越过告警阈值的线段换色。 */
  threshold?: boolean
}

/** 所有图表共用的颜色与格式化参数。 */
export interface ChartChrome {
  axisColor: string
  gridColor: string
  cursorColor: string
  formatTime: (unixSeconds: number) => string
  /** 这个值一变就重建图表：深浅切换后，同名令牌解析出的颜色也换了。 */
  rebuildKey: string
  lossLabel: string
}

interface ChartGridProps {
  charts: ChartSpec[]
  chrome: ChartChrome
  thresholds: ChartThresholds
  /** 还在加载且一个点都没有。 */
  loading: boolean
  /** 有过响应但该区间确实没有数据。 */
  noData: boolean
}

export default function ChartGrid({ charts, chrome, thresholds, loading, noData }: ChartGridProps) {
  const { t } = useTranslation()
  const note = thresholdNote(t)

  if (loading || noData) {
    return (
      <p className="km-glass rounded-[20px] py-16 text-center text-km-dim">
        {t(loading ? 'state.loading' : 'detail.noData')}
      </p>
    )
  }

  return (
    <section className="km-instance-charts grid gap-5 lg:grid-cols-2">
      {charts.map((spec) => (
        /*
         * min-w-0 是必需的：网格项默认 min-width:auto，uPlot 生成的固定宽度
         * canvas 会把列宽顶起来，窗口缩小时容器再也缩不回去。
         */
        <div key={spec.key} className="km-glass min-w-0 rounded-[20px] px-5 pt-4 pb-3">
          <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
            <h3 className="font-semibold">{spec.title}</h3>
            {spec.note && <span className="text-[12px] text-km-faint">{spec.note}</span>}
          </div>
          <Chart
            timestamps={spec.timestamps}
            series={spec.series}
            format={spec.format}
            axisFormat={spec.axisFormat}
            range={spec.range}
            {...(spec.threshold ? { thresholds } : {})}
            {...chrome}
          />
          {spec.threshold && <p className="mt-1 text-[12px] text-km-faint">{note}</p>}
        </div>
      ))}
    </section>
  )
}

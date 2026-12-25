/**
 * 详情页：取数据、解析曲线颜色、装配图表声明，交给 components/DetailView 排版。
 *
 * 曲线颜色在这里解析而不是在图表组件里，因为 uPlot 在构造时就需要具体的 CSS
 * 颜色值，而这些值要跟随深浅色变化。
 */

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router-dom'

import DetailView from '../components/DetailView'
import Header from '../components/Header'
import { useAppearance } from '../hooks/useAppearance'
import { useNode } from '../hooks/useNodes'
import { useNodeHistory } from '../hooks/useNodeHistory'
import { usePingStats } from '../hooks/usePingStats'
import { useThemeSettings } from '../hooks/useThemeSettings'
import { formatBytes, formatSpeed } from '../lib/format'
import { authEntryOf } from '../lib/auth'
import { tasksFor } from '../lib/ping'
import { getState, subscribe } from '../lib/store'
import { clearTokenCache, metricColor } from '../lib/tokens'
import { BAD_AT, WARN_AT } from '../lib/tone'
import type { ChartSeries } from '../components/Chart'
import type { ChartChrome, ChartSpec } from '../components/ChartGrid'
import type { RangeKey } from '../hooks/useNodeHistory'

const RANGES: readonly RangeKey[] = ['1h', '4h', '24h', '7d', '30d']

export default function NodeDetail() {
  const { t } = useTranslation()
  const { uuid = '' } = useParams<{ uuid: string }>()
  const settings = useThemeSettings()
  const node = useNode(uuid)
  const { resolved } = useAppearance(settings.defaultAppearance)

  const [range, setRange] = useState<RangeKey>(() => {
    // 用运营者配置的时间窗口作初值，就近吸附到某个选项。
    const hours = settings.historyHours
    if (hours <= 1) return '1h'
    if (hours <= 4) return '4h'
    if (hours <= 24) return '24h'
    if (hours <= 168) return '7d'
    return '30d'
  })

  const { history, loading } = useNodeHistory(uuid, range, settings.maxPoints)

  // 两个快照参数用同一个读取函数，原因见 hooks/useNodes.ts 的说明。
  const readPublicInfo = () => getState().publicInfo
  const readPingTasks = () => getState().pingTasks
  const readPingLatest = () => getState().pingLatest
  const readViewer = () => getState().viewer

  const publicInfo = useSyncExternalStore(subscribe, readPublicInfo, readPublicInfo)
  const allPingTasks = useSyncExternalStore(subscribe, readPingTasks, readPingTasks)
  const pingLatest = useSyncExternalStore(subscribe, readPingLatest, readPingLatest)
  const viewer = useSyncExternalStore(subscribe, readViewer, readViewer)

  const tasks = useMemo(() => tasksFor(allPingTasks, uuid), [allPingTasks, uuid])
  const pingTaskIds = useMemo(() => tasks.map((task) => task.id), [tasks])
  const { series: ping } = usePingStats(
    uuid,
    pingTaskIds,
    range,
    settings.maxPoints,
    settings.showPing,
  )

  useEffect(() => {
    document.documentElement.classList.add('km-page-instance')
    return () => document.documentElement.classList.remove('km-page-instance')
  }, [])

  /*
   * 曲线颜色从 CSS 令牌读计算值：uPlot 只认具体颜色字符串，`var()` 传给
   * canvas 会被当成非法值忽略。深浅切换时同一个令牌解析出不同的值，所以缓存
   * 要先清掉。
   */
  const colors = useMemo(() => {
    clearTokenCache()
    return {
      main: metricColor('ok-fill'),
      plain: metricColor('dim'),
      series: ['series1', 'series2', 'series3', 'series4'].map(metricColor),
      axis: metricColor('faint'),
      grid: metricColor('track'),
      thresholds: {
        warn: WARN_AT,
        bad: BAD_AT,
        warnColor: metricColor('warn-fill'),
        badColor: metricColor('bad-fill'),
      },
    }
  }, [resolved])

  /** 任务 → 曲线颜色。图表与信息栏的色点共用这一份，才对得上号。 */
  const pingColors = useMemo<Record<number, string>>(
    () =>
      Object.fromEntries(
        tasks.map((task, index) => [task.id, colors.series[index % colors.series.length] ?? '']),
      ),
    [tasks, colors],
  )

  const percentFormat = useMemo(() => (value: number) => `${value.toFixed(0)}%`, [])
  const loadFormat = useMemo(() => (value: number) => value.toFixed(2), [])
  const speedFormat = useMemo(() => (value: number) => formatSpeed(value), [])
  const msFormat = useMemo(() => (value: number) => `${value.toFixed(0)}ms`, [])
  /** y 轴用短单位：轴外只有 46px，`400.0 MB/s` 会被截断。 */
  const speedAxisFormat = useMemo(() => (value: number) => formatBytes(value, true), [])

  /**
   * 十字准线的时间标签。跨度大于一天时补上日期，否则 24h 与 30d 两档的读数
   * 完全无法区分是哪一天。
   */
  const timeFormat = useMemo(() => {
    const longSpan = range === '7d' || range === '30d'
    return (unixSeconds: number) => {
      const date = new Date(unixSeconds * 1000)
      const pad = (n: number) => String(n).padStart(2, '0')
      const clock = `${pad(date.getHours())}:${pad(date.getMinutes())}`
      return longSpan ? `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${clock}` : clock
    }
  }, [range])

  const pingSeries = useMemo<ChartSeries[]>(
    () =>
      tasks.flatMap((task) => {
        const data = ping.byTask[task.id]
        return data ? [{ label: task.name, data, stroke: pingColors[task.id] ?? '' }] : []
      }),
    [tasks, ping.byTask, pingColors],
  )

  const charts = useMemo<ChartSpec[]>(() => {
    const specs: ChartSpec[] = [
      {
        key: 'cpu',
        title: t('metric.cpu'),
        timestamps: history.timestamps,
        series: [
          { label: t('metric.cpu'), data: history.values.cpu, stroke: colors.main, fill: colors.main },
        ],
        format: percentFormat,
        range: [0, 100],
        threshold: true,
      },
      {
        key: 'mem',
        title: t('detail.memorySwap'),
        timestamps: history.timestamps,
        series: [
          {
            label: t('metric.memory'),
            data: history.values.ram,
            stroke: colors.main,
            fill: colors.main,
          },
          { label: t('metric.swap'), data: history.values.swap, stroke: colors.plain },
        ],
        format: percentFormat,
        range: [0, 100],
        threshold: true,
      },
      {
        key: 'disk',
        title: t('metric.disk'),
        timestamps: history.timestamps,
        series: [
          {
            label: t('metric.disk'),
            data: history.values.disk,
            stroke: colors.main,
            fill: colors.main,
          },
        ],
        format: percentFormat,
        range: [0, 100],
        threshold: true,
      },
      {
        key: 'net',
        title: t('detail.network'),
        timestamps: history.timestamps,
        series: [
          {
            label: t('metric.download'),
            data: history.values.net_in,
            stroke: colors.plain,
            fill: colors.plain,
          },
          // 上行用绿色，和卡片上的箭头一致。
          { label: t('metric.upload'), data: history.values.net_out, stroke: colors.main },
        ],
        format: speedFormat,
        axisFormat: speedAxisFormat,
      },
      {
        key: 'load',
        title: t('metric.load'),
        timestamps: history.timestamps,
        series: [
          {
            label: t('metric.load'),
            data: history.values.load,
            stroke: colors.plain,
            fill: colors.plain,
          },
        ],
        format: loadFormat,
      },
    ]

    if (settings.showPing && pingSeries.length > 0) {
      specs.push({
        key: 'ping',
        title: t('metric.latency'),
        note: t('detail.lossGap'),
        timestamps: ping.timestamps,
        series: pingSeries,
        format: msFormat,
      })
    }

    return specs
  }, [
    history,
    colors,
    pingSeries,
    ping.timestamps,
    settings.showPing,
    percentFormat,
    speedFormat,
    speedAxisFormat,
    loadFormat,
    msFormat,
    t,
  ])

  const chrome: ChartChrome = {
    axisColor: colors.axis,
    gridColor: colors.grid,
    cursorColor: colors.grid,
    formatTime: timeFormat,
    rebuildKey: resolved,
    lossLabel: t('metric.loss'),
  }

  return (
    <>
      <Header
        sitename={publicInfo?.sitename || 'Komari'}
        description={publicInfo?.description ?? ''}
        authEntry={authEntryOf(viewer)}
      />
      <main className="km-main km-page-instance km-wrap">
        {node ? (
          <DetailView
            node={node}
            settings={settings}
            pingTasks={tasks}
            pingValues={Object.fromEntries(
              tasks.map((task) => [task.id, pingLatest[`${uuid}:${task.id}`]]),
            )}
            pingColors={pingColors}
            range={range}
            ranges={RANGES}
            onRangeChange={setRange}
            charts={charts}
            chrome={chrome}
            thresholds={colors.thresholds}
            chartsLoading={loading && history.timestamps.length === 0}
            chartsEmpty={!loading && history.timestamps.length === 0}
          />
        ) : (
          <p className="km-glass rounded-[20px] py-16 text-center text-km-dim">
            {t('state.loading')}
          </p>
        )}
      </main>
    </>
  )
}

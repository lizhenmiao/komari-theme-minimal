/**
 * 详情页的排版：抬头 → 一句话状态 → 当前值 → 历史图 → 信息分组。
 *
 * 数据由 pages/NodeDetail.tsx 装配好传进来，这里不发请求。
 */

import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import ChartGrid from './ChartGrid'
import Metric from './Metric'
import OsIcon from './OsIcon'
import RegionFlag from './RegionFlag'
import { formatBytes, formatSpeed } from '../lib/format'
import { buildInfoGroups } from '../lib/infoRows'
import { nodeFacts } from '../lib/nodeFacts'
import { lastSeenText, uptimeText, uptimeUnits, verdict } from '../lib/nodeText'
import type { ChartChrome, ChartSpec } from './ChartGrid'
import type { ChartThresholds } from './Chart'
import type { RangeKey } from '../hooks/useNodeHistory'
import type { NodeView, PingTask, ThemeSettings } from '../lib/types'

interface DetailViewProps {
  node: NodeView
  settings: ThemeSettings
  /** 适用于这个节点的探测任务。 */
  pingTasks: PingTask[]
  /** 最新延迟，键是任务 ID，负值表示丢包。 */
  pingValues: Record<number, number | undefined>
  /** 各条延迟曲线的颜色，键是任务 ID。 */
  pingColors: Record<number, string>
  range: RangeKey
  ranges: readonly RangeKey[]
  onRangeChange: (next: RangeKey) => void
  charts: ChartSpec[]
  chrome: ChartChrome
  thresholds: ChartThresholds
  chartsLoading: boolean
  chartsEmpty: boolean
}

export default function DetailView({
  node,
  settings,
  pingTasks,
  pingValues,
  pingColors,
  range,
  ranges,
  onRangeChange,
  charts,
  chrome,
  thresholds,
  chartsLoading,
  chartsEmpty,
}: DetailViewProps) {
  const { t } = useTranslation()
  const { client } = node
  const facts = nodeFacts(node)
  const { online } = facts
  const units = uptimeUnits(t)
  const seen = lastSeenText(facts)
  const status = verdict(t, facts, units, seen)
  const tone = status.level === 'offline' ? 'bad' : status.level

  const size = (bytes: number) => formatBytes(bytes, true)
  const groups = buildInfoGroups({
    t,
    client,
    facts,
    settings,
    units,
    pingTasks,
    pingValues,
    pingColors,
    lastSeen: seen,
  })

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Link
          to="/"
          className="km-iconbtn km-glass shrink-0"
          title={t('nav.back')}
          aria-label={t('nav.back')}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-[18px]"
            aria-hidden="true"
          >
            <path d="m14.5 5-7 7 7 7" />
          </svg>
        </Link>
        <div className="min-w-0">
          <h1 className="flex items-center gap-3 text-[26px] leading-tight font-semibold tracking-[-0.015em]">
            <span className="truncate">{client.name}</span>
            <RegionFlag region={client.region} />
          </h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-km-dim">
            <OsIcon os={client.os} />
            {[
              client.os,
              client.arch,
              online ? `${t('node.uptime')} ${uptimeText(facts, units)}` : t('node.offline'),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 sm:ml-auto">
          {facts.tags.map((tag, index) => (
            <span key={`${index}-${tag}`} className="km-tag km-glass">
              {tag}
            </span>
          ))}
        </div>
      </div>

      <div
        className="km-instance-verdict km-glass mt-5 flex items-center gap-3.5 rounded-[18px] px-5 py-3.5"
        role="status"
      >
        <i className={`km-dot size-2.5 ${online ? 'km-dot-live' : ''}`} data-tone={tone} />
        <p className="min-w-0">
          <b className="mr-3 font-semibold">{status.title}</b>
          <span className="text-km-dim">{status.body}</span>
        </p>
      </div>

      <section className="km-instance-current mt-4 grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        <Tile>
          <Metric
            large
            icon="cpu"
            label={t('metric.cpu')}
            percent={online ? facts.cpu : null}
            sub={[t('metric.coreCount', { count: facts.cores }), client.cpu_name]
              .filter(Boolean)
              .join(' · ')}
          />
        </Tile>
        <Tile>
          <Metric
            large
            icon="mem"
            label={t('metric.memory')}
            percent={online ? facts.mem : null}
            sub={`${online ? size(facts.memUsed) : '—'} / ${size(facts.memTotal)}`}
          />
        </Tile>
        <Tile>
          <Metric
            large
            icon="swap"
            label={t('metric.swap')}
            percent={online ? facts.swap : null}
            value={facts.swapEnabled ? undefined : t('metric.swapOff')}
            sub={
              facts.swapEnabled
                ? `${online ? size(facts.swapUsed) : '—'} / ${size(facts.swapTotal)}`
                : t('detail.swapOffHint')
            }
          />
        </Tile>
        <Tile>
          <Metric
            large
            icon="disk"
            label={t('metric.disk')}
            percent={facts.disk}
            sub={`${size(facts.diskUsed)} / ${size(facts.diskTotal)}`}
          />
        </Tile>
        <Tile>
          <Metric
            large
            icon="quota"
            label={t('metric.traffic')}
            percent={facts.quota}
            value={facts.quota === null ? t('metric.unlimited') : undefined}
            sub={
              facts.quota === null
                ? `↑ ${size(facts.totalUp)} · ↓ ${size(facts.totalDown)}`
                : `${size(facts.quotaUsed)} / ${size(facts.quotaLimit)}`
            }
          />
        </Tile>
        <Tile>
          <Metric
            large
            bar={false}
            icon="net"
            label={t('detail.network')}
            percent={null}
            value={`↓ ${online ? formatSpeed(facts.netIn) : '—'}`}
            sub={`↑ ${online ? formatSpeed(facts.netOut) : '—'}`}
          />
        </Tile>
        <Tile>
          <Metric
            large
            bar={false}
            icon="load"
            label={t('metric.load')}
            percent={null}
            value={online && facts.load ? facts.load[0].toFixed(2) : '—'}
            sub={
              online && facts.load
                ? `5m ${facts.load[1].toFixed(2)} · 15m ${facts.load[2].toFixed(2)}`
                : '—'
            }
          />
        </Tile>
        <Tile>
          <Metric
            large
            bar={false}
            icon="link"
            label={t('node.connections')}
            percent={null}
            value={online ? facts.connections : '—'}
            sub={`${t('node.processes')} ${online ? facts.processes : '—'}`}
          />
        </Tile>
      </section>

      <div className="mt-9 mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[20px] font-semibold tracking-[-0.01em]">{t('detail.history')}</h2>
        <div className="km-instance-ranges flex flex-wrap gap-2" role="group">
          {ranges.map((key) => (
            <button
              key={key}
              type="button"
              className="km-pill km-glass"
              aria-pressed={range === key}
              onClick={() => onRangeChange(key)}
            >
              {t(`range.${key}`)}
            </button>
          ))}
        </div>
      </div>
      <ChartGrid
        charts={charts}
        chrome={chrome}
        thresholds={thresholds}
        loading={chartsLoading}
        noData={chartsEmpty}
      />

      <h2 className="mt-9 mb-4 text-[20px] font-semibold tracking-[-0.01em]">{t('detail.info')}</h2>
      <section className="km-instance-info grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {groups.map((group) => (
          <section key={group.key} className="km-glass rounded-[20px] px-5 pt-4 pb-2">
            <h3 className="pb-2 font-semibold">{group.title}</h3>
            {group.items.length === 0 && (
              <p className="border-t border-km-hair py-3 text-[13px] text-km-dim">
                {group.emptyHint}
              </p>
            )}
            <dl>
              {group.items.map((item) => (
                <div
                  key={item.label}
                  className="flex items-baseline gap-4 border-t border-km-hair py-2.5 text-[13px]"
                >
                  <dt className="flex shrink-0 items-center gap-2 text-km-dim">
                    {item.dot && (
                      <i
                        className="size-2 rounded-full"
                        style={{ background: item.dot }}
                        aria-hidden="true"
                      />
                    )}
                    {item.label}
                  </dt>
                  <dd className="ml-auto min-w-0 text-right break-words">
                    <span className="km-value font-medium" data-tone={item.tone}>
                      {item.value}
                    </span>
                    {item.sub && (
                      <span className="block text-[12px] text-km-faint">{item.sub}</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </section>
    </>
  )
}

function Tile({ children }: { children: React.ReactNode }) {
  return <div className="km-glass min-w-0 rounded-[18px] px-4 py-3.5 sm:px-5 sm:py-4">{children}</div>
}

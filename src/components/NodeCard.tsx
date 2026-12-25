/**
 * 节点卡片：名称、系统与标签 → 四格指标 → 网速与到期 → 延迟与丢包。
 *
 * `km-node-card` 是校验脚本数卡片数量的锚点，每张卡只能出现一次。
 */

import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import Metric from './Metric'
import OsIcon from './OsIcon'
import PingBlock from './PingBlock'
import RegionFlag from './RegionFlag'
import Sparkline from './Sparkline'
import { useCpuTrend } from '../hooks/useNodes'
import { formatBytes, formatDuration, formatSpeed, shortOs } from '../lib/format'
import { nodeFacts } from '../lib/nodeFacts'
import { expiryText, issueLabel, metricHints, priceText, uptimeUnits } from '../lib/nodeText'
import { tasksFor } from '../lib/ping'
import { usageTone } from '../lib/tone'
import type { PingTrack } from '../lib/pingHistory'
import type { NodeView, PingTask, ThemeSettings } from '../lib/types'

interface NodeCardProps {
  node: NodeView
  settings: ThemeSettings
  /** 运营者选来放在卡片上的探测任务。空数组表示整站没有，延迟区块不画。 */
  pingTasks: PingTask[]
  /** 键是 `${uuid}:${taskId}`，负值表示丢包。 */
  pingLatest: Record<string, number>
  pingTracks: Record<string, PingTrack> | null
}

function NodeCard({ node, settings, pingTasks, pingLatest, pingTracks }: NodeCardProps) {
  const { t } = useTranslation()
  const { client } = node
  const trend = useCpuTrend(client.uuid)
  const facts = nodeFacts(node)
  const units = uptimeUnits(t)
  const { online } = facts

  const size = (bytes: number) => formatBytes(bytes, true)
  const usage = (used: number, total: number) => `${online ? size(used) : '—'} / ${size(total)}`

  // 离线后 CPU 与内存停在最后一次采样，拿残值当现状会误导；硬盘和流量不会自己变，照常显示。
  const cpu = online ? facts.cpu : null
  const mem = online ? facts.mem : null
  const swap = online ? facts.swap : null
  const os = shortOs(client.os)
  const hints = metricHints(t, facts, settings.showLoad)

  const price = settings.showPrice ? priceText(t, client) : null

  return (
    <Link to={`/instance/${client.uuid}`} className="km-node-card km-glass">
      <div className="flex items-center gap-2.5">
        <i
          className={`km-dot km-ui-status-dot ${online ? 'km-dot-live' : ''}`}
          data-tone={facts.level === 'offline' ? 'bad' : facts.level}
        />
        <h3 className="truncate text-[17px] font-semibold tracking-[-0.01em]">{client.name}</h3>
        {/* 放不下时先压缩系统名，名称最后才截断。 */}
        <span
          className="ml-auto flex min-w-3 shrink-[99] items-center gap-1.5 overflow-hidden text-[12px]
            text-km-faint"
          data-tip={client.os === os ? undefined : client.os}
        >
          {os && (
            <>
              <OsIcon os={client.os} className="size-3 shrink-0" />
              <span className="truncate">{os}</span>
            </>
          )}
        </span>
        <RegionFlag region={client.region} />
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {online && (
          <span className="km-tag">
            {t('node.onlineFor', { duration: formatDuration(facts.uptime, units) })}
          </span>
        )}
        {facts.issues
          .filter((issue) => !issue.minor)
          .map((issue) => (
            <span key={issue.kind} className="km-tag" data-tone={issue.level}>
              {issueLabel(t, issue, facts, units)}
            </span>
          ))}
        {price && <span className="km-tag">{price}</span>}
        {facts.tags.map((tag, index) => (
          <span key={`${index}-${tag}`} className={`km-tag ${index === 0 ? 'ml-auto' : ''}`}>
            {tag}
          </span>
        ))}
      </div>

      {/* 离线时读数整块压暗，布局不动，网格不会重排。 */}
      <div className={`flex flex-1 flex-col ${online ? '' : 'opacity-45'}`}>
        <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3.5 sm:gap-x-[22px]">
          <Metric
            icon="cpu"
            label={t('metric.cpu')}
            percent={cpu}
            hint={hints.cpu}
            sub={
              online && facts.load && settings.showLoad ? (
                // 核数挨着负载：负载接近核数就是快跑满了，两个数要对着看。
                <span className="flex flex-wrap justify-between gap-x-1.5">
                  <span>
                    {`${t('metric.load')} ${facts.load.map((value) => value.toFixed(2)).join(' · ')}`}
                  </span>
                  {facts.cores > 0 && <span className="ml-auto">{`${facts.cores}C`}</span>}
                </span>
              ) : (
                t('metric.coreCount', { count: facts.cores })
              )
            }
          >
            {online && settings.showSparkline && (
              <span
                className="mx-1 h-[18px] min-w-0 flex-1 text-(--km-tone-fill)"
                data-tone={usageTone(cpu)}
              >
                <Sparkline data={trend} className="block size-full" />
              </span>
            )}
          </Metric>
          <Metric
            icon="mem"
            label={t('metric.memory')}
            percent={mem}
            hint={hints.mem}
            thinPercent={swap}
            sub={
              swap === null ? (
                usage(facts.memUsed, facts.memTotal)
              ) : (
                <>
                  {`${usage(facts.memUsed, facts.memTotal)} · ${t('metric.swap')} `}
                  <span className="km-value" data-tone={usageTone(swap)}>
                    {`${Math.round(swap)}%`}
                  </span>
                </>
              )
            }
          />
          {settings.showDisk && (
            <Metric
              icon="disk"
              label={t('metric.disk')}
              percent={facts.disk}
              hint={hints.disk}
              sub={`${size(facts.diskUsed)} / ${size(facts.diskTotal)}`}
            />
          )}
          {settings.showTraffic && (
            <Metric
              icon="quota"
              label={t('metric.traffic')}
              percent={facts.quota}
              hint={hints.quota}
              value={facts.quota === null ? t('metric.unlimited') : undefined}
              sub={
                facts.quota === null
                  ? `↑ ${size(facts.totalUp)} · ↓ ${size(facts.totalDown)}`
                  : `${size(facts.quotaUsed)} / ${size(facts.quotaLimit)}`
              }
            />
          )}
        </div>

        <div className="mt-3.5 flex flex-wrap items-baseline gap-x-4 gap-y-0.5 font-medium">
          <span className="km-toned" data-tone="ok">
            &uarr; {online ? formatSpeed(facts.netOut) : '—'}
          </span>
          <span>&darr; {online ? formatSpeed(facts.netIn) : '—'}</span>
          {settings.showExpiry && (
            <span className="ml-auto text-[12px] font-normal text-km-faint">
              {expiryText(t, facts)}
            </span>
          )}
        </div>

        {settings.showPing && pingTasks.length > 0 && (
          <PingBlock
            uuid={client.uuid}
            online={online}
            tasks={tasksFor(pingTasks, client.uuid)}
            latest={pingLatest}
            tracks={pingTracks}
          />
        )}
      </div>
    </Link>
  )
}

export default memo(NodeCard)

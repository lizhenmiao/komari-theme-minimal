/**
 * 表格视图。列受主题设置里的同一组开关控制。
 *
 * `km-index-table` 与 `km-ui-table-row` 是校验脚本的锚点，必须保留。
 */

import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'

import OsIcon from './OsIcon'
import RegionFlag from './RegionFlag'
import { EXPIRY_ATTENTION_DAYS } from '../lib/attention'
import { formatBytes, formatDuration, formatSpeed, shortOs } from '../lib/format'
import { nodeFacts } from '../lib/nodeFacts'
import { issueLabel, uptimeUnits } from '../lib/nodeText'
import { tasksFor } from '../lib/ping'
import { latencyTone, usageTone } from '../lib/tone'
import type { NodeView, PingTask, ThemeSettings } from '../lib/types'

interface NodeTableProps {
  nodes: NodeView[]
  settings: ThemeSettings
  pingTasks: PingTask[]
  /** 键是 `${uuid}:${taskId}`，负值表示丢包。 */
  pingLatest: Record<string, number>
}

/** 占用单元格：细条 + 百分比。 */
function Usage({ percent }: { percent: number | null }) {
  const tone = usageTone(percent)
  return (
    <span className="flex items-center gap-2.5" data-tone={tone}>
      <span className="km-track w-16">
        {percent !== null && (
          <span className="km-fill" style={{ width: `${Math.min(percent, 100).toFixed(1)}%` }} />
        )}
      </span>
      <b className="km-value w-10 font-semibold" data-tone={tone}>
        {percent === null ? '—' : `${Math.round(percent)}%`}
      </b>
    </span>
  )
}

/** 上下两行的一对读数，上行在上，和卡片的顺序一致。 */
function Pair({ up, down }: { up: string; down: string }) {
  return (
    <>
      <span className="block">&uarr; {up}</span>
      <span className="block text-km-dim">&darr; {down}</span>
    </>
  )
}

function NodeTable({ nodes, settings, pingTasks, pingLatest }: NodeTableProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const units = uptimeUnits(t)
  const showPing = settings.showPing && pingTasks.length > 0

  return (
    <div className="km-index-table km-glass overflow-x-auto rounded-[20px]">
      <table className="km-table">
        <thead>
          <tr>
            <th>{t('table.node')}</th>
            <th>{t('table.status')}</th>
            <th>{t('metric.cpu')}</th>
            <th>{t('metric.memory')}</th>
            {settings.showDisk && <th>{t('metric.disk')}</th>}
            <th>{t('table.speed')}</th>
            <th>{t('summary.total')}</th>
            {settings.showTraffic && <th>{t('metric.quota')}</th>}
            {showPing && <th>{t('metric.latency')}</th>}
            {settings.showExpiry && <th>{t('node.expires')}</th>}
          </tr>
        </thead>
        <tbody>
          {nodes.map((node) => {
            const { client } = node
            const facts = nodeFacts(node)
            const { online } = facts
            const os = shortOs(client.os)
            const issue = facts.issues.find((entry) => !entry.minor)
            const tasks = tasksFor(pingTasks, client.uuid)
            const href = `/instance/${client.uuid}`

            return (
              /*
               * 整行可点只是方便鼠标，真正的入口是名称上的链接：键盘和「在新标签页
               * 打开」都靠它。点在链接上时让链接自己处理，免得跳两次。
               */
              <tr
                key={client.uuid}
                className="km-ui-table-row"
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest('a')) return
                  navigate(href)
                }}
              >
                <td>
                  <span className="flex items-center gap-3">
                    <i
                      className={`km-dot ${online ? 'km-dot-live' : ''}`}
                      data-tone={facts.level === 'offline' ? 'bad' : facts.level}
                    />
                    <RegionFlag region={client.region} />
                    <span>
                      <Link to={href} className="block font-semibold">
                        {client.name}
                      </Link>
                      {/* 限宽：系统名可能很长，不能让这一列把表格撑出横向滚动。 */}
                      <span
                        className="flex max-w-[200px] items-center gap-1.5 text-[12px] text-km-faint"
                        data-tip={client.os === os ? undefined : client.os}
                      >
                        <OsIcon os={client.os} className="size-3 shrink-0" />
                        <span className="truncate">
                          {t('metric.coreCount', { count: facts.cores })} · {os}
                        </span>
                      </span>
                    </span>
                  </span>
                </td>
                <td>
                  {issue ? (
                    <span className="km-tag" data-tone={issue.level}>
                      {issueLabel(t, issue, facts, units)}
                    </span>
                  ) : (
                    <span className="km-tag">
                      {t('node.onlineFor', { duration: formatDuration(facts.uptime, units) })}
                    </span>
                  )}
                </td>
                <td>
                  <Usage percent={online ? facts.cpu : null} />
                </td>
                <td>
                  <Usage percent={online ? facts.mem : null} />
                </td>
                {settings.showDisk && (
                  <td>
                    <Usage percent={facts.disk} />
                  </td>
                )}
                <td>
                  {online ? (
                    <Pair up={formatSpeed(facts.netOut)} down={formatSpeed(facts.netIn)} />
                  ) : (
                    '—'
                  )}
                </td>
                <td>
                  <Pair
                    up={formatBytes(facts.totalUp, true)}
                    down={formatBytes(facts.totalDown, true)}
                  />
                </td>
                {settings.showTraffic && (
                  <td>
                    {facts.quota === null ? (
                      <span className="text-km-faint">{t('metric.unlimited')}</span>
                    ) : (
                      <b className="km-value font-semibold" data-tone={usageTone(facts.quota)}>
                        {Math.round(facts.quota)}%
                      </b>
                    )}
                  </td>
                )}
                {showPing && (
                  <td>
                    {tasks.length === 0 && <span className="text-km-faint">—</span>}
                    <span className="flex gap-3">
                      {tasks.map((task) => {
                        const value = online ? pingLatest[`${client.uuid}:${task.id}`] : undefined
                        // 负值是丢包的哨兵，不能当成毫秒显示出来。
                        const lost = value !== undefined && value < 0
                        return (
                          <span key={task.id}>
                            <span className="block text-[12px] text-km-faint">{task.name}</span>
                            <span
                              className="km-value"
                              data-tone={
                                value === undefined ? undefined : lost ? 'bad' : latencyTone(value)
                              }
                            >
                              {value === undefined
                                ? '—'
                                : lost
                                  ? t('metric.timeout')
                                  : `${Math.round(value)} ms`}
                            </span>
                          </span>
                        )
                      })}
                    </span>
                  </td>
                )}
                {settings.showExpiry && (
                  <td>
                    <span
                      className={facts.expiryDate ? 'km-value' : 'text-km-faint'}
                      data-tone={
                        facts.daysLeft === null || facts.daysLeft > EXPIRY_ATTENTION_DAYS
                          ? undefined
                          : facts.daysLeft < 0
                            ? 'bad'
                            : 'warn'
                      }
                    >
                      {facts.expiryDate ?? (facts.longTerm ? t('node.longTerm') : t('node.never'))}
                    </span>
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export default memo(NodeTable)

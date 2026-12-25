/**
 * 卡片底部的延迟与丢包：左列延迟、右列丢包，每条线路一行读数加一条分段条，
 * 一格 5 分钟，共两小时。
 *
 * 服务端没有指标接口时拿不到历史（`tracks` 为 null），此时只有当前延迟可说，
 * 丢包列与分段条都不画。
 */

import { memo } from 'react'
import { useTranslation } from 'react-i18next'

import { PING_SLOTS, PING_WINDOW_HOURS } from '../lib/pingHistory'
import { latencyTone, lossTone, slotLossTone } from '../lib/tone'
import type { PingSlot, PingTrack } from '../lib/pingHistory'
import type { Translate } from '../lib/nodeText'
import type { Tone } from '../lib/tone'
import type { PingTask } from '../lib/types'

type Kind = 'latency' | 'loss'

function clock(seconds: number): string {
  const date = new Date(seconds * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 一格的档位与悬停说明。没有采样的格子不给档位，显示成空槽。 */
function slotProps(
  t: Translate,
  slot: PingSlot,
  kind: Kind,
): { 'data-tone'?: Tone; 'data-tip': string } {
  const at = clock(slot.time)
  if (slot.loss === null) return { 'data-tip': `${at}\t${t('ping.noData')}` }
  if (kind === 'loss') {
    const percent = Math.round(slot.loss * 100)
    return {
      'data-tone': slotLossTone(slot.loss),
      'data-tip': `${at}\t${t('metric.loss')} ${percent}%`,
    }
  }
  if (slot.latency === null) {
    return { 'data-tone': 'bad', 'data-tip': `${at}\t${t('metric.timeout')}` }
  }
  return {
    'data-tone': latencyTone(slot.latency),
    'data-tip': `${at}\t${Math.round(slot.latency)} ms`,
  }
}

/** 数据 5 分钟才变一次，而卡片每 2 秒重渲染，所以单独记忆。 */
const Strip = memo(function Strip({ track, kind }: { track: PingTrack | undefined; kind: Kind }) {
  const { t } = useTranslation()
  return (
    <div className="km-strip" aria-hidden="true">
      {Array.from({ length: PING_SLOTS }, (_, index) => {
        const slot = track?.slots[index]
        return <i key={index} {...(slot ? slotProps(t, slot, kind) : {})} />
      })}
    </div>
  )
})

interface PingBlockProps {
  uuid: string
  online: boolean
  /** 只含适用于这个节点的任务。 */
  tasks: PingTask[]
  /** 键是 `${uuid}:${taskId}`，负值表示丢包。 */
  latest: Record<string, number>
  tracks: Record<string, PingTrack> | null
}

export default function PingBlock({ uuid, online, tasks, latest, tracks }: PingBlockProps) {
  const { t } = useTranslation()

  if (tasks.length === 0) {
    return (
      <p
        className="mt-3.5 grid min-h-[72px] flex-1 place-items-center border-t border-km-hair
          text-[13px] text-km-faint"
      >
        {t('ping.empty')}
      </p>
    )
  }

  const reading = (task: PingTask, kind: Kind): { tone?: Tone; text: string } => {
    if (kind === 'loss') {
      const percent = tracks?.[`${uuid}:${task.id}`]?.lossPercent ?? null
      return percent === null
        ? { text: '—' }
        : { tone: lossTone(percent), text: `${percent.toFixed(1)}%` }
    }
    const value = online ? latest[`${uuid}:${task.id}`] : undefined
    if (value === undefined) return { text: '—' }
    // 负值是丢包的哨兵，不能当成毫秒显示出来。
    if (value < 0) return { tone: 'bad', text: t('metric.timeout') }
    return { tone: latencyTone(value), text: `${Math.round(value)} ms` }
  }

  const column = (kind: Kind, className: string) => (
    <div className={`min-w-0 ${className}`} data-ping={kind}>
      <h4 className="flex justify-between text-[12px] text-km-faint">
        <span>{t(kind === 'latency' ? 'metric.latency' : 'metric.loss')}</span>
        {tracks && <span>{t('ping.window', { hours: PING_WINDOW_HOURS })}</span>}
      </h4>
      {tasks.map((task) => {
        const { tone, text } = reading(task, kind)
        return (
          <div key={task.id} className="mt-2" data-task={task.name}>
            <p className="flex items-center gap-[7px] text-[13px]" data-tone={tone}>
              <i className="km-dot size-[7px]" />
              <span className="truncate">{task.name}</span>
              <b className={`ml-auto shrink-0 font-semibold ${tone ? 'km-toned' : ''}`}>{text}</b>
            </p>
            {tracks && <Strip track={tracks[`${uuid}:${task.id}`]} kind={kind} />}
          </div>
        )
      })}
    </div>
  )

  return (
    <div className="km-ui-ping mt-3.5 flex border-t border-km-hair pt-3">
      {column('latency', tracks ? 'w-1/2 border-r border-km-hair pr-[11px]' : 'w-full')}
      {tracks && column('loss', 'w-1/2 pl-[11px]')}
    </div>
  )
}

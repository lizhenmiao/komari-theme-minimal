/**
 * 节点读数 → 文案。
 *
 * `lib/attention.ts`、`lib/format.ts` 只产出数据，不知道当前语言。取词集中在
 * 这一层，由调用方把 `t` 传进来 —— lib/ 不许 import React，拿不到
 * `useTranslation`。卡片、表格、详情页都从这里取，说法才一致。
 */

import { billingPeriod, formatBytes, formatDuration, formatMoney, formatUptime } from './format'
import { BAD_AT, WARN_AT } from './tone'
import type { Issue } from './attention'
import type { NodeFacts } from './nodeFacts'
import type { Client } from './types'

/**
 * 取词函数。
 *
 * 写成两条重载而不是 `(key, values?) => string`：项目开了
 * `exactOptionalPropertyTypes`，可选参数的类型会带上 `| undefined`，而
 * i18next 的 `TFunction` 不接受 `undefined` 作为 options，直接赋值通不过。
 */
export type Translate = {
  (key: string): string
  (key: string, values: Record<string, unknown>): string
}

/** 占用类问题的 i18n key，按档位分。 */
const KEYS: Record<'cpu' | 'mem' | 'disk', { bad: string; warn: string }> = {
  cpu: { bad: 'attention.cpuBad', warn: 'attention.cpuWarn' },
  mem: { bad: 'attention.memBad', warn: 'attention.memWarn' },
  disk: { bad: 'attention.diskBad', warn: 'attention.diskWarn' },
}

/** 短文案里的指标名。 */
const LABELS: Record<'cpu' | 'mem' | 'disk' | 'quota', string> = {
  cpu: 'metric.cpu',
  mem: 'metric.memory',
  disk: 'metric.disk',
  quota: 'metric.quota',
}

export interface UptimeUnitLabels {
  day: string
  hour: string
  minute: string
}

/** 从 i18n 取在线时长的单位词。三处都要用，别各写一遍。 */
export function uptimeUnits(t: Translate): UptimeUnitLabels {
  return { day: t('node.day'), hour: t('node.hour'), minute: t('node.minute') }
}

/**
 * 一条问题的文案。
 *
 * 离线要带上时长，而时长不在 Issue 里（lib 层不做本地化，也拿不到单位词），
 * 所以从 facts 取。算不出时长时只说「离线」，不编一个数字。
 */
export function issueText(
  t: Translate,
  issue: Issue,
  facts: NodeFacts,
  units: UptimeUnitLabels,
): string {
  if (issue.kind === 'offline') {
    if (facts.offlineFor === null) return t('node.offline')
    return t('attention.offline', { duration: formatUptime(facts.offlineFor, units) })
  }
  if (issue.kind === 'expired' || issue.kind === 'expiring') {
    return t(issue.kind === 'expired' ? 'attention.expired' : 'attention.expiring', issue.values)
  }
  if (issue.kind === 'quota') {
    // 配额到 90% 就算严重，但「已用完」要到 100% 才成立。
    const full = (issue.values['percent'] ?? 0) >= 100
    return t(full ? 'attention.quotaFull' : 'attention.quotaNear', issue.values)
  }
  return t(KEYS[issue.kind][issue.level], issue.values)
}

/** 卡片胶囊与表格单元格用的短文案：只说是哪一项、到了多少。 */
export function issueLabel(
  t: Translate,
  issue: Issue,
  facts: NodeFacts,
  units: UptimeUnitLabels,
): string {
  switch (issue.kind) {
    case 'offline':
      return facts.offlineFor === null
        ? t('node.offline')
        : t('attention.offline', { duration: formatDuration(facts.offlineFor, units) })
    case 'expired':
    case 'expiring':
      return issueText(t, issue, facts, units)
    default:
      return `${t(LABELS[issue.kind])} ${issue.values['percent']}%`
  }
}

/** 一行用量：名称、已用 / 总量、百分比。没有采样时返回 null。 */
function usageLine(
  name: string,
  percent: number | null,
  used: number,
  total: number,
): string | null {
  if (percent === null) return null
  return `${name}\t${formatBytes(used)} / ${formatBytes(total)} · ${percent.toFixed(1)}%`
}

/**
 * 卡片四格指标的悬停说明，解释那一格的条和小字各是什么。格式见 TipLayer。
 *
 * 离线时 CPU 与内存不显示读数，也就没有说明。
 */
export function metricHints(
  t: Translate,
  facts: NodeFacts,
  showLoad: boolean,
): Record<'cpu' | 'mem' | 'disk' | 'quota', string | undefined> {
  const { online, cores, cpu, load } = facts
  const lines = (...parts: (string | null | false)[]) => parts.filter(Boolean).join('\n') || undefined
  const withLoad = load !== null && showLoad && cores > 0
  const swap = usageLine(t('hint.swapBar'), facts.swap, facts.swapUsed, facts.swapTotal)
  const memName = t(swap ? 'hint.memoryBar' : 'metric.memory')

  return {
    cpu:
      online && cpu !== null
        ? lines(
            `${t('metric.cpu')}\t${cpu.toFixed(1)}%`,
            cores > 0 && `${t('metric.cores')}\t${cores}`,
            withLoad &&
              `${t('hint.loadAverage')}\t${load.map((value) => value.toFixed(2)).join(' · ')}`,
            withLoad && t('hint.loadNote', { cores }),
          )
        : undefined,
    mem: online
      ? lines(usageLine(memName, facts.mem, facts.memUsed, facts.memTotal), swap)
      : undefined,
    disk: lines(usageLine(t('metric.disk'), facts.disk, facts.diskUsed, facts.diskTotal)),
    quota:
      facts.quota === null
        ? lines(
            `${t('metric.trafficLimit')}\t${t('metric.unlimited')}`,
            `${t('metric.upload')}\t${formatBytes(facts.totalUp)}`,
            `${t('metric.download')}\t${formatBytes(facts.totalDown)}`,
          )
        : lines(
            usageLine(t('metric.trafficLimit'), facts.quota, facts.quotaUsed, facts.quotaLimit),
          ),
  }
}

/** 到期一栏的文案。过期的话题由问题徽章去说，这里照常给日期。 */
export function expiryText(t: Translate, facts: NodeFacts): string {
  if (facts.expiryDate === null) return facts.longTerm ? t('node.longTerm') : t('node.never')
  if (facts.daysLeft === null || facts.daysLeft < 0) return facts.expiryDate
  return `${t('node.remaining', { days: facts.daysLeft })} · ${facts.expiryDate}`
}

/** 计费周期的单位词：「月」「半年」「2 年」「45 天」。一次性付费返回 null。 */
function periodText(t: Translate, days: number): string | null {
  const period = billingPeriod(days)
  if (!period) return null
  if (period.unit === 'day') return t('billing.days', { n: period.count })
  if (period.unit === 'year' && period.count > 1) return t('billing.years', { n: period.count })
  return t(`billing.${period.unit}`)
}

/** 价格，例如「$5 / 月」。`-1` 是免费，`0` 是运营者没填过，后者返回 null。 */
export function priceText(t: Translate, client: Client): string | null {
  if (client.price === 0) return null
  if (client.price < 0) return t('billing.free')
  const money = formatMoney(client.price, client.currency)
  const period = periodText(t, client.billing_cycle)
  return period === null ? money : `${money} / ${period}`
}

/** 计费周期单独成行时的说法：「月付」。一次性付费返回 null。 */
export function billingCycleText(t: Translate, client: Client): string | null {
  const period = periodText(t, client.billing_cycle)
  return period === null ? null : t('billing.every', { period })
}

export interface Verdict {
  level: NodeFacts['level']
  title: string
  /** 可能是空串。 */
  body: string
}

/** 详情页顶部的一句话状态。 */
export function verdict(
  t: Translate,
  facts: NodeFacts,
  units: UptimeUnitLabels,
  lastSeenText: string | null,
): Verdict {
  if (!facts.online) {
    const title =
      facts.offlineFor === null
        ? t('node.offline')
        : t('attention.offlineLong', { duration: formatUptime(facts.offlineFor, units) })
    return {
      level: 'offline',
      title,
      body: [
        lastSeenText ? t('attention.lastSeen', { time: lastSeenText }) : '',
        t('attention.chartsBreak'),
      ]
        .filter(Boolean)
        .join(' · '),
    }
  }

  const major = facts.issues.filter((issue) => !issue.minor)
  if (major.length === 0) {
    return {
      level: 'ok',
      title: t('attention.healthy'),
      body: t('attention.healthyBody', { threshold: WARN_AT }),
    }
  }

  // bad 在前，同档位保持 lib/attention.ts 给的顺序（配额 → 占用 → 到期）。
  const sorted = [...major].sort((a, b) => {
    if (a.level === b.level) return 0
    return a.level === 'bad' ? -1 : 1
  })
  const [first, ...rest] = sorted
  return {
    level: first?.level === 'bad' ? 'bad' : 'warn',
    title: first ? issueText(t, first, facts, units) : '',
    body: rest.map((issue) => issueText(t, issue, facts, units)).join(' · '),
  }
}

/** 图表下方的阈值说明。 */
export function thresholdNote(t: Translate): string {
  return t('detail.thresholdNote', { warn: WARN_AT, bad: BAD_AT })
}

/** 在线时长；离线时给破折号。formatUptime 已经吸收了 undefined。 */
export function uptimeText(facts: NodeFacts, units: UptimeUnitLabels): string {
  if (!facts.online) return '—'
  return formatUptime(facts.uptime, units)
}

/** 最后上报时刻，`MM-DD HH:mm`。拿不到就是 null。 */
export function lastSeenText(facts: NodeFacts): string | null {
  if (facts.lastSeen === null) return null
  const date = new Date(facts.lastSeen * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

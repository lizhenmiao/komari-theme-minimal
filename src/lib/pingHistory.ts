/**
 * 卡片上「延迟 / 丢包」分段条的数据：把指标序列归进固定数量的时间槽。
 *
 * 槽宽取 5 分钟、共 24 槽（2 小时），正好对上服务端的取整规则：
 * `metricDownsampleInterval` 会把「窗口 ÷ 点数」向上取到标准档位，2 小时 ÷ 24
 * 恰好就是 5 分钟这一档，不会被抬到更粗的粒度
 * （.tmp/komari/pkg/metric/interval.go）。
 */

import { METRIC_KEYS, toUnixSeconds } from './metrics'
import type { MetricSeries } from './metrics'

export const PING_SLOTS = 24
export const PING_SLOT_SECONDS = 300
export const PING_WINDOW_HOURS = (PING_SLOTS * PING_SLOT_SECONDS) / 3600

export interface PingSlot {
  /** 槽起点，Unix 秒。 */
  time: number
  /** 该槽内成功探测的平均延迟。没有采样或全部丢失时为 null，靠 `loss` 区分。 */
  latency: number | null
  /** 丢失占比，0-1。null 表示这段时间没有采样。 */
  loss: number | null
}

export interface PingTrack {
  /** 恒为 PING_SLOTS 个，时间升序。 */
  slots: PingSlot[]
  /** 整个窗口的丢包率，0-100。没有任何采样时为 null。 */
  lossPercent: number | null
}

interface Accumulator {
  latencySum: number
  latencyCount: number
  lossSum: number
  lossCount: number
}

/**
 * 把一批序列归槽，键是 `${uuid}:${taskId}`。
 *
 * 服务端把丢失的探测记成 `ping.latency_ms = -1`，降采样取平均时这些 -1 会混进
 * 同一个桶：四次 100ms 加一次丢失，平均是 79.8 而不是 100。而 `ping.loss` 是
 * 同一批采样的 0/1，两者的桶一一对应，所以能精确还原：
 *
 *     桶平均 = 成功均值 × (1 − 丢失占比) − 丢失占比
 *
 * 不还原的话，一条开始丢包的线路看起来反而「延迟变低了」。
 */
export function buildPingTracks(
  series: MetricSeries[],
  nowSeconds: number,
): Record<string, PingTrack> {
  const lastSlot = Math.floor(nowSeconds / PING_SLOT_SECONDS)
  const firstSlot = lastSlot - PING_SLOTS + 1
  const grouped = new Map<string, Accumulator[]>()

  for (const entry of series) {
    const isLatency = entry.metric_key === METRIC_KEYS.pingLatency
    if (!isLatency && entry.metric_key !== METRIC_KEYS.pingLoss) continue

    for (const point of entry.points ?? []) {
      // 标签可能挂在点上，也可能挂在序列上。
      const taskId = point.tags?.['task_id'] ?? entry.tags?.['task_id']
      const seconds = toUnixSeconds(point.time)
      if (taskId === undefined || seconds === null || !Number.isFinite(point.value)) continue

      const index = Math.floor(seconds / PING_SLOT_SECONDS) - firstSlot
      if (index < 0 || index >= PING_SLOTS) continue

      const key = `${entry.entity_id}:${taskId}`
      let slots = grouped.get(key)
      if (!slots) {
        slots = Array.from({ length: PING_SLOTS }, () => ({
          latencySum: 0,
          latencyCount: 0,
          lossSum: 0,
          lossCount: 0,
        }))
        grouped.set(key, slots)
      }
      const slot = slots[index]
      if (!slot) continue

      // 桶里聚合了几条原始采样就按几条算权重。
      const weight = point.count && point.count > 0 ? point.count : 1
      if (isLatency) {
        slot.latencySum += point.value * weight
        slot.latencyCount += weight
      } else {
        slot.lossSum += Math.min(Math.max(point.value, 0), 1) * weight
        slot.lossCount += weight
      }
    }
  }

  const tracks: Record<string, PingTrack> = {}
  for (const [key, slots] of grouped) {
    let lost = 0
    let total = 0
    const built = slots.map((slot, index): PingSlot => {
      const time = (firstSlot + index) * PING_SLOT_SECONDS
      const average = slot.latencyCount > 0 ? slot.latencySum / slot.latencyCount : null
      if (average === null && slot.lossCount === 0) return { time, latency: null, loss: null }

      // 没有 ping.loss 时只能靠负值认丢失：整桶为负就是全丢。
      const loss =
        slot.lossCount > 0
          ? slot.lossSum / slot.lossCount
          : average !== null && average < 0
            ? 1
            : 0
      const weight = slot.lossCount || slot.latencyCount
      lost += loss * weight
      total += weight

      // 接近 1 时分母趋零，还原出来的数没有意义，按全丢处理。
      const latency =
        average === null || loss > 0.999 ? null : Math.max(0, (average + loss) / (1 - loss))
      return { time, latency, loss }
    })
    tracks[key] = { slots: built, lossPercent: total > 0 ? (lost / total) * 100 : null }
  }
  return tracks
}

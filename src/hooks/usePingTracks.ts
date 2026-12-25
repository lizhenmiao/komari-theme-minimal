/**
 * 首页卡片的延迟 / 丢包分段历史。
 *
 * 和状态轮询分开走：这份数据一格 5 分钟，跟着 2 秒一次的状态轮询拉只会反复取回
 * 同样的内容。节点多时单次返回能到几百 KB，所以只在当前界面真的要画它时才请求。
 */

import { useEffect, useSyncExternalStore } from 'react'

import { METHODS } from '../lib/capabilities'
import { METRIC_KEYS, extractSeries } from '../lib/metrics'
import {
  PING_SLOTS,
  PING_SLOT_SECONDS,
  PING_WINDOW_HOURS,
  buildPingTracks,
} from '../lib/pingHistory'
import { getState, setState, subscribe } from '../lib/store'
import { getCapabilities, getRpcClient } from '../lib/transport'
import type { PingTrack } from '../lib/pingHistory'

/** 每隔多久看一眼数据是否过期。失败后的重试也靠它，不另设重试定时器。 */
const CHECK_INTERVAL_MS = 60_000

let loadedKey = ''
let loadedAt = 0
let inFlightKey: string | null = null

/** 数据还新鲜、或同一批任务已经在请求，就什么都不做。 */
async function refresh(taskKey: string): Promise<void> {
  const fresh = loadedKey === taskKey && Date.now() - loadedAt < PING_SLOT_SECONDS * 1000
  if (fresh || inFlightKey === taskKey) return

  const rpc = getRpcClient()
  if (!getCapabilities().queryMetrics || !rpc) {
    setState({ pingTracks: null })
    return
  }

  inFlightKey = taskKey
  try {
    /*
     * 一个任务一次请求。`tags` 是等值过滤，不能一次给多个任务；而不过滤的话，
     * 配了十几个探测任务的实例会把卡片上用不到的线路也全拉回来。
     * 不传 entity_ids 等于全部可见节点。
     */
    const payloads = await Promise.all(
      taskKey.split(',').map((taskId) =>
        rpc.call<unknown>(METHODS.queryMetrics, {
          metric_keys: [METRIC_KEYS.pingLatency, METRIC_KEYS.pingLoss],
          tags: { task_id: taskId },
          hours: PING_WINDOW_HOURS,
          max_points: PING_SLOTS,
          aggregation: 'avg',
        }),
      ),
    )
    loadedKey = taskKey
    loadedAt = Date.now()
    setState({ pingTracks: buildPingTracks(payloads.flatMap(extractSeries), Date.now() / 1000) })
  } catch (cause) {
    // 延迟属于装饰信息，失败时保留上一份数据，等下一次检查再试。
    if (import.meta.env.DEV) console.warn('[ping] 分段历史获取失败', cause)
  } finally {
    if (inFlightKey === taskKey) inFlightKey = null
  }
}

/** 返回 null 表示服务端没有指标接口，界面不画分段条。 */
export function usePingTracks(
  taskIds: number[],
  enabled: boolean,
): Record<string, PingTrack> | null {
  // 用稳定的原始值，避免数组换了引用就重新触发 effect。
  const taskKey = taskIds.join(',')

  useEffect(() => {
    if (!enabled || taskKey === '') return
    const run = () => {
      if (!document.hidden) void refresh(taskKey)
    }
    run()
    const timer = setInterval(run, CHECK_INTERVAL_MS)
    document.addEventListener('visibilitychange', run)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', run)
    }
  }, [taskKey, enabled])

  // 两个快照参数用同一个读取函数，原因见 hooks/useNodes.ts 的说明。
  const read = () => getState().pingTracks
  return useSyncExternalStore(subscribe, read, read)
}

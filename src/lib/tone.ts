/**
 * 状态档位与阈值的单一来源。
 *
 * 卡片、表格、详情页、「需要注意」都从这里取：阈值各写一份必然漂移，到时候
 * 同一个百分比在卡片上是橙色、在「需要注意」里却没被点名。
 *
 * 界面上的彩色只有这三档，组件把档位写进 `data-tone`，颜色由 index.css 决定。
 */

export type Tone = 'ok' | 'warn' | 'bad'

/** 占用类指标（CPU / 内存 / 硬盘 / Swap / 流量配额）的分界，单位百分比。 */
export const WARN_AT = 75
export const BAD_AT = 90

/** 延迟的分界，单位毫秒。跨洋线路常态就在 150 上下，再低会满屏警告色。 */
export const LATENCY_WARN_AT = 150
export const LATENCY_BAD_AT = 250

/** 整个窗口丢包率的分界，单位百分比。 */
export const LOSS_WARN_AT = 1
export const LOSS_BAD_AT = 10

/** 单个时间槽里丢了一半以上就算严重。一格只有几次探测，照搬窗口阈值会一丢就红。 */
export const SLOT_LOSS_BAD_AT = 0.5

function toneAt(value: number, warnAt: number, badAt: number): Tone {
  if (value >= badAt) return 'bad'
  return value >= warnAt ? 'warn' : 'ok'
}

/** 没有数据按正常算：缺数据由文案表达，不该染成告警。 */
export function usageTone(percent: number | null): Tone {
  return percent === null ? 'ok' : toneAt(percent, WARN_AT, BAD_AT)
}

export function latencyTone(ms: number): Tone {
  return toneAt(ms, LATENCY_WARN_AT, LATENCY_BAD_AT)
}

export function lossTone(percent: number): Tone {
  return toneAt(percent, LOSS_WARN_AT, LOSS_BAD_AT)
}

export function slotLossTone(ratio: number): Tone {
  if (ratio <= 0) return 'ok'
  return ratio >= SLOT_LOSS_BAD_AT ? 'bad' : 'warn'
}

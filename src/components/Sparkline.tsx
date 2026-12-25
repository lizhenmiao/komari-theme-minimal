/**
 * CPU 标题旁的小折线。
 *
 * 自绘 SVG 而不是引图表库：只有一条线，不需要坐标轴、刻度、交互。
 *
 * `viewBox` 固定逻辑尺寸配 `preserveAspectRatio="none"`，让曲线横向拉满容器；
 * 线宽用 `vector-effect="non-scaling-stroke"` 抵消拉伸，否则会被横向拉粗。
 */

const WIDTH = 100
const HEIGHT = 18
/** 上下留白，免得峰值和谷底被裁掉半个线宽。 */
const PAD = 1.5

interface SparklineProps {
  /** 时间正序的采样值。纵轴固定 0-100，不同机器之间可以直接比高低。 */
  data: number[]
  /** 线色取 `currentColor`，由这里的类名决定。 */
  className?: string
}

export default function Sparkline({ data, className = '' }: SparklineProps) {
  // 一个点画不出线段，两点起才有意义。
  if (data.length < 2) return null

  const step = WIDTH / (data.length - 1)
  const points = data
    .map((value, index) => {
      const clamped = Math.min(Math.max(value, 0), 100)
      const y = HEIGHT - PAD - (clamped / 100) * (HEIGHT - PAD * 2)
      return `${(index * step).toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      className={`km-sparkline ${className}`}
      aria-hidden="true"
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

/**
 * 首屏骨架。
 *
 * 数据到达前给出页面的形状，而不是一行「加载中」—— 后者会让人以为页面是空的。
 * 尺寸贴近真实卡片，数据到达时不会跳一下。
 *
 * 刻意不用 `km-node-card`、`km-index-grid` 这些真实内容的类名：校验脚本靠它们
 * 数卡片，骨架冒用的话，一直停在加载中的页面也能通过。
 */

import { CARD_GRID } from './cardGrid'

/** 灰块。宽度由调用方给，因为每处要模拟的内容宽度不同。 */
function Block({ className }: { className: string }) {
  return <span className={`km-skeleton ${className}`} />
}

const times = (count: number) => Array.from({ length: count }, (_, index) => index)

export function SkeletonGrid() {
  return (
    <section className={CARD_GRID} aria-hidden="true">
      {times(6).map((card) => (
        <div key={card} className="km-glass rounded-[20px] p-4 sm:px-5 sm:py-[18px]">
          <div className="flex items-center justify-between">
            <Block className="h-5 w-32" />
            <Block className="h-[15px] w-5" />
          </div>
          <Block className="mt-3 h-[26px] w-24 rounded-full" />
          <div className="mt-4 grid grid-cols-2 gap-x-[22px] gap-y-3.5">
            {times(4).map((cell) => (
              <div key={cell}>
                <div className="flex h-[22px] items-center justify-between">
                  <Block className="h-3.5 w-12" />
                  <Block className="h-3.5 w-10" />
                </div>
                <Block className="my-1.5 h-1" />
                <Block className="h-3 w-24" />
              </div>
            ))}
          </div>
          <Block className="mt-5 h-4 w-40" />
          <div className="mt-3.5 grid grid-cols-2 gap-x-[22px] gap-y-3 border-t border-km-hair pt-3">
            {times(4).map((cell) => (
              <Block key={cell} className="h-7" />
            ))}
          </div>
        </div>
      ))}
    </section>
  )
}

export function SkeletonTable() {
  return (
    <div className="km-glass rounded-[20px] px-5 py-4" aria-hidden="true">
      <Block className="h-3 w-12" />
      {times(6).map((row) => (
        <div key={row} className="mt-3 flex items-center gap-6 border-t border-km-hair pt-3.5 pb-0.5">
          <Block className="h-4 w-36" />
          <Block className="h-3 w-24" />
          <Block className="ml-auto h-3 w-24" />
          <Block className="h-3 w-24" />
          <Block className="h-3 w-20" />
        </div>
      ))}
    </div>
  )
}

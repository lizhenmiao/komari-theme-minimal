/**
 * 卡片网格。真实网格与骨架共用，加载完成时不会重排。
 *
 * 列数交给 auto-fill 自己算，不枚举断点。min(380px, 100%) 里的 100% 是给窄于
 * 380px 的视口兜底，否则单列会溢出容器。
 */
export const CARD_GRID = 'grid gap-5 grid-cols-[repeat(auto-fill,minmax(min(380px,100%),1fr))]'

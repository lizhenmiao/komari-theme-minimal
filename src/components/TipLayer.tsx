/**
 * 悬停提示。全站只有这一个，元素写上 `data-tip` 就有提示。
 *
 * 不用浏览器自带的 `title`：读数每两秒刷新一次，`title` 一变浏览器就把提示收起
 * 再弹出，看起来一直在闪。这里监听属性变化，内容原地更新。
 *
 * 文字格式：`\n` 分行，行内用 `\t` 隔开名称与数值；没有 `\t` 的是一整行说明。
 *
 * 只响应鼠标。触屏没有悬停，点一下就是进详情页。
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

/** 鼠标只是路过时不弹。 */
const OPEN_DELAY_MS = 200
/** 晚一点再收：分段条的格子之间有缝，横着划过去时不该一闪一闪。 */
const CLOSE_DELAY_MS = 80
/** 与目标、与窗口边缘的距离。 */
const GAP = 8

interface Tip {
  /** 换一个目标就换一个 id，提示框随之重建，不沿用上一个的宽度。 */
  id: number
  text: string
  anchor: DOMRect
}

export default function TipLayer() {
  const { pathname } = useLocation()
  const [tip, setTip] = useState<Tip | null>(null)
  const box = useRef<HTMLDivElement | null>(null)

  // 换页时整个重来：目标元素已经不在了，不会再有离开事件。
  useEffect(() => {
    let target: HTMLElement | null = null
    let id = 0
    let open = false
    let timer: number | undefined

    const paint = () => {
      const text = target?.dataset['tip']
      open = Boolean(text)
      setTip(target && text ? { id, text, anchor: target.getBoundingClientRect() } : null)
    }
    const observer = new MutationObserver(() => {
      if (open) paint()
    })
    const release = () => {
      window.clearTimeout(timer)
      observer.disconnect()
      target = null
    }
    const close = () => {
      release()
      open = false
      setTip(null)
    }
    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      const next =
        event.target instanceof Element ? event.target.closest<HTMLElement>('[data-tip]') : null
      if (next === target) return
      release()
      if (!next) {
        timer = window.setTimeout(close, CLOSE_DELAY_MS)
        return
      }
      target = next
      id += 1
      observer.observe(next, { attributes: true, attributeFilter: ['data-tip'] })
      if (open) paint()
      else timer = window.setTimeout(paint, OPEN_DELAY_MS)
    }

    document.addEventListener('pointerover', onPointerOver)
    document.documentElement.addEventListener('pointerleave', close)
    document.addEventListener('pointerdown', close)
    window.addEventListener('scroll', close, { capture: true, passive: true })
    return () => {
      close()
      document.removeEventListener('pointerover', onPointerOver)
      document.documentElement.removeEventListener('pointerleave', close)
      document.removeEventListener('pointerdown', close)
      window.removeEventListener('scroll', close, { capture: true })
    }
  }, [pathname])

  // 默认在目标上方居中，上面放不下就放下面，左右不出窗口。
  useLayoutEffect(() => {
    const element = box.current
    if (!element || !tip) return
    const size = element.getBoundingClientRect()
    // 只增不减：数字位数变化时，提示框的边不跟着来回动。
    element.style.minWidth = `${Math.ceil(size.width)}px`
    const { anchor } = tip
    const centered = anchor.left + (anchor.width - size.width) / 2
    const rightmost = document.documentElement.clientWidth - size.width - GAP
    const above = anchor.top - size.height - GAP
    element.style.left = `${Math.max(Math.min(centered, rightmost), GAP)}px`
    element.style.top = `${above >= GAP ? above : anchor.bottom + GAP}px`
  }, [tip])

  if (!tip) return null

  return (
    <div key={tip.id} ref={box} className="km-tip" role="tooltip">
      {tip.text.split('\n').map((line, index) => {
        const [name, value] = line.split('\t')
        return value === undefined ? (
          <p key={index}>{name}</p>
        ) : (
          <div key={index}>
            <span>{name}</span>
            <b>{value}</b>
          </div>
        )
      })}
    </div>
  )
}

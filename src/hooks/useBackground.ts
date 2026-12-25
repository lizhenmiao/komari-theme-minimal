/**
 * 背景设置的生效机制。
 *
 * 背景由管理员在后台配置，经 `GET /api/public` 的 `theme_settings` 下发。
 * 首屏渲染发生在那个请求回来之前，此时还不知道该铺哪一种。
 *
 * 解法是把设置缓存在 localStorage，由 index.html 里的 pre-paint 脚本在首帧
 * 之前写到 `<html>` 上，`useThemeSettings` 的初始值也取自同一份缓存：
 *
 *   第一次访问  缓存为空 → 先用默认的银白光线 → 设置到达后若不同则切换一次
 *   之后的访问  缓存命中 → 首帧就是正确的背景，不闪
 *
 * 缓存不是访客偏好：每次设置到达都会被覆盖，访客端没有切换背景的入口。
 *
 * 写在 `<html>` 上而不是给根组件传 props，是因为 pre-paint 脚本只能碰
 * documentElement，两边必须是同一个位置。
 */

import { useEffect } from 'react'

import {
  BACKGROUND_CACHE_KEY,
  DEFAULT_APPEARANCE_CACHE_KEY,
  useThemeSettings,
} from './useThemeSettings'

function remember(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // 隐私模式或存储被禁用：本次会话照常，下次首屏会闪一下。
  }
}

export function useBackground(): void {
  const { background, backgroundImage, defaultAppearance } = useThemeSettings()

  useEffect(() => {
    const root = document.documentElement
    root.dataset['bg'] = background
    if (background === 'custom') {
      // JSON 字符串的转义规则对引号和反斜杠与 CSS 字符串一致，地址里带引号也不会断开。
      root.style.setProperty('--km-scene', `url(${JSON.stringify(backgroundImage)})`)
    } else {
      root.style.removeProperty('--km-scene')
    }
    remember(BACKGROUND_CACHE_KEY, background === 'custom' ? backgroundImage : background)
  }, [background, backgroundImage])

  useEffect(() => {
    remember(DEFAULT_APPEARANCE_CACHE_KEY, defaultAppearance)
  }, [defaultAppearance])
}

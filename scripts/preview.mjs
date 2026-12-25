/**
 * 生成 preview.png（主题市场列表需要）。
 *
 *   node scripts/preview.mjs [--detail] [--theme=dark|light] [--out=路径]
 *
 * 默认拍深色首页，写到仓库根的 preview.png —— 主题市场列表读的就是它。
 *
 * 启动假服务端，用系统里已装的 Chrome / Edge 无头模式截图。不引入
 * Playwright / Puppeteer 这类几百 MB 的依赖。
 *
 * 走 CDP 而不是 `--screenshot` + `--virtual-time-budget`：后者的虚拟时钟会在
 * 数据回来之前就走完预算，拍出来只有导航栏和空白网格。这里等到内容真的出现
 * 才按快门。
 */

import { access, writeFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

import { findBrowser, launch } from './lib/cdp.mjs'
import { ROOT, startMock, waitForApi } from './lib/spawn-mock.mjs'

const argValue = (name) =>
  process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3)

const OUT = join(ROOT, argValue('out') ?? 'preview.png')
const THEME = argValue('theme') === 'light' ? 'light' : 'dark'
const CDP_PORT = 9413

/** CPU 折线用的是打开页面之后攒下的采样，刚打开时只有一两个点，拍出来是直线。 */
const TREND_WAIT_MS = 45_000

const detail = process.argv.includes('--detail')

async function main() {
  // dist/ 必须先构建好，无头浏览器加载的是打包产物。
  const built = await access(join(ROOT, 'dist', 'index.html')).then(
    () => true,
    () => false,
  )
  if (!built) throw new Error('dist/ 不存在，先跑 npm run build')

  const browserPath = await findBrowser()
  if (!browserPath) throw new Error('没找到 Chrome 或 Edge，无法截图')
  console.log(`  浏览器 ${browserPath}`)

  const mock = await startMock()
  let session = null
  try {
    await waitForApi(mock.base)
    session = await launch(browserPath, CDP_PORT)
    await session.setViewport(1600, 1000)
    await session.load(mock.base, { waitFor: () => true })
    await session.evaluate(`(() => {
      localStorage.setItem('language', 'zh-CN')
      localStorage.setItem('appearance', '${THEME}')
      return true
    })()`)

    const target = detail ? `${mock.base}/instance/a1` : mock.base
    /*
     * 两处都是最晚到的内容：分段条和图表各要多等一次历史数据请求。load 超时也会
     * 返回当时的 HTML，所以要自己再验一遍，否则会把没渲染完的页面拍下来 ——
     * 有背景图垫着，从截图上看不出异常。
     */
    const complete = (html) => html.includes(detail ? '<canvas' : 'km-strip')
    console.log(`  截图 ${target}（${THEME}）`)
    if (!complete(await session.load(target, { waitFor: complete }))) {
      throw new Error('页面没有渲染完整，不生成截图')
    }
    // 详情页没有 CPU 折线，只等进度条的宽度过渡落定
    await new Promise((r) => setTimeout(r, detail ? 1500 : TREND_WAIT_MS))

    await writeFile(OUT, await session.screenshot())
    console.log(`  ok ${OUT} ${((await stat(OUT)).size / 1024).toFixed(1)} kB`)
  } finally {
    if (session) await session.close()
    mock.stop()
  }
}

await main()

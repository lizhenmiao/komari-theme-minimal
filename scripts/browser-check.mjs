/**
 * 用真实浏览器加载打包产物，等内容渲染出来再断言。
 *
 *   node scripts/browser-check.mjs
 *
 * render-check 是 SSR 出字符串，抓不到只在浏览器里才发生的问题：
 * base 路径解析、无限重渲染（React #185）、useEffect 里的崩溃、
 * uPlot 真实挂载、真实 WebSocket 行为。这个脚本补上那一层。
 */

import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { findBrowser, launch } from './lib/cdp.mjs'
import { ROOT, startMock, waitForApi } from './lib/spawn-mock.mjs'

const CDP_PORT = 9412

/**
 * 自定义背景用的图。必须是站内地址：假服务端不能让检查去连外网，而 404 的图
 * 不会报错，只会静默铺一片空底。
 */
const CUSTOM_IMAGE = '/themes/minimal/dist/flags/jp.svg'

/*
 * 入口按钮的 title 取自 i18n。写死中文而不是 import locale 文件：
 * 这些断言要能抓到「文案被误删」，从同一个源读就永远不会失败。
 */
const LABEL = { admin: '管理后台', login: '登录' }

/*
 * 页脚出处入口要断言的仓库地址和主题名则相反，必须从 manifest 读：这两条抓的
 * 就是「页面上的值和 komari-theme.json 不一致」，写死等于两边各自测自己。
 */
const MANIFEST = JSON.parse(await readFile(join(ROOT, 'komari-theme.json'), 'utf8'))

let failures = 0
let checks = 0

function check(label, condition, detail = '') {
  checks += 1
  if (condition) {
    console.log(`  ok   ${label}`)
  } else {
    failures += 1
    console.log(`  FAIL ${label}${detail ? ` — ${detail}` : ''}`)
  }
}

/*
 * 断言里写死的中文文案要求页面就是中文渲染的，而无头浏览器的语言跟随宿主
 * 环境：中文机器上是 zh-CN，Linux CI（LANG=C.UTF-8）上 navigator 报 en，
 * detectLanguage() 就会返回 'en'，这批断言全部落空。
 *
 * detectLanguage() 最优先读 localStorage 的 `language` 键，所以在正式取样
 * 之前先把它钉死。视口一并钉死：页脚那几条几何断言依赖真实宽度，默认视口
 * 尺寸不在本脚本控制之下。
 */
async function pinEnvironment(session, base) {
  await session.setViewport(1600, 900)
  await session.load(base, { waitFor: () => true })
  await session.evaluate(`(() => {
    localStorage.setItem('language', 'zh-CN')
    return true
  })()`)
}

async function main() {
  const built = await access(join(ROOT, 'dist', 'index.html')).then(
    () => true,
    () => false,
  )
  if (!built) throw new Error('dist/ 不存在，先跑 npm run build')

  const browserPath = await findBrowser()
  if (!browserPath) {
    console.log('  跳过：没找到 Chrome 或 Edge')
    return
  }
  console.log(`浏览器 ${browserPath}`)

  /*
   * 四种后台配置各起一个假服务端，共用一个浏览器。端口不同就是不同的源，
   * localStorage 互不影响，不会把上一轮的视图、分组偏好带进来。
   */
  const session = await launch(browserPath, CDP_PORT)
  try {
    await withMock(session, [], checkDefault)
    await withMock(session, ['--guest'], checkGuest)
    await withMock(session, ['--background=custom', `--background-image=${CUSTOM_IMAGE}`], checkCustom)
    await withMock(session, ['--background=none', '--attention'], checkPlain)

    const fatal = session.consoleEntries.filter(
      (entry) => entry.level === 'exception' || entry.level === 'error',
    )
    console.log('\n控制台')
    check('没有未捕获异常或错误', fatal.length === 0, fatal.map((e) => e.text).join(' | '))
  } finally {
    await session.close()
  }

  console.log(`\n${checks - failures}/${checks} 项通过`)
  if (failures > 0) {
    console.log(`${failures} 项失败`)
    process.exit(1)
  }
}

/** 起一个指定参数的假服务端，钉好环境后跑一段检查。 */
async function withMock(session, flags, run) {
  const mock = await startMock(flags)
  try {
    await waitForApi(mock.base)
    await pinEnvironment(session, mock.base)
    await run(session, mock)
  } finally {
    mock.stop()
  }
}

/** 切换视图。按钮文字就是定位依据，页面已钉死中文。 */
async function switchView(session, label) {
  return session.evaluate(`(async () => {
    const button = [...document.querySelectorAll('.km-navbar button')].find(
      (b) => b.textContent.trim() === '${label}',
    )
    if (!button) return false
    button.click()
    await new Promise((r) => setTimeout(r, 400))
    return true
  })()`)
}

/** 默认配置：银白光线背景、已登录。 */
async function checkDefault(session, mock) {
  console.log('\n首页')
  /*
   * 等到卡片和实时状态都到位，而不是等一个固定时长。
   *
   * 只等 `km-node-card` 不够：卡片在节点元数据到达时就渲染了，实时状态是
   * 另一次请求，晚一个来回。此时所有状态点都是离线态，`km-dot-live`
   * 还不存在 —— 那条断言会随机失败。等到有在线点出现才算真的就绪。
   */
  const home = await session.load(mock.base, {
    waitFor: (html) => html.includes('km-node-card') && html.includes('km-dot-live'),
  })

  /*
   * 期望张数从假服务端自己的接口取，不写死数字 —— 往固定数据里加节点时，
   * 写死的断言会一起要改，漏掉一处就是一次假失败。
   */
  const fixtures = (await (await fetch(`${mock.base}/api/nodes`)).json()).data
  const expectedCards = fixtures.filter((node) => !node.hidden).length

  const cards = (home.match(/km-node-card/g) ?? []).length
  check('渲染出节点卡片', cards > 0, `${cards} 张`)
  check('每个假节点都渲染了', cards === expectedCards, `${cards} 张，应为 ${expectedCards}`)
  check('站点名来自接口', home.includes('Komari Mock'))
  check('保留版权行', home.includes('Powered by Komari Monitor.'))
  check('在线状态点有呼吸动画', home.includes('km-dot-live'))
  check('进度条已渲染', home.includes('km-fill'))
  check('有百分比数值', /\d+%/.test(home))
  check('有字节格式数值', /\d+(\.\d+)?[MGT] \/ \d+(\.\d+)?[MGT]/.test(home))
  check('没有 NaN', !home.includes('NaN'))
  check('没有 undefined', !home.includes('undefined'))
  // React 崩溃后 #root 会被清空
  check('#root 没有被清空', !/<div id="root"><\/div>/.test(home))
  check('没有 React 报错文案', !home.includes('Minified React error'))

  /*
   * 国旗与排序。
   *
   * 这两条只能在真实浏览器里验：DOM 里有 <img> 不代表图真的加载出来了，
   * 得看 naturalWidth；排序则要看渲染后的实际先后。
   */
  console.log('\n国旗与排序')
  /*
   * 轮询到图片解码完成，不要采样一次就断言。
   *
   * <img> 出现在 DOM 里和它解码完成是两件事，中间隔着一次网络请求。直接
   * 采样会随机读到 complete=false —— 实测就这样偶发失败过一次。不稳定的
   * 断言比没有断言更糟：它会训练人忽略失败。
   */
  const visual = await session.evaluate(`(async () => {
    const read = () => [...document.querySelectorAll('img.km-ui-flag')]
    const until = Date.now() + 10000
    for (;;) {
      const imgs = read()
      const pending = imgs.filter((img) => !img.complete)
      if (imgs.length > 0 && pending.length === 0) break
      if (Date.now() > until) break
      await new Promise((r) => setTimeout(r, 150))
    }

    const cards = [...document.querySelectorAll('.km-node-card')]
    const imgs = read()
    return {
      // 名字取 h3。整块 innerText 的第一行可能是国旗的文本回退。
      names: cards.map((card) => card.querySelector('h3')?.innerText?.trim() ?? '?'),
      alts: imgs.map((img) => img.getAttribute('alt')),
      srcs: imgs.map((img) => img.getAttribute('src')),
      // naturalWidth 为 0 才是真的没加载出来；complete 只说明请求结束了
      broken: imgs.filter((img) => !img.complete || img.naturalWidth === 0).length,
      textFallback: [...document.querySelectorAll('span.km-ui-flag')].map((s) => s.innerText.trim()),
    }
  })()`)

  /*
   * 先断言数量。加载失败时 onError 会把 <img> 换成文本回退，DOM 里就不剩
   * 碎图了 —— 只查 broken===0 的话，「全部退回文本」会静默通过。
   * 期望个数同样从固定数据推导：region 能映射成两位国家代码的才有国旗。
   */
  const expectedFlags = fixtures.filter(
    (node) => !node.hidden && /^([A-Za-z]{2}|[\u{1F1E6}-\u{1F1FF}]{2})$/u.test(node.region ?? ''),
  ).length
  check(
    '渲染出国旗 img',
    visual.alts.length === expectedFlags,
    `${visual.alts.length} 个，应为 ${expectedFlags}`,
  )
  // 图片真的解码成功了，不是碎图
  check('国旗图片全部加载成功', visual.broken === 0, `${visual.broken} 张失败`)
  check('emoji 形式的 region 映射到了国旗', visual.alts.includes('HK'), visual.alts.join(','))
  check('两位代码形式的 region 也映射到了', visual.alts.includes('JP'), visual.alts.join(','))
  check(
    '国旗走自托管路径而非第三方 CDN',
    visual.srcs.every((src) => src?.startsWith('/themes/') && src.includes('/flags/')),
    visual.srcs[0] ?? '(无)',
  )
  check('映射不出国家的 region 退回文本', visual.textFallback.includes('内网'), visual.textFallback.join(','))

  /*
   * weight 升序。假数据的 weight 取值刻意打乱，所以这个期望顺序既不是
   * 数组顺序也不是它的反序 —— 比较器方向写反会得到完全相反的结果。
   */
  const expectedOrder = [
    'Bravo 东京', // 0
    'Delta 法兰克福', // 1
    'Golf 圣何塞', // 2
    'Alpha 香港', // 3
    'Foxtrot 首尔', // 4
    'Charlie 洛杉矶', // 5
    'Echo 新加坡', // 6
    'Hotel 台北', // 7
  ]
  check(
    '按 weight 升序排列',
    JSON.stringify(visual.names) === JSON.stringify(expectedOrder),
    visual.names.join(' | '),
  )

  /*
   * 到期文案的三种形态。
   *
   * 「长期」这条尤其容易漏：后台选长期时写入的是一个很远的日期而不是 null，
   * 所以只要不做判定，页面就会把它显示成 2225-12-11 和「剩 72785 天」，
   * 而且没有任何报错。
   */
  console.log('\n到期文案')
  check('长期节点显示「长期」', home.includes('长期'), '缺少长期文案')
  check('长期节点不显示哨兵日期', !home.includes('2225'))
  check('长期节点不显示剩余天数', !/剩\s*7\d{4}\s*天/.test(home))
  check('expired_at 为 null 的节点显示「永久」', home.includes('永久'))
  check('正常日期按 YYYY-MM-DD 显示', /20\d{2}-\d{2}-\d{2}/.test(home))
  check('已过期节点显示过期胶囊', /已过期\s*\d+\s*天/.test(home))

  console.log('\n背景、字体与玻璃')
  const scene = await session.evaluate(`(async () => {
    await document.fonts.ready
    const face = [...document.fonts].find((f) => f.family.replace(/["']/g, '') === 'Inter')
    const image = getComputedStyle(document.querySelector('.km-scene')).backgroundImage
    const url = image.match(/url\\("([^"]+)"\\)/)?.[1] ?? ''
    return {
      bg: document.documentElement.dataset.bg,
      cached: localStorage.getItem('km-minimal-background'),
      url,
      status: url ? (await fetch(url)).status : 0,
      blur: getComputedStyle(document.querySelector('.km-node-card')).backdropFilter,
      font: face?.status ?? 'missing',
    }
  })()`)
  check('默认背景是银白光线', scene.bg === 'silver', scene.bg)
  check('背景写进了首屏缓存', scene.cached === 'silver', String(scene.cached))
  // 路径前缀错了只是一片空底，页面照样能看，必须把地址真的请求一遍
  check('背景图从主题自身加载成功', scene.url.startsWith(mock.base) && scene.status === 200, `${scene.status} ${scene.url}`)
  check('卡片有毛玻璃效果', scene.blur.includes('blur'), scene.blur)
  check('Inter 字体从主题自身加载成功', scene.font === 'loaded', scene.font)

  console.log('\n表格视图')
  check('切换到表格视图', await switchView(session, '表格'))
  const table = await session.evaluate(`(() => {
    const wrap = document.querySelector('.km-index-table')
    return {
      rows: document.querySelectorAll('.km-ui-table-row').length,
      cards: document.querySelectorAll('.km-node-card').length,
      headers: [...document.querySelectorAll('.km-index-table thead th')].map((th) => th.innerText.trim()),
      cells: document.querySelector('.km-ui-table-row')?.children.length ?? 0,
      stored: localStorage.getItem('km-minimal-view'),
      overflow: wrap ? wrap.scrollWidth - wrap.clientWidth : -1,
    }
  })()`)
  check('每个节点一行', table.rows === expectedCards, `${table.rows} 行`)
  check('不再渲染卡片', table.cards === 0)
  check('表头每列都有名字', table.headers.length > 0 && table.headers.every(Boolean), table.headers.join(' | '))
  check('表头与单元格数量一致', table.headers.length === table.cells, `${table.headers.length} / ${table.cells}`)
  check('视图选择持久化', table.stored === 'table', String(table.stored))
  check('1600px 下不需要横向滚动', table.overflow <= 0, `多出 ${table.overflow}px`)

  console.log('\n详情页（直接访问 URL，不从首页点进去）')
  /*
   * 必须直接访问，这是 base 路径配错时唯一会暴露的路径：从首页点进去走的是
   * 客户端路由，不触发 document 加载，相对路径的资源引用不会被重新解析。
   */
  const detail = await session.load(`${mock.base}/instance/a1`, {
    // 图表要等历史数据，比信息区晚到
    waitFor: (html) => html.includes('km-instance-info') && html.includes('<canvas'),
  })

  check('渲染出当前值区块', detail.includes('km-instance-current'), '可能是 React #185')
  check('渲染出配置区块', detail.includes('km-instance-info'))
  // 值模板被当标签用时会把 {{count}} 原样渲染出来，不报错也不崩
  const leaked = [...new Set(detail.match(/\{\{\s*\w+\s*\}\}/g) ?? [])]
  check('没有未替换的 i18n 占位符', leaked.length === 0, leaked.join(' '))
  check('有一句话状态', detail.includes('km-instance-verdict'))
  check('渲染出图表容器', detail.includes('km-load-chart'))
  // uPlot 只在客户端挂载后建 canvas，SSR 抓不到这一点
  check('uPlot 已实例化出 canvas', detail.includes('<canvas'), 'uPlot 没挂上')
  check('显示节点名', detail.includes('Alpha'))
  check('显示 CPU 型号', detail.includes('EPYC'))
  check('#root 没有被清空', !/<div id="root"><\/div>/.test(detail))
  check('没有 React 报错文案', !detail.includes('Minified React error'))
  check('没有 NaN', !detail.includes('NaN'))
  check('没有 undefined', !detail.includes('undefined'))

  /*
   * 外观菜单，以及切换后图表按新配色重建。
   *
   * 取描边像素的颜色不现实，改为看 uPlot 实例是否被重建：重建会换掉 canvas
   * 元素本身，旧的引用就脱离了文档。
   */
  console.log('\n外观菜单')
  /*
   * 等到深浅变成预期、图表也重建完再取样，最多等 5 秒。系统偏好的变更事件跟着
   * 渲染帧派发，机器忙的时候固定等几百毫秒不够。
   */
  const look = (dark) =>
    session.evaluate(`(async () => {
      const read = () => {
        const canvas = document.querySelector('.km-instance-charts canvas')
        return {
          canvas,
          dark: document.documentElement.classList.contains('dark'),
          rebuilt: canvas !== null && canvas !== window.kmLastCanvas,
        }
      }
      const until = Date.now() + 5000
      let now = read()
      while ((now.dark !== ${dark} || !now.rebuilt) && Date.now() < until) {
        await new Promise((r) => setTimeout(r, 50))
        now = read()
      }
      window.kmLastCanvas = now.canvas
      return { dark: now.dark, rebuilt: now.rebuilt, stored: localStorage.getItem('appearance') }
    })()`)
  /** 打开菜单选一项，返回打开时列出的选项和当前项。 */
  const pick = (label) =>
    session.evaluate(`(async () => {
      const toggle = document.querySelector('.km-navbar button[title="外观"]')
      if (!toggle) throw new Error('没有外观按钮')
      toggle.click()
      await new Promise((r) => setTimeout(r, 100))
      const items = [...toggle.parentElement.querySelectorAll('.km-menu button')]
      const seen = {
        labels: items.map((b) => b.innerText.trim()),
        current: items.find((b) => b.getAttribute('aria-current') === 'true')?.innerText.trim(),
      }
      items.find((b) => b.innerText.trim() === '${label}')?.click()
      return seen
    })()`)

  await session.setColorScheme('dark')
  const first = await look(true)
  check('没选过时跟随系统', first.dark && first.stored === null, JSON.stringify(first))
  const menu = await pick('亮色')
  check('菜单列出自动、亮色、暗色', menu.labels.join() === '自动,亮色,暗色', menu.labels.join())
  check('没选过时当前项是自动', menu.current === '自动', String(menu.current))
  const light = await look(false)
  check('选亮色后压过系统的深色', !light.dark && light.stored === 'light', JSON.stringify(light))
  check('切换后图表按新配色重建', light.rebuilt)
  const back = await pick('自动')
  check('选过之后当前项跟着变', back.current === '亮色', String(back.current))
  const auto = await look(true)
  check('能切回自动，重新跟随系统', auto.dark && auto.stored === 'system', JSON.stringify(auto))
  await session.setColorScheme('light')
  const followed = await look(false)
  check('自动时系统一变页面立刻跟着变', !followed.dark && followed.rebuilt, JSON.stringify(followed))

  /*
   * 身份入口。假服务端默认返回已登录，所以两个页面都该是后台入口。
   * 未登录形态由 checkGuest 覆盖。
   *
   * 必须是 <a> 而不是 <Link>：/admin 属于 Komari 内置 UI，走客户端路由会被
   * 本主题的 `path="*"` 拦下来兜回首页。
   */
  console.log('\n身份入口')
  check('首页有身份入口', home.includes('km-auth-entry'))
  check('详情页也有身份入口', detail.includes('km-auth-entry'))
  check('已登录时指向后台', home.includes(`title="${LABEL.admin}"`), '缺少后台入口')
  check('已登录时不显示登录入口', !home.includes(`title="${LABEL.login}"`))
  check('入口用 <a> 而非客户端路由', home.includes('href="/admin"'))

  /*
   * 延迟与丢包。
   *
   * 运营者可以给每个探测任务指定适用节点（PingTask.clients）。不过滤的话，
   * 没配探测的节点会显示一排空行，把「这台没配」说成「还没测出来」。
   *
   * 期望值从固定数据推导：h8 不在任何任务的 clients 里，移动只配了三台。
   */
  console.log('\n延迟与丢包')
  // 视图选择会持久化，上面的表格测试把它停在了表格
  await session.evaluate(`(() => {
    localStorage.setItem('km-minimal-view', 'grid')
    return true
  })()`)
  // 分段条要等历史指标到达，比卡片晚一次请求
  await session.load(mock.base, {
    waitFor: (html) => html.includes('km-node-card') && html.includes('km-strip'),
  })
  const perCard = await session.evaluate(`(() => {
    const out = {}
    for (const card of document.querySelectorAll('.km-node-card')) {
      const column = (kind) =>
        [...card.querySelectorAll('[data-ping="' + kind + '"] [data-task]')].map((row) => ({
          task: row.dataset.task,
          text: row.innerText.trim(),
          tones: [...row.querySelectorAll('.km-strip i')].map((i) => i.dataset.tone ?? ''),
        }))
      out[card.querySelector('h3')?.innerText?.trim() ?? '?'] = {
        latency: column('latency'),
        loss: column('loss'),
      }
    }
    return out
  })()`)
  const tasksOf = (name, kind = 'latency') => (perCard[name]?.[kind] ?? []).map((row) => row.task)

  // 先确认采样到的是完整的一批，否则下面几条都可能因为「还没渲染」而假通过
  check(
    '采样到了全部卡片',
    Object.keys(perCard).length === expectedCards,
    `${Object.keys(perCard).length} / ${expectedCards}`,
  )
  check('未配置探测的节点没有线路', tasksOf('Hotel 台北').length === 0, tasksOf('Hotel 台北').join())
  check('配了全部任务的节点有三条线路', tasksOf('Alpha 香港').length === 3, tasksOf('Alpha 香港').join())
  check('只配了部分任务的节点按任务过滤', tasksOf('Delta 法兰克福').length === 2, tasksOf('Delta 法兰克福').join())
  check(
    '延迟与丢包列出同样的线路',
    tasksOf('Alpha 香港').join() === tasksOf('Alpha 香港', 'loss').join(),
    tasksOf('Alpha 香港', 'loss').join(),
  )
  const strips = Object.values(perCard).flatMap((card) => [...card.latency, ...card.loss])
  check(
    '每条线路 24 格',
    strips.length > 0 && strips.every((row) => row.tones.length === 24),
    strips.map((row) => row.tones.length).join(),
  )
  // Delta 的固定数据每隔几次丢一次，Alpha 从不丢
  const lossTones = (name) => new Set((perCard[name]?.loss ?? []).flatMap((row) => row.tones))
  check('有丢包的线路出现变色的格子', lossTones('Delta 法兰克福').has('warn'), [...lossTones('Delta 法兰克福')].join())
  check('没丢包的线路全是正常色', !lossTones('Alpha 香港').has('warn') && !lossTones('Alpha 香港').has('bad'), [...lossTones('Alpha 香港')].join())

  /*
   * 悬停提示。
   *
   * 读数每两秒刷新一次，提示必须原地更新：盯着看几秒，期间提示框始终是同一个
   * 元素、从没消失过，而里面的文字确实变了。
   */
  console.log('\n悬停提示')
  const pointAt = (expression) =>
    session.evaluate(`(() => {
      const r = (${expression}).getBoundingClientRect()
      return [r.left + r.width / 2, r.top + r.height / 2]
    })()`)
  const MEMORY = `document.querySelector('.km-track-thin').parentElement`
  await session.moveMouse(...(await pointAt(MEMORY)))
  const watched = await session.evaluate(`(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))
    const until = Date.now() + 5000
    while (!document.querySelector('.km-tip') && Date.now() < until) await wait(20)
    const tip = document.querySelector('.km-tip')
    if (!tip) return { error: '没有弹出' }
    const texts = new Set()
    let gone = 0
    for (const end = Date.now() + 5000; Date.now() < end; await wait(20)) {
      if (document.querySelector('.km-tip') !== tip) gone += 1
      texts.add(tip.innerText)
    }
    const box = tip.getBoundingClientRect()
    const cell = ${MEMORY}.getBoundingClientRect()
    return {
      gone,
      texts: [...texts],
      covers: box.bottom > cell.top && box.top < cell.bottom,
      inside: box.left >= 0 && box.right <= innerWidth && box.top >= 0,
    }
  })()`)
  const firstText = watched.texts?.[0] ?? ''
  check('内存格说明粗条与细条', firstText.includes('内存（粗条）') && firstText.includes('Swap（细条）'), watched.error ?? firstText)
  check('读数刷新时提示内容跟着更新', (watched.texts?.length ?? 0) > 1, `${watched.texts?.length} 种内容`)
  check('更新时提示不闪', watched.gone === 0, `有 ${watched.gone} 次不在`)
  check('提示不挡住所指的格子，也不出窗口', watched.covers === false && watched.inside === true)
  await session.moveMouse(...(await pointAt(`document.querySelector('.km-strip i')`)))
  const slot = await session.evaluate(`(async () => {
    await new Promise((r) => setTimeout(r, 600))
    return document.querySelector('.km-tip')?.innerText ?? ''
  })()`)
  check('分段条的提示写明时刻与读数', /\d{2}:\d{2}\s+\d+ ms/.test(slot), slot || '没有弹出')
  await session.moveMouse(2, 2)
  const left = await session.evaluate(`(async () => {
    await new Promise((r) => setTimeout(r, 600))
    return {
      tips: document.querySelectorAll('.km-tip').length,
      native: document.querySelectorAll('.km-node-card [title]').length,
    }
  })()`)
  check('鼠标移开后提示消失', left.tips === 0)
  check('卡片里没有浏览器自带提示', left.native === 0, `${left.native} 处`)

  /*
   * 分组筛选。
   *
   * 固定数据的分布刻意贴近真实实例：FreeCloud 2、Oracle 3、华为云 1、DGN 1，
   * 另有一个节点不分组 —— 后者用来验证芯片计数只算有分组的那些。
   */
  console.log('\n分组筛选')
  const groups = await session.evaluate(`(() => {
    const row = document.querySelector('.km-index-groups')
    if (!row) return { error: '没有分组芯片行' }
    /*
     * 名称和计数分开取。innerText 会把两个 <span> 直接拼起来（「Oracle3」），
     * 靠字符串切分容易在组名以数字结尾时出错。
     */
    return {
      entries: [...row.querySelectorAll('button')].map((b) => {
        const nodes = [...b.childNodes]
        const num = b.querySelector('.km-num')
        return {
          label: nodes
            .filter((n) => n !== num)
            .map((n) => n.textContent ?? '')
            .join('')
            .trim(),
          count: Number(num?.textContent ?? ''),
        }
      }),
      cards: document.querySelectorAll('.km-node-card').length,
    }
  })()`)

  if (groups.error) {
    check('渲染出分组芯片', false, groups.error)
  } else {
    const shown = groups.entries.map((e) => `${e.label}=${e.count}`).join(' | ')
    check('渲染出分组芯片', groups.entries.length > 1, shown)
    check(
      '第一个芯片是「全部」并显示总数',
      groups.entries[0]?.label === '全部' && groups.entries[0]?.count === expectedCards,
      shown,
    )
    const counts = groups.entries.slice(1).map((e) => e.count)
    check(
      '芯片按节点数降序',
      counts.every((n, i) => i === 0 || counts[i - 1] >= n),
      shown,
    )
    check(
      '未分组的节点不产生芯片',
      groups.entries.slice(1).every((e) => e.label.length > 0),
      shown,
    )
    check('默认显示全部节点', groups.cards === expectedCards, `${groups.cards} 张`)
  }

  // 点某个组，卡片数量必须收窄到该组
  const filtered = await session.evaluate(`(async () => {
    const row = document.querySelector('.km-index-groups')
    const target = [...row.querySelectorAll('button')].find((b) => b.innerText.includes('Oracle'))
    if (!target) return { error: '找不到 Oracle 芯片' }
    target.click()
    await new Promise((r) => setTimeout(r, 400))
    return {
      cards: document.querySelectorAll('.km-node-card').length,
      stored: localStorage.getItem('km-minimal-group'),
      pressed: target.getAttribute('aria-pressed'),
      fg: getComputedStyle(target).color,
      bg: getComputedStyle(target).backgroundColor,
    }
  })()`)

  if (filtered.error) {
    check('点击分组后筛选生效', false, filtered.error)
  } else {
    check('点击分组后筛选生效', filtered.cards === 3, `${filtered.cards} 张，应为 3`)
    check('选择持久化到 localStorage', filtered.stored === 'Oracle', String(filtered.stored))
    check('点中的芯片切换为选中态', filtered.pressed === 'true')
    check('选中芯片的文字与底色可区分', filtered.fg !== filtered.bg, `${filtered.fg} on ${filtered.bg}`)
  }

  // 刷新后筛选仍在，且表格视图共用同一个状态
  await session.load(mock.base, { waitFor: (html) => html.includes('km-node-card') })
  const kept = await session.evaluate(`document.querySelectorAll('.km-node-card').length`)
  check('刷新后筛选保留', kept === 3, `${kept} 张`)
  await switchView(session, '表格')
  const rows = await session.evaluate(`document.querySelectorAll('.km-ui-table-row').length`)
  check('表格视图共用同一筛选', rows === 3, `${rows} 行`)

  // 复位，免得影响后续断言
  await session.evaluate(`(() => {
    localStorage.removeItem('km-minimal-group')
    localStorage.setItem('km-minimal-view', 'grid')
    return true
  })()`)

  /*
   * 页脚的主题出处入口。
   *
   * 只断言「HTML 里有 github.com」是不够的：链接可能落在页脚之外、图标可能
   * 因为 svg 没有尺寸而不可见、路径数据可能被改坏。这里查的是渲染后的实际
   * 结果 —— 元素归属、外链属性、图标和路径的实测尺寸。
   *
   * 另外量了页脚整行的几何。<footer> 是 .km-layout（flex flex-col）的弹性
   * 子项，交叉轴上的 auto 外边距会吸走剩余空间并压掉 stretch，页脚会缩成
   * 内容宽度飘在中间、justify-between 失去可分配的空间。这种塌陷在 HTML
   * 字符串里看不出来，只能量。
   */
  console.log('\n页脚出处入口')
  const source = await session.evaluate(`(() => {
    const footer = document.querySelector('.km-footer')
    if (!footer) return { error: '页面上没有页脚' }
    const link = footer.querySelector('a.km-footer-source')
    if (!link) return { error: '页脚里没有出处链接' }
    const svg = link.querySelector('svg')
    const path = svg ? svg.querySelector('path') : null
    const box = svg ? svg.getBoundingClientRect() : null
    const mark = path ? path.getBBox() : null
    const rect = (el) => (el ? el.getBoundingClientRect() : null)
    const row = footer.firstElementChild
    const rowBox = rect(row)
    const creditBox = rect(row.querySelector('p'))
    const customBox = rect(row.querySelector('.km-footer-custom'))
    /*
     * 正文的内容边缘。页脚和 <main> 用的是同一套 max-width 与内边距，所以
     * 两者的左右缘必须重合 —— 直接比视口宽度是错的，视口足够宽时行宽
     * 被 max-width 限住，和视口再无关系。
     */
    const main = document.querySelector('.km-main')
    const mainBox = rect(main)
    const mainStyle = main ? getComputedStyle(main) : null
    return {
      href: link.getAttribute('href'),
      target: link.getAttribute('target'),
      rel: link.getAttribute('rel') || '',
      title: link.getAttribute('title') || '',
      text: link.innerText.trim(),
      iconWidth: box ? Math.round(box.width) : 0,
      markWidth: mark ? Math.round(mark.width) : 0,
      rowLeft: rowBox ? Math.round(rowBox.left) : 0,
      rowRight: rowBox ? Math.round(rowBox.right) : 0,
      mainLeft: mainBox ? Math.round(mainBox.left + parseFloat(mainStyle.paddingLeft)) : -1,
      mainRight: mainBox ? Math.round(mainBox.right - parseFloat(mainStyle.paddingRight)) : -1,
      hasCustom: Boolean(customBox),
      // 出处块右缘到自定义块左缘的空隙，两者真的分列两端时会很大
      split: customBox && creditBox ? Math.round(customBox.left - creditBox.right) : 0,
      customToRowRight: customBox && rowBox ? Math.round(rowBox.right - customBox.right) : -1,
    }
  })()`)

  if (source.error) {
    check('页脚有仓库入口', false, source.error)
  } else {
    check('页脚有仓库入口', true)
    check('地址与 manifest 的 url 一致', source.href === MANIFEST.url, String(source.href))
    check('在新标签页打开', source.target === '_blank', String(source.target))
    check('带 noopener', source.rel.includes('noopener'), source.rel || '(空)')
    check('链接文字含主题名', source.text.includes(MANIFEST.name), source.text || '(空)')
    /*
     * 词条缺失时 i18next 把键名原样吐出来，插值失败则留着 {{name}}。两种都
     * 会直接漏到页面上，而构建与渲染检查都不会报错。
     */
    check(
      '无障碍名称已翻译并完成插值',
      source.title !== '' && source.title !== 'footer.source' && !source.title.includes('{{'),
      source.title || '(空)',
    )
    /*
     * 图标尺寸卡上下界，不是只卡「大于 0」。内联 svg 没有显式尺寸时会回落到
     * CSS 默认的 300x150 —— 那种情况下「大于 0」照样通过，页脚却已经被一个
     * 巨大的图标撑坏。
     */
    check('图标尺寸在正文字号量级', source.iconWidth >= 10 && source.iconWidth <= 24, `${source.iconWidth}px`)
    check('图标路径不是空的', source.markWidth > 0, `${source.markWidth}px`)

    // 页脚没有塌成内容宽度：左右缘必须与正文重合
    check(
      '页脚左缘与正文对齐',
      source.rowLeft === source.mainLeft,
      `页脚 ${source.rowLeft}px，正文 ${source.mainLeft}px`,
    )
    check(
      '页脚右缘与正文对齐',
      source.rowRight === source.mainRight,
      `页脚 ${source.rowRight}px，正文 ${source.mainRight}px`,
    )
    check('假服务端提供了自定义页脚', source.hasCustom)
    if (source.hasCustom) {
      check('出处与自定义内容分列两端', source.split > 300, `空隙 ${source.split}px`)
      check(
        '自定义内容靠右（只隔面板内边距）',
        source.customToRowRight >= 0 && source.customToRowRight <= 24,
        `距右缘 ${source.customToRowRight}px`,
      )
    }
  }

  console.log('\n窄屏（375px）')
  await session.setViewport(375, 800)
  for (const [name, url, anchor] of [
    ['首页', mock.base, 'km-strip'],
    ['详情页', `${mock.base}/instance/a1`, '<canvas'],
  ]) {
    await session.load(url, { waitFor: (html) => html.includes(anchor) })
    const overflow = await session.evaluate(
      `document.documentElement.scrollWidth - document.documentElement.clientWidth`,
    )
    check(`${name}没有横向滚动`, overflow <= 0, `多出 ${overflow}px`)
    if (name !== '首页') continue
    // 折线攒够两次采样才画得出来，等它出现再量
    const tight = await session.evaluate(`(async () => {
      const until = Date.now() + 15000
      while (!document.querySelector('.km-sparkline') && Date.now() < until) {
        await new Promise((r) => setTimeout(r, 100))
      }
      const cards = [...document.querySelectorAll('.km-node-card')]
      const titles = cards.map((card) => card.querySelector('h3'))
      const trends = cards.map((card) => card.querySelector('.km-sparkline')).filter(Boolean)
      return {
        cut: titles.filter((h) => h.scrollWidth > h.clientWidth).map((h) => h.innerText),
        trend: trends.length > 0 ? Math.min(...trends.map((svg) => svg.getBoundingClientRect().width)) : 0,
      }
    })()`)
    check('系统名不会把服务器名称挤到截断', tight.cut.length === 0, tight.cut.join())
    check('CPU 折线没被挤没', tight.trend >= 20, `最窄 ${tight.trend}px`)
  }
}

/**
 * 未登录形态。只验证「已登录显示后台」的话，判定条件写反（或干脆不判断、
 * 无条件显示）同样能通过。
 */
async function checkGuest(session, mock) {
  console.log('\n未登录形态（--guest）')
  const html = await session.load(mock.base, {
    waitFor: (text) => text.includes(`title="${LABEL.login}"`),
  })
  check('未登录显示登录入口', html.includes(`title="${LABEL.login}"`))
  check('未登录不显示后台入口', !html.includes(`title="${LABEL.admin}"`))
  check('登录入口同样指向 /admin', html.includes('href="/admin"'))
}

/**
 * 读背景状态，并把 index.html 里的首屏脚本单独重跑一遍。
 *
 * 首屏脚本和 useBackground.ts 各写了一份键名与地址规则，改漏一边的表现只是
 * 「刷新时闪一下」，不会报错。这里先抹掉 React 写上去的结果，再让首屏脚本
 * 只凭缓存恢复，两次结果必须一致。
 */
const READ_BACKGROUND = `(async () => {
  const root = document.documentElement
  const read = () => {
    const style = getComputedStyle(document.querySelector('.km-scene'))
    return { bg: root.dataset.bg, scene: style.display === 'none' ? 'none' : style.backgroundImage }
  }
  const applied = read()
  const page = new DOMParser().parseFromString(await (await fetch('/')).text(), 'text/html')
  const script = [...page.querySelectorAll('script:not([src])')].find((s) =>
    s.textContent.includes('km-minimal-background'),
  )
  root.removeAttribute('data-bg')
  root.style.removeProperty('--km-scene')
  new Function(script.textContent)()
  return { applied, prepaint: read() }
})()`

async function checkCustom(session, mock) {
  console.log('\n自定义背景图')
  // 缓存命中时首屏脚本先于 React 写好 data-bg，所以还要等到卡片出现
  await session.load(mock.base, {
    waitFor: (html) => html.includes('data-bg="custom"') && html.includes('km-node-card'),
  })
  const { applied, prepaint } = await session.evaluate(READ_BACKGROUND)
  check('背景切换为自定义', applied.bg === 'custom', applied.bg)
  check('用的是后台填的地址', applied.scene.includes(CUSTOM_IMAGE), applied.scene)
  check(
    '首屏脚本从缓存恢复出同样的背景',
    prepaint.bg === applied.bg && prepaint.scene === applied.scene,
    JSON.stringify(prepaint),
  )
}

async function checkPlain(session, mock) {
  console.log('\n无背景 +「需要注意」')
  /*
   * 等「需要注意」收敛再取样。实时状态比元数据晚一个来回，那之前所有节点都被
   * 判成离线，板块会把全部节点列进去。
   */
  const ready = (html) => html.includes('data-bg="none"') && html.includes('km-dot-live')
  await session.load(mock.base, { waitFor: ready })
  // 首次访问在设置到达前用的是默认背景，第二次才是缓存命中的常态
  await session.load(mock.base, { waitFor: ready })
  const { applied, prepaint } = await session.evaluate(READ_BACKGROUND)
  check('没有背景图', applied.bg === 'none' && applied.scene === 'none', JSON.stringify(applied))
  check('首屏脚本从缓存恢复出无背景', prepaint.bg === 'none', JSON.stringify(prepaint))
  const fetched = await session.evaluate(
    `performance.getEntriesByType('resource').map((e) => e.name).filter((name) => name.includes('silver-'))`,
  )
  check('没有背景时不下载背景图', fetched.length === 0, fetched.join())
  const issues = await session.evaluate(`({
    rows: document.querySelectorAll('.km-index-attention li').length,
    cards: document.querySelectorAll('.km-node-card').length,
  })`)
  check(
    '「需要注意」只列出有问题的节点',
    issues.rows > 0 && issues.rows < issues.cards,
    `${issues.rows} 行，共 ${issues.cards} 台`,
  )
}

await main()

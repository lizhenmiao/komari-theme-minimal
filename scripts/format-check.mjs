/**
 * 纯函数层的边界断言。
 *
 *   node scripts/format-check.mjs
 *
 * DOM 层的检查看得见「页面上有没有出现某段文字」，但看不清边界：
 * 0001 年、null、非法字符串、刚好卡在阈值两侧的日期。这些分支只能直接
 * 调函数来测。
 *
 * 用 Vite 做一次性 SSR 构建把 TS 转成 Node 能跑的东西 —— 项目没有装测试
 * 框架，为这一个文件引一套依赖不值得。
 */

import { rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { ROOT } from './lib/spawn-mock.mjs'

const ENTRY = join(ROOT, '.tmp-format-entry.ts')
const OUT_DIR = join(ROOT, '.tmp-format-out')

let failures = 0
let checks = 0

function check(label, got, want) {
  checks += 1
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (ok) {
    console.log(`  ok   ${label}`)
  } else {
    failures += 1
    console.log(`  FAIL ${label} — 得到 ${JSON.stringify(got)}，期望 ${JSON.stringify(want)}`)
  }
}

async function loadFormat() {
  await writeFile(
    ENTRY,
    [
      "export { formatExpiry, daysUntil, isLongTerm, formatBytes, formatSpeed, formatDuration, formatMoney, billingPeriod, ratio, shortOs, trafficUsed } from './src/lib/format'",
      "export { taskAppliesTo, tasksFor } from './src/lib/ping'",
      "export { nodeIssues, majorIssues, nodeLevel, attentionList, EXPIRY_ATTENTION_DAYS } from './src/lib/attention'",
      "export { usageTone, latencyTone, lossTone, slotLossTone } from './src/lib/tone'",
      "export { buildPingTracks, PING_SLOTS, PING_SLOT_SECONDS } from './src/lib/pingHistory'",
      "export { resolveSettings, DEFAULT_SETTINGS } from './src/hooks/useThemeSettings'",
      '',
    ].join('\n'),
    'utf8',
  )
  const { build } = await import('vite')
  await build({
    root: ROOT,
    logLevel: 'error',
    // 项目配置里带 Tailwind 插件和 dev proxy，两者都不该进这次构建。
    configFile: false,
    build: {
      ssr: ENTRY,
      outDir: OUT_DIR,
      emptyOutDir: true,
      rollupOptions: { output: { entryFileNames: 'entry.mjs' } },
    },
  })
  return import(pathToFileURL(join(OUT_DIR, 'entry.mjs')).href)
}

async function main() {
  const {
    formatExpiry,
    daysUntil,
    isLongTerm,
    formatSpeed,
    formatDuration,
    formatMoney,
    billingPeriod,
    ratio,
    shortOs,
    trafficUsed,
    taskAppliesTo,
    tasksFor,
    nodeIssues,
    majorIssues,
    nodeLevel,
    attentionList,
    EXPIRY_ATTENTION_DAYS,
    usageTone,
    latencyTone,
    lossTone,
    slotLossTone,
    buildPingTracks,
    PING_SLOTS,
    PING_SLOT_SECONDS,
    resolveSettings,
    DEFAULT_SETTINGS,
  } = await loadFormat()

  /*
   * 「长期」的阈值必须和服务端一致：utils/renewal/renewal.go:48-52 用的是
   * 「当前时间 + 100 年」这个相对判定。后台选长期时写入的是一个很远的日期
   * （实测 2225-12-11），不是 null。
   */
  console.log('\n长期判定')
  check('后台哨兵日期判为长期', isLongTerm('2225-12-11T00:00:00Z'), true)
  check('普通到期日不是长期', isLongTerm('2026-09-11T00:00:00Z'), false)
  check('null 不是长期', isLongTerm(null), false)
  check('非法字符串不是长期', isLongTerm('不是日期'), false)
  // 服务端把 0002 年之前当无效值（renewal.go:39）
  check('0001 年不是长期', isLongTerm('0001-01-01T00:00:00Z'), false)
  // 阈值两侧各取一个，确认判定发生在正确的位置
  const almost = new Date(Date.now() + 99 * 365.25 * 86_400_000).toISOString()
  const beyond = new Date(Date.now() + 101 * 365.25 * 86_400_000).toISOString()
  check('99 年后不算长期', isLongTerm(almost), false)
  check('101 年后算长期', isLongTerm(beyond), true)

  console.log('\n到期日文案')
  // 长期和 null 都返回 null，由调用方分别显示「长期」和「永久」
  check('长期不给具体日期', formatExpiry('2225-12-11T00:00:00Z'), null)
  check('null 不给具体日期', formatExpiry(null), null)
  check('0001 年不给具体日期', formatExpiry('0001-01-01T00:00:00Z'), null)
  check('非法字符串不给具体日期', formatExpiry('不是日期'), null)
  // 不带时区后缀，按本地时间解析，在哪个时区跑结果都一样
  check('普通日期按 YYYY-MM-DD', formatExpiry('2026-09-01T12:00:00'), '2026-09-01')

  console.log('\n系统名短写')
  check('Debian 去掉 GNU/Linux 与代号', shortOs('Debian GNU/Linux 12 (bookworm)'), 'Debian 12')
  check('Rocky 只去掉代号', shortOs('Rocky Linux 9.4 (Blue Onyx)'), 'Rocky Linux 9.4')
  check('本来就短的不变', shortOs('Ubuntu 22.04.5 LTS'), 'Ubuntu 22.04.5 LTS')
  check('空串不报错', shortOs(''), '')

  console.log('\n剩余天数')
  // 「剩 72785 天」对读者没有任何信息量
  check('长期不给剩余天数', daysUntil('2225-12-11T00:00:00Z'), null)
  check('null 不给剩余天数', daysUntil(null), null)
  const soon = daysUntil(new Date(Date.now() + 5 * 86_400_000).toISOString())
  check('五天后落在 4-6 之间', soon >= 4 && soon <= 6, true)
  const past = daysUntil(new Date(Date.now() - 3 * 86_400_000).toISOString())
  check('已过期为负数', past < 0, true)

  console.log('\n百分比')
  check('分母为 0 返回 null', ratio(5, 0), null)
  check('分母为负返回 null', ratio(5, -1), null)
  check('超过 100 会被夹住', ratio(200, 100), 100)
  check('负的已用量夹到 0', ratio(-5, 100), 0)

  console.log('\n瞬时网速')
  // net_in / net_out 是 byte/s，直接格式化。曾经误当 bit/s 除以 8，显示只有真实值 1/8。
  check('1 MiB/s 显示为 1.00M/s', formatSpeed(1024 * 1024), '1.00M/s')
  check('不再除以 8（8 MiB/s 不是 1M/s）', formatSpeed(8 * 1024 * 1024), '8.00M/s')
  check('0 速率显示 0/s', formatSpeed(0), '0/s')

  console.log('\n时长')
  const units = { day: 'd', hour: 'h', minute: 'm' }
  check('只留最大的单位', formatDuration(12 * 86400 + 5 * 3600, units), '12 d')
  check('不足一天退到小时', formatDuration(86399, units), '23 h')
  check('不足一分钟按一分钟', formatDuration(20, units), '1 m')
  check('没有时长给破折号', formatDuration(0, units), '—')

  /*
   * 后台存的是天数，区间边界照抄服务端续费判定（utils/renewal/renewal.go），
   * 两边对不上时，界面写着「/ 年」而服务端按天续，读者会看到到期日乱跳。
   */
  console.log('\n计费周期与金额')
  const period = (days) => {
    const found = billingPeriod(days)
    return found && `${found.count}${found.unit}`
  }
  check('30 天是一个月', period(30), '1month')
  check('月的区间两端', [26, 27, 32, 33].map(period), ['26day', '1month', '1month', '33day'])
  check('季 / 半年 / 年', [90, 180, 365].map(period), ['1quarter', '1halfYear', '1year'])
  check('两年 / 三年 / 五年', [730, 1095, 1825].map(period), ['2year', '3year', '5year'])
  check('一次性没有周期', [period(0), period(-1)], [null, null])
  check('符号写在金额前', formatMoney(5, '$'), '$5')
  check('常见代码换成符号', formatMoney(180, 'usd'), '$180')
  check('换不成符号的代码写在后面', formatMoney(9.9, 'CAD'), '9.9 CAD')
  check('没填货币按 $', formatMoney(5, ' '), '$5')

  console.log('\n流量计费方式')
  const status = { net_total_up: 300, net_total_down: 700 }
  check('sum 上下行相加', trafficUsed(status, 'sum'), 1000)
  check('max 取较大者', trafficUsed(status, 'max'), 700)
  check('min 取较小者', trafficUsed(status, 'min'), 300)
  check('up 只算上行', trafficUsed(status, 'up'), 300)
  check('down 只算下行', trafficUsed(status, 'down'), 700)

  /*
   * 探测任务的适用性。这一层是 DOM 检查看不见的：那里只能验证「有几个药丸」，
   * 验证不了空列表和字段缺失这两个边界该怎么算。
   */
  console.log('\n探测任务适用性')
  const task = (clients) => ({ id: 1, name: 'x', interval: 60, type: 'icmp', clients })
  check('列表含该节点则适用', taskAppliesTo(task(['a1', 'b2']), 'a1'), true)
  check('列表不含该节点则不适用', taskAppliesTo(task(['a1', 'b2']), 'zz'), false)
  /*
   * 空列表和字段缺失都按「适用全部」处理，与服务端 AppliesToClient 相反。
   * 老版本服务端不下发这个字段，按「不适用」处理会把延迟展示整个关掉。
   */
  check('空列表按适用全部处理', taskAppliesTo(task([]), 'a1'), true)
  check('字段缺失按适用全部处理', taskAppliesTo(task(undefined), 'a1'), true)
  check(
    'tasksFor 只留适用的任务',
    tasksFor([task(['a1']), task(['b2']), task([])], 'a1').length,
    2,
  )

  /*
   * 「需要注意」判定。三处界面共用这一份结果（板块、卡片徽章、详情页状态），
   * 阈值两侧的行为只能在这一层直接测 —— DOM 检查只看得见「有没有这块」。
   */
  console.log('\n需要注意')
  const GB = 1024 ** 3
  const node = ({ cpu = 10, ram = 1, disk = 1, online = true, limit = 0, up = 0, down = 0, expires = null } = {}) => ({
    client: {
      uuid: 'n1',
      mem_total: 100 * GB,
      disk_total: 100 * GB,
      traffic_limit: limit,
      traffic_limit_type: 'sum',
      expired_at: expires,
    },
    status: {
      online,
      cpu,
      ram: ram * GB,
      ram_total: 100 * GB,
      disk: disk * GB,
      disk_total: 100 * GB,
      net_total_up: up,
      net_total_down: down,
    },
  })
  const kinds = (n) => nodeIssues(n).map((i) => `${i.kind}:${i.level}${i.minor ? ':minor' : ''}`)
  /*
   * 造一个 daysUntil() 恰好返回 d 的时刻。daysUntil 向上取整，所以要比 d 天
   * 少一点而不是多一点 —— 7 天零 1 小时在界面上显示的是「剩 8 天」。
   */
  const inDays = (d) => new Date(Date.now() + d * 86_400_000 - 3_600_000).toISOString()

  check('一切正常没有问题', kinds(node()), [])
  check('一切正常档位为 ok', nodeLevel(node()), 'ok')
  check('CPU 刚好 90 点名为 bad', kinds(node({ cpu: 90 })), ['cpu:bad'])
  check('CPU 89.6 四舍五入后仍不点名', majorIssues(node({ cpu: 89.6 })).length, 0)
  check('CPU 刚好 75 记为次要', kinds(node({ cpu: 75 })), ['cpu:warn:minor'])
  check('CPU 74.9 什么都不是', kinds(node({ cpu: 74.9 })), [])
  check('次要问题不影响档位', nodeLevel(node({ cpu: 80 })), 'ok')
  check('内存按实时总量算', kinds(node({ ram: 91 })), ['mem:bad'])
  check('磁盘过高点名', kinds(node({ disk: 95 })), ['disk:bad'])

  // 配额不能用 ratio()：它会夹到 100，而超额多少正是要说的事
  const over = nodeIssues(node({ limit: 100 * GB, up: 200 * GB, down: 157 * GB }))
  check('配额超额不被夹到 100', over[0]?.values.percent, 357)
  check('配额刚好 90 点名', kinds(node({ limit: 100 * GB, up: 90 * GB })), ['quota:bad'])
  check('配额 89 不点名', kinds(node({ limit: 100 * GB, up: 89 * GB })), [])
  check('不限额不判配额', kinds(node({ limit: 0, up: 999 * GB })), [])
  check('配额排在占用之前', kinds(node({ limit: 100 * GB, up: 95 * GB, cpu: 95 })), ['quota:bad', 'cpu:bad'])

  check(`刚好 ${EXPIRY_ATTENTION_DAYS} 天后到期点名为 warn`, kinds(node({ expires: inDays(EXPIRY_ATTENTION_DAYS) })), ['expiring:warn'])
  check(`${EXPIRY_ATTENTION_DAYS + 1} 天后到期不点名`, kinds(node({ expires: inDays(EXPIRY_ATTENTION_DAYS + 1) })), [])
  check('已过期点名为 bad', kinds(node({ expires: inDays(-3) })), ['expired:bad'])
  check('长期（+100 年）不点名', kinds(node({ expires: '2225-12-11T00:00:00Z' })), [])
  check('永久（null）不点名', kinds(node({ expires: null })), [])

  // 离线时只说离线：最后一次采样的 CPU 是过去的事实
  check('离线只报离线', kinds(node({ online: false, cpu: 99, expires: inDays(-3) })), ['offline:bad'])
  check('离线档位为 offline', nodeLevel(node({ online: false })), 'offline')
  check('没有状态等同离线', kinds({ client: node().client, status: null }), ['offline:bad'])

  const list = attentionList([
    node({ expires: inDays(2) }),
    { ...node({ cpu: 99 }), client: { ...node().client, uuid: 'n2' } },
    { ...node(), client: { ...node().client, uuid: 'n3' } },
  ])
  check('需要注意里 bad 排在 warn 前', list.map((e) => e.level), ['bad', 'warn'])
  check('正常节点不进需要注意', list.length, 2)

  /*
   * 档位阈值。颜色只由档位决定，这里差一个等号，界面上就是整片错色，而
   * DOM 检查分不出「该橙没橙」。
   */
  console.log('\n档位阈值')
  check('占用 74.9 / 75 / 90', [74.9, 75, 90].map(usageTone), ['ok', 'warn', 'bad'])
  check('没有数据不算告警', usageTone(null), 'ok')
  check('延迟 149 / 150 / 250', [149, 150, 250].map(latencyTone), ['ok', 'warn', 'bad'])
  check('窗口丢包 0.9 / 1 / 10', [0.9, 1, 10].map(lossTone), ['ok', 'warn', 'bad'])
  check('单格丢一次不算严重', [0, 0.2, 0.5].map(slotLossTone), ['ok', 'warn', 'bad'])

  /*
   * 分段条的归槽与还原。服务端把丢失记成 -1，降采样会把它们和正常值一起
   * 平均，不还原的话丢包越多的线路「延迟」越低。
   */
  console.log('\n延迟与丢包分段')
  const now = 1_800_000_000
  const at = (slotsAgo) => new Date((now - slotsAgo * PING_SLOT_SECONDS) * 1000).toISOString()
  const metric = (key, points, tags = { task_id: '7' }) => ({
    metric_key: key,
    entity_id: 'n1',
    tags,
    points,
  })
  const track = (series) => buildPingTracks(series, now)['n1:7']

  const mixed = track([
    // 四次 100ms 加一次丢失：(400 - 1) / 5
    metric('ping.latency_ms', [{ time: at(0), value: 79.8, count: 5 }]),
    metric('ping.loss', [{ time: at(0), value: 0.2, count: 5 }]),
  ])
  check('槽数固定', mixed.slots.length, PING_SLOTS)
  check('最后一格是当前时段', mixed.slots.at(-1).latency !== null, true)
  check('还原出成功探测的均值', Math.round(mixed.slots.at(-1).latency * 1000) / 1000, 100)
  check('没有采样的格子是空的', [mixed.slots[0].latency, mixed.slots[0].loss], [null, null])
  check('窗口丢包率', Math.round(mixed.lossPercent), 20)

  const dead = track([
    metric('ping.latency_ms', [{ time: at(1), value: -1, count: 5 }]),
    metric('ping.loss', [{ time: at(1), value: 1, count: 5 }]),
  ])
  check('全丢的格子没有延迟', [dead.slots.at(-2).latency, dead.slots.at(-2).loss], [null, 1])
  check('全丢的窗口是 100%', dead.lossPercent, 100)
  check(
    '没有丢包序列时靠负值认丢失',
    track([metric('ping.latency_ms', [{ time: at(0), value: -1 }])]).lossPercent,
    100,
  )
  check(
    '窗口之外的点不计入',
    buildPingTracks([metric('ping.loss', [{ time: at(PING_SLOTS), value: 1 }])], now),
    {},
  )
  check(
    '标签挂在点上也认得',
    Object.keys(
      buildPingTracks(
        [metric('ping.loss', [{ time: at(0), value: 0, tags: { task_id: '9' } }], undefined)],
        now,
      ),
    ),
    ['n1:9'],
  )
  check('没有任务标签的序列丢弃', buildPingTracks([metric('ping.loss', [{ time: at(0), value: 0 }], {})], now), {})

  /*
   * 设置项由管理员在后台设，经未鉴权接口下发；坏值必须回退到默认。
   * 图片地址会拼进 CSS 的 url()，放行范围就是这里列的这些。
   */
  console.log('\n主题设置')
  const background = (raw) => {
    const { background: name, backgroundImage } = resolveSettings(raw)
    return [name, backgroundImage]
  }
  const image = 'https://example.com/bg.jpg'
  check('缺省背景是银白光线', DEFAULT_SETTINGS.background, 'silver')
  check('读得出无背景', background({ background: 'none' }), ['none', ''])
  check('大小写与空白容错', background({ background: ' None ' }), ['none', ''])
  check('未知背景回退默认', background({ background: 'ribbon' }), ['silver', ''])
  check('非字符串背景回退默认', background({ background: 3 }), ['silver', ''])
  check('自定义图片', background({ background: 'custom', backgroundImage: ` ${image} ` }), ['custom', image])
  check('站内绝对路径可用', background({ background: 'custom', backgroundImage: '/bg.jpg' }), ['custom', '/bg.jpg'])
  check('选了自定义却没填地址', background({ background: 'custom', backgroundImage: '' }), ['silver', ''])
  for (const bad of ['bg.jpg', '//evil.example/bg.jpg', 'javascript:alert(1)', 'data:image/png;base64,AA']) {
    check(`不放行 ${bad}`, background({ background: 'custom', backgroundImage: bad }), ['silver', ''])
  }
  check('没选自定义时忽略图片地址', background({ background: 'none', backgroundImage: image }), ['none', ''])
  check('缺省明暗是跟随系统', DEFAULT_SETTINGS.defaultAppearance, 'system')
  check('读得出 dark', resolveSettings({ defaultAppearance: 'dark' }).defaultAppearance, 'dark')
  check('未知明暗回退 system', resolveSettings({ defaultAppearance: 'sepia' }).defaultAppearance, 'system')
  check('缺省不显示需要注意', DEFAULT_SETTINGS.showAttention, false)
  check('开关可能被存成字符串', resolveSettings({ showAttention: 'true' }).showAttention, true)
  check('低版本服务端没有设置时全用默认', resolveSettings(undefined), DEFAULT_SETTINGS)

  console.log(`\n${checks - failures}/${checks} 项通过`)
}

try {
  await main()
} finally {
  await rm(ENTRY, { force: true })
  await rm(OUT_DIR, { recursive: true, force: true })
}

if (failures > 0) process.exit(1)

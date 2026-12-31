"use strict"

const STATE_LABELS = { running: "起動中", pending: "起動処理中", stopping: "停止処理中", stopped: "停止中" }
const SERVERS_INTERVAL = 15000
const LOG_INTERVAL = 5000
const METRICS_INTERVAL = 60000
const STATS_INTERVAL = 60000
const ACCESS_INTERVAL = 300000
const ALL_HOSTS = "__all__"
const AUDIT_INTERVAL = 300000
const VIEWERS_INTERVAL = 60000
const KILLS_SHOWN = 15
const SVG_NS = "http://www.w3.org/2000/svg"
const CHARTS = [
  { id: "chart-cpu", key: "cpu", title: "CPU 使用率" },
  { id: "chart-mem", key: "mem", title: "メモリ使用率" },
]

const $ = (id) => document.getElementById(id)
let me = null
let servers = []
let metrics = null
let stats = null
let accessData = null
let auditData = null

function el(tag, props = {}, children = []) {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}

function showError(message) {
  $("error").textContent = message
  $("error").hidden = !message
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

async function api(path, body) {
  const options = { headers: {} }
  if (body !== undefined) {
    options.method = "POST"
    options.body = JSON.stringify(body)
    options.headers["content-type"] = "application/json"
    // CloudFront が Lambda 関数 URL へのリクエストに署名するため、本文のハッシュを付ける必要がある
    options.headers["x-amz-content-sha256"] = await sha256Hex(options.body)
  }
  const res = await fetch(path, options)
  if (res.status === 401) {
    location.reload()
    throw new Error("ログインが必要です")
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `エラーが発生しました (${res.status})`)
  return data
}

function formatDuration(ms) {
  const minutes = Math.floor(ms / 60000)
  if (minutes < 60) return `${minutes} 分`
  const hours = Math.floor(minutes / 60)
  return hours < 48 ? `${hours} 時間 ${minutes % 60} 分` : `${Math.floor(hours / 24)} 日`
}

// ---------------------------------------------------------------------------
// サーバー
// ---------------------------------------------------------------------------
function renderServers() {
  const cards = servers.map((s) => {
    const rows = [
      ["アドレス", s.fqdn],
      ["IP", s.publicIp || "-"],
      ["稼働時間", s.launchTime ? formatDuration(Date.now() - new Date(s.launchTime)) : "-"],
      ["CPU", s.cpu == null ? "-" : `${s.cpu.toFixed(1)}%`],
      ["メモリ", s.mem == null ? "-" : `${s.mem.toFixed(1)}%`],
      ["タイプ", s.instanceType],
    ]
    const actions = [el("button", { className: "button small", type: "button", textContent: "ログを見る", onclick: () => selectLog(s.name) })]
    if (s.state === "stopped") {
      actions.push(el("button", { className: "button primary small", type: "button", textContent: "起動", onclick: (e) => serverAction(e.target, "start", s) }))
    }
    if (s.state === "running" && me.role === "admin") {
      actions.push(el("button", { className: "button danger small", type: "button", textContent: "停止", onclick: (e) => serverAction(e.target, "stop", s) }))
    }
    return el("article", { className: "card server" }, [
      el("div", { className: "server-head" }, [
        el("span", { className: "server-name", textContent: s.displayName }),
        el("span", { className: `badge ${s.state}`, textContent: STATE_LABELS[s.state] || s.state }),
      ]),
      el("dl", {}, rows.flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })])),
      el("div", { className: "server-actions" }, actions),
    ])
  })
  $("servers").replaceChildren(...(cards.length ? cards : [el("p", { className: "muted", textContent: "サーバーがありません" })]))
  $("servers-updated").textContent = `${new Date().toLocaleTimeString()} 更新`

  for (const select of [$("log-server"), $("metric-server")]) {
    const current = select.value
    select.replaceChildren(...servers.map((s) => el("option", { value: s.name, textContent: s.displayName })))
    if (servers.some((s) => s.name === current)) select.value = current
    // 初回は起動中のサーバーを表示する
    else select.value = (servers.find((s) => s.state === "running") || servers[0] || {}).name || ""
  }

  // ゲーム内の統計は、対応しているゲームのサーバーがあるときだけ表示する
  const withStats = servers.filter((s) => s.hasStats)
  const statsSelect = $("stats-server")
  const currentStats = statsSelect.value
  statsSelect.replaceChildren(...withStats.map((s) => el("option", { value: s.name, textContent: s.displayName })))
  if (withStats.some((s) => s.name === currentStats)) statsSelect.value = currentStats
  statsSelect.hidden = withStats.length < 2
  $("stats").hidden = withStats.length === 0
}

async function loadServers() {
  try {
    servers = (await api("/api/servers")).servers
    renderServers()
    showError("")
  } catch (e) {
    showError(e.message)
  }
}

async function serverAction(button, action, server) {
  if (action === "stop" && !confirm(`${server.displayName} を停止しますか？ 接続中のプレイヤーは切断されます。`)) return
  button.disabled = true
  try {
    await api(`/api/servers/${action}`, { name: server.name })
    showError("")
  } catch (e) {
    showError(e.message)
  }
  await loadServers()
}

// ---------------------------------------------------------------------------
// CPU・メモリのグラフ（時系列の折れ線。縦軸は 0〜100% で固定）
// ---------------------------------------------------------------------------
function svg(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
  return node
}

function formatTime(t, withDate) {
  const options = withDate ? { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" } : { hour: "2-digit", minute: "2-digit" }
  return new Date(t).toLocaleString([], options)
}

function drawChart(chart) {
  const box = $(chart.id)
  const points = metrics ? metrics[chart.key] : []
  const latest = points.length ? points[points.length - 1] : null
  const head = el("div", { className: "chart-head" }, [
    el("span", { className: "chart-title", textContent: chart.title }),
    el("span", { className: "chart-value" }, latest ? [el("small", { textContent: `${formatTime(latest[0])} 時点` }), `${latest[1].toFixed(1)}%`] : []),
  ])
  if (!points.length) {
    const message = metrics ? "この期間のデータはありません（サーバーの起動中に記録されます）" : "読み込み中…"
    box.replaceChildren(head, el("div", { className: "chart-empty muted", textContent: message }))
    chart.hover = null
    return
  }

  const width = Math.max(box.clientWidth - 32, 200)
  const height = 180
  const m = { left: 38, right: 10, top: 8, bottom: 22 }
  const x = (t) => m.left + ((t - metrics.start) / (metrics.end - metrics.start)) * (width - m.left - m.right)
  const y = (v) => m.top + (1 - Math.min(v, 100) / 100) * (height - m.top - m.bottom)
  const root = svg("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": `${chart.title}の推移。最新は ${latest[1].toFixed(1)}%` })

  for (const v of [0, 25, 50, 75, 100]) {
    root.append(svg("line", { class: "grid", x1: m.left, x2: width - m.right, y1: y(v), y2: y(v) }))
    const label = svg("text", { class: "tick", x: m.left - 6, y: y(v) + 4, "text-anchor": "end" })
    label.textContent = `${v}%`
    root.append(label)
  }
  const ticks = width < 420 ? 3 : 5
  for (let i = 0; i < ticks; i++) {
    const t = metrics.start + ((metrics.end - metrics.start) * i) / (ticks - 1)
    const label = svg("text", { class: "tick", x: x(t), y: height - 5, "text-anchor": i === 0 ? "start" : i === ticks - 1 ? "end" : "middle" })
    label.textContent = formatTime(t)
    root.append(label)
  }

  // 記録が途切れた（サーバーが停止していた）区間では線をつながない
  const gap = metrics.period * 1000 * 2.5
  let d = ""
  points.forEach(([t, v], i) => {
    const isStart = i === 0 || t - points[i - 1][0] > gap
    const isAlone = isStart && (i === points.length - 1 || points[i + 1][0] - t > gap)
    d += `${isStart ? "M" : "L"}${x(t).toFixed(1)},${y(v).toFixed(1)}`
    if (isAlone) d += "h0.01"
  })
  root.append(svg("path", { class: "line", d }))

  const crosshair = svg("line", { class: "crosshair", y1: m.top, y2: height - m.bottom, visibility: "hidden" })
  const dot = svg("circle", { class: "dot", r: 4.5, visibility: "hidden" })
  root.append(crosshair, dot)
  const tip = el("div", { className: "chart-tip", hidden: true })
  box.replaceChildren(head, root, tip)

  // 時刻 t に最も近い点を強調する（t が null なら消す）。2 つのグラフで同じ時刻を指す
  chart.hover = (t) => {
    const point = t == null ? null : points.reduce((a, b) => (Math.abs(b[0] - t) < Math.abs(a[0] - t) ? b : a))
    const visible = point && Math.abs(point[0] - t) <= gap
    crosshair.setAttribute("visibility", visible ? "visible" : "hidden")
    dot.setAttribute("visibility", visible ? "visible" : "hidden")
    tip.hidden = !visible
    if (!visible) return
    const px = x(point[0])
    crosshair.setAttribute("x1", px)
    crosshair.setAttribute("x2", px)
    dot.setAttribute("cx", px)
    dot.setAttribute("cy", y(point[1]))
    tip.replaceChildren(el("span", { className: "key" }), el("strong", { textContent: `${point[1].toFixed(1)}%` }), formatTime(point[0], true))
    // SVG 要素には offsetTop / offsetLeft が無いので、カードとの位置の差から求める
    const rootRect = root.getBoundingClientRect()
    const boxRect = box.getBoundingClientRect()
    const left = rootRect.left - boxRect.left + (px / width) * rootRect.width
    tip.style.top = `${rootRect.top - boxRect.top - 6}px`
    tip.style.left = `${Math.min(Math.max(left - tip.offsetWidth / 2, 4), box.clientWidth - tip.offsetWidth - 4)}px`
  }
  const move = (event) => {
    const rect = root.getBoundingClientRect()
    const px = ((event.clientX - rect.left) / rect.width) * width
    const t = metrics.start + ((px - m.left) / (width - m.left - m.right)) * (metrics.end - metrics.start)
    for (const c of CHARTS) c.hover?.(t)
  }
  root.addEventListener("pointermove", move)
  root.addEventListener("pointerdown", move)
  root.addEventListener("pointerleave", () => CHARTS.forEach((c) => c.hover?.(null)))
}

function renderMetrics() {
  CHARTS.forEach(drawChart)
  const rows = new Map()
  for (const { key } of CHARTS) for (const [t, v] of metrics ? metrics[key] : []) rows.set(t, { ...rows.get(t), [key]: v })
  const cell = (v) => el("td", { textContent: v == null ? "-" : `${v.toFixed(1)}%` })
  $("metric-rows").replaceChildren(
    ...[...rows.entries()].sort((a, b) => b[0] - a[0]).map(([t, r]) => el("tr", {}, [el("td", { textContent: formatTime(t, true) }), cell(r.cpu), cell(r.mem)])),
  )
}

async function loadMetrics() {
  const server = $("metric-server").value
  if (!server) return
  try {
    metrics = await api(`/api/metrics?server=${encodeURIComponent(server)}&minutes=${$("metric-range").value}`)
    renderMetrics()
    showError("")
  } catch (e) {
    showError(e.message)
  }
}

// ---------------------------------------------------------------------------
// アクセス（刻みごとの件数の棒グラフ）
// ---------------------------------------------------------------------------
function niceMax(value) {
  if (value <= 4) return 4
  const unit = 10 ** Math.floor(Math.log10(value))
  for (const m of [1, 2, 4, 5, 8, 10]) if (value <= m * unit) return m * unit
  return 10 * unit
}

// box の中に、points（[[開始時刻, 件数], ...]）の棒グラフを描く。head は見出しの要素（残す）
function drawBars(box, head, points, label) {
  const total = points.reduce((sum, p) => sum + p[1], 0)
  box.querySelector(".chart-total")?.remove()
  head.append(el("span", { className: "chart-total" }, [el("small", { textContent: "合計" }), total.toLocaleString()]))

  const width = Math.max(box.clientWidth - 32, 200)
  const height = 180
  const m = { left: 44, right: 10, top: 8, bottom: 22 }
  const { start, end, step } = accessData
  const stepMs = step * 1000
  const max = niceMax(Math.max(...points.map((p) => p[1]), 1))
  const x = (t) => m.left + ((t - start) / (end - start)) * (width - m.left - m.right)
  const y = (v) => m.top + (1 - v / max) * (height - m.top - m.bottom)
  const root = svg("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": `${label}の推移。合計 ${total} 件` })

  for (const v of [0, max / 4, max / 2, (max * 3) / 4, max]) {
    root.append(svg("line", { class: "grid", x1: m.left, x2: width - m.right, y1: y(v), y2: y(v) }))
    const tick = svg("text", { class: "tick", x: m.left - 6, y: y(v) + 4, "text-anchor": "end" })
    tick.textContent = v.toLocaleString()
    root.append(tick)
  }
  const daily = step >= 86400
  const ticks = width < 420 ? 3 : 5
  for (let i = 0; i < ticks; i++) {
    const t = start + ((end - start) * i) / (ticks - 1)
    const tick = svg("text", { class: "tick", x: x(t), y: height - 5, "text-anchor": i === 0 ? "start" : i === ticks - 1 ? "end" : "middle" })
    tick.textContent = daily || end - start > 2 * 86400000 ? new Date(t).toLocaleDateString([], { month: "numeric", day: "numeric" }) : formatTime(t)
    root.append(tick)
  }

  // 棒は細めにして、隣との間にすき間を空ける。0 件の刻みは描かない
  const slot = x(start + stepMs) - x(start)
  const barWidth = Math.max(Math.min(slot - 2, 24), 1)
  const bars = points.map(([t, v]) => {
    if (v <= 0) return null
    const h = Math.max(y(0) - y(v), 1.5)
    const r = Math.min(4, barWidth / 2, h)
    const left = x(t) + (slot - barWidth) / 2
    const bar = svg("path", { class: "bar-mark", d: `M${left},${y(0)}v${-(h - r)}q0,${-r} ${r},${-r}h${barWidth - 2 * r}q${r},0 ${r},${r}v${h - r}z` })
    root.append(bar)
    return bar
  })

  const tip = el("div", { className: "chart-tip", hidden: true })
  box.replaceChildren(head, root, tip)
  const format = daily ? (t) => new Date(t).toLocaleDateString([], { month: "numeric", day: "numeric" }) : (t) => formatTime(t, true)
  const hover = (index) => {
    bars.forEach((bar, i) => bar?.classList.toggle("active", i === index))
    tip.hidden = index == null
    if (index == null) return
    const [t, v] = points[index]
    tip.replaceChildren(el("span", { className: "key" }), el("strong", { textContent: `${v.toLocaleString()} 件` }), daily ? format(t) : `${format(t)} 〜`)
    const rootRect = root.getBoundingClientRect()
    const boxRect = box.getBoundingClientRect()
    const left = rootRect.left - boxRect.left + ((x(t) + slot / 2) / width) * rootRect.width
    tip.style.top = `${rootRect.top - boxRect.top - 6}px`
    tip.style.left = `${Math.min(Math.max(left - tip.offsetWidth / 2, 4), box.clientWidth - tip.offsetWidth - 4)}px`
  }
  const move = (event) => {
    const rect = root.getBoundingClientRect()
    const px = ((event.clientX - rect.left) / rect.width) * width
    const index = Math.floor((px - m.left) / slot)
    hover(index >= 0 && index < points.length ? index : null)
  }
  root.addEventListener("pointermove", move)
  root.addEventListener("pointerdown", move)
  root.addEventListener("pointerleave", () => hover(null))
}

function chartHead(title) {
  return el("div", { className: "chart-head" }, [el("span", { className: "chart-title", textContent: title })])
}

function renderAccess() {
  if (!accessData) return
  const { dns, http, games } = accessData

  // ホスト名の選択肢（すべて + 問い合わせの多い順）。選択は更新しても保つ
  const select = $("access-host")
  const current = select.value || ALL_HOSTS
  const names = Object.keys(dns.series)
  select.replaceChildren(
    el("option", { value: ALL_HOSTS, textContent: `すべて（${dns.hostCount} 種類）` }),
    ...names.map((name) => el("option", { value: name, textContent: name })),
  )
  select.value = names.includes(current) ? current : ALL_HOSTS
  const dnsBox = $("access-dns")
  const dnsHead = dnsBox.querySelector(".chart-head")
  drawBars(dnsBox, dnsHead, select.value === ALL_HOSTS ? dns.total : dns.series[select.value], "DNS の問い合わせ")

  drawBars($("access-http"), chartHead("コンソールへのリクエスト"), http, "コンソールへのリクエスト")
  $("access-games").replaceChildren(
    ...games.map((g) => {
      const title = `${g.displayName.charAt(0).toUpperCase()}${g.displayName.slice(1)} への接続の試行`
      const box = el("figure", { className: "card chart" })
      // 幅を測れるよう、先に画面に置いてから描く
      queueMicrotask(() => drawBars(box, chartHead(title), g.points, title))
      return box
    }),
  )

  const max = dns.hosts.length ? dns.hosts[0].count : 1
  const rows = dns.hosts.map((h) => {
    const bar = el("span", { className: "bar" })
    bar.style.width = `${(h.count / max) * 100}%`
    return el("tr", {}, [el("td", { textContent: h.name }), el("td", { textContent: h.count.toLocaleString() }), el("td", {}, [bar])])
  })
  const empty = el("tr", {}, [el("td", { className: "muted", colSpan: 3, textContent: "この期間の記録はありません" })])
  $("access-hosts").replaceChildren(...(rows.length ? rows : [empty]))
  $("access-updated").textContent = `${new Date().toLocaleTimeString()} 更新`
}

async function loadAccess() {
  try {
    accessData = await api(`/api/access?hours=${$("access-range").value}`)
    renderAccess()
    showError("")
  } catch (e) {
    showError(e.message)
  }
}

// ---------------------------------------------------------------------------
// リクエストの確認（管理者のみ）
// ---------------------------------------------------------------------------
function renderAudit() {
  if (!auditData) return
  const onlySuspicious = $("audit-suspicious").checked
  const cell = (text, className = "") => el("td", { className, textContent: text })
  // 不審なものは、色だけでなく記号と文字でも示す
  const status = (row) => el("td", {}, row.suspicious ? [el("span", { className: "flag", textContent: "⚠" }), `${row.status}`] : [`${row.status}`])
  const empty = (text, span) => el("tr", {}, [el("td", { className: "muted", colSpan: span, textContent: text })])
  const none = onlySuspicious ? "不審なリクエストはありません" : "この期間の記録はありません"

  $("audit-summary").replaceChildren(
    "記録したリクエスト ",
    el("strong", { textContent: auditData.total.toLocaleString() }),
    " 件のうち、不審なもの ",
    el("strong", { textContent: auditData.suspiciousTotal.toLocaleString() }),
    " 件",
  )

  const urls = auditData.summary.filter((r) => !onlySuspicious || r.suspicious)
  $("audit-urls").replaceChildren(
    ...(urls.length
      ? urls.map((r) =>
          el("tr", {}, [cell(r.method), cell(r.path, "wrap"), status(r), cell(r.count.toLocaleString()), cell(`${r.ips} か所`), cell(r.last ? formatTime(r.last, true) : "-")]),
        )
      : [empty(none, 6)]),
  )

  const recent = auditData.recent.filter((r) => !onlySuspicious || r.suspicious)
  $("audit-recent").replaceChildren(
    ...(recent.length
      ? recent.map((r) =>
          el("tr", {}, [cell(formatTime(r.t, true)), cell(r.method), cell(r.path, "wrap"), status(r), cell(r.ip), cell(r.user || "-"), cell(r.ua || "-", "ua")]),
        )
      : [empty(none, 7)]),
  )

  const sources = auditData.games.flatMap((g) => g.sources.map((s) => ({ ...s, game: g.displayName, suspicious: s.rejected > 0 })))
  const shown = sources.filter((s) => !onlySuspicious || s.suspicious)
  $("audit-games").replaceChildren(
    ...(shown.length
      ? shown.map((s) =>
          el("tr", {}, [
            cell(s.game),
            cell(s.ip),
            cell(`${s.connects} 回`),
            el("td", {}, s.rejected ? [el("span", { className: "flag", textContent: "⚠" }), `${s.rejected} 回`] : ["0 回"]),
            cell(formatTime(s.last, true)),
            cell(s.reasons.join(" / ") || "-", "wrap"),
          ]),
        )
      : [empty(onlySuspicious ? "サーバーが切断した接続はありません" : "この期間の接続はありません", 6)]),
  )
  $("audit-updated").textContent = `${new Date().toLocaleTimeString()} 更新`
}

async function loadAudit() {
  try {
    auditData = await api(`/api/requests?hours=${$("audit-range").value}`)
    renderAudit()
    showError("")
  } catch (e) {
    showError(e.message)
  }
}

// ---------------------------------------------------------------------------
// ゲーム内の統計
// ---------------------------------------------------------------------------
function formatPlayTime(seconds) {
  const minutes = Math.floor(seconds / 60)
  return minutes < 60 ? `${minutes} 分` : `${Math.floor(minutes / 60)} 時間 ${minutes % 60} 分`
}

function renderStats() {
  if (!stats) return
  const players = stats.players.map((p) =>
    el("tr", {}, [
      el("td", {}, [p.name, ...(p.online ? [el("span", { className: "badge running online", textContent: "オンライン" })] : [])]),
      el("td", { className: "num", textContent: formatPlayTime(p.seconds) }),
      el("td", { className: "num", textContent: `${p.sessions} 回` }),
      el("td", { className: "num", textContent: p.online ? "今" : formatTime(p.lastSeen, true) }),
    ]),
  )
  const empty = (text, span) => el("tr", {}, [el("td", { className: "muted", colSpan: span, textContent: text })])
  $("stats-players").replaceChildren(...(players.length ? players : [empty("まだ記録がありません（誰かが参加すると表示されます）", 4)]))

  const world = stats.world
  const facts = world
    ? [
        ["名前", world.name],
        ["サイズ", world.size],
        ["難易度", world.difficulty],
        ["シード", world.seed],
        ["倒した敵", `${world.totalKills.toLocaleString()} 体（${world.kinds} 種類）`],
        ["図鑑で遭遇", `${world.sights} 種類`],
        ["最後の保存", formatTime(world.savedAt, true)],
      ]
    : [["状態", "ワールドのデータがまだありません（サーバーを起動して数分たつと表示されます）"]]
  $("stats-world").replaceChildren(...facts.flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })]))

  // 状態は色だけに頼らず、記号と文字でも示す
  $("stats-bosses").replaceChildren(
    ...(world ? world.bosses : []).map((b) =>
      el("li", { className: b.count > 0 ? "done" : "todo" }, [
        el("span", { className: "mark", textContent: b.count > 0 ? "✓" : "–" }),
        el("span", { textContent: b.label }),
        el("span", { className: "count", textContent: b.count > 0 ? "討伐済み" : "未討伐" }),
      ]),
    ),
  )

  const kills = world ? world.kills : []
  const shown = $("stats-all").checked ? kills : kills.slice(0, KILLS_SHOWN)
  const max = kills.length ? kills[0].count : 1
  const rows = shown.map((k) => {
    const bar = el("span", { className: "bar" })
    bar.style.width = `${(k.count / max) * 100}%`
    return el("tr", { title: k.id }, [el("td", { textContent: k.label }), el("td", { textContent: k.count.toLocaleString() }), el("td", {}, [bar])])
  })
  $("stats-kills").replaceChildren(...(rows.length ? rows : [empty("まだ記録がありません", 3)]))
  $("stats-all").parentElement.hidden = kills.length <= KILLS_SHOWN
  $("stats-updated").textContent = `${new Date().toLocaleTimeString()} 更新`
}

async function loadStats() {
  const server = $("stats-server").value
  if (!server) return
  try {
    stats = await api(`/api/stats?server=${encodeURIComponent(server)}`)
    renderStats()
    showError("")
  } catch (e) {
    showError(e.message)
  }
}

// ---------------------------------------------------------------------------
// ログ
// ---------------------------------------------------------------------------
function selectLog(name) {
  $("log-server").value = name
  loadLog()
  $("log").scrollIntoView({ behavior: "smooth", block: "nearest" })
}

async function loadLog() {
  const server = $("log-server").value
  if (!server) return
  const box = $("log")
  try {
    const { lines } = await api(`/api/logs?server=${encodeURIComponent(server)}&limit=${$("log-limit").value}`)
    const hideProgress = $("log-hide-progress").checked
    const shown = lines.filter((l) => !(hideProgress && /\d+(\.\d+)?%\s*$/.test(l.m)))
    // 末尾付近を見ているときだけ、更新後も末尾に追従する
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40
    if (shown.length === 0) {
      box.textContent = "ログはまだありません（サーバーを一度起動すると表示されます）"
    } else {
      box.replaceChildren(
        ...shown.flatMap((l) => [el("span", { className: "time", textContent: `${new Date(l.t).toLocaleString()}  ` }), `${l.m}\n`]),
      )
    }
    if (atBottom) box.scrollTop = box.scrollHeight
    showError("")
  } catch (e) {
    showError(e.message)
  }
}

// ---------------------------------------------------------------------------
// 閲覧者の管理（管理者のみ）
// ---------------------------------------------------------------------------
function renderViewers({ admins, viewers, requests, rejected }) {
  const button = (label, className, onclick) => el("button", { className: `button small ${className}`, type: "button", textContent: label, onclick })
  const actions = (...buttons) => el("td", {}, [el("div", { className: "row-actions" }, buttons)])
  const date = (seconds) => (seconds ? new Date(seconds * 1000).toLocaleDateString() : "-")

  // 承認待ちの申請
  $("requests").hidden = requests.length === 0
  $("requests-count").textContent = requests.length
  $("requests-rows").replaceChildren(
    ...requests.map((r) =>
      el("tr", {}, [
        el("td", { textContent: r.email }),
        el("td", { textContent: r.requestedAt ? formatTime(r.requestedAt * 1000, true) : "-" }),
        actions(
          button("許可", "primary", () => viewerAction("approve", r.email)),
          button("拒否", "danger", () => viewerAction("reject", r.email, `${r.email} の申請を拒否しますか？`)),
        ),
      ]),
    ),
  )

  const rows = [
    ...admins.map((email) => el("tr", {}, [el("td", { textContent: email }), el("td", { textContent: "管理者" }), el("td", { textContent: "-" }), el("td")])),
    ...viewers.map((v) =>
      el("tr", {}, [
        el("td", { textContent: v.email }),
        el("td", { textContent: "閲覧者" }),
        el("td", { textContent: date(v.addedAt) }),
        actions(button("削除", "danger", () => viewerAction("remove", v.email, `${v.email} を閲覧者から削除しますか？`))),
      ]),
    ),
    // 拒否した申請。許可し直すか、記録を消して再申請できるようにする
    ...rejected.map((v) =>
      el("tr", {}, [
        el("td", { className: "muted", textContent: v.email }),
        el("td", { className: "muted", textContent: "拒否済み" }),
        el("td", { className: "muted", textContent: date(v.addedAt) }),
        actions(
          button("許可", "", () => viewerAction("approve", v.email)),
          button("記録を削除", "", () => viewerAction("remove", v.email, `${v.email} の拒否の記録を削除しますか？（再び申請できるようになります）`)),
        ),
      ]),
    ),
  ]
  $("viewers").replaceChildren(...rows)
}

async function loadViewers() {
  try {
    renderViewers(await api("/api/viewers"))
  } catch (e) {
    showError(e.message)
  }
}

async function viewerAction(action, email, confirmMessage) {
  if (confirmMessage && !confirm(confirmMessage)) return
  try {
    renderViewers(await api(`/api/viewers/${action}`, { email }))
    showError("")
  } catch (e) {
    showError(e.message)
  }
}

async function addViewer(event) {
  event.preventDefault()
  const input = $("viewer-email")
  try {
    renderViewers(await api("/api/viewers/add", { email: input.value }))
    input.value = ""
    showError("")
  } catch (e) {
    showError(e.message)
  }
}

// ---------------------------------------------------------------------------
async function main() {
  try {
    me = await api("/api/me")
  } catch (e) {
    showError(e.message)
    return
  }
  $("me").textContent = `${me.email}（${me.role === "admin" ? "管理者" : "閲覧者"}）`

  renderMetrics()
  await loadServers()
  await Promise.all([loadMetrics(), loadLog(), loadStats()])
  setInterval(() => document.hidden || loadStats(), STATS_INTERVAL)
  // アクセスの集計は数秒かかるので、ほかの表示を待たせない
  loadAccess()
  setInterval(() => document.hidden || loadAccess(), ACCESS_INTERVAL)
  $("access-range").addEventListener("change", loadAccess)
  $("access-host").addEventListener("change", renderAccess)
  $("stats-server").addEventListener("change", loadStats)
  $("stats-all").addEventListener("change", renderStats)
  setInterval(() => document.hidden || loadMetrics(), METRICS_INTERVAL)
  for (const id of ["metric-server", "metric-range"]) $(id).addEventListener("change", loadMetrics)
  let resizeTimer = null
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => {
      renderMetrics()
      renderAccess()
    }, 150)
  })
  setInterval(() => document.hidden || loadServers(), SERVERS_INTERVAL)
  setInterval(() => document.hidden || !$("log-auto").checked || loadLog(), LOG_INTERVAL)

  for (const id of ["log-server", "log-limit", "log-hide-progress"]) $(id).addEventListener("change", loadLog)
  $("log-reload").addEventListener("click", loadLog)

  if (me.role === "admin") {
    $("admin").hidden = false
    $("viewer-form").addEventListener("submit", addViewer)
    $("audit").hidden = false
    loadAudit()
    setInterval(() => document.hidden || loadAudit(), AUDIT_INTERVAL)
    $("audit-range").addEventListener("change", loadAudit)
    $("audit-suspicious").addEventListener("change", renderAudit)
    await loadViewers()
    // 新しい申請に気づけるよう、定期的に読み直す
    setInterval(() => document.hidden || loadViewers(), VIEWERS_INTERVAL)
  }
}

main()

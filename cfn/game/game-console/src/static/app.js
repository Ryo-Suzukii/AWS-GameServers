"use strict"

const STATE_LABELS = { running: "起動中", pending: "起動処理中", stopping: "停止処理中", stopped: "停止中" }
const SERVERS_INTERVAL = 15000
const LOG_INTERVAL = 5000

const $ = (id) => document.getElementById(id)
let me = null
let servers = []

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

  const select = $("log-server")
  const current = select.value
  select.replaceChildren(...servers.map((s) => el("option", { value: s.name, textContent: s.displayName })))
  if (servers.some((s) => s.name === current)) select.value = current
  // 初回は起動中のサーバーのログを表示する
  else select.value = (servers.find((s) => s.state === "running") || servers[0] || {}).name || ""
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
function renderViewers({ admins, viewers }) {
  const rows = [
    ...admins.map((email) => el("tr", {}, [el("td", { textContent: email }), el("td", { textContent: "管理者" }), el("td", { textContent: "-" }), el("td")])),
    ...viewers.map((v) =>
      el("tr", {}, [
        el("td", { textContent: v.email }),
        el("td", { textContent: "閲覧者" }),
        el("td", { textContent: v.addedAt ? new Date(v.addedAt * 1000).toLocaleDateString() : "-" }),
        el("td", {}, [el("button", { className: "button danger small", type: "button", textContent: "削除", onclick: () => removeViewer(v.email) })]),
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

async function removeViewer(email) {
  if (!confirm(`${email} を閲覧者から削除しますか？`)) return
  try {
    renderViewers(await api("/api/viewers/remove", { email }))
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

  await loadServers()
  await loadLog()
  setInterval(() => document.hidden || loadServers(), SERVERS_INTERVAL)
  setInterval(() => document.hidden || !$("log-auto").checked || loadLog(), LOG_INTERVAL)

  for (const id of ["log-server", "log-limit", "log-hide-progress"]) $(id).addEventListener("change", loadLog)
  $("log-reload").addEventListener("click", loadLog)

  if (me.role === "admin") {
    $("admin").hidden = false
    $("viewer-form").addEventListener("submit", addViewer)
    await loadViewers()
  }
}

main()

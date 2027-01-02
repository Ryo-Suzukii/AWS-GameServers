"use strict"

// 自動ドア（手動）: 遊ぶ場面（画面と入力）。絵の部品は art.js（Art）、進行は sim.js（Sim）。

// ---------------------------------------------------------------------------
// Core: 画面と入力
// ---------------------------------------------------------------------------
const Core = (() => {
  const TAU = Art.TAU
  const INK = Art.INK
  const clamp = Sim.clamp
  const smooth = Sim.smooth
  const lerp = (a, b, t) => a + (b - a) * t
  const backOut = (t) => {
    const u = clamp(t, 0, 1) - 1
    return 1 + 2.9 * u * u * u + 1.9 * u * u
  }
  const SC = (z) => 1 / (1 + 2.3 * (1 - z))
  const params = new URLSearchParams(location.search)
  const BOT = params.get("bot") || ""
  const FIRST_SEED = 1
  const FAST = BOT && params.get("fast") === "1" ? 3 : 1
  // 自動で遊んだ回は、遊んだ回数にも、スタンプ帳にも数えない
  if (BOT && HG.config.game) HG.config.game.events = []
  const still = HG.env.reducedMotion

  let canvas, g, api, loop, stage
  let L = null
  let day = null
  let run = 0
  let time = 0
  let freeze = 0
  let shake = 0
  let hudPop = 0
  let enterPop = 0
  let hudIn = 0
  let settle = 1
  let lampOn = 0
  let matDip = 0
  let closeT = 0
  let impact = false
  let finished = false
  let hintKeep = false
  let wantBegin = false
  let stampOn = false
  let verdictId = "shudou"
  let lastTag = -1
  let kouninT = -1
  let gust = 0
  const ptr = { x: 0, y: 0, on: false, t: 0, off: 9, key: false }
  const mgr = { mode: "none", t: 0, x0: 0, y0: 0, h0: 0, level: 0, pop: 0, flinch: 0, greet: 0, say: "", sayT: 9 }
  let cap = null
  let capNext = null
  let banner = null
  let ween = 9
  const parts = []
  const boxesIn = []
  const pets = []
  const order = []
  const PO = Art.pose()
  let mgrLook, mgrCoat
  let T = {}
  // 描いておく絵（空、通り、夜のあかり、店の中、ドアの左右）
  let skyL, streetL, lightsL, shopL, leafA, leafB
  let lamps = []
  const fontCache = new Map()

  function F(size, weight) {
    const s = Math.round(size * 2) / 2
    const key = (weight || 800) * 1000 + s * 2
    let f = fontCache.get(key)
    if (!f) {
      f = HG.draw.font(s, weight || 800, "round")
      fontCache.set(key, f)
    }
    return f
  }

  // 季節の貼り紙。1 月 1 日〜15 日（日本時間）は、右の戸に「本年も手動です」を貼る。?season=newyear / ?season=none で確かめられる
  const SEASON = (() => {
    const asked = new URLSearchParams(location.search).get("season")
    if (asked === "newyear") return "newyear"
    if (asked) return ""
    const today = HG.day.parts()
    return today.m === 1 && today.d <= 15 ? "newyear" : ""
  })()

  function strings() {
    const t = api.t
    T = {
      bonk: t("hud.bonk"), nin: t("hud.nin"), inside: t("hud.inside"), came: t("hud.came"), sensor: t("sign.sensor"),
      auto: t("sign.auto"), manual: t("sign.manual"), hold: t("hint.hold"), keep: t("hint.keep"), open: t("banner.open"),
      close: t("banner.close"), ween: t("fx.ween"), peta: t("fx.peta"), samu: t("fx.samu"), menu: t("sign.menu"),
      judge: t("card.judge"), boss: t("tag.boss"), kounin: t("sign.kounin"), skip: t("hint.skip"), season: SEASON ? t(`sign.${SEASON}`) : "", prep: t("sign.prep"),
    }
    fontCache.clear()
  }

  // ---- 配置 ----
  function layout() {
    const fit = HG.fitCanvas(canvas)
    const w = fit.width
    const h = fit.height
    if (w < 10 || h < 10) return false
    if (L && L.w === w && L.h === h && L.dpr === fit.dpr) return true
    const hud = Math.max(h * 0.08, 58)
    const beam = Math.max(h * 0.05, 34)
    L = { w, h, dpr: fit.dpr, hud, beam, gt: hud + beam, gb: Math.round(h * 0.6), fx0: w * 0.06, fx1: w * 0.94, cx: w / 2, leaf: w * 0.27, post: Math.max(5, w * 0.018) }
    L.GH = L.gb - L.gt
    L.GW = L.fx1 - L.fx0
    L.hz = L.gt + L.GH * 0.3
    L.gy = L.gb - 8
    L.G = L.gy - L.hz
    L.HF = L.G * 0.9
    L.FW = w * 0.44
    L.u = Math.min(w / 390, h / 760)
    L.fs = clamp(w / 390, 0.9, 1.2)
    L.travel = w * 0.25
    L.matY = L.gb + (h - L.gb) * 0.3
    L.matH = Math.max(44, (h - L.gb) * 0.26)
    L.matW = w * 0.3
    L.mh = h * 0.235
    L.mx = w * 0.15
    L.my = h * 0.875
    L.ctop = h * 0.795
    return true
  }

  function mk(w, h) {
    const c = document.createElement("canvas")
    c.width = Math.max(1, Math.ceil(w * L.dpr))
    c.height = Math.max(1, Math.ceil(h * L.dpr))
    const x = c.getContext("2d")
    x.scale(L.dpr, L.dpr)
    x.lineJoin = "round"
    x.lineCap = "round"
    return [c, x]
  }

  function buildLayers() {
    Art.setBoil(5)
    const { w, h, fx0, fx1, gt, gb, cx, hz, G, GW, GH, FW, gy, post, hud } = L
    const rnd = HG.rng(77)
    const far = "#9a7b6c"

    // 空
    let c
    ;[skyL, c] = mk(GW, GH)
    c.translate(-fx0, -gt)
    const sky = c.createLinearGradient(0, gt, 0, hz + G * 0.3)
    sky.addColorStop(0, "#bfe4fa")
    sky.addColorStop(1, "#f1fbff")
    c.fillStyle = sky
    c.fillRect(fx0, gt, GW, GH)
    Art.style(1.2, 1.6, "#a9cbe0")
    const clouds = [[0.2, 0.19, 1], [0.66, 0.12, 0.8], [0.9, 0.24, 0.6]]
    for (let pass = 0; pass < 2; pass++) {
      clouds.forEach(([px, py, s], i) => {
        const x = fx0 + GW * px
        const y = gt + GH * py
        const r = 15 * L.u * s
        for (let q = 0; q < 3; q++) {
          Art.blobPath(c, x + (q - 1) * r * 1.1, y - (q === 1 ? r * 0.45 : 0), r * (q === 1 ? 1.15 : 0.9), r * (q === 1 ? 0.95 : 0.7), 200 + i * 5 + q)
          if (pass === 0) {
            c.strokeStyle = "#a9cbe0"
            c.lineWidth = 3
            c.stroke()
          } else {
            c.fillStyle = "#ffffff"
            c.fill()
          }
        }
      })
    }

    // 通り
    ;[streetL, c] = mk(GW, GH)
    c.translate(-fx0, -gt)
    const yFar = hz + G * 0.27
    const yRoad0 = hz + G * 0.345
    const yRoad1 = hz + G * 0.58
    const houses = ["#f9cfc6", "#cfe6f5", "#fbe6b3", "#d2ecd6", "#e1d5f3", "#fad9bd"]
    const roofs = ["#f0a59a", "#9cc4e0", "#efc56f", "#9dd0aa", "#b9a6de", "#f0b184"]
    const windows = []
    let x = fx0 - 12
    let i = 0
    Art.style(1.1, 2, far)
    while (x < fx1 + 10) {
      const bw = w * rnd.range(0.14, 0.2)
      const bh = G * rnd.range(0.5, 1.0)
      const top = yFar - bh
      if (i % 3 === 1) {
        c.beginPath()
        c.moveTo(x - 4, top + 2)
        c.lineTo(x + bw / 2, top - bw * 0.36)
        c.lineTo(x + bw + 4, top + 2)
        c.closePath()
        Art.paint(c, roofs[i % 6], 2)
        Art.blob(c, x + bw / 2, top - bw * 0.3, bw * 0.24, 6 * L.u, "#ffffff", 140 + i, 1.4)
      }
      Art.rrect(c, x, top, bw, bh + 6, 4, houses[i % 6], 100 + i, 2)
      if (i % 3 !== 1) Art.rrect(c, x - 3, top - 6 * L.u, bw + 6, 11 * L.u, 5, "#ffffff", 120 + i, 1.5)
      const nx = Math.max(2, Math.round(bw / (24 * L.u)))
      for (let r = 0; r < 4; r++) {
        for (let q = 0; q < nx; q++) {
          const wx = x + (bw * (q + 0.5)) / nx - 5 * L.u
          const wy = top + (16 + r * 27) * L.u
          if (wy > yFar - 20 * L.u) continue
          Art.rrect(c, wx, wy, 10 * L.u, 13 * L.u, 2, "#eef8ff", 160 + i * 9 + r * 3 + q, 1.3)
          windows.push([wx, wy, rnd.chance(0.62)])
        }
      }
      x += bw - 1
      i++
    }
    c.fillStyle = "#f7f2ea"
    c.fillRect(fx0, yFar, GW, yRoad0 - yFar + 1)
    // 木と街灯
    lamps = [[cx - w * 0.31, yFar + 5 * L.u, G * 0.4], [cx + w * 0.3, yFar + 5 * L.u, G * 0.4]]
    Art.style(1, 2, far)
    const tx = cx - w * 0.13
    Art.wline(c, tx, yFar + 6 * L.u, tx, yFar - G * 0.16, 180, 3.5 * L.u, "#b98f72")
    Art.blob(c, tx, yFar - G * 0.24, G * 0.1, G * 0.11, "#cfe9cf", 181, 2)
    Art.blob(c, tx, yFar - G * 0.31, G * 0.075, G * 0.04, "#ffffff", 182, 1.3)
    for (const [lx, ly, lh] of lamps) {
      Art.wline(c, lx, ly, lx, ly - lh, 183, 2.6 * L.u, far)
      Art.blob(c, lx, ly - lh, 6 * L.u, 7 * L.u, "#fff7d6", 184, 1.8)
    }
    // 車道と横断歩道
    c.fillStyle = "#dedae8"
    c.fillRect(fx0, yRoad0, GW, yRoad1 - yRoad0)
    c.fillStyle = "#ffffff"
    for (let k = 0; k < 4; k++) {
      const y0 = lerp(yRoad0, yRoad1, (k + 0.18) / 4)
      const y1 = lerp(yRoad0, yRoad1, (k + 0.72) / 4)
      const h0 = FW * 0.42 * ((y0 - hz) / G)
      const h1 = FW * 0.42 * ((y1 - hz) / G)
      c.beginPath()
      c.moveTo(cx - h0, y0)
      c.lineTo(cx + h0, y0)
      c.lineTo(cx + h1, y1)
      c.lineTo(cx - h1, y1)
      c.closePath()
      c.fill()
    }
    Art.wline(c, fx0, yRoad0, fx1, yRoad0, 190, 2, "#c9bfc9")
    // 手前の歩道
    c.fillStyle = "#f8f3eb"
    c.fillRect(fx0, yRoad1, GW, gb - yRoad1)
    Art.wline(c, fx0, yRoad1, fx1, yRoad1, 191, 2.4, "#c9bfc9")
    for (const xx of [-1.5, -0.9, -0.3, 0.3, 0.9, 1.5]) Art.wline(c, cx + xx * FW * SC(0.56), yRoad1, cx + xx * FW * 1.02, gb, 192, 1.3, "#e9dfd2")
    Art.wline(c, fx0, hz + G * 0.78, fx1, hz + G * 0.78, 193, 1.3, "#e9dfd2")
    Art.style(1.2, 1.6, "#b9cfdc")
    Art.blob(c, fx0 + GW * 0.02, gb - 4, GW * 0.12, 15 * L.u, "#ffffff", 194)
    Art.blob(c, fx1 - GW * 0.01, gb - 4, GW * 0.1, 19 * L.u, "#ffffff", 195)
    // センサーの範囲（点線の半円）。足がこの線に乗ったら押せば間に合う
    c.setLineDash([9 * L.u, 8 * L.u])
    c.beginPath()
    c.ellipse(cx, gy + 3, FW * 0.83, gy + 3 - (hz + G * SC(0.8)), 0, Math.PI, TAU)
    c.strokeStyle = "#ee9c88"
    c.lineWidth = 3 * L.u
    c.stroke()
    c.setLineDash([])
    // メニューの立て看板
    Art.style(1, 2.2, INK)
    const bs = SC(0.9)
    const bx = cx + 1.0 * FW * bs
    const by = hz + G * bs
    const bh = L.HF * 0.36
    const bw = L.HF * 0.26
    Art.wline(c, bx - bw * 0.42, by, bx - bw * 0.3, by - bh, 196, 3 * L.u, "#b98a62")
    Art.wline(c, bx + bw * 0.42, by, bx + bw * 0.3, by - bh, 197, 3 * L.u, "#b98a62")
    Art.rrect(c, bx - bw / 2, by - bh * 1.02, bw, bh * 0.82, 4, "#fff8e8", 198, 2.2)
    c.fillStyle = "#e0806c"
    c.font = F(Math.max(7, bw * 0.24), 800)
    c.textAlign = "center"
    c.textBaseline = "middle"
    c.fillText(T.menu, bx, by - bh * 0.86)
    for (let k = 0; k < 3; k++) Art.wline(c, bx - bw * 0.32, by - bh * (0.68 - k * 0.14), bx + bw * (0.3 - k * 0.08), by - bh * (0.68 - k * 0.14), 199 + k, 1.6, "#c9a98f")
    // 日よけ（しま模様）
    const n = 8
    const sw = GW / n
    Art.style(0.8, 2.2, INK)
    for (let k = 0; k < n; k++) {
      const col = k % 2 ? "#fff8ec" : "#f7aaa0"
      const x0 = fx0 + k * sw
      c.beginPath()
      c.moveTo(x0, gt)
      c.lineTo(x0 + sw, gt)
      c.lineTo(x0 + sw, gt + 14 * L.u)
      c.quadraticCurveTo(x0 + sw / 2, gt + 32 * L.u, x0, gt + 14 * L.u)
      c.closePath()
      Art.paint(c, col, 2.2)
    }

    // 夜のあかり
    ;[lightsL, c] = mk(GW, GH)
    c.translate(-fx0, -gt)
    const srnd = HG.rng(5)
    for (let k = 0; k < 26; k++) {
      const sx = fx0 + GW * srnd()
      const sy = gt + 30 * L.u + (hz - gt) * 0.9 * srnd()
      const r = (1 + srnd() * 1.8) * L.u
      c.fillStyle = k % 4 ? "#fffbe6" : "#ffe9a8"
      c.beginPath()
      c.moveTo(sx, sy - r * 2)
      c.quadraticCurveTo(sx, sy, sx + r * 2, sy)
      c.quadraticCurveTo(sx, sy, sx, sy + r * 2)
      c.quadraticCurveTo(sx, sy, sx - r * 2, sy)
      c.quadraticCurveTo(sx, sy, sx, sy - r * 2)
      c.fill()
    }
    const mx = fx1 - GW * 0.2
    const my = gt + GH * 0.2
    c.fillStyle = "#fff3bf"
    c.beginPath()
    c.arc(mx, my, 15 * L.u, 0, TAU)
    c.fill()
    c.globalCompositeOperation = "destination-out"
    c.beginPath()
    c.arc(mx + 7 * L.u, my - 4 * L.u, 12 * L.u, 0, TAU)
    c.fill()
    c.globalCompositeOperation = "source-over"
    for (const [wx, wy, lit] of windows) {
      if (!lit) continue
      c.fillStyle = "rgba(255,226,130,0.28)"
      c.fillRect(wx - 3 * L.u, wy - 3 * L.u, 16 * L.u, 19 * L.u)
      c.fillStyle = "#ffe07a"
      c.fillRect(wx, wy, 10 * L.u, 13 * L.u)
    }
    for (const [lx, ly, lh] of lamps) {
      const glow = c.createRadialGradient(lx, ly - lh, 2, lx, ly - lh, G * 0.3)
      glow.addColorStop(0, "rgba(255,236,170,0.75)")
      glow.addColorStop(1, "rgba(255,236,170,0)")
      c.fillStyle = glow
      c.fillRect(lx - G * 0.3, ly - lh - G * 0.3, G * 0.6, G * 0.6)
      c.fillStyle = "#fff6cf"
      c.beginPath()
      c.arc(lx, ly - lh, 5.5 * L.u, 0, TAU)
      c.fill()
    }
    // 店のあかりが歩道に落ちる
    const spill = c.createLinearGradient(0, gb, 0, hz + G * 0.6)
    spill.addColorStop(0, "rgba(255,226,165,0.5)")
    spill.addColorStop(1, "rgba(255,226,165,0)")
    c.fillStyle = spill
    c.beginPath()
    c.moveTo(cx - FW * 0.95, gb)
    c.lineTo(cx + FW * 0.95, gb)
    c.lineTo(cx + FW * 0.5, hz + G * 0.6)
    c.lineTo(cx - FW * 0.5, hz + G * 0.6)
    c.closePath()
    c.fill()

    // 店の中（ガラスの部分は穴）
    ;[shopL, c] = mk(w, h)
    c.fillStyle = "#fff3e0"
    c.fillRect(0, 0, w, gb)
    c.fillStyle = "rgba(249,214,180,0.3)"
    for (let sx = 2; sx < w; sx += 15) c.fillRect(sx, 0, 6, gb)
    c.fillStyle = "#f4d8ae"
    c.fillRect(0, gb, w, h - gb)
    Art.style(1.2, 2, "#ddb98a")
    const rows = [0, 0.13, 0.3, 0.52, 0.8, 1.15]
    for (let r = 1; r < rows.length; r++) {
      const y0 = gb + (h - gb) * rows[r - 1]
      const y1 = gb + (h - gb) * rows[r]
      Art.wline(c, 0, y1, w, y1, 210 + r, 2, "#ddb98a")
      for (let q = 0; q < 4; q++) {
        const px = w * ((q + (r % 2 ? 0.3 : 0.8)) / 4)
        Art.wline(c, px, y0, px, y1, 220 + r * 5 + q, 1.6, "#e3c193")
      }
    }
    c.clearRect(fx0 + post, gt + 3, GW - post * 2, GH - 5)
    // 左右のはめ殺しのガラスのつや
    c.fillStyle = "rgba(255,255,255,0.2)"
    for (const sx of [fx0 + post + 6, fx1 - post - 6 - w * 0.05]) {
      c.beginPath()
      c.moveTo(sx, gt + GH * 0.42)
      c.lineTo(sx + w * 0.05, gt + GH * 0.3)
      c.lineTo(sx + w * 0.05, gt + GH * 0.4)
      c.lineTo(sx, gt + GH * 0.52)
      c.closePath()
      c.fill()
    }
    Art.style(1.1, 2.6, INK)
    // 柱、鴨居、敷居
    Art.rrect(c, cx - L.leaf - 2, gt, 4, GH, 2, "#f1dcc0", 304, 1.4)
    Art.rrect(c, cx + L.leaf - 2, gt, 4, GH, 2, "#f1dcc0", 305, 1.4)
    Art.rrect(c, fx0 - post * 0.6, gt - 3, post * 1.6, GH + 6, 3, "#e2b383", 301)
    Art.rrect(c, fx1 - post, gt - 3, post * 1.6, GH + 6, 3, "#e2b383", 302)
    Art.rrect(c, fx0 - 10, gb - 3, GW + 20, 10, 4, "#dcd3cc", 303)
    Art.rrect(c, fx0 - 10, hud + 2, GW + 20, gt - hud + 2, 7, "#e8be8e", 300)
    Art.wline(c, fx0 + 4, hud + L.beam * 0.72, fx0 + GW * 0.2, hud + L.beam * 0.7, 306, 1.4, "#d6a773")
    Art.wline(c, fx1 - GW * 0.3, hud + L.beam * 0.3, fx1 - GW * 0.12, hud + L.beam * 0.3, 307, 1.4, "#d6a773")
    // センサーの箱
    c.font = F(11.5 * L.fs, 800)
    const label = T.sensor
    const sbw = c.measureText(label).width + 40 * L.fs
    L.sbx = cx - sbw / 2
    L.sbw = sbw
    Art.rrect(c, L.sbx, hud + 6, sbw, L.beam - 9, 9, "#f6effa", 310, 2.4)
    c.fillStyle = INK
    c.textAlign = "left"
    c.textBaseline = "middle"
    c.fillText(label, L.sbx + 29 * L.fs, hud + 2 + L.beam / 2 + 0.5)
    // 時計と来店の札
    L.ckw = 58 * L.fs
    L.ckx = fx1 - L.ckw - 4
    Art.rrect(c, L.ckx, hud + 7, L.ckw, L.beam - 11, 7, "#fffaf0", 311, 2.2)
    L.cmw = 66 * L.fs
    L.cmx = fx0 + 4
    Art.rrect(c, L.cmx, hud + 7, L.cmw, L.beam - 11, 7, "#fffaf0", 312, 2.2)

    // ドア（左右）
    const lw = L.leaf
    const lh = GH - 4
    const makeLeaf = (withNote, seed) => {
      const [cv, q] = mk(lw + 4, lh)
      q.translate(2, 0)
      q.fillStyle = "rgba(214,238,255,0.2)"
      q.fillRect(0, 0, lw, lh)
      q.fillStyle = "rgba(255,255,255,0.26)"
      q.beginPath()
      q.moveTo(lw * 0.12, lh * 0.56)
      q.lineTo(lw * 0.62, lh * 0.36)
      q.lineTo(lw * 0.62, lh * 0.43)
      q.lineTo(lw * 0.12, lh * 0.63)
      q.closePath()
      q.fill()
      q.beginPath()
      q.moveTo(lw * 0.3, lh * 0.68)
      q.lineTo(lw * 0.8, lh * 0.48)
      q.lineTo(lw * 0.8, lh * 0.51)
      q.lineTo(lw * 0.3, lh * 0.71)
      q.closePath()
      q.fill()
      Art.style(0.9, 2.2, INK)
      // 枠のないガラス戸。上下の桟と、細いふちだけ
      q.strokeStyle = "rgba(107,74,60,0.55)"
      q.lineWidth = 1.8
      q.strokeRect(1, 0, lw - 2, lh)
      q.strokeStyle = "rgba(255,255,255,0.7)"
      q.lineWidth = 1.2
      q.strokeRect(3, 0, lw - 6, lh)
      // 合わせ目の側のふちは、開きぐあいが読めるように少し太くする
      const mx = withNote ? lw - 1.6 : 1.6
      q.strokeStyle = INK
      q.lineWidth = 3.2
      q.beginPath()
      q.moveTo(mx, 0)
      q.lineTo(mx, lh)
      q.stroke()
      Art.rrect(q, 0, -4, lw, 12 * L.u + 4, 3, "#fbf1df", seed, 2.2)
      Art.rrect(q, 0, lh - 18 * L.u, lw, 16 * L.u, 4, "#f5e3c8", seed + 1, 2.2)
      // 「自動ドア」のシール
      const sy = lh * 0.105
      const sh = Math.max(20, lh * 0.076)
      const sw2 = lw * 0.8
      Art.rrect(q, (lw - sw2) / 2, sy, sw2, sh, 5, "#6cc0b6", seed + 2, 2.2)
      q.fillStyle = "#ffffff"
      q.textAlign = "center"
      q.textBaseline = "middle"
      HG.draw.fitText(q, T.auto, lw / 2, sy + sh / 2 + 1, sw2 - 10, sh * 0.62, { weight: 900, family: "round" })
      if (withNote) {
        // 手書きの「（手動）」の紙。幅は画面の 23%
        const nw = Math.min(lw - 8, w * 0.235)
        const nh = Math.max(28, lh * 0.108)
        q.save()
        q.translate(lw / 2, sy + sh + 5 + nh / 2)
        q.rotate(-0.045)
        q.fillStyle = "rgba(107,74,60,0.16)"
        q.fillRect(-nw / 2 + 2, -nh / 2 + 3, nw, nh)
        Art.rrect(q, -nw / 2, -nh / 2, nw, nh, 2, "#fffbea", seed + 3, 1.8)
        q.fillStyle = INK
        q.textAlign = "center"
        q.textBaseline = "middle"
        const fsz = HG.draw.fitText(q, T.manual, 0.6, 1.6, nw - 10, nh * 0.66, { weight: 900, family: "round" })
        q.font = F(fsz, 900)
        q.fillText(T.manual, -0.5, 0.8)
        q.fillStyle = "rgba(246,212,120,0.85)"
        q.save()
        q.translate(-nw * 0.34, -nh / 2)
        q.rotate(-0.5)
        q.fillRect(-9, -4, 18, 8)
        q.restore()
        q.translate(nw * 0.36, -nh / 2)
        q.rotate(0.45)
        q.fillRect(-9, -4, 18, 8)
        q.restore()
      } else if (T.season) {
        // 季節の貼り紙（小さめの紙を、テープ 1 枚で）
        const nw = Math.min(lw - 6, w * 0.235)
        const nh = Math.max(20, lh * 0.07)
        q.save()
        q.translate(lw / 2, sy + sh + 5 + nh / 2)
        q.rotate(0.035)
        q.fillStyle = "rgba(107,74,60,0.16)"
        q.fillRect(-nw / 2 + 2, -nh / 2 + 3, nw, nh)
        Art.rrect(q, -nw / 2, -nh / 2, nw, nh, 2, "#fffbea", seed + 4, 1.6)
        q.fillStyle = "#d9523e"
        q.textAlign = "center"
        q.textBaseline = "middle"
        HG.draw.fitText(q, T.season, 0, 1, nw - 8, nh * 0.6, { weight: 900, family: "round", min: 7 })
        q.fillStyle = "rgba(246,212,120,0.85)"
        q.translate(0, -nh / 2)
        q.rotate(-0.12)
        q.fillRect(-9, -4, 18, 8)
        q.restore()
      }
      return cv
    }
    leafA = makeLeaf(true, 320)
    leafB = makeLeaf(false, 330)
    for (const list of [day.prints, day.extras]) for (const p of list) p.cv = null
  }

  // ---- ガラスに残る跡 ----
  function printCanvas(p) {
    const H = L.HF * p.s
    const cw = H * 1.3
    const ch = H * 1.02 + 6
    const [cv, c] = mk(cw, ch)
    const look = Art.look(p.k === "spread" ? "runner" : p.k, p.a || 0, p.b || 0)
    const P = Art.printPose(PO, p.k, H, look)
    P.x = cw / 2
    P.y = ch - 3
    if (p.k === "kid") {
      P.sx = 1.14
      P.sy = 0.9
    }
    // ずり落ちたあと
    c.strokeStyle = "rgba(255,255,255,0.3)"
    c.lineCap = "round"
    c.lineWidth = H * 0.1
    if (p.k !== "kid" && p.k !== "courier") {
      const hy = ch - 3 - H * 0.745 * P.sy
      for (const dx of [-0.3 * 1.28, 0.3 * 1.28]) {
        c.beginPath()
        c.moveTo(cw / 2 + dx * H, hy)
        c.lineTo(cw / 2 + dx * H, hy + H * 0.13)
        c.stroke()
      }
      c.lineWidth = H * 0.16
      c.beginPath()
      c.moveTo(cw / 2, hy + H * 0.05)
      c.lineTo(cw / 2, hy + H * 0.2)
      c.stroke()
    }
    Art.figure(c, P)
    p.cv = cv
    p.cw = cw
    p.ch = ch
    return cv
  }

  function drawPrint(p, off, shx, alpha, grow) {
    const cv = p.cv || printCanvas(p)
    const x = L.cx + p.x * L.FW - p.cw / 2
    const y = L.gy - p.ch + 3
    const split = clamp(L.cx - x, 0, p.cw)
    const k = L.dpr
    g.globalAlpha = alpha
    const e = grow || 0
    if (split > 0.5) g.drawImage(cv, 0, 0, split * k, cv.height, x - off + shx - e, y - e, split + e, p.ch + e * 2)
    if (split < p.cw - 0.5) g.drawImage(cv, split * k, 0, cv.width - split * k, cv.height, x + split + off + shx, y - e, p.cw - split + e, p.ch + e * 2)
    g.globalAlpha = 1
  }

  // 番号の札（閉店の場面では、ひとつずつ出し直す）
  function drawTags(d, off, shx) {
    const n = d.prints.length
    const gap = n ? Math.min(0.13, 0.85 / n) : 0
    for (let i = 0; i < n; i++) {
      const p = d.prints[i]
      let k = backOut((d.now - p.born - 0.62) / 0.22)
      if (d.phase === "closing" && closeT > 0.4) k = backOut((closeT - 1.0 - i * gap) / 0.2)
      if (k <= 0) continue
      tagPos(p, off, d.prints, i)
      if (PT.x < L.fx0 + 8 || PT.x > L.fx1 - 8) continue
      // 激突の瞬間は、その近くにある札も薄くする（新しくつぶれた顔に札がかぶらないように）
      const fade = Math.min(p.dk === undefined ? 1 : p.dk, p.tk === undefined ? 1 : p.tk)
      if (fade < 1) g.globalAlpha = fade
      Art.tag(g, PT.x + shx, PT.y, 11.5 * L.fs, p.n, k)
      g.globalAlpha = 1
    }
  }

  // 札の位置。跡の胸のあたりの横に置く。左右と段は、先に置いた札と重ならないように 1 回だけ決めて覚えておく
  function tagPos(p, off, prints, i) {
    const r = 11.5 * L.fs
    // 段の間は、札 1 個ぶんより少し広く。背の低い画面（横長など）では、ガラスからはみ出さないように詰める
    const step = Math.min(25 * L.fs, L.HF * 0.15)
    const y0 = L.gy - L.HF * 0.6
    if (p.row === undefined) {
      const placed = []
      for (let j = 0; j < i; j++) {
        const q = prints[j]
        if (q.row !== undefined) placed.push({ x: L.cx + q.x * L.FW + L.HF * q.s * 0.34 * q.side, y: Math.min(L.gy - r - 4, y0 + q.row * step) })
      }
      const spot = Art.tagPlace(placed, L.cx + p.x * L.FW, L.HF * p.s * 0.34, y0, step, 4, r, (p.n >> 1) % 4, p.n % 2 ? 1 : -1, L.fx0 + r + 4, L.fx1 - r - 4, L.gy - r - 4)
      p.row = spot.row
      p.side = spot.side
    }
    const tx = L.cx + p.x * L.FW + L.HF * p.s * 0.34 * p.side
    PT.x = tx + (tx >= L.cx ? off : -off)
    PT.y = Math.min(L.gy - r - 4, y0 + p.row * step)
  }
  const PT = { x: 0, y: 0 }

  // ---- 字幕 ----
  function caption(text) {
    g.font = F(15 * L.fs, 800)
    const full = g.measureText(text).width
    const max = L.w * 0.74
    // 長い字幕は、文言の側で切れ目（\n）を決めてある。それ以外は、幅に収まらなければ 2 行に分ける
    const lines = text.includes("\n") ? HG.draw.wrap(g, text, max) : HG.draw.wrap(g, text, full > max ? Math.max(full * 0.56, L.w * 0.5) : max)
    let width = 0
    for (const line of lines) width = Math.max(width, g.measureText(line).width)
    const item = { lines, width, t: 0, dur: 1.25 + (lines.length > 1 ? 0.55 : 0) + Math.min(0.4, text.length * 0.012), tilt: (Art.jit(text.length, 3) * 0.02) }
    if (cap && cap.t < 0.45) capNext = item
    else {
      cap = item
      capNext = null
    }
  }

  function addPart(kind, x, y, vx, vy, life, r) {
    if (parts.length >= 70) return
    parts.push({ kind, x, y, vx, vy, life, max: life, r, seed: parts.length * 7 + 1 })
  }

  // ---- 進行 ----
  function press(on, soft) {
    if (!day || finished) return
    if (day.phase === "closing") {
      if (on && run > 1 && closeT > 0.5) closeT = Math.max(closeT, 9)
      return
    }
    // 自動で遊んでいる最中でも、画面にさわったら、そこからは自分で操作できる（細工したリンクで操作を奪われないように）
    if (day.bot && day.phase === "day") {
      if (!on) return
      day.bot = ""
    }
    if (!on && day.phase === "attract" && !day.begun && day.now - day.pressAt < 0.3 && !hintKeep) {
      hintKeep = true
      // 案内の文が変わる（長くなることがある）ので、リンクとの重なりを見直す
      placeHelp()
    }
    Sim.setHeld(day, on, soft)
  }

  // 振動は、一度でも画面にさわったあとでだけ使える
  let touched = false
  function buzz(ms) {
    if (touched) HG.buzz(ms)
  }

  function sfx(name) {
    const S = HG.sfx
    if (name === "open") S.play({ wave: "noise", f: [500, 2200], t: 0.16, v: 0.1 })
    else if (name === "shut") S.play([{ wave: "noise", f: [1600, 500], t: 0.1, v: 0.06 }, { wave: "sine", f: [130, 70], t: 0.09, v: 0.22 }])
    else if (name === "bonk") S.play([{ wave: "sine", f: [190, 70], t: 0.18, v: 0.55 }, { wave: "noise", f: [300, 120], t: 0.08, v: 0.2, filter: "lowpass" }, { wave: "sine", f: [520, 1150], t: 0.09, v: 0.13, at: 0.2 }, { wave: "sine", f: [1150, 760], t: 0.13, v: 0.11, at: 0.29 }])
    else if (name === "squeak") S.play({ wave: "sine", f: [760, 430], t: 0.34, v: 0.07 })
    else if (name === "chime") S.play([{ wave: "sine", f: 988, t: 0.22, v: 0.14 }, { wave: "sine", f: 740, t: 0.34, v: 0.14, at: 0.17 }])
    else if (name === "coo") S.play([{ wave: "sine", f: [430, 370], t: 0.12, v: 0.16 }, { wave: "sine", f: [390, 300], t: 0.22, v: 0.16, at: 0.15 }])
    else if (name === "peck") S.play({ wave: "square", f: 1500, t: 0.03, v: 0.06 })
    else if (name === "thud") S.play({ wave: "sine", f: [150, 90], t: 0.1, v: 0.25 })
    else if (name === "pop") S.play({ wave: "sine", f: [620, 880], t: 0.06, v: 0.12 })
    else if (name === "stamp") S.play([{ wave: "sine", f: [140, 55], t: 0.2, v: 0.5 }, { wave: "noise", f: [900, 200], t: 0.07, v: 0.15, filter: "lowpass" }])
    else if (name === "wind") S.play({ wave: "noise", f: [400, 900], t: 0.5, v: 0.05 })
  }

  function handle(ev) {
    const v = ev.v
    switch (ev.type) {
      case "say":
        caption(api.t(ev.key, { n: ev.n }))
        break
      case "bonk": {
        freeze = 0.12
        if (!still) shake = 1
        if (v.n > 0) hudPop = 1
        sfx("bonk")
        buzz(30)
        mgr.flinch = 0.6
        const sc = SC(1)
        const hx = L.cx + v.x * L.FW * sc
        const hy = L.gy - L.HF * v.size * 0.72
        for (let i = 0; i < 6; i++) {
          const a = -Math.PI * (0.1 + 0.16 * i)
          addPart("star", hx + Math.cos(a) * L.HF * 0.34, hy + Math.sin(a) * L.HF * 0.3, Math.cos(a) * 60, Math.sin(a) * 60, 0.34, 7 * L.u)
        }
        addPart("peta", hx + L.HF * 0.3, hy - L.HF * 0.24, 8, -26, 0.75, 0)
        break
      }
      case "print":
        sfx("squeak")
        break
      case "enter":
        if (v.kind !== "pigeon") {
          sfx("chime")
          if (v.kind !== "manager" && day.phase === "day") {
            enterPop = 1
            mgr.greet = 0.7
          }
        }
        if (ev.key === "jam") {
          v.jam = true
          for (let i = 0; i < 3; i++) boxesIn.push({ t: -0.18 * i - 0.1, x0: L.cx, y0: L.gy - L.HF * (0.4 + i * 0.14), x1: L.w * (i === 2 ? 0.75 : 0.705 + 0.09 * i), y1: L.matY + L.matH * 0.62 - (i === 2 ? L.HF * 0.2 : 0), i })
        }
        break
      case "pinch": {
        sfx("thud")
        buzz(15)
        const off = day.W * L.travel
        const py = L.gy - L.HF * v.size * 0.5
        for (const sgn of [-1, 1]) {
          for (let i = 0; i < 3; i++) addPart("star", L.cx + sgn * (off + 6), py + (i - 1) * L.HF * 0.12, sgn * 70, (i - 1) * 40, 0.3, 6 * L.u)
        }
        break
      }
      case "wind":
        gust = 1
        mgr.say = T.samu
        mgr.sayT = 0
        sfx("wind")
        break
      case "shut":
        settle = 0
        sfx("shut")
        break
      case "press":
        sfx("open")
        break
      case "ween":
        ween = 0
        break
      case "peck":
        v.peckT = time
        sfx("peck")
        break
      case "kidpress":
        sfx("pop")
        break
      case "pigeon-in":
        sfx("coo")
        pets.push({ x: L.cx + v.x * L.FW, y: L.gb + 14, tx: L.cx + (pets.length - 2) * L.w * 0.11 + L.w * 0.16, ty: L.matY + L.matH + 14 + (pets.length % 2) * 16, dir: 1, wait: 0, seed: 50 + pets.length * 9 })
        break
      case "mgr-in":
        mgr.mode = "walk"
        mgr.t = 0
        mgr.x0 = L.cx + v.x * L.FW
        mgr.y0 = L.gy + L.h * 0.035
        mgr.h0 = L.HF * 1.1
        break
      case "begin":
        wantBegin = true
        break
      case "close":
        closeT = 0
        stampOn = false
        lastTag = -1
        banner = { text: T.close, t: 0, dur: 1.1 }
        if (!(kouninT >= 0 && kouninT < 1.5)) cap = capNext = null
        sfx("chime")
        break
      case "kounin":
        kouninT = 0
        break
    }
  }

  function update(dt) {
    time += dt
    if (!day || !L || finished) return
    // ぶつかった瞬間は、絵を少し止める
    if (freeze > 0) {
      freeze -= dt
      return
    }
    for (let i = 0; i < FAST; i++) Sim.step(day, dt)
    const evs = day.events
    if (evs.length) {
      for (let i = 0; i < evs.length; i++) handle(evs[i])
      evs.length = 0
    }
    if (wantBegin) {
      wantBegin = false
      api.begin()
    }
    const d = day
    shake = Math.max(0, shake - dt * 3.2)
    hudPop = Math.max(0, hudPop - dt * 2.6)
    enterPop = Math.max(0, enterPop - dt * 3)
    settle = Math.min(1, settle + dt / 0.2)
    gust = Math.max(0, gust - dt * 1.2)
    lampOn += ((d.held ? 1 : 0) - lampOn) * Math.min(1, dt * 22)
    matDip += ((d.held ? 1 : 0) - matDip) * Math.min(1, dt * 30)
    if (d.phase !== "attract") hudIn = Math.min(1, hudIn + dt * 2.5)
    ween += dt
    if (d.held) {
      ptr.t += dt
      ptr.off = 0
    } else {
      ptr.off += dt
      if (ptr.off > 0.25) ptr.t = 0
    }
    if (cap) {
      cap.t += dt
      if (cap.t >= cap.dur || (capNext && cap.t > 0.5)) {
        cap = capNext
        capNext = null
      }
    }
    if (banner) {
      banner.t += dt
      if (banner.t >= banner.dur) banner = null
    }
    if (kouninT >= 0) kouninT += dt

    // 店長
    mgr.flinch = Math.max(0, mgr.flinch - dt)
    mgr.greet = Math.max(0, mgr.greet - dt)
    mgr.pop = Math.max(0, mgr.pop - dt * 2.5)
    mgr.sayT += dt
    if (mgr.mode === "walk") {
      mgr.t += dt
      if (mgr.t >= 1.3) mgr.mode = "counter"
    }
    if (d.phase === "day" && mgr.mode === "none" && !d.visitors.some((v) => v.kind === "manager")) mgr.mode = "counter"
    // ぶつかった瞬間は、その近くの古い跡を薄くして、つぶれた顔が見えるようにする（すぐ薄くなり、ゆっくり戻る）
    let hitX = null
    let hitN = -1
    for (const v of d.visitors) {
      if (v.state === "bonk" || (v.state === "slide" && v.st < 0.42)) {
        hitX = v.x
        hitN = v.n
      }
    }
    for (const list of [d.prints, d.extras]) {
      for (const q of list) {
        const other = hitX !== null && (q.n === 0 || q.n !== hitN)
        const target = other && Math.abs(q.x - hitX) < 0.4 ? 0.22 : 1
        const now = q.dk === undefined ? 1 : q.dk
        q.dk = now + (target - now) * Math.min(1, dt * (target < now ? 30 : 4))
        // 番号の札は、跡の横に離して置いてあるので、札そのものの位置で決める
        const tagX = q.side === undefined ? q.x : q.x + (L.HF * q.s * 0.34 * q.side) / L.FW
        const tagTarget = other && Math.abs(tagX - hitX) < 0.4 ? 0.22 : 1
        const tagNow = q.tk === undefined ? 1 : q.tk
        q.tk = tagNow + (tagTarget - tagNow) * Math.min(1, dt * (tagTarget < tagNow ? 30 : 4))
      }
    }
    impact = hitX !== null
    if (d.phase === "day") {
      const temp = d.temp
      const lv = temp <= 0 ? 4 : temp < 5 ? 3 : temp < 10 ? 2 : temp < 15 ? 1 : 0
      if (lv > mgr.level || temp > [99, 16.5, 11.5, 6.5, 1.5][mgr.level]) {
        if (lv > mgr.level && mgr.sayT > 2.5) {
          mgr.say = T.samu
          mgr.sayT = 0
        }
        mgr.level = lv
        mgr.pop = 1
        if (lv >= 2) sfx("pop")
      }
    }

    // 風と雪（ドアが開いている間、すきまから吹きこむ）
    if (d.W > 0.2 && d.phase !== "attract" && !still) {
      const off = d.W * L.travel
      if (Math.random() < dt * (10 * d.W + gust * 30)) {
        const sx = L.cx + (Math.random() * 2 - 1) * off * 0.8
        if (Math.random() < 0.55) addPart("wind", sx, L.gt + L.GH * (0.35 + Math.random() * 0.6), (Math.random() - 0.5) * 80, 60 + Math.random() * 80, 0.7, 14 + Math.random() * 12)
        else addPart("snow", sx, L.gt + L.GH * (0.3 + Math.random() * 0.5), (Math.random() - 0.5) * 60, 50 + Math.random() * 50, 1.3, 2 + Math.random() * 2)
      }
    }
    for (const v of d.visitors) {
      if (v.kind === "runner" && v.state === "approach" && !still && Math.random() < dt * 22) {
        const sc = SC(v.z)
        addPart("dust", L.cx + v.x * L.FW * sc + (Math.random() - 0.5) * 20 * sc, L.hz + L.G * sc, (Math.random() - 0.5) * 30, -18, 0.45, 9 * sc * L.u)
      }
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]
      p.life -= dt
      if (p.life <= 0) {
        parts.splice(i, 1)
        continue
      }
      p.x += p.vx * dt
      p.y += p.vy * dt
      if (p.kind === "snow") p.vx += Math.sin(time * 5 + p.seed) * 60 * dt
    }
    for (const b of boxesIn) b.t = Math.min(1, b.t + dt * 2.2)
    for (const p of pets) {
      p.wait -= dt
      const dx = p.tx - p.x
      const dy = p.ty - p.y
      const dist = Math.hypot(dx, dy)
      if (dist > 2) {
        const sp = Math.min(dist, 46 * dt)
        p.x += (dx / dist) * sp
        p.y += (dy / dist) * sp
        p.dir = dx >= 0 ? 1 : -1
        p.moving = true
      } else {
        p.moving = false
        if (p.wait <= 0) {
          p.wait = 1.5 + Math.random() * 2.5
          if (Math.random() < 0.6) {
            p.tx = clamp(p.tx + (Math.random() - 0.5) * L.w * 0.3, L.w * 0.42, L.w * 0.9)
            p.ty = clamp(p.ty + (Math.random() - 0.5) * 30, L.matY + L.matH + 6, L.h * 0.86)
          }
        }
      }
    }

    // 閉店の場面
    if (d.phase === "closing") {
      closeT += dt
      const n = d.prints.length
      const gap = n ? Math.min(0.13, 0.85 / n) : 0
      const shown = clamp(Math.floor((closeT - 1.0) / (gap || 1)) + 1, 0, n)
      if (closeT >= 1.0 && shown - 1 > lastTag) {
        lastTag = shown - 1
        sfx("pop")
      }
      if (!stampOn && closeT >= 2.0) {
        stampOn = true
        verdictId = Sim.result(d).verdict
        sfx("stamp")
        buzz(25)
      }
      if (closeT >= 3.0) finish()
    }
  }

  function finish() {
    if (finished) return
    finished = true
    const result = Sim.result(day)
    if (BOT) result.auto = true
    else HG.store.set("days", (HG.store.get("days", 0) || 0) + 1)
    loop.stop()
    api.finish(result)
  }

  // ---- 人の描き方（状態 → ポーズ） ----
  function dancePose(P, t, H) {
    const wv = Math.sin(t * 15)
    const droop = clamp((t - 1.75) / 0.65, 0, 1)
    P.arms = 1
    P.lhx = -0.3 + 0.07 * wv
    P.rhx = 0.3 + 0.07 * wv
    P.lhy = lerp(-0.88, -0.66, droop) + 0.04 * Math.abs(wv)
    P.rhy = lerp(-0.88, -0.66, droop) + 0.04 * Math.abs(wv)
    P.down = -0.35
    P.hdy = -0.012
    for (const a of [0.3, 1.15]) {
      const q = (t - a) / 0.42
      if (q > -0.3 && q <= 0) {
        P.sy = 1 - 0.11 * Math.sin((q + 0.3) / 0.3 * Math.PI * 0.5)
        P.sx = 1 + 0.08 * Math.sin((q + 0.3) / 0.3 * Math.PI * 0.5)
      } else if (q > 0 && q < 1) {
        P.hop = -Math.sin(q * Math.PI) * H * 0.2
        P.sy = 1.07
        P.sx = 0.95
      } else if (q >= 1 && q < 1.35) {
        const r = (q - 1) / 0.35
        P.sy = 1 - 0.12 * Math.sin(r * Math.PI)
        P.sx = 1 + 0.09 * Math.sin(r * Math.PI)
      }
    }
  }

  function drawVisitor(v) {
    const d = day
    const k = v.kind
    const s = v.state
    const st = v.st
    const sc = SC(v.z)
    let x = L.cx + v.x * L.FW * sc
    let y = L.hz + L.G * sc
    if (k === "pigeon") {
      const size = L.HF * 0.2 * sc
      let dir = Math.sin(v.age * 2.3 + v.id) > 0 ? 1 : -1
      let ph = v.age * 17
      let peck = 0
      if (s === "wait") {
        dir = v.x > 0 ? -1 : 1
        ph = 0
        const pt = time - (v.peckT || -9)
        if (pt < 0.36) peck = Math.sin((pt / 0.18) * Math.PI) ** 2
        else peck = Math.max(0, Math.sin(st * 2.2)) * 0.25
      } else if (s === "through") {
        const p = clamp(st / 0.5, 0, 1)
        y += p * L.h * 0.035 - Math.sin(p * Math.PI) * 10
        dir = 1
      } else if (s === "leave") dir = v.dir
      Art.pigeon(g, x + (s === "approach" ? dir * Math.sin(v.age * 2.3 + v.id) * 6 * sc : 0), y, size * (s === "through" ? 1.15 : 1), dir, ph, peck, v.id * 13)
      return
    }
    const P = Art.resetPose(PO)
    P.look = v.look
    P.seed = v.id * 31
    let H = L.HF * sc * v.size
    const rate = k === "runner" ? 17 : k === "granny" ? 7.5 : k === "kid" ? 14 : k === "courier" ? 8.5 : 10.5
    let alpha = 1
    switch (s) {
      case "approach":
      case "pending":
      case "late":
        P.ph = v.age * (s === "late" ? 14 : rate)
        P.amp = 1
        if (s === "approach" && v.age < 0.25 && v.z < 0.5) alpha = v.age / 0.25
        if (k === "phone" && s !== "late") {
          P.down = 0.9
          P.arms = 1
          P.lhx = -0.05
          P.rhx = 0.05
          P.lhy = P.rhy = -0.47
        } else if (k === "runner") {
          const a = Math.sin(P.ph)
          P.arms = 1
          P.lhx = -0.25
          P.rhx = 0.25
          P.lhy = -0.48 + a * 0.12
          P.rhy = -0.48 - a * 0.12
          P.hop = -Math.abs(a) * H * 0.05
          P.sy = 1.04
        } else if (k === "kid") P.hop = -Math.abs(Math.sin(P.ph * 0.5)) * H * 0.14
        else if (k === "granny") {
          P.amp = 0.55
          P.down = 0.25
        } else if (k === "mirror" && v.p > 0.7) P.amp = 1 - ((v.p - 0.7) / 0.3) * 0.7
        break
      case "bonk": {
        const spring = Math.exp(-st * 13) * Math.cos(st * 38)
        P.boxes = 2
        P.spread = v.spread ? 1 : 0
        P.sx = (v.spread ? 1.2 : 1.28) + 0.16 * spring
        P.sy = (v.spread ? 0.9 : 0.82) - 0.11 * spring
        P.face = 1
        P.palms = 1
        break
      }
      case "slide": {
        const q = clamp(st / 0.42, 0, 1)
        const slip = (smooth(clamp(q * 2.2, 0, 1)) + smooth(clamp(q * 2.2 - 1.2, 0, 1))) / 2
        P.spread = v.spread ? 1 : 0
        P.boxes = 2
        if (st < 0.42) {
          P.sx = 1.28 + 0.06 * slip
          P.sy = 0.82 - 0.15 * slip
          P.face = 1
          P.palms = 1
          P.palmDy = -0.1 * slip
        } else {
          const r = (st - 0.42) / 0.18
          const e = backOut(r)
          P.sx = lerp(1.34, 1, e)
          P.sy = lerp(0.67, 1, e)
          P.face = 1 - r
          P.palms = r < 0.4 ? 1 : 0
          P.spread = 0
          H *= 1 - 0.03 * r
        }
        break
      }
      case "aside": {
        const p = clamp(st / 0.45, 0, 1)
        const a = Math.sin(p * Math.PI)
        P.hop = -a * H * 0.13
        P.sy = 1 + 0.08 * a
        P.sx = 1 - 0.05 * a
        break
      }
      case "dance":
        dancePose(P, k === "manager" || k === "queue" ? d.now % 2.4 : st, H)
        break
      case "leave":
        P.view = 1
        P.dir = v.dir
        P.ph = v.age * (v.sad ? 7 : k === "kid" ? 15 : 10)
        P.amp = v.sad ? 0.7 : 1
        if (v.sad) {
          P.down = 0.6
          P.lean = v.dir * 0.09
        }
        if (k === "kid") P.hop = -Math.abs(Math.sin(P.ph * 0.5)) * H * 0.12
        break
      case "cross":
      case "toBoard":
        P.view = 1
        P.dir = v.dir
        P.ph = v.age * 10
        P.amp = 1
        break
      case "look": {
        const r = st / 0.3
        if (r < 0.5) {
          P.view = 1
          P.dir = v.dir
          P.sx = 1 - r * 0.7
        } else P.sx = 0.65 + (r - 0.5) * 0.7
        P.hop = -Math.sin(r * Math.PI) * H * 0.06
        break
      }
      case "bow": {
        if (st < 0.12 || st > 0.9) {
          const r = st < 0.12 ? st / 0.12 : (1 - st) / 0.1
          if (v.after === "cross") {
            P.view = r < 0.5 ? 1 : 0
            P.dir = v.dir
            P.sx = 0.7 + Math.abs(r - 0.5) * 0.6
          }
        } else {
          const b = Math.sin(((st - 0.12) / 0.39) * Math.PI) ** 2
          P.down = b
          P.hdy = 0.1 * b
          P.sy = 1 - 0.1 * b
          P.arms = 1
          P.lhx = -0.215
          P.lhy = -0.31
          P.rhx = 0.17
          P.rhy = -0.9 + 0.1 * b
        }
        break
      }
      case "mirror": {
        const f = Math.sin(st * 9)
        P.arms = 1
        P.lhx = -0.215
        P.lhy = -0.31
        P.rhx = 0.13 + 0.05 * f
        P.rhy = -0.96 + 0.02 * Math.cos(st * 9)
        P.tilt = Math.sin(st * 2.7) * 0.12
        P.lean = Math.sin(st * 2.7) * 0.03
        if (st > 1.85) P.hop = -Math.abs(Math.sin(((st - 1.85) / 0.35) * Math.PI)) * H * 0.07
        break
      }
      case "read":
        P.view = 1
        P.dir = 1
        P.arms = 1
        P.lhx = 0.12
        P.lhy = -0.58
        P.rhx = -0.02
        P.rhy = -0.31
        P.lean = 0.06
        P.tilt = Math.sin(st * 2.1) * 0.05
        break
      case "nod": {
        const b = Math.sin((st / 0.175) * Math.PI) ** 2
        P.view = 1
        P.dir = st < 0.25 ? 1 : -1
        P.hdy = 0.03 * b
        P.down = 0.5 * b
        break
      }
      case "tilt":
        P.view = 1
        P.dir = 1
        P.tilt = -0.28 * Math.sin(Math.PI * Math.min(1, st / 0.5))
        break
      case "wait":
        P.lean = Math.sin(st * 1.4) * 0.02
        P.down = 0.2
        if (st > 2.5) P.hop = -Math.max(0, Math.sin(st * 6)) * H * 0.02
        break
      case "press":
        P.sx = 1.14 + 0.03 * Math.sin(st * 5)
        P.sy = 0.9
        P.face = 1
        P.palms = 1
        P.smile = 1
        x += Math.sin(st * 3.2) * 3
        break
      case "through": {
        const p = clamp(st / (k === "granny" ? 1.1 : 0.45), 0, 1)
        y += p * L.h * 0.035
        H *= 1 + 0.1 * p
        P.ph = v.age * rate
        P.amp = 1
        if (v.jam) P.boxes = 0
        if (k === "granny") P.amp = 0.55
        break
      }
      case "squeeze": {
        const p = clamp(st / 0.9, 0, 1)
        P.view = 1
        P.dir = v.id % 2 ? 1 : -1
        P.sx = 0.72 + (p < 0.8 ? 0.05 * Math.sin(st * 30) : 0)
        P.sy = 1.09
        if (p > 0.84) {
          const e = backOut((p - 0.84) / 0.16)
          P.sx = lerp(0.72, 1, e)
          P.sy = lerp(1.09, 1, e)
        }
        x += Math.sin(st * 23) * 2.5 * (1 - p)
        y += p * L.h * 0.035
        H *= 1 + 0.1 * p
        P.ph = st * 9
        P.amp = 0.45
        break
      }
      case "jam":
        P.boxes = st < 0.22 ? 3 : st < 0.42 ? 2 : st < 0.62 ? 1 : 0
        P.sx = 0.92 + 0.04 * Math.sin(st * 31)
        P.sy = 1.04
        x += Math.sin(st * 25) * 2
        if (P.boxes === 0) {
          P.arms = 1
          P.lhx = -0.2
          P.rhx = 0.2
          P.lhy = P.rhy = -0.62 + 0.03 * Math.sin(st * 30)
        }
        break
      case "inside": {
        // 入った人が入口の前に長く立つと、うしろで起きた激突が見えない。最初の一歩を大きく、1 秒足らずで横へ抜ける
        const lane = v.id % 3
        const p = clamp(st / 0.95, 0, 1)
        const e = 1 - (1 - p) * (1 - p)
        P.view = 1
        P.dir = 1
        P.ph = v.age * 10 + v.id * 1.7
        P.amp = 1
        x = L.cx + v.x * L.FW + L.w * 0.95 * e
        y = L.gy + L.h * (0.035 + 0.012 * lane) + L.h * 0.05 * Math.min(1, p * 2.5)
        H = L.HF * v.size * (1.1 + 0.1 * Math.min(1, p * 2.5)) * (1 - 0.04 * lane)
        if (v.jam) P.boxes = 0
        if (impact) alpha = Math.min(alpha, 0.35)
        break
      }
    }
    // ドアにはさまれている間
    if (v.pinched && d.doorMode && (s === "squeeze" || s === "through")) {
      P.sx *= 0.86
      P.sy *= 1.08
      P.arms = 1
      P.lhx = -0.3
      P.rhx = 0.3
      P.lhy = P.rhy = -0.55 + 0.04 * Math.sin(time * 40)
      P.view = 0
    }
    P.x = x
    P.y = y
    P.H = H
    if (alpha < 1) g.globalAlpha = alpha
    Art.figure(g, P)
    if (alpha < 1) g.globalAlpha = 1
  }

  const isInner = (s) => s === "through" || s === "squeeze" || s === "jam"

  function drawManagerInside() {
    const d = day
    if (mgr.mode === "none") return
    const P = Art.resetPose(PO)
    P.shadow = 0
    P.seed = 4
    const lv = mgr.level
    P.look = lv >= 2 ? mgrCoat : mgrLook
    if (mgr.mode === "walk") {
      const p = smooth(clamp(mgr.t / 1.3, 0, 1))
      P.view = p < 0.9 ? 1 : 0
      P.dir = -1
      P.x = lerp(mgr.x0, L.mx, p)
      P.y = lerp(mgr.y0, L.my, p)
      P.H = lerp(mgr.h0, L.mh, p)
      P.ph = mgr.t * 11
      P.amp = 1
      P.shadow = 1
    } else {
      P.x = L.mx
      P.y = L.my
      P.H = L.mh
      const H = P.H
      const breathe = Math.sin(time * 2.2)
      P.sy = 1 + 0.012 * breathe
      if (lv >= 2) P.puff = 1
      if (lv >= 3) P.blanket = 1
      if (mgr.pop > 0) {
        const e = Math.sin(mgr.pop * Math.PI)
        P.sx = 1 + 0.12 * e
        P.sy = 1 - 0.08 * e
      }
      if (mgr.flinch > 0) {
        const a = Math.sin(clamp((0.6 - mgr.flinch) / 0.3, 0, 1) * Math.PI)
        P.hop = -a * H * 0.07
        P.arms = 1
        P.lhx = -0.2
        P.rhx = 0.2
        P.lhy = P.rhy = -0.6 - 0.1 * a
      } else if (mgr.greet > 0) {
        const b = Math.sin(clamp((0.7 - mgr.greet) / 0.7, 0, 1) * Math.PI)
        P.down = b * 0.8
        P.hdy = 0.06 * b
      } else if (lv >= 1 && d.phase === "day") {
        // 寒いので腕をさする
        const r = Math.sin(time * 13)
        P.arms = 1
        P.lhx = 0.1 + 0.02 * r
        P.rhx = -0.1 - 0.02 * r
        P.lhy = -0.44 + 0.03 * r
        P.rhy = -0.4 - 0.03 * r
        if (!still) P.x += Math.sin(time * 47) * 0.8 * Math.min(lv, 3)
      }
    }
    Art.figure(g, P)
  }

  function drawCounter() {
    const { w, h } = L
    const top = L.ctop
    Art.style(1.1, 2.8, INK)
    Art.setBoil(6)
    Art.rrect(g, -10, top + 9, w * 0.37 + 10, h - top + 20, 6, "#e2b383", 400)
    Art.rrect(g, -10, top, w * 0.385 + 10, 14 * L.u, 6, "#f3d2a6", 401)
    Art.wline(g, 6, top + 40 * L.u, w * 0.32, top + 40 * L.u, 402, 1.8, "#cf9d6c")
    // レジ
    const rx = w * 0.262
    const rs = Math.min(1.25, L.u * 1.05)
    Art.rrect(g, rx - 22 * rs, top - 26 * rs, 44 * rs, 28 * rs, 5, "#f7bfb2", 403, 2.4)
    Art.rrect(g, rx - 15 * rs, top - 41 * rs, 30 * rs, 17 * rs, 4, "#fff8e8", 404, 2.2)
    g.fillStyle = INK
    for (let i = 0; i < 3; i++) g.fillRect(rx - 12 * rs + i * 9 * rs, top - 16 * rs, 5 * rs, 4 * rs)
    for (let i = 0; i < 3; i++) g.fillRect(rx - 12 * rs + i * 9 * rs, top - 9 * rs, 5 * rs, 4 * rs)
    // 0℃ になると、レジの横に雪だるま
    if (mgr.level >= 4) {
      const k = backOut(1 - mgr.pop)
      const sx = w * 0.345
      g.save()
      g.translate(sx, top)
      g.scale(k, k)
      Art.style(1, 2.4, INK)
      Art.blob(g, 0, -11 * rs, 13 * rs, 12 * rs, "#ffffff", 410)
      Art.blob(g, 0, -30 * rs, 9.5 * rs, 9 * rs, "#ffffff", 411)
      g.fillStyle = INK
      g.beginPath()
      g.arc(-3.5 * rs, -31 * rs, 1.4 * rs, 0, TAU)
      g.arc(3.5 * rs, -31 * rs, 1.4 * rs, 0, TAU)
      g.fill()
      Art.wline(g, 0, -28 * rs, 6 * rs, -27 * rs, 412, 2.4 * rs, "#f2a45a")
      Art.rrect(g, -6 * rs, -45 * rs, 12 * rs, 8 * rs, 2, "#7b98d9", 413, 2)
      g.restore()
    }
  }

  function drawPlant() {
    const px = L.w * 0.87
    const py = L.gb + (L.h - L.gb) * 0.34
    const s = Math.min(1.3, L.u * 1.1)
    const sway = still ? 0 : Math.sin(time * 1.3) * 0.03 + (day.W > 0.3 ? Math.sin(time * 9) * 0.05 * day.W : 0) + gust * Math.sin(time * 14) * 0.1
    Art.style(1.2, 2.8, INK)
    Art.setBoil(7)
    g.fillStyle = "rgba(92,70,96,0.16)"
    g.beginPath()
    g.ellipse(px, py + 2, 24 * s, 6 * s, 0, 0, TAU)
    g.fill()
    const leaves = [[-0.75, 30, "#9fd3a6"], [0.7, 32, "#b5e0b6"], [-0.3, 44, "#b5e0b6"], [0.3, 46, "#9fd3a6"], [0, 52, "#c6e8c2"]]
    for (let i = 0; i < leaves.length; i++) {
      const [a, len, col] = leaves[i]
      g.save()
      g.translate(px, py - 30 * s)
      g.rotate(a + sway * (1 + i * 0.2))
      Art.blob(g, 0, -len * s * 0.55, 9 * s, len * s * 0.55, col, 420 + i)
      Art.wline(g, 0, -4 * s, 0, -len * s * 0.9, 430 + i, 1.4, "#7fb98a")
      g.restore()
    }
    g.beginPath()
    g.moveTo(px - 19 * s, py - 32 * s)
    g.lineTo(px + 19 * s, py - 32 * s)
    g.lineTo(px + 14 * s, py)
    g.lineTo(px - 14 * s, py)
    g.closePath()
    Art.paint(g, "#f0a58f", 2.8)
    Art.rrect(g, px - 22 * s, py - 38 * s, 44 * s, 10 * s, 4, "#f7bba8", 440)
  }

  function drawMat() {
    const dip = matDip * 2
    const x = L.cx - L.matW / 2
    const y = L.matY + dip
    Art.style(1.1, 2.8, INK)
    Art.setBoil(8)
    g.fillStyle = "rgba(92,70,96,0.14)"
    g.fillRect(x + 4, L.matY + L.matH - 2, L.matW - 8, 6 - dip)
    Art.rrect(g, x, y, L.matW, L.matH, 10, matDip > 0.5 ? "#eb9483" : "#f2a391", 450)
    g.setLineDash([6, 5])
    Art.rrectPath(g, x + 7, y + 7, L.matW - 14, L.matH - 14, 6, 451)
    g.strokeStyle = "#fff2df"
    g.lineWidth = 2
    g.stroke()
    g.setLineDash([])
  }

  function drawHint() {
    const d = day
    // 題名の場面: マットの上で輪が脈打ち、指が押すまねをする
    const cx = L.cx
    const cy = L.matY + L.matH / 2
    const beat = (time % 1.3) / 1.3
    const press = beat < 0.5 ? Math.sin((beat / 0.5) * Math.PI) : 0
    if (!d.held) {
      for (let i = 0; i < 2; i++) {
        const q = (beat + i * 0.5) % 1
        g.beginPath()
        g.ellipse(cx, cy, (20 + q * 46) * L.u, (11 + q * 24) * L.u, 0, 0, TAU)
        g.strokeStyle = `rgba(255,255,255,${(1 - q) * 0.95})`
        g.lineWidth = 5 * L.u
        g.stroke()
        g.strokeStyle = `rgba(224,96,77,${(1 - q) * 0.9})`
        g.lineWidth = 2.2 * L.u
        g.stroke()
      }
      // 指
      const fy = cy - 10 * L.u - (1 - press) * 12 * L.u
      Art.style(1, 2.6, INK)
      g.save()
      g.translate(cx + 16 * L.u, fy)
      g.rotate(-0.5)
      Art.limb(g, 0, 0, 0, 30 * L.u, 15 * L.u, Art.SKIN, 460)
      Art.blob(g, 3 * L.u, 38 * L.u, 17 * L.u, 15 * L.u, Art.SKIN, 461)
      g.restore()
    }
    const text = hintKeep ? T.keep : T.hold
    g.font = F(17 * L.fs, 900)
    const tw = g.measureText(text).width + 28
    const ty = L.matY + L.matH + 24 * L.u
    const k = hintKeep ? 1 + 0.06 * Math.sin(time * 9) : 1 + 0.03 * Math.sin(time * 4.8)
    g.save()
    g.translate(cx, ty)
    g.scale(k, k)
    Art.style(1, 2.6, INK)
    Art.rrect(g, -tw / 2, -17 * L.fs, tw, 34 * L.fs, 17 * L.fs, "#fffaf0", 462)
    g.fillStyle = "#d9523e"
    g.textAlign = "center"
    g.textBaseline = "middle"
    g.fillText(text, 0, 1)
    g.restore()
  }

  function drawRing() {
    // 押している間、指のまわりに輪を出す（録画でも「押している」と分かるように）
    const on = day.held
    if (!on && ptr.off > 0.25) return
    const x = ptr.on || !on ? ptr.x : L.cx
    const y = ptr.on || !on ? ptr.y : L.matY + L.matH / 2
    const grow = backOut(Math.min(1, ptr.t / 0.22))
    const fade = on ? 1 : 1 - ptr.off / 0.25
    const r = (20 + 30 * grow + (on ? Math.sin(time * 7) * 2 : ptr.off * 60)) * L.u
    Art.style(1.6, 0, INK)
    g.globalAlpha = fade
    Art.blobPath(g, x, y, r, r, 470)
    g.strokeStyle = "rgba(255,255,255,0.9)"
    g.lineWidth = 8 * L.u
    g.stroke()
    g.strokeStyle = "#e8705c"
    g.lineWidth = 4 * L.u
    g.stroke()
    g.beginPath()
    g.arc(x, y, r * 0.42, 0, TAU)
    g.fillStyle = "rgba(232,112,92,0.22)"
    g.fill()
    g.globalAlpha = 1
  }

  function clockText(d) {
    if (d.phase === "attract") return "8:59"
    const m = 540 + Math.floor((Math.min(d.t, Sim.DAY) / Sim.DAY) * 72) * 10
    const mm = m % 60
    return `${Math.floor(m / 60)}:${mm < 10 ? "0" : ""}${mm}`
  }

  function drawBeamBits(d) {
    const { hud, beam } = L
    // センサーのランプ
    const lx = L.sbx + 15 * L.fs
    const ly = hud + 2 + beam / 2
    if (lampOn > 0.02) {
      g.beginPath()
      g.arc(lx, ly, 13 * L.fs * lampOn, 0, TAU)
      g.fillStyle = `rgba(255,214,90,${0.4 * lampOn})`
      g.fill()
    }
    g.beginPath()
    g.arc(lx, ly, 5.5 * L.fs, 0, TAU)
    g.fillStyle = lampOn > 0.5 ? "#ffcf4d" : "#cbbfd6"
    g.fill()
    g.strokeStyle = INK
    g.lineWidth = 2
    g.stroke()
    g.fillStyle = INK
    g.font = F(15.5 * L.fs, 900)
    g.textAlign = "center"
    g.textBaseline = "middle"
    g.fillText(clockText(d), L.ckx + L.ckw / 2, ly + 1)
    if (hudIn < 1 && d.phase === "attract") {
      g.globalAlpha = 1 - hudIn
      HG.draw.fitText(g, T.prep, L.cmx + L.cmw / 2, ly + 1, L.cmw - 10 * L.fs, 11.5 * L.fs, { weight: 800, family: "round" })
      g.globalAlpha = 1
      g.textAlign = "center"
    }
    if (hudIn > 0) {
      g.globalAlpha = hudIn
      g.font = F(11 * L.fs, 800)
      g.textAlign = "left"
      g.fillText(T.came, L.cmx + 7 * L.fs, ly + 1)
      const k = 1 + 0.5 * Math.sin(enterPop * Math.PI) * enterPop
      g.font = F(15.5 * L.fs * k, 900)
      g.textAlign = "right"
      g.fillText(String(d.entered), L.cmx + L.cmw - 8 * L.fs, ly + 1)
      g.globalAlpha = 1
    }
  }

  // 自動で遊んでいる間の目印（確かめるための指定 ?bot= を付けて開いたとき）
  function drawAuto(d) {
    if (!d.bot || d.phase !== "day") return
    const fs = L.fs
    g.font = F(11 * fs, 900)
    const text = "AUTO"
    const bw = g.measureText(text).width + 16 * fs
    const x = L.w - bw - 12
    const y = L.h - 30 * fs - 64
    g.fillStyle = "rgba(91,64,52,0.82)"
    Art.rrectPath(g, x, y, bw, 20 * fs, 10 * fs, 901)
    g.fill()
    g.fillStyle = "#fffaf0"
    g.textAlign = "center"
    g.textBaseline = "middle"
    g.fillText(text, x + bw / 2, y + 10 * fs + 0.5)
  }

  function drawHud(d) {
    if (hudIn <= 0) return
    const { hud, fs } = L
    const y = hud * 0.56 - (1 - backOut(hudIn)) * hud
    g.textBaseline = "middle"
    g.textAlign = "left"
    g.fillStyle = INK
    g.font = F(14 * fs, 800)
    let x = 14
    g.fillText(T.bonk, x, y + 3 * fs)
    x += g.measureText(T.bonk).width + 6 * fs
    const pop = 1 + 0.7 * Math.sin(hudPop * Math.PI) * hudPop
    g.font = F(34 * fs * pop, 900)
    g.fillStyle = "#e0533f"
    const num = String(d.bonks)
    g.fillText(num, x, y)
    g.font = F(34 * fs, 900)
    x += g.measureText(num).width + 4 * fs
    g.fillStyle = INK
    g.font = F(14 * fs, 800)
    g.fillText(T.nin, x, y + 3 * fs)
    // 室温
    const temp = d.temp
    const cold = clamp((20 - temp) / 16, 0, 1)
    const tx = Math.max(x + g.measureText(T.nin).width + 14 * fs, L.w * 0.45)
    g.fillStyle = INK
    g.fillText(T.inside, tx, y + 3 * fs)
    const tw = g.measureText(T.inside).width + 5 * fs
    g.font = F(21 * fs, 900)
    g.fillStyle = cold > 0.75 ? "#4f86d6" : cold > 0.35 ? "#6d93c9" : INK
    const shiver = cold > 0.75 && !still ? Math.sin(time * 40) * 0.8 : 0
    g.fillText(`${Math.round(temp)}℃`, tx + tw + shiver, y + 1)
  }

  function drawCaption() {
    if (!cap) return
    const fs = L.fs
    const k = backOut(cap.t / 0.2)
    const out = clamp((cap.dur - cap.t) / 0.15, 0, 1)
    const lh = 21 * fs
    const bw = cap.width + 30 * fs
    const bh = cap.lines.length * lh + 14 * fs
    const cy = L.gb + L.h * 0.035 + (cap.lines.length > 1 ? 6 * fs : 0)
    g.save()
    g.translate(L.cx, cy)
    g.rotate(cap.tilt)
    g.scale(k, 0.6 + 0.4 * k)
    g.globalAlpha = out
    Art.style(1, 2.6, INK)
    Art.setBoil(9)
    g.fillStyle = "rgba(92,70,96,0.18)"
    g.fillRect(-bw / 2 + 4, -bh / 2 + 5, bw - 4, bh)
    Art.rrect(g, -bw / 2, -bh / 2, bw, bh, 12 * fs, "#fffaf0", 480)
    g.fillStyle = INK
    g.font = F(15 * fs, 800)
    g.textAlign = "center"
    g.textBaseline = "middle"
    for (let i = 0; i < cap.lines.length; i++) g.fillText(cap.lines[i], 0, (i - (cap.lines.length - 1) / 2) * lh + 1)
    g.restore()
    g.globalAlpha = 1
  }

  function bubble(text, x, y, t, dur, tail) {
    if (t >= dur) return
    const k = backOut(t / 0.16) * clamp((dur - t) / 0.15, 0, 1)
    g.font = F(13 * L.fs, 800)
    const bw = g.measureText(text).width + 18 * L.fs
    const bh = 25 * L.fs
    g.save()
    g.translate(x, y)
    g.scale(k, k)
    Art.style(0.9, 2.2, INK)
    if (tail) {
      g.beginPath()
      g.moveTo(-6, bh / 2 - 2)
      g.lineTo(-10 * tail, bh / 2 + 9)
      g.lineTo(5, bh / 2 - 2)
      Art.paint(g, "#ffffff", 2.2)
    }
    Art.rrect(g, -bw / 2, -bh / 2, bw, bh, 11 * L.fs, "#ffffff", 490)
    g.fillStyle = INK
    g.textAlign = "center"
    g.textBaseline = "middle"
    g.fillText(text, 0, 1)
    g.restore()
  }

  function drawBanner() {
    if (!banner) return
    const t = banner.t
    const k = backOut(t / 0.22)
    const out = clamp((banner.dur - t) / 0.16, 0, 1)
    const y = L.gt + L.GH * 0.5 - (1 - k) * 60 - (1 - out) * 40
    const fs = L.fs
    g.font = F(40 * fs, 900)
    const bw = g.measureText(banner.text).width + 54 * fs
    g.save()
    g.translate(L.cx, y)
    g.rotate(Math.sin(t * 9) * 0.03 * (1 - Math.min(1, t / 0.5)) - 0.03)
    g.globalAlpha = out
    Art.style(1.3, 3.2, INK)
    Art.wline(g, -bw * 0.3, -34 * fs, -bw * 0.3, -70 * fs, 495, 2.6)
    Art.wline(g, bw * 0.3, -34 * fs, bw * 0.3, -70 * fs, 496, 2.6)
    Art.rrect(g, -bw / 2, -36 * fs, bw, 72 * fs, 16, "#fffaf0", 497)
    Art.rrectPath(g, -bw / 2 + 6, -30 * fs, bw - 12, 60 * fs, 11, 498)
    g.strokeStyle = "#f2a391"
    g.lineWidth = 2.4
    g.stroke()
    g.fillStyle = "#d9523e"
    g.textAlign = "center"
    g.textBaseline = "middle"
    g.fillText(banner.text, 0, 2)
    g.restore()
    g.globalAlpha = 1
  }

  function drawKounin() {
    if (kouninT < 0) return
    const p = backOut(clamp(kouninT / 0.8, 0, 1))
    const sc = SC(0.9)
    const x = L.cx + lerp(2.2, 0.36, p) * L.FW * sc
    const y = L.hz + L.G * sc
    const bh = L.HF * 0.95
    const bw = L.HF * 0.42
    Art.style(1.2, 2.8, INK)
    Art.setBoil(4)
    Art.wline(g, x + bw * 0.62, y, x + bw * 0.78, y - bh * 0.9, 500, 3.5, "#b98a62")
    Art.rrect(g, x - bw / 2, y - bh - 8, bw, bh, 4, "#ecc9a0", 501)
    Art.blob(g, x - bw * 0.2, y - 5, 7, 7, "#8a6a5c", 502)
    Art.blob(g, x + bw * 0.45, y - 5, 7, 7, "#8a6a5c", 503)
    g.fillStyle = "#fffaf0"
    g.fillRect(x - bw * 0.4, y - bh * 0.72, bw * 0.8, bh * 0.3)
    g.fillStyle = INK
    g.textAlign = "center"
    g.textBaseline = "middle"
    const lines = T.kounin.split("\n")
    g.font = F(Math.max(8, bw * 0.17), 900)
    lines.forEach((line, i) => g.fillText(line, x, y - bh * 0.57 + (i - (lines.length - 1) / 2) * bw * 0.2))
  }

  function tint(t) {
    // 16:30 ごろから夕焼け、18:00 ごろには夜
    if (t <= 27) return null
    const stops = [[27, 255, 255, 255], [30.5, 255, 205, 168], [32.6, 218, 160, 190], [35, 98, 104, 168]]
    for (let i = 1; i < stops.length; i++) {
      if (t <= stops[i][0]) {
        const a = stops[i - 1]
        const b = stops[i]
        const k = (t - a[0]) / (b[0] - a[0])
        return `rgb(${Math.round(lerp(a[1], b[1], k))},${Math.round(lerp(a[2], b[2], k))},${Math.round(lerp(a[3], b[3], k))})`
      }
    }
    return "rgb(98,104,168)"
  }

  function render() {
    if (!L || !day) return
    const d = day
    const { w, h, fx0, gt, GW, GH, cx } = L
    g.setTransform(L.dpr, 0, 0, L.dpr, 0, 0)
    g.lineJoin = "round"
    g.lineCap = "round"
    const boil = still ? 0 : Math.floor(time * 7)
    const t = d.phase === "attract" ? 0 : d.t
    const shx = shake > 0 ? Math.sin(time * 95) * 4.5 * shake * shake * L.u : 0

    // ---- ガラスの向こう ----
    g.drawImage(skyL, fx0, gt, GW, GH)
    const sp = clamp(t / 33, 0, 1.1)
    const sunX = lerp(fx0 + GW * 0.2, fx0 + GW * 0.86, sp)
    const sunY = gt + GH * (0.2 - 0.1 * Math.sin(Math.PI * sp) + 0.3 * sp * sp)
    Art.style(1, 2, "#e8b96a")
    Art.setBoil(2)
    Art.blob(g, sunX, sunY, 15 * L.u, 15 * L.u, "#fff0b8", 600)
    g.drawImage(streetL, fx0, gt, GW, GH)
    const tc = tint(t)
    const night = clamp((t - 31.8) / 3, 0, 1)
    if (tc) {
      g.globalCompositeOperation = "multiply"
      g.fillStyle = tc
      g.fillRect(fx0, gt, GW, GH)
      g.globalCompositeOperation = "source-over"
    }
    order.length = 0
    for (const v of d.visitors) {
      if (isInner(v.state) || v.state === "inside") continue
      let i = order.length
      while (i > 0 && order[i - 1].z > v.z) {
        order[i] = order[i - 1]
        i--
      }
      order[i] = v
    }
    Art.setBoil(boil)
    for (let i = 0; i < order.length; i++) drawVisitor(order[i])
    for (const p of parts) {
      if (p.kind !== "dust") continue
      const a = p.life / p.max
      g.globalAlpha = a * 0.8
      Art.style(1, 1.6, "#c9bfc9")
      Art.blob(g, p.x, p.y, p.r * (1.6 - a), p.r * (1.3 - a * 0.6), "#f4efe9", p.seed)
      g.globalAlpha = 1
    }
    if (night > 0) {
      g.globalAlpha = night
      g.drawImage(lightsL, fx0, gt, GW, GH)
      g.globalAlpha = 1
    }
    drawKounin()

    // ---- ドア ----
    let off = d.W * L.travel
    if (settle < 1 && d.W === 0) off += Math.sin(settle * Math.PI) * 4 * (1 - settle)
    if (d.doorMode === "pinch") off += Math.sin(time * 60) * 1.2
    const ly = gt + 2
    g.drawImage(leafA, cx - L.leaf - off + shx - 2, ly, L.leaf + 4, GH - 4)
    g.drawImage(leafB, cx + off + shx - 2, ly, L.leaf + 4, GH - 4)
    const glow = d.phase === "closing" ? clamp((closeT - 0.5) / 0.5, 0, 1) : 0
    for (const p of d.extras) drawPrint(p, off, shx, 0.7 * (p.dk === undefined ? 1 : p.dk) * clamp((d.now - p.born) / 0.5, 0, 1), 0)
    const np = d.prints.length
    for (let i = 0; i < np; i++) {
      const p = d.prints[i]
      drawPrint(p, off, shx, 0.88 * Art.printFade(i, np) * (p.dk === undefined ? 1 : p.dk) * clamp((d.now - p.born) / 0.5, 0, 1), 0)
    }
    for (const p of d.extras) {
      if (p.k !== "manager" || d.now - p.born < 0.7) continue
      tagPos(p, off, d.extras, 0)
      g.font = F(10.5 * L.fs, 800)
      const bw = g.measureText(T.boss).width + 12
      if (PT.x - bw / 2 < L.fx0 + 4 || PT.x + bw / 2 > L.fx1 - 4) continue
      const k = backOut((d.now - p.born - 0.7) / 0.25)
      g.save()
      g.translate(PT.x + shx, PT.y - L.HF * 0.1)
      g.scale(k, k)
      g.rotate(-0.1)
      Art.style(0.8, 2, INK)
      Art.rrect(g, -bw / 2, -9 * L.fs, bw, 18 * L.fs, 5, "#fffaf0", 610)
      g.fillStyle = INK
      g.textAlign = "center"
      g.textBaseline = "middle"
      g.fillText(T.boss, 0, 1)
      g.restore()
    }

    if (d.phase !== "closing") drawTags(d, off, shx)

    // ---- 店の中 ----
    g.drawImage(shopL, 0, 0, w, h)
    drawBeamBits(d)
    drawMat()
    drawPlant()
    Art.setBoil(boil)
    for (const v of d.visitors) if (isInner(v.state)) drawVisitor(v)
    drawManagerInside()
    drawCounter()
    Art.setBoil(boil)
    for (const b of boxesIn) {
      if (b.t <= 0) continue
      const p = b.t
      const bx = lerp(b.x0, b.x1, p)
      const by = lerp(b.y0, b.y1, p) - Math.sin(p * Math.PI) * 50 * L.u
      const s = L.HF * 0.15
      g.save()
      g.translate(bx, by)
      g.rotate((1 - p) * (b.i % 2 ? 2 : -2.4) + (b.i - 1) * 0.12)
      const land = p >= 1 ? 1 : 1 + 0.15 * Math.sin(p * 9)
      g.scale(land, 1 / land)
      Art.style(1, 2.6, INK)
      Art.rrect(g, -s, -s * 0.7, s * 2, s * 1.4, 4, ["#ecc9a0", "#f3d9b4", "#e6bd92"][b.i], 620 + b.i)
      g.fillStyle = "#fbefd9"
      g.fillRect(-s * 0.16, -s * 0.7 + 2, s * 0.32, s * 1.4 - 4)
      g.restore()
    }
    for (const p of pets) Art.pigeon(g, p.x, p.y, L.HF * 0.21, p.dir, p.moving ? time * 16 : 0, p.moving ? 0 : Math.max(0, Math.sin(time * 2 + p.seed)) * 0.7, p.seed)
    for (const v of d.visitors) if (v.state === "inside") drawVisitor(v)
    for (const p of parts) {
      const a = p.life / p.max
      if (p.kind === "wind") {
        g.globalAlpha = Math.sin(a * Math.PI) * 0.9
        g.beginPath()
        g.moveTo(p.x, p.y)
        g.quadraticCurveTo(p.x + p.vx * 0.08, p.y + p.r * 0.2, p.x + p.vx * 0.2 + 4, p.y + p.r)
        g.strokeStyle = "#cfe6f5"
        g.lineWidth = 3
        g.stroke()
        g.strokeStyle = "#ffffff"
        g.lineWidth = 1.4
        g.stroke()
      } else if (p.kind === "snow") {
        g.globalAlpha = Math.min(1, a * 3)
        g.beginPath()
        g.arc(p.x, p.y, p.r * L.u, 0, TAU)
        g.fillStyle = "#ffffff"
        g.fill()
        g.strokeStyle = "#b9d5ea"
        g.lineWidth = 1.2
        g.stroke()
      } else if (p.kind === "star") {
        g.globalAlpha = a
        g.beginPath()
        g.moveTo(p.x, p.y)
        g.lineTo(p.x + p.vx * 0.16, p.y + p.vy * 0.16)
        g.strokeStyle = "#ffffff"
        g.lineWidth = 6 * L.u
        g.stroke()
        g.strokeStyle = "#f2a45a"
        g.lineWidth = 3 * L.u
        g.stroke()
      } else if (p.kind === "peta") {
        g.globalAlpha = Math.min(1, a * 2.5)
        g.save()
        g.translate(p.x, p.y)
        g.rotate(-0.2)
        const k = backOut((1 - a) / 0.25)
        g.scale(k, k)
        g.font = F(19 * L.fs, 900)
        g.textAlign = "center"
        g.textBaseline = "middle"
        g.lineWidth = 5
        g.strokeStyle = "#ffffff"
        g.strokeText(T.peta, 0, 0)
        g.fillStyle = "#e0533f"
        g.fillText(T.peta, 0, 0)
        g.restore()
      }
      g.globalAlpha = 1
    }

    // ---- 文字と操作の手がかり ----
    drawHud(d)
    drawAuto(d)
    bubble(T.ween, cx, gt + 14 * L.fs + 20 * L.u, ween, 1.3, 0)
    if (mgr.mode === "counter") bubble(mgr.say, L.mx + L.mh * 0.62, L.my - L.mh * 0.82, mgr.sayT, 1.1, 1)
    drawCaption()
    if (d.phase === "attract" && !d.begun && d.now > 2.4) drawHint()
    drawRing()
    if (d.phase !== "closing") drawBanner()

    // ---- 閉店: あかりを落として、跡を光らせ、数えて、判定を押す ----
    if (d.phase === "closing") {
      const dim = clamp((closeT - 0.4) / 0.6, 0, 1)
      g.fillStyle = `rgba(48,40,78,${0.58 * dim})`
      g.fillRect(0, 0, w, h)
      g.save()
      g.beginPath()
      g.rect(fx0 + L.post, gt + 3, GW - L.post * 2, GH - 5)
      g.clip()
      for (let i = 0; i < np; i++) {
        const fade = Art.printFade(i, np)
        drawPrint(d.prints[i], off, 0, 0.3 * glow * fade, 3)
        drawPrint(d.prints[i], off, 0, glow * fade, 0)
      }
      g.restore()
    }
    if (d.phase === "closing") drawBanner()
    const nPrints = d.prints.length
    const gap = nPrints ? Math.min(0.13, 0.85 / nPrints) : 0
    if (d.phase === "closing") drawTags(d, off, 0)
    if (d.phase === "closing" && closeT > 0.9) {
      const fs = L.fs
      const shown = nPrints ? clamp(Math.floor((closeT - 1.0) / gap) + 1, 0, nPrints) : 0
      const cy = L.gb + (h - L.gb) * 0.36
      const k = backOut((closeT - 0.9) / 0.25)
      // 人数が 2 けたのときは、数字が判定のスタンプに重ならないよう、けたの分だけ左へ寄せる
      g.font = F(76 * fs, 900)
      const wide = Math.max(0, g.measureText(String(nPrints)).width - g.measureText("0").width)
      g.save()
      g.translate(cx - w * 0.17 - wide, cy)
      g.scale(k, k)
      g.fillStyle = "#fffaf0"
      g.textBaseline = "middle"
      g.textAlign = "right"
      g.font = F(20 * fs, 800)
      g.fillText(T.bonk, -8 * fs, 10 * fs)
      g.textAlign = "left"
      const bump = 1 + 0.25 * clamp(1 - (closeT - 1.0 - (shown - 1) * gap) / 0.12, 0, 1)
      g.font = F(76 * fs * (nPrints ? bump : 1), 900)
      g.fillStyle = "#ff8a73"
      const num = String(shown)
      g.fillText(num, 0, 0)
      g.font = F(76 * fs, 900)
      const nw = g.measureText(num).width
      g.fillStyle = "#fffaf0"
      g.font = F(20 * fs, 800)
      g.fillText(T.nin, nw + 6 * fs, 10 * fs)
      g.restore()
      if (closeT >= 2.0) {
        const q = clamp((closeT - 2.0) / 0.16, 0, 1)
        const sk = q < 1 ? lerp(2.4, 1, q * q) : 1 + 0.06 * Math.exp(-(closeT - 2.16) * 14) * Math.cos((closeT - 2.16) * 40)
        g.globalAlpha = Math.min(1, q * 2)
        Art.stamp(g, cx + w * 0.23, cy + 2, Math.min(w * 0.19, (h - L.gb) * 0.3), T.judge, api.t(`stamp.${verdictId}`), -0.14, sk, true)
        g.globalAlpha = 1
      }
      if (run > 1 && closeT < 2.2) {
        g.fillStyle = "rgba(255,250,240,0.8)"
        g.font = F(12 * fs, 700)
        g.textAlign = "center"
        g.fillText(T.skip, cx, h * 0.86)
      }
    }
  }

  function start(o) {
    run = o.run
    resize()
    const prev = day
    const cont = !!(prev && prev.phase === "attract")
    const first = !(HG.store.get("days", 0) > 0) && params.get("first") !== "0"
    const firstDay = first || params.get("first") === "1"
    // 初めての 1 日は、種も固定して、来る人も順番も全員まったく同じにする（?seed= で指定したときは、それに従う）
    const seed = firstDay && params.get("seed") === null ? FIRST_SEED : o.seed
    day = Sim.create({ seed, first: firstDay, bot: BOT, from: cont ? prev : null })
    finished = false
    closeT = 0
    freeze = 0
    shake = 0
    hudIn = 0
    hudPop = 0
    kouninT = -1
    stampOn = false
    const keep = cont && prev.begun
    if (!keep) cap = capNext = null
    parts.length = 0
    boxesIn.length = 0
    pets.length = 0
    mgr.level = 0
    mgr.pop = 0
    mgr.sayT = 9
    if (!keep) ween = 9
    ptr.key = false
    if (cont && prev.begun) {
      // 店長が入ってくるところから続ける
    } else {
      day.visitors = []
      mgr.mode = "counter"
      if (!cont) {
        day.W = 0
        day.held = false
        day.extras = []
      }
    }
    banner = { text: T.open, t: 0, dur: 0.6 }
    if (L) for (const list of [day.prints, day.extras]) for (const p of list) if (!p.cv) p.cv = null
    loop.start()
  }

  function setup(c, a) {
    canvas = c
    api = a
    stage = c.parentElement
    g = c.getContext("2d")
    mgrLook = Art.look("manager", 0, 0)
    mgrCoat = Object.assign({}, mgrLook, { coat: "#f4a79a", item: "", scarf: "#7b98d9" })
    strings()
    day = Sim.create({ seed: 1, attract: true })
    HG.input.guard(stage)
    // 画面のどこを押してもドアが開く。タブレットやパソコンで遊ぶ場面の左右にできる余白を押しても同じ。
    // ボタンやリンクの上、説明の文章の上、結果の画面では受けない
    const where = (e) => {
      if (!e) return
      const r = c.getBoundingClientRect()
      ptr.x = e.clientX - r.left
      ptr.y = e.clientY - r.top
    }
    HG.input.pointer(document.documentElement, {
      accept(e) {
        const el = e.target
        if (stage.hidden || !(el instanceof Element) || el.closest("button, a, select, input")) return false
        if (stage.contains(el)) return true
        // 余白（html / body）は、遊んでいる最中か、遊ぶ場面の真横を押したときだけ受ける。スクロールバーの上や、場面より下の余白は受けない
        const root = document.documentElement
        if (el !== root && el !== document.body) return false
        if (document.body.classList.contains("hg-playing")) return true
        const r = stage.getBoundingClientRect()
        return e.clientX < root.clientWidth && e.clientY < root.clientHeight && r.top >= -1 && e.clientY >= r.top && e.clientY <= r.bottom
      },
      down(p, e) {
        touched = true
        where(e)
        ptr.on = true
        press(true)
      },
      move(p, e) {
        where(e)
      },
      up(p, e) {
        ptr.on = false
        press(false, !e || e.type !== "pointerup")
      },
    })
    document.addEventListener(
      "touchmove",
      (e) => {
        if (ptr.on && e.cancelable) e.preventDefault()
      },
      { passive: false },
    )
    document.addEventListener("keydown", (e) => {
      if (e.key !== " " || e.repeat || !day || day.phase !== "day" || !document.body.classList.contains("hg-playing")) return
      e.preventDefault()
      ptr.key = true
      press(true)
    })
    document.addEventListener("keyup", (e) => {
      if (e.key !== " " || !ptr.key) return
      ptr.key = false
      press(false)
    })
    loop = HG.loop({ step: 1 / 120, update, render })
    resize()
    loop.start()
  }

  // 「あそびかた」のリンク（画面の左下）が、マットの下の「長押しで ひらく」に重なる画面（背の低いスマホ、X のアプリの中など）では、
  // リンクを隠す（重なると、案内が読めず、押したつもりがリンクを踏んでしまう）。説明は、1 日終えたあとの結果の下でも読める
  // 操作の案内（マットの下の「長押しで ひらく」）が占める場所。canvas の左上からの CSS ピクセル（文が切り替わっても収まる、広いほうで見る）
  function hintBox() {
    g.font = F(17 * L.fs, 900)
    const tw = (g.measureText(hintKeep ? T.keep : T.hold).width + 28) * 1.06
    const th = 34 * L.fs * 1.06
    return { x: L.cx - tw / 2, y: L.matY + L.matH + 24 * L.u - th / 2, w: tw, h: th }
  }

  function placeHelp() {
    const pill = document.querySelector(".door-how")
    if (!pill || !L || !canvas) return
    pill.style.visibility = ""
    const r = pill.getBoundingClientRect()
    if (!r.width) return
    const c = canvas.getBoundingClientRect()
    const b = hintBox()
    // リンクの押せる範囲は、見た目より少し広い（game.css の .door-how::after と同じ: 上 10px、右 6px、下 8px、左 10px）
    if (r.right + 6 > c.left + b.x && r.left - 10 < c.left + b.x + b.w && r.bottom + 8 > c.top + b.y && r.top - 10 < c.top + b.y + b.h) pill.style.visibility = "hidden"
  }

  function resize() {
    if (!canvas) return
    const before = L
    if (!layout()) return
    if (before !== L) buildLayers()
    placeHelp()
  }

  return {
    setup,
    start,
    resize,
    setLang() {
      strings()
      if (L) buildLayers()
      placeHelp()
    },
    // 見えていない間は止めておく（投稿画面から戻って結果が出し直されたときなど）。start() でまた動き出す
    pause() {
      if (loop) loop.stop()
    },
    debug() {
      if (!day) return {}
      const d = day
      return {
        t: Math.round(d.t * 1000) / 1000, clock: clockText(d), W: Math.round(d.W * 1000) / 1000, held: d.held, temp: Math.round(d.temp * 10) / 10,
        bonks: d.bonks, entered: d.entered, pinches: d.pinches, presses: d.presses, phase: d.phase, seed: d.seed, next: Sim.next(d),
        hint: L ? hintBox() : null,
        awkward: d.awkward, pigeons: d.pigeons, gaveUp: d.gaveUp, visitors: d.visitors.map((v) => `${v.kind}:${v.state}`).join(","), pets: pets.map((p) => [Math.round(p.x), Math.round(p.y)]),
      }
    },
  }
})()

// 調整用: 描画なしで何日ぶんも回す。__simulate("novice", 200)
window.__simulate = (bot, days) => Sim.simulate(bot, days)

"use strict"

// 遊ぶ場面。店の中から、ガラスの自動ドア越しに通りを見ている。
// 進行は sim.js（DoorSim）、絵の部品は art.js（DoorArt）。ここは入力と描画と演出を受け持つ。
const Core = (() => {
  const A = DoorArt
  const C = A.C
  const TAU = Math.PI * 2
  const params = new URLSearchParams(location.search)
  const FAST = params.get("fast") === "1" ? 3 : 1
  const BOT = ["perfect", "novice", "always", "never", "tap"].includes(params.get("bot")) ? params.get("bot") : ""
  const CYC = { walker: 0.9, phone: 0.75, runner: 0.42, courier: 1.0, granny: 1.3, kid: 0.5, turner: 0.8, passer: 0.8, mirror: 0.9, reader: 0.9, manager: 0.8 }

  let canvas, ctx, api, loop
  let L = null
  let dpr = 1
  let sim = null
  let mode = "attract" // attract | day | closing | done
  let run = 0
  let now = 0
  let closing = null
  let banner = null
  let cap = null
  let capQ = []
  let shake = 0
  let settle = 9
  let hudOn = 0
  let hudPop = 0
  let shownBonks = 0
  let coldLevel = 0
  let kouninT = -1
  const touch = { on: false, x: 0, y: 0, t0: -9 }
  const attract = { hold: 0, tapped: false, idle: 0, lined: false, begun: false, t: 0 }
  const mgr = { at: false, walk: -1, say: null, sayT: 0, rub: 0 }
  const wind = []
  const puffs = []
  const crates = []
  const sprites = new Map()
  const P = A.pose()
  const PL = { x: 0, y: 0, k: 1 }
  const AL = [0, 0]
  const AR = [0, 0]
  const fx = { sx: 1, sy: 1, jump: 0 }
  const order = []

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
  const smooth = (a, b, v) => {
    const k = clamp((v - a) / (b - a), 0, 1)
    return k * k * (3 - 2 * k)
  }
  const backOut = (k) => {
    const c = 1.9
    const x = k - 1
    return 1 + (c + 1) * x * x * x + c * x * x
  }
  const set2 = (arr, a, b) => {
    arr[0] = a
    arr[1] = b
    return arr
  }
  const t = (key, vals) => api.t(key, vals)

  // ---- 色（時刻で変わる。朝〜昼 → 夕焼け → 夜） ----
  const PAL = {
    day: { sky: [206, 229, 240], sky2: [224, 238, 243], b1: [178, 195, 218], b2: [151, 171, 201], far: [216, 210, 196], road: [128, 141, 170], near: [229, 223, 207], line: [246, 238, 220], sun: [255, 251, 238], fig: [27, 42, 78], fig2: [59, 77, 120], paper: [251, 246, 234], win: [196, 210, 228] },
    dusk: { sky: [243, 166, 112], sky2: [247, 196, 140], b1: [176, 118, 112], b2: [136, 96, 110], far: [212, 176, 148], road: [118, 102, 124], near: [236, 199, 163], line: [250, 226, 192], sun: [232, 68, 42], fig: [27, 42, 78], fig2: [59, 77, 120], paper: [251, 246, 234], win: [247, 214, 150] },
    night: { sky: [19, 28, 58], sky2: [26, 38, 76], b1: [33, 46, 88], b2: [43, 60, 110], far: [60, 75, 121], road: [37, 50, 92], near: [66, 83, 131], line: [112, 128, 170], sun: [246, 236, 214], fig: [246, 236, 214], fig2: [196, 204, 222], paper: [27, 42, 78], win: [247, 218, 140] },
  }
  const KEYS = Object.keys(PAL.day)
  const pal = { k1: -1, k2: -1 }
  function palette(time) {
    const k1 = smooth(26.5, 29.4, time)
    const k2 = smooth(29.4, 30.2, time)
    if (k1 === pal.k1 && k2 === pal.k2) return
    pal.k1 = k1
    pal.k2 = k2
    for (const key of KEYS) {
      const a = PAL.day[key]
      const b = PAL.dusk[key]
      const c = PAL.night[key]
      let r = a[0] + (b[0] - a[0]) * k1
      let g = a[1] + (b[1] - a[1]) * k1
      let bl = a[2] + (b[2] - a[2]) * k1
      r += (c[0] - r) * k2
      g += (c[1] - g) * k2
      bl += (c[2] - bl) * k2
      pal[key] = `rgb(${r | 0},${g | 0},${bl | 0})`
    }
  }

  // 通りの建物（毎回同じ並び）
  const town = (() => {
    const r = HG.rng(20270104)
    const far = []
    const near = []
    let x = -0.02
    while (x < 1) {
      const w = r.range(0.09, 0.17)
      far.push({ x, w, h: r.range(0.14, 0.3), win: Array.from({ length: 12 }, () => r.chance(0.5)) })
      x += w + r.range(0, 0.02)
    }
    x = -0.05
    while (x < 1) {
      const w = r.range(0.12, 0.22)
      near.push({ x, w, h: r.range(0.06, 0.17), win: Array.from({ length: 12 }, () => r.chance(0.55)) })
      x += w + r.range(0.02, 0.1)
    }
    return { far, near }
  })()

  // ---- 大きさ ----
  function topInset() {
    const probe = document.createElement("div")
    probe.style.cssText = "position:absolute;visibility:hidden;height:var(--hg-top)"
    document.body.appendChild(probe)
    const h = probe.getBoundingClientRect().height || 0
    probe.remove()
    return h
  }
  function layout() {
    const f = HG.fitCanvas(canvas)
    if (f.width < 20 || f.height < 20) return
    dpr = f.dpr
    const W = f.width
    const H = f.height
    const u = Math.min(W / 390, H / 760)
    const top = topInset()
    const topH = top + Math.max(76, H * 0.112)
    const beamH = Math.round(30 * Math.max(0.86, u))
    const gy0 = topH + beamH
    const gy1 = Math.round(H * 0.6)
    const gh = gy1 - gy0
    const half = W * 0.44
    const cx = W / 2
    L = {
      W, H, u, top, topH, beamH, gy0, gy1, gh, half, cx, q: W * 0.26, gx0: cx - half, gx1: cx + half,
      yFar: gy0 + gh * 0.43, yNear: gy1 - gh * 0.03, fig: gh * 0.62,
      matX: cx - W * 0.2, matY: H * 0.692, matW: W * 0.4, matH: H * 0.074,
      mx: W * 0.17, my: H * 0.868, mk: 1.42 * u,
    }
    sprites.clear()
    cap = null
  }
  function place(x, z) {
    const e = z <= 1 ? Math.pow(z < 0 ? 0 : z, 1.5) : 1 + (z - 1) * 1.3
    PL.k = (L.fig / 100) * (0.27 + 0.73 * e)
    PL.y = L.yFar + (L.yNear - L.yFar) * e
    PL.x = L.cx + x * L.half * (0.6 + 0.4 * (e > 1 ? 1 : e))
  }

  // ---- 音 ----
  const SFX = {
    open: { wave: "noise", f: [700, 2600], t: 0.14, v: 0.1, q: 2 },
    shut: { wave: "sine", f: [150, 70], t: 0.09, v: 0.22 },
    bonk: [{ wave: "sine", f: [200, 62], t: 0.2, v: 0.6 }, { wave: "noise", f: [300, 120], t: 0.08, v: 0.25, filter: "lowpass" }, { wave: "sine", f: [980, 420], t: 0.34, v: 0.07, at: 0.5 }, { wave: "sine", f: [760, 1150], t: 0.09, v: 0.07, at: 0.95 }],
    chime: [{ wave: "sine", f: 784, t: 0.2, v: 0.12 }, { wave: "sine", f: 587, t: 0.3, v: 0.12, at: 0.17 }],
    coo: [{ wave: "sine", f: [430, 340], t: 0.14, v: 0.14 }, { wave: "sine", f: [450, 330], t: 0.22, v: 0.14, at: 0.2 }],
    pinch: { wave: "square", f: [320, 210], t: 0.07, v: 0.07 },
    peck: { wave: "triangle", f: 1900, t: 0.03, v: 0.1 },
    brr: { wave: "noise", f: [400, 1400], t: 0.4, v: 0.06, q: 0.6 },
    stamp: [{ wave: "sine", f: [130, 50], t: 0.22, v: 0.6 }, { wave: "noise", f: [900, 200], t: 0.06, v: 0.2, filter: "lowpass" }],
    tick: { wave: "triangle", f: 1300, t: 0.03, v: 0.08 },
  }
  const sfx = (name) => HG.sfx.play(SFX[name])

  // ---- 文字の帯（画面の中の字幕） ----
  function pushCap(key, vals, delay) {
    capQ.push({ key, vals, at: now + (delay || 0) })
    if (capQ.length > 3) capQ.shift()
  }
  function makeCap(q) {
    const lines = t(q.key, q.vals).split("\n")
    let size = Math.round(15.5 * Math.max(0.86, L.u))
    ctx.font = HG.draw.font(size, 700)
    let w = 0
    for (const line of lines) w = Math.max(w, ctx.measureText(line).width)
    const room = L.W - 44
    if (w > room) {
      size = Math.max(10, Math.floor((size * room) / w))
      ctx.font = HG.draw.font(size, 700)
      w = 0
      for (const line of lines) w = Math.max(w, ctx.measureText(line).width)
    }
    return { lines, size, w, t: 0, dur: lines.length > 1 ? 1.9 : 1.25 }
  }

  // ---- 入力 ----
  function press(x, y) {
    touch.on = true
    touch.x = x
    touch.y = y
    touch.t0 = now
    attract.idle = 0
    if (mode === "closing") {
      if (run > 1 && closing.t > 0.4) closing.skip = true
      return
    }
    if ((mode !== "attract" && mode !== "day") || (BOT && mode === "day")) return
    sim.press()
  }
  function release(soft) {
    touch.on = false
    if (!sim || (BOT && mode === "day")) return
    if (mode === "attract" && sim.held && attract.hold < 0.3) attract.tapped = true
    sim.release(soft)
  }

  function events() {
    const list = sim.ev
    for (let i = 0; i < list.length; i++) {
      const e = list[i]
      switch (e.type) {
        case "cap":
          pushCap(e.key, e.vals, e.delay)
          break
        case "press":
          sfx("open")
          break
        case "shut":
          settle = 0
          sfx("shut")
          break
        case "bonk":
          if (!HG.env.reducedMotion) shake = 1
          if (e.n) hudPop = 1
          sfx("bonk")
          HG.buzz(30)
          break
        case "enter":
          if (sim.entered % 2 === 1) sfx("chime")
          break
        case "awkward":
          mgrSay("cap.cold")
          sfx("brr")
          for (let k = 0; k < 14; k++) gust(true)
          break
        case "pinch":
          sfx("pinch")
          HG.buzz(15)
          break
        case "peck":
          e.v.peckT = now
          sfx("peck")
          break
        case "coo":
          sfx("coo")
          break
        case "boxes":
          for (let k = 0; k < 3; k++) crates.push({ x: L.cx + (k - 1) * 16 * L.u, y: L.gy1 - 60 * L.u - k * 22 * L.u, vx: (k - 1) * 46 * L.u + 20 * L.u, vy: -120 * L.u, r: 0, vr: (k - 1) * 5 + 2, t: 0, s: (30 - k * 3) * L.u, floor: L.gy1 + (34 + k * 13) * L.u })
          sfx("shut")
          break
        case "mgr-in":
          mgr.walk = 0
          break
        case "kounin":
          kouninT = 0
          break
      }
    }
    list.length = 0
  }
  function mgrSay(key) {
    mgr.say = key
    mgr.sayT = 0
    mgr.rub = 1.4
  }
  function gust(strong) {
    if (wind.length > 40) return
    const gap = Math.max(0.2, sim.W) * L.q
    const snow = Math.random() < 0.35
    wind.push({ x: L.cx + (Math.random() * 2 - 1) * gap * 0.8, y: L.gy1 - Math.random() * L.gh * 0.5, vx: (Math.random() * 2 - 1) * (strong ? 190 : 110) * L.u, vy: (130 + Math.random() * 150) * L.u, t: 0, life: 0.5 + Math.random() * 0.5, snow, len: (10 + Math.random() * 16) * L.u })
  }

  // ---- 進行 ----
  function update(dt) {
    if (!L) return
    now += dt
    if (mode === "attract") {
      attract.t += dt
      attract.idle += dt
      sim.step(dt)
      if (sim.held) attract.hold += dt
      else attract.hold = 0
      if (!attract.lined && attract.idle >= 8 && attract.t >= 10) {
        attract.lined = true
        sim.lineUp()
      }
      if (attract.hold >= 0.3 && !attract.begun) {
        attract.begun = true
        api.begin()
      }
    } else if (mode === "day") {
      for (let i = 0; i < FAST; i++) sim.step(dt)
      if (sim.day && !mgr.at && mgr.walk < 0) {
        // 店長がまだ外にいるか（始業前の場面から続けて始めた場合）
        let outside = false
        for (const v of sim.vis) if (v.kind === "manager" && !v.gone) outside = true
        if (!outside) mgr.at = true
      }
      // 寒さ
      const lv = sim.temp <= 0 ? 4 : sim.temp < 5 ? 3 : sim.temp < 10 ? 2 : sim.temp < 15 ? 1 : 0
      if (lv > coldLevel) {
        coldLevel = lv
        mgrSay("cap.cold")
      } else if (lv < coldLevel - 1) coldLevel = lv
      if (sim.W > 0.25 && Math.random() < sim.W * 30 * dt) gust(false)
      if (BOT) touch.on = false
      if (sim.done) beginClosing()
    } else if (mode === "closing") {
      closing.t += dt
      sim.W = Math.max(0, sim.W - 2.5 * dt)
      const c = closing
      if (!c.counted && c.t >= 1.0) {
        c.counted = true
      }
      if (!c.stamped && c.t >= 1.95) {
        c.stamped = true
        sfx("stamp")
        if (!HG.env.reducedMotion) shake = 0.7
        HG.buzz(40)
      }
      if (c.t >= c.dur || (c.skip && c.t > 0.4)) return finish()
    }
    if (sim) events()

    if (shake > 0) shake = Math.max(0, shake - dt * 4.2)
    settle += dt
    if (hudPop > 0) hudPop = Math.max(0, hudPop - dt * 3)
    hudOn = clamp(hudOn + (mode === "attract" ? -4 : 3) * dt, 0, 1)
    if (banner) {
      banner.t += dt
      if (banner.t >= banner.dur) banner = null
    }
    if (cap) {
      cap.t += dt
      const waiting = capQ.length && capQ[0].at <= now
      if (cap.t >= cap.dur || (waiting && cap.t >= 0.75)) cap = null
    }
    if (!cap && capQ.length && capQ[0].at <= now) cap = makeCap(capQ.shift())
    if (mgr.walk >= 0) {
      mgr.walk += dt
      if (mgr.walk >= 1) {
        mgr.walk = -1
        mgr.at = true
      }
    }
    if (mgr.say) {
      mgr.sayT += dt
      if (mgr.sayT > 1.3) mgr.say = null
    }
    if (mgr.rub > 0) mgr.rub -= dt
    if (kouninT >= 0) kouninT += dt
    for (let i = wind.length - 1; i >= 0; i--) {
      const w = wind[i]
      w.t += dt
      w.x += w.vx * dt
      w.y += w.vy * dt
      if (w.t >= w.life) wind.splice(i, 1)
    }
    for (let i = puffs.length - 1; i >= 0; i--) {
      puffs[i].t += dt
      if (puffs[i].t >= 0.45) puffs.splice(i, 1)
    }
    for (let i = crates.length - 1; i >= 0; i--) {
      const b = crates[i]
      b.t += dt
      if (b.y < b.floor || b.vy < 0) {
        b.vy += 900 * L.u * dt
        b.x += b.vx * dt
        b.y += b.vy * dt
        b.r += b.vr * dt
        if (b.y >= b.floor && b.vy > 0) {
          b.y = b.floor
          b.r = Math.round(b.r / (Math.PI / 2)) * (Math.PI / 2)
        }
      }
      if (b.t > 1.6) crates.splice(i, 1)
    }
  }

  function beginClosing() {
    mode = "closing"
    const d = HG.day.parts()
    const result = sim.result({ date: `${d.y}年${d.m}月${d.d}日`, weekday: "日月火水木金土"[d.w], ymd: [d.y, d.m, d.d, d.w] })
    closing = { t: 0, dur: 2.9, result, skip: false, stamped: false, counted: false }
    touch.on = false
    banner = { key: "cap.close", t: 0, dur: 0.85 }
    capQ.length = 0
  }
  function finish() {
    const result = closing.result
    mode = "done"
    loop.stop()
    if (Core.onResult) Core.onResult(result)
    api.finish(result)
  }

  // ---- 描画: 通り ----
  function drawOutside() {
    const { gx0, gx1, gy0, gy1, gh, cx, half, u } = L
    const fw = gx1 - gx0
    const time = mode === "attract" ? 0 : sim.t
    const night = pal.k2
    ctx.fillStyle = pal.sky
    ctx.fillRect(gx0, gy0, fw, gh * 0.42)
    ctx.fillStyle = pal.sky2
    ctx.fillRect(gx0, gy0 + gh * 0.2, fw, gh * 0.22)
    // 太陽と月
    const sp = clamp(time / 30, 0, 1.2)
    const sunY = gy0 + gh * (0.07 + 0.3 * (2 * sp - 0.8) * (2 * sp - 0.8))
    if (night < 1) {
      ctx.globalAlpha = 1 - night
      ctx.fillStyle = pal.sun
      A.dot(ctx, gx0 + fw * (0.14 + 0.64 * sp), sunY, 13 * u)
      ctx.globalAlpha = 1
    }
    if (night > 0) {
      ctx.globalAlpha = night
      ctx.fillStyle = pal.sun
      A.dot(ctx, gx0 + fw * 0.8, gy0 + gh * 0.085, 9 * u)
      ctx.fillStyle = pal.sky
      A.dot(ctx, gx0 + fw * 0.8 + 4.5 * u, gy0 + gh * 0.085 - 2.5 * u, 7.6 * u)
      ctx.globalAlpha = 1
    }
    // 建物
    const base = gy0 + gh * 0.405
    const lit = Math.max(pal.k2, pal.k1 * 0.5)
    for (let layer = 0; layer < 2; layer++) {
      const list = layer ? town.near : town.far
      for (const b of list) {
        const bx = gx0 + b.x * fw
        const bw = b.w * fw
        const bh = b.h * gh
        ctx.fillStyle = layer ? pal.b2 : pal.b1
        ctx.fillRect(bx, base - bh, bw, bh + 1)
        ctx.fillStyle = pal.win
        const cols = Math.max(2, Math.floor(bw / (9 * u)))
        const rows = Math.max(1, Math.floor(bh / (11 * u)))
        const ww = 3.4 * u
        ctx.globalAlpha = 0.25 + 0.75 * lit
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            if (!b.win[(r * 5 + c * 3) % 12] && lit < 2) {
              if (lit > 0.5 || (r + c) % 2) continue
            }
            ctx.fillRect(bx + ((c + 0.5) / cols) * bw - ww / 2, base - bh + 5 * u + r * 11 * u, ww, 4.6 * u)
          }
        }
        ctx.globalAlpha = 1
      }
    }
    // 向こうの歩道・車道・手前の歩道
    ctx.fillStyle = pal.far
    ctx.fillRect(gx0, base, fw, gh * 0.06)
    ctx.fillStyle = pal.road
    ctx.fillRect(gx0, gy0 + gh * 0.46, fw, gh * 0.17)
    ctx.fillStyle = pal.near
    ctx.fillRect(gx0, gy0 + gh * 0.63, fw, gh * 0.37 + 1)
    ctx.fillStyle = pal.b2
    ctx.fillRect(gx0, gy0 + gh * 0.63, fw, 2.5 * u)
    // 横断歩道
    ctx.fillStyle = pal.line
    const y0 = gy0 + gh * 0.475
    const y1 = gy0 + gh * 0.615
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath()
      ctx.moveTo(cx + (i - 0.3) * half * 0.115, y0)
      ctx.lineTo(cx + (i + 0.3) * half * 0.115, y0)
      ctx.lineTo(cx + (i + 0.3) * half * 0.15, y1)
      ctx.lineTo(cx + (i - 0.3) * half * 0.15, y1)
      ctx.fill()
    }
    for (let i = 0; i < 9; i++) {
      const lx = gx0 + (i + 0.2) * (fw / 9)
      if (Math.abs(lx + fw / 30 - cx) < half * 0.58) continue
      ctx.fillRect(lx, gy0 + gh * 0.54, fw / 15, 2.4 * u)
    }
    // 街灯
    for (let s = -1; s <= 1; s += 2) {
      const lx = cx + s * half * 0.74
      const ly = gy0 + gh * 0.455
      ctx.fillStyle = pal.b2
      ctx.fillRect(lx - 1.2 * u, ly - gh * 0.2, 2.4 * u, gh * 0.2)
      ctx.fillRect(lx - (s > 0 ? 7 : 0) * u, ly - gh * 0.2, 7 * u, 2.4 * u)
      if (night > 0.05) {
        const hx = lx - s * 6 * u
        const hy = ly - gh * 0.2 + 3.4 * u
        ctx.fillStyle = pal.win
        ctx.globalAlpha = 0.16 * night
        A.dot(ctx, hx, hy, 20 * u)
        ctx.globalAlpha = 0.3 * night
        A.dot(ctx, hx, hy, 10 * u)
        ctx.globalAlpha = night
        A.dot(ctx, hx, hy, 3.6 * u)
        ctx.globalAlpha = 1
      }
    }
    // 夜は店の明かりが歩道に落ちる
    if (night > 0.05) {
      ctx.globalAlpha = 0.2 * night
      ctx.fillStyle = C.lit
      ctx.beginPath()
      ctx.moveTo(cx - half * 0.62, gy1)
      ctx.lineTo(cx + half * 0.62, gy1)
      ctx.lineTo(cx + half * 0.95, gy0 + gh * 0.65)
      ctx.lineTo(cx - half * 0.95, gy0 + gh * 0.65)
      ctx.fill()
      ctx.globalAlpha = 1
    }
    // 歩道の目地
    ctx.fillStyle = pal.b1
    ctx.globalAlpha = 0.35
    ctx.fillRect(gx0, gy0 + gh * 0.76, fw, 1.2 * u)
    ctx.fillRect(gx0, gy0 + gh * 0.9, fw, 1.4 * u)
    ctx.globalAlpha = 1
    // センサーの範囲（点線の半円）。押している間は緑に灯る
    place(0, 0.8)
    const ry = gy1 + 3 * u - PL.y
    const rx = half * 0.64
    ctx.beginPath()
    ctx.ellipse(cx, gy1 + 3 * u, rx, ry, 0, Math.PI, TAU)
    if (sim.held) {
      ctx.fillStyle = C.green
      ctx.globalAlpha = 0.2
      ctx.fill()
      ctx.globalAlpha = 1
    }
    ctx.strokeStyle = sim.held ? C.green : pal.fig
    ctx.globalAlpha = sim.held ? 1 : 0.55
    ctx.lineWidth = 2.4 * u
    ctx.lineCap = "butt"
    ctx.setLineDash([8 * u, 6 * u])
    ctx.stroke()
    ctx.setLineDash([])
    ctx.globalAlpha = 1
    // 立て看板（メニュー）
    place(0.86, 0.86)
    const k = PL.k
    ctx.fillStyle = "rgba(27,42,78,0.16)"
    A.oval(ctx, PL.x, PL.y, 15 * k, 3.6 * k)
    ctx.fillStyle = pal.fig
    ctx.fillRect(PL.x - 11 * k, PL.y - 6 * k, 2.4 * k, 6 * k)
    ctx.fillRect(PL.x + 8.6 * k, PL.y - 6 * k, 2.4 * k, 6 * k)
    A.rr(ctx, PL.x - 13 * k, PL.y - 44 * k, 26 * k, 39 * k, 2 * k)
    ctx.fillStyle = pal.paper
    ctx.fillRect(PL.x - 9 * k, PL.y - 32 * k, 18 * k, 1.8 * k)
    ctx.fillRect(PL.x - 9 * k, PL.y - 26 * k, 13 * k, 1.8 * k)
    ctx.fillRect(PL.x - 9 * k, PL.y - 20 * k, 16 * k, 1.8 * k)
    ctx.fillStyle = C.verm
    A.rr(ctx, PL.x - 9 * k, PL.y - 41 * k, 18 * k, 5.4 * k, 1.2 * k)
  }

  // ---- 描画: 人 ----
  function walkPose(v) {
    P.amp = 1
    const sn = Math.sin(P.ph)
    switch (v.kind) {
      case "phone":
        P.aL = set2(AL, 0.3, -1.75)
        P.aR = set2(AR, 0.3, -1.75)
        P.headDy = 5
        break
      case "runner":
        P.lift = 15
        P.bob = -Math.abs(Math.cos(P.ph)) * 2.4
        P.aL = set2(AL, 0.62 + 0.3 * sn, -1.1 + 0.7 * sn)
        P.aR = set2(AR, 0.62 - 0.3 * sn, -1.1 - 0.7 * sn)
        break
      case "courier":
        P.amp = 0.8
        P.aL = set2(AL, 0.3, -0.9)
        P.aR = set2(AR, 0.3, -0.9)
        break
      case "granny":
        P.amp = 0.55
        P.aR = set2(AR, 0.55, 0.15)
        P.headDy = 1
        break
      case "kid":
        P.lift = 10
        P.aL = set2(AL, 0.5 + 0.25 * sn, 0.4)
        P.aR = set2(AR, 0.5 - 0.25 * sn, 0.4)
        break
    }
  }
  // センサーに向かって、両手をまっすぐ上げて左右に振り、ときどき跳ねる（全員そろって動く）
  function dancePose() {
    const time = sim.t
    const w = Math.sin(time * TAU * 1.7)
    const tilt = 0.36 * Math.sign(w) * Math.pow(Math.abs(w), 0.3)
    P.aL = set2(AL, 2.74 + tilt, 2.74 + tilt)
    P.aR = set2(AR, 2.74 - tilt, 2.74 - tilt)
    P.palms = true
    P.headDy = -1.5
    const c = time % 1.2
    if (c > 0.34 && c <= 0.5) {
      const k = (c - 0.34) / 0.16
      P.crouch = 5.5 * k
      fx.sy = 1 - 0.06 * k
      fx.sx = 1 + 0.05 * k
    } else if (c > 0.5 && c <= 0.9) {
      const k = (c - 0.5) / 0.4
      fx.jump = Math.sin(k * Math.PI) * 13
      fx.sy = 1 + 0.08 * Math.cos(k * Math.PI)
      fx.sx = 1 - 0.05 * Math.cos(k * Math.PI)
    } else if (c > 0.9 && c <= 1.04) {
      const k = (c - 0.9) / 0.14
      fx.sy = 0.88 + 0.12 * k
      fx.sx = 1.1 - 0.1 * k
      P.crouch = 4 * (1 - k)
    }
  }

  function drawVisitor(v) {
    const st = v.state
    A.reset(P)
    P.kind = v.kind
    P.ink = pal.fig
    P.ink2 = pal.fig2
    P.paper = pal.paper
    if (v.kind === "kid") P.headK = 1.25
    fx.sx = 1
    fx.sy = 1
    fx.jump = 0
    let x = v.x
    let alpha = Math.min(1, v.age / 0.25)
    let ox = 0
    P.ph = (v.walk / (CYC[v.kind] || 0.9)) * TAU
    P.view = v.view
    P.dir = v.dir

    if (v.kind === "pigeon") {
      place(x, v.z)
      const k = PL.k * 1.15
      let hop = 0
      P.peck = 0
      if (st === "wait" && v.peckT) {
        const d = now - v.peckT
        if (d < 0.36) P.peck = Math.abs(Math.sin((d / 0.18) * Math.PI)) * (d < 0.36 ? 1 : 0)
      }
      if (st === "hopin") hop = Math.abs(Math.sin(v.st * TAU * 2)) * 6
      P.ph = (v.walk / 0.28) * TAU
      if (st === "wait") P.ph = 0
      ctx.fillStyle = "rgba(27,42,78,0.16)"
      A.oval(ctx, PL.x, PL.y, 9 * k, 2.4 * k)
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.translate(PL.x, PL.y - hop * k)
      ctx.scale(k * (st === "leave" ? v.dir : st === "approach" && v.tx < v.sx ? -1 : 1), k)
      A.pigeon(ctx, P)
      ctx.restore()
      return
    }

    switch (st) {
      case "approach":
      case "comein":
      case "step":
      case "through":
        walkPose(v)
        if (v.pause > 0 && st === "comein") P.amp = 0
        break
      case "pending":
        walkPose(v)
        P.amp = 0.25
        break
      case "flat": {
        A.flatPose(P, v.pose)
        P.face = 1
        const e = Math.exp(-v.st * 16) * Math.cos(v.st * 38)
        fx.sx = 1.28 + 0.16 * e
        fx.sy = 0.82 - 0.1 * e
        break
      }
      case "slide": {
        A.flatPose(P, v.pose)
        P.face = 2
        const k = clamp(v.st / 0.5, 0, 1)
        P.crouch = 20 * k * k
        fx.sx = 1.28
        fx.sy = 0.82
        ox = Math.sin(v.st * 34) * 0.7 * (1 - k)
        break
      }
      case "peel": {
        const k = clamp(v.st / 0.3, 0, 1)
        const b = backOut(k)
        if (k < 0.45) A.flatPose(P, v.pose)
        P.flat = false
        P.crouch = 20 * (1 - b)
        fx.sx = 1.28 + (1 - 1.28) * b
        fx.sy = 0.82 + (1 - 0.82) * b
        P.face = k < 0.3 ? 2 : 0
        break
      }
      case "aside":
        P.amp = 0.5
        P.lift = 9
        fx.jump = Math.abs(Math.sin((v.st / 0.5) * Math.PI * 2)) * 3
        break
      case "dance":
      case "mdance":
        dancePose()
        break
      case "wait2":
        P.headDy = -2
        break
      case "squeeze":
      case "jam": {
        P.view = 1
        P.dir = 1
        P.amp = 0.5
        P.stride = 0.22
        P.ph = v.st * 30
        fx.sx = 0.84
        ox = Math.sin(v.st * 42) * (st === "jam" ? 1.6 : 0.8)
        if (v.pause > 0 && v.pinched) {
          fx.sx = 0.66
          fx.sy = 1.09
          P.amp = 0
          ox = Math.sin(now * 60) * 0.8
        }
        break
      }
      case "pass":
      case "leave":
        P.amp = 1
        if (v.kind === "granny") P.stride = 0.3
        break
      case "bow": {
        // こちらを向いて、小さくおじぎ
        P.view = 0
        const k = v.st
        const flip = k < 0.14 ? k / 0.14 : k > 0.88 ? (1 - k) / 0.12 : 1
        fx.sx = Math.max(0.08, flip)
        const b = smooth(0.2, 0.42, k) * (1 - smooth(0.66, 0.86, k))
        P.headDy = 13 * b
        P.bob = 3.5 * b
        P.aL = set2(AL, 0.04, 0.04)
        P.aR = set2(AR, 0.04, 0.04)
        break
      }
      case "look": {
        // 看板が回るように、くるっと正面を向く
        const k = v.st / 0.3
        P.view = k < 0.5 ? 1 : 0
        fx.sx = Math.max(0.08, Math.abs(Math.cos(k * Math.PI)))
        fx.jump = Math.sin(k * Math.PI) * 5
        break
      }
      case "read":
        P.view = 1
        P.dir = 1
        P.chin = true
        P.headDy = Math.sin(now * 2.2) * 0.8
        break
      case "nod":
        P.view = 1
        P.dir = 1
        P.headDy = Math.abs(Math.sin((v.st / 0.35) * Math.PI * 2)) * 4
        break
      case "tilt":
        P.view = 1
        P.dir = 1
        P.chin = true
        P.headDx = -4 * smooth(0, 0.2, v.st)
        P.headDy = 1.5
        break
      case "primp": {
        P.aR = set2(AR, 2.5, 4.0 + 0.32 * Math.sin(now * 11))
        P.headDx = Math.sin(now * 2.4) * 1.6
        P.headDy = -0.5
        break
      }
      case "wait":
        if (v.kind === "kid") {
          A.flatPose(P, "kid")
          P.face = 1
          fx.sx = 1.1
          fx.sy = 0.95 + Math.sin(now * 3) * 0.012
        } else {
          P.headDy = -1.5 + Math.sin(now * 1.6) * 0.6
          P.aR = set2(AR, 0.55, 0.15)
        }
        break
    }

    // 店に入ってからは、床の上を横に歩いていく
    if (st === "inside") {
      place(0, 1.1)
      const k0 = PL.k
      const e = smooth(0, 1, v.st)
      const px = L.cx + e * (L.W * 0.5 + 50 * L.u)
      const py = PL.y + v.st * 12 * L.u
      P.view = 1
      P.dir = 1
      P.amp = 1
      P.ink = C.navy
      P.ink2 = C.navy2
      P.paper = C.paper
      const flip = Math.min(1, v.st / 0.12)
      const k = k0 * (1 + 0.1 * e) * v.scale
      ctx.fillStyle = "rgba(27,42,78,0.14)"
      A.oval(ctx, px, py, 15 * k, 3.6 * k)
      ctx.save()
      ctx.translate(px, py)
      ctx.scale(k * Math.max(0.1, flip), k)
      A.figure(ctx, P)
      ctx.restore()
      return
    }

    place(x, v.z)
    const k = PL.k * v.scale
    if (v.kind === "runner" && st === "approach" && Math.random() < 0.3 && puffs.length < 14) puffs.push({ x: PL.x + (Math.random() - 0.5) * 16 * k, y: PL.y, r: 5 * k, t: 0 })
    ctx.fillStyle = "rgba(27,42,78,0.17)"
    const sh = 1 - fx.jump * 0.025
    A.oval(ctx, PL.x, PL.y, 17 * k * fx.sx * sh * (P.view ? 0.7 : 1), 4 * k * sh)
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(PL.x + ox * k, PL.y - fx.jump * k)
    ctx.scale(k * fx.sx, k * fx.sy)
    A.figure(ctx, P)
    ctx.restore()
  }

  function drawVisitors(front) {
    order.length = 0
    for (const v of sim.vis) {
      if (v.gone || v.state === "new") continue
      const st = v.state
      const inFront = st === "through" || st === "squeeze" || st === "jam" || st === "hopin" || st === "inside"
      if (inFront === front) order.push(v)
    }
    order.sort((a, b) => a.z - b.z)
    for (const v of order) drawVisitor(v)
  }

  // ---- 描画: ガラスと手形 ----
  function sprite(rec) {
    let s = sprites.get(rec)
    if (!s) {
      s = A.printSprite(rec, (L.fig / 100) * dpr, C.navy)
      sprites.set(rec, s)
    }
    return s
  }
  function drawPrints(glow) {
    const time = sim.t
    for (const rec of sim.prints) {
      const age = time - rec.t + (mode === "closing" ? 5 : 0)
      const reveal = clamp((age - 0.3) / 0.45, 0, 1)
      if (reveal <= 0) continue
      const s = sprite(rec)
      const px = L.cx + rec.x * L.half
      const py = L.yNear
      ctx.globalAlpha = reveal * (rec.n ? 0.7 : 0.55) + glow * 0.3 * reveal
      ctx.drawImage(s.canvas, px - s.ox / dpr, py - s.oy / dpr, s.w / dpr, s.h / dpr)
      ctx.globalAlpha = 1
    }
  }
  function drawTags() {
    const time = sim.t
    const u = L.u
    for (const rec of sim.prints) {
      if (rec.pose === "kid") continue
      let age = time - rec.t - 0.95
      let pop
      if (mode === "closing") {
        // 閉店のとき、番号札が順にはねる
        const d = closing.t - 0.75 - (rec.n || 0) * 0.07
        pop = d > 0 && d < 0.3 ? 1 + 0.6 * Math.sin((d / 0.3) * Math.PI) : 1
      } else {
        if (age <= 0) continue
        pop = age < 0.25 ? backOut(age / 0.25) : 1
      }
      const side = rec.n % 2 ? -1 : 1
      const px = L.cx + rec.x * L.half + side * 17 * u
      const py = L.yNear - L.fig * (0.25 + ((rec.n || 0) % 3) * 0.075)
      if (rec.n) A.tag(ctx, px, py, 9.5 * u * pop, rec.n)
      else A.tag(ctx, px, py, 11.5 * u * pop, 0, t("tag.manager"))
    }
  }
  function streaks(x, w) {
    const { gy0, gh } = L
    ctx.beginPath()
    ctx.moveTo(x + w * 0.62, gy0)
    ctx.lineTo(x + w * 0.88, gy0)
    ctx.lineTo(x + w * 0.4, gy0 + gh * 0.62)
    ctx.lineTo(x + w * 0.14, gy0 + gh * 0.62)
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(x + w * 0.96, gy0 + gh * 0.04)
    ctx.lineTo(x + w * 1.0, gy0 + gh * 0.04)
    ctx.lineTo(x + w * 0.62, gy0 + gh * 0.54)
    ctx.lineTo(x + w * 0.56, gy0 + gh * 0.54)
    ctx.fill()
  }
  function drawDoor(glow) {
    const { gx0, gx1, gy0, gy1, gh, cx, q, u } = L
    const fw = gx1 - gx0
    let off = sim.W * q
    if (settle < 0.3 && sim.W === 0) off = 4 * u * Math.exp(-settle * 16) * Math.abs(Math.cos(settle * 30))
    const dim = 0.1 - 0.04 * pal.k2
    ctx.save()
    ctx.beginPath()
    ctx.rect(gx0, gy0, fw, gh)
    ctx.clip()
    // はめ殺しの窓（左右）
    ctx.fillStyle = `rgba(255,255,255,${dim})`
    ctx.fillRect(gx0, gy0, cx - q - gx0, gh)
    ctx.fillRect(cx + q, gy0, gx1 - cx - q, gh)
    ctx.fillStyle = `rgba(255,255,255,${0.15 - 0.07 * pal.k2})`
    streaks(gx0, cx - q - gx0)
    streaks(cx + q, gx1 - cx - q)
    // はめ殺しの窓に掛かった手形（動かない）
    ctx.save()
    ctx.beginPath()
    ctx.rect(gx0, gy0, cx - q - gx0, gh)
    ctx.rect(cx + q, gy0, gx1 - cx - q, gh)
    ctx.clip()
    drawPrints(glow)
    ctx.restore()
    // 引き戸（左右に開く）
    for (let s = -1; s <= 1; s += 2) {
      const x0 = s < 0 ? cx - q - off : cx + off
      ctx.save()
      ctx.beginPath()
      ctx.rect(x0, gy0, q, gh)
      ctx.clip()
      ctx.fillStyle = `rgba(255,255,255,${dim + 0.04})`
      ctx.fillRect(x0, gy0, q, gh)
      ctx.fillStyle = `rgba(255,255,255,${0.17 - 0.08 * pal.k2})`
      streaks(x0, q)
      ctx.translate(s * off, 0)
      drawPrints(glow)
      A.sticker(ctx, cx + s * q * 0.5, gy0 + gh * 0.115, q * 0.8, t("sign.sticker"))
      if (s < 0) A.note(ctx, cx - q * 0.5, gy0 + gh * 0.115 + q * 0.37, Math.max(L.W * 0.226, q * 0.88), t("sign.note"), -0.055)
      drawTagsSide(s)
      ctx.restore()
      // 戸の枠
      ctx.fillStyle = C.navy
      ctx.fillRect(x0, gy0, q, 3 * u)
      ctx.fillRect(x0, gy1 - 4 * u, q, 4 * u)
      ctx.fillRect(s < 0 ? x0 + q - 4.5 * u : x0, gy0, 4.5 * u, gh)
      ctx.fillRect(s < 0 ? x0 : x0 + q - 3 * u, gy0, 3 * u, gh)
    }
    ctx.restore()
  }
  let tagSide = 0
  function drawTagsSide(s) {
    tagSide = s
    const time = sim.t
    const u = L.u
    for (const rec of sim.prints) {
      if (rec.pose === "kid") continue
      const side = rec.n % 2 ? -1 : 1
      const px = L.cx + rec.x * L.half + side * 17 * u
      if ((px < L.cx ? -1 : 1) !== s) continue
      const age = time - rec.t - 0.95
      let pop = 1
      if (mode === "closing") {
        const d = closing.t - 0.75 - (rec.n || 0) * 0.07
        pop = d > 0 && d < 0.3 ? 1 + 0.6 * Math.sin((d / 0.3) * Math.PI) : 1
      } else {
        if (age <= 0) continue
        pop = age < 0.25 ? backOut(age / 0.25) : 1
      }
      const py = L.yNear - L.fig * (0.25 + ((rec.n || 0) % 3) * 0.075)
      if (rec.n) A.tag(ctx, px, py, 9.5 * u * pop, rec.n)
      else A.tag(ctx, px, py, 12 * u * pop, 0, t("tag.manager"))
    }
  }

  function clockText() {
    if (mode === "attract") return "8:59"
    const m = Math.min(720, Math.floor((sim.t / DoorSim.DAY) * 720))
    const h = 9 + Math.floor(m / 60)
    const mm = Math.floor((m % 60) / 10) * 10
    return `${h}:${mm < 10 ? "0" : ""}${mm}`
  }

  function drawFrame() {
    const { gx0, gx1, gy0, gy1, gh, cx, q, u, topH, beamH, W } = L
    const fw = gx1 - gx0
    ctx.fillStyle = C.navy
    // 枠
    ctx.fillRect(gx0 - 5 * u, gy0, 5 * u, gh + 5 * u)
    ctx.fillRect(gx1, gy0, 5 * u, gh + 5 * u)
    ctx.fillRect(cx - q - 1.5 * u, gy0, 3 * u, gh)
    ctx.fillRect(cx + q - 1.5 * u, gy0, 3 * u, gh)
    // 敷居
    ctx.fillStyle = C.navy2
    ctx.fillRect(gx0 - 5 * u, gy1, fw + 10 * u, 5 * u)
    // 無目（センサーの箱が付いている）
    ctx.fillStyle = C.navy
    ctx.fillRect(gx0 - 5 * u, topH, fw + 10 * u, beamH)
    const bw = Math.min(fw * 0.47, 170 * u)
    const bh = beamH - 9 * u
    const by = topH + (beamH - bh) / 2
    ctx.fillStyle = C.cream
    A.rr(ctx, cx - bw / 2, by, bw, bh, bh * 0.3)
    const lampX = cx - bw / 2 + bh * 0.62
    const lampY = by + bh / 2
    if (sim.held) {
      ctx.fillStyle = C.green
      ctx.globalAlpha = 0.25
      A.dot(ctx, lampX, lampY, bh * 0.48)
      ctx.globalAlpha = 1
      A.dot(ctx, lampX, lampY, bh * 0.27)
    } else {
      ctx.fillStyle = C.mist
      A.dot(ctx, lampX, lampY, bh * 0.22)
    }
    ctx.fillStyle = C.navy
    ctx.textAlign = "left"
    ctx.textBaseline = "middle"
    HG.draw.fitText(ctx, t("sign.sensor"), lampX + bh * 0.6, lampY + 0.5, bw - bh * 1.55, 11.5 * Math.max(0.9, u), { weight: 700, min: 7 })
    // 左: 営業中の札、右: 時計
    const state = mode === "attract" ? "sign.prep" : mode === "day" ? "sign.open" : "sign.closed"
    const zone = (fw - bw) / 2
    ctx.fillStyle = mode === "day" ? C.green : mode === "attract" ? C.yellow : C.verm
    A.dot(ctx, gx0 + 9 * u, topH + beamH / 2, 3.6 * u)
    ctx.fillStyle = C.cream
    HG.draw.fitText(ctx, t(state), gx0 + 17 * u, topH + beamH / 2 + 0.5, zone - 24 * u, 11.5 * Math.max(0.9, u), { weight: 700, min: 7 })
    ctx.textAlign = "right"
    ctx.font = HG.draw.font(Math.round(16 * Math.max(0.9, u)), 800)
    ctx.fillText(clockText(), gx1 - 4 * u, topH + beamH / 2 + 0.5)
    // 壁と床の境
    ctx.fillStyle = C.wall2
    ctx.fillRect(0, gy1 - 7 * u, gx0 - 5 * u, 7 * u)
    ctx.fillRect(gx1 + 5 * u, gy1 - 7 * u, W - gx1, 7 * u)
  }

  function drawHud() {
    if (hudOn <= 0) return
    const { W, top, u } = L
    const s = Math.max(0.9, u)
    ctx.save()
    ctx.globalAlpha = hudOn
    ctx.translate(0, (1 - hudOn) * -8)
    ctx.textBaseline = "alphabetic"
    ctx.textAlign = "left"
    ctx.fillStyle = C.navy
    ctx.font = HG.draw.font(Math.round(12 * s), 800)
    ctx.fillText(t("hud.bonk"), 16, top + 21)
    const n = String(sim.bonks)
    const pop = 1 + 0.5 * hudPop * hudPop
    ctx.font = HG.draw.font(Math.round(42 * s), 900)
    const nw = ctx.measureText(n).width
    ctx.save()
    ctx.translate(16 + nw / 2, top + 50)
    ctx.scale(pop, pop)
    ctx.fillStyle = C.verm
    ctx.textAlign = "center"
    ctx.fillText(n, 0, 14 * s)
    ctx.restore()
    ctx.fillStyle = C.navy
    ctx.font = HG.draw.font(Math.round(15 * s), 800)
    ctx.fillText(t("hud.unit"), 16 + nw + 5, top + 50 + 13 * s)
    // 室温（右上の音のボタンの左）
    const rx = W - 70
    ctx.textAlign = "right"
    ctx.font = HG.draw.font(Math.round(12 * s), 800)
    ctx.fillText(t("hud.temp"), rx, top + 21)
    ctx.font = HG.draw.font(Math.round(27 * s), 900)
    const temp = Math.round(sim.temp)
    ctx.fillStyle = temp < 10 ? C.navy2 : C.navy
    ctx.fillText(`${temp}℃`, rx, top + 50 + 11 * s)
    ctx.restore()
  }

  // ---- 描画: 店の中 ----
  function drawFloor() {
    const { W, H, gy1, cx, half, u } = L
    ctx.fillStyle = C.floor
    ctx.fillRect(0, gy1 + 5 * u, W, H - gy1)
    // ドアから入る外の光
    const lit = 1 - pal.k2
    if (lit > 0.02) {
      ctx.globalAlpha = 0.5 * lit
      ctx.fillStyle = pal.k1 > 0.3 ? "#f3d3a6" : C.cream
      ctx.beginPath()
      ctx.moveTo(cx - half, gy1 + 5 * u)
      ctx.lineTo(cx + half, gy1 + 5 * u)
      ctx.lineTo(cx + half * 1.5, H)
      ctx.lineTo(cx - half * 1.5, H)
      ctx.fill()
      ctx.globalAlpha = 1
    }
    // マット（押すと少し沈む）
    const dip = sim.held ? 2 : 0
    ctx.fillStyle = "rgba(27,42,78,0.14)"
    A.rr(ctx, L.matX - 2, L.matY + 3, L.matW + 4, L.matH + 3, 9 * u)
    ctx.fillStyle = C.navy2
    A.rr(ctx, L.matX, L.matY + dip, L.matW, L.matH, 8 * u)
    ctx.strokeStyle = C.mist
    ctx.lineWidth = 1.6 * u
    HG.draw.roundRect(ctx, L.matX + 5 * u, L.matY + dip + 5 * u, L.matW - 10 * u, L.matH - 10 * u, 5 * u)
    ctx.stroke()
  }

  function drawManager() {
    const { W, H, u, mx, my, mk } = L
    const cy = H * 0.782
    const cw = W * 0.335
    A.reset(P)
    P.kind = "manager"
    const cold = mode === "attract" ? 0 : coldLevel
    P.cold = cold
    const visible = mgr.at || mgr.walk >= 0
    if (visible) {
      let px = mx
      let py = my
      let flip = 1
      if (mgr.walk >= 0) {
        // ドアからカウンターへ歩く
        place(0, 1.1)
        const e = smooth(0, 0.85, mgr.walk)
        px = L.cx + (mx - L.cx) * e
        py = PL.y + (my - PL.y) * e
        P.view = 1
        P.dir = -1
        P.amp = 1
        P.ph = mgr.walk * 9
        if (mgr.walk > 0.86) {
          P.view = 0
          flip = Math.max(0.1, (mgr.walk - 0.86) / 0.14)
        }
      } else {
        P.ph = 0
        if (mgr.rub > 0 || cold >= 1) {
          // 腕をさする
          const r = Math.sin(now * 16) * 0.16
          P.aL = set2(AL, 0.42, -2.0 + r)
          P.aR = set2(AR, 0.42, -2.0 - r)
          P.bob = Math.sin(now * 31) * 0.5
        } else P.bob = Math.sin(now * 1.8) * 0.5
      }
      const k = (mgr.walk >= 0 ? PL.k + (mk - PL.k) * smooth(0, 0.85, mgr.walk) : mk)
      ctx.fillStyle = "rgba(27,42,78,0.14)"
      A.oval(ctx, px, py, 17 * k, 4 * k)
      ctx.save()
      ctx.translate(px, py)
      ctx.scale(k * flip, k)
      A.figure(ctx, P)
      ctx.restore()
    }
    // カウンターとレジ
    ctx.fillStyle = C.navy
    ctx.fillRect(0, cy, cw, H - cy)
    ctx.fillStyle = C.navy2
    ctx.fillRect(0, cy, cw + 4 * u, 7 * u)
    const rx = cw * 0.66
    ctx.fillStyle = C.navy2
    A.rr(ctx, rx, cy - 21 * u, 34 * u, 22 * u, 3 * u)
    ctx.fillStyle = C.green
    A.rr(ctx, rx + 5 * u, cy - 17 * u, 15 * u, 7 * u, 1.5 * u)
    ctx.fillStyle = C.cream
    ctx.fillRect(rx + 5 * u, cy - 7 * u, 24 * u, 2 * u)
    if (cold >= 4) {
      // 0℃ で雪だるま
      const sx = rx - 20 * u
      ctx.fillStyle = C.white
      A.dot(ctx, sx, cy - 10 * u, 11 * u)
      A.dot(ctx, sx, cy - 25 * u, 7.5 * u)
      ctx.fillStyle = C.navy
      A.dot(ctx, sx - 2.6 * u, cy - 26.5 * u, 1.1 * u)
      A.dot(ctx, sx + 2.6 * u, cy - 26.5 * u, 1.1 * u)
      ctx.fillStyle = C.verm
      ctx.beginPath()
      ctx.moveTo(sx, cy - 25 * u)
      ctx.lineTo(sx + 7 * u, cy - 23.6 * u)
      ctx.lineTo(sx, cy - 22.4 * u)
      ctx.fill()
    }
    // 店長のひとこと
    if (mgr.say && mgr.at) {
      const k = Math.min(1, mgr.sayT / 0.12)
      const text = t(mgr.say)
      const size = Math.round(15 * Math.max(0.9, u))
      ctx.font = HG.draw.font(size, 800)
      const tw = ctx.measureText(text).width + 22 * u
      const bx = mx + 20 * u
      const by = my - 100 * mk - 22 * u
      ctx.save()
      ctx.translate(bx, by + 15 * u)
      ctx.scale(backOut(k), backOut(k))
      ctx.fillStyle = C.navy
      A.rr(ctx, 0, -30 * u, tw, 30 * u, 10 * u)
      ctx.beginPath()
      ctx.moveTo(8 * u, -4 * u)
      ctx.lineTo(2 * u, 9 * u)
      ctx.lineTo(20 * u, -2 * u)
      ctx.fill()
      ctx.fillStyle = C.cream
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      ctx.fillText(text, tw / 2, -15 * u + 0.5)
      ctx.restore()
    }
  }

  function drawWind() {
    const u = L.u
    ctx.lineCap = "round"
    for (const w of wind) {
      const a = Math.sin((w.t / w.life) * Math.PI)
      if (w.snow) {
        ctx.fillStyle = C.white
        ctx.globalAlpha = a
        A.dot(ctx, w.x, w.y, 2.4 * u)
        ctx.fillStyle = C.mist
        ctx.globalAlpha = a * 0.5
        A.dot(ctx, w.x + 1, w.y + 1.2, 2.4 * u)
        ctx.fillStyle = C.white
        ctx.globalAlpha = a
        A.dot(ctx, w.x, w.y, 2.2 * u)
      } else {
        const sp = Math.hypot(w.vx, w.vy)
        ctx.strokeStyle = C.navy2
        ctx.globalAlpha = a * 0.3
        ctx.lineWidth = 2.2 * u
        A.seg(ctx, w.x, w.y, w.x - (w.vx / sp) * w.len, w.y - (w.vy / sp) * w.len)
      }
    }
    ctx.globalAlpha = 1
    for (const p of puffs) {
      ctx.fillStyle = pal.far
      ctx.globalAlpha = 0.8 * (1 - p.t / 0.45)
      A.dot(ctx, p.x, p.y - p.t * 14, p.r * (0.6 + p.t * 2))
    }
    ctx.globalAlpha = 1
    for (const b of crates) {
      ctx.save()
      ctx.globalAlpha = b.t > 1.3 ? (1.6 - b.t) / 0.3 : 1
      ctx.translate(b.x, b.y - b.s * 0.35)
      ctx.rotate(b.r)
      ctx.fillStyle = C.kraft
      A.rr(ctx, -b.s / 2, -b.s * 0.35, b.s, b.s * 0.7, 2)
      ctx.fillStyle = C.navy2
      ctx.fillRect(-1.2 * u, -b.s * 0.35, 2.4 * u, b.s * 0.7)
      ctx.restore()
    }
  }

  function drawCap() {
    if (!cap) return
    const u = Math.max(0.86, L.u)
    const n = cap.lines.length
    const lh = cap.size * 1.42
    const h = lh * n + 13 * u
    const w = cap.w + 30 * u
    const k = cap.t < 0.16 ? backOut(cap.t / 0.16) : cap.t > cap.dur - 0.12 ? Math.max(0, (cap.dur - cap.t) / 0.12) : 1
    const cy = L.gy1 + 5 * L.u + 8 * u + h / 2
    ctx.save()
    ctx.translate(L.cx, cy)
    ctx.scale(k, k)
    ctx.fillStyle = C.navy
    A.rr(ctx, -w / 2, -h / 2, w, h, Math.min(h / 2, 16 * u))
    ctx.fillStyle = C.cream
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.font = HG.draw.font(cap.size, 700)
    for (let i = 0; i < n; i++) ctx.fillText(cap.lines[i], 0, (i - (n - 1) / 2) * lh + 0.5)
    ctx.restore()
  }

  function drawBanner() {
    if (!banner) return
    const u = L.u
    const k = banner.t < 0.18 ? backOut(banner.t / 0.18) : banner.t > banner.dur - 0.14 ? Math.max(0, (banner.dur - banner.t) / 0.14) : 1
    const text = t(banner.key)
    const size = Math.round(42 * u)
    ctx.font = HG.draw.font(size, 900)
    const w = Math.max(150 * u, ctx.measureText(text).width + 56 * u)
    const h = 76 * u
    ctx.save()
    ctx.translate(L.cx, L.gy0 + L.gh * 0.52)
    ctx.scale(k, k)
    ctx.rotate(-0.03)
    ctx.fillStyle = C.verm
    A.rr(ctx, -w / 2, -h / 2, w, h, 12 * u)
    ctx.strokeStyle = C.cream
    ctx.lineWidth = 2.4 * u
    HG.draw.roundRect(ctx, -w / 2 + 6 * u, -h / 2 + 6 * u, w - 12 * u, h - 12 * u, 8 * u)
    ctx.stroke()
    ctx.fillStyle = C.cream
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(text, 0, 2 * u)
    ctx.restore()
  }

  function drawRing() {
    const u = L.u
    const held = sim.held && mode !== "closing"
    if (held) {
      const usePointer = touch.on
      const x = usePointer ? touch.x : L.cx
      const y = usePointer ? touch.y : L.matY + L.matH / 2
      const age = now - (usePointer ? touch.t0 : now - 1)
      const grow = Math.min(1, age / 0.16)
      const r = (34 + 22 * backOut(grow)) * Math.max(0.9, u) + Math.sin(now * 9) * 1.5
      ctx.fillStyle = C.verm
      ctx.globalAlpha = 0.14
      A.dot(ctx, x, y, r)
      ctx.globalAlpha = 0.9
      ctx.strokeStyle = C.verm
      ctx.lineWidth = 4.5 * u
      ctx.beginPath()
      ctx.arc(x, y, r, 0, TAU)
      ctx.stroke()
      ctx.globalAlpha = 0.9
      ctx.strokeStyle = C.cream
      ctx.lineWidth = 1.6 * u
      ctx.beginPath()
      ctx.arc(x, y, r + 4.5 * u, 0, TAU)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    // 始業前: マットの上で「長押しで ひらく」
    if (mode === "attract" && attract.t > 2.2) {
      const a = Math.min(1, (attract.t - 2.2) / 0.3)
      const mxc = L.cx
      const myc = L.matY + L.matH / 2
      if (!held) {
        for (let i = 0; i < 2; i++) {
          const ph = (now * 0.8 + i * 0.5) % 1
          ctx.globalAlpha = a * (1 - ph) * 0.9
          ctx.strokeStyle = C.verm
          ctx.lineWidth = 3.5 * u
          ctx.beginPath()
          ctx.ellipse(mxc, myc, L.matW * (0.3 + 0.36 * ph), L.matH * (0.42 + 0.6 * ph), 0, 0, TAU)
          ctx.stroke()
        }
      }
      ctx.globalAlpha = a
      ctx.fillStyle = C.cream
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      HG.draw.fitText(ctx, t(attract.tapped ? "hint.keep" : "hint.hold"), mxc, myc + (sim.held ? 2 : 0) + 0.5, L.matW - 22 * u, 17 * Math.max(0.9, u), { weight: 800 })
      ctx.globalAlpha = 1
    }
  }

  function drawKounin() {
    if (kouninT < 0) return
    const u = L.u
    const e = backOut(clamp(kouninT / 0.5, 0, 1))
    const w = 74 * u
    const h = 150 * u
    const x = L.W + w - e * (w + L.W * 0.2)
    const y = L.H * 0.84
    ctx.fillStyle = "rgba(27,42,78,0.14)"
    A.oval(ctx, x, y, w * 0.7, 7 * u)
    ctx.fillStyle = C.kraft
    A.rr(ctx, x - w / 2, y - h, w, h, 4 * u)
    ctx.fillStyle = C.navy2
    ctx.fillRect(x - 1.5 * u, y - h, 3 * u, h)
    ctx.fillStyle = C.paper
    A.rr(ctx, x - w * 0.42, y - h * 0.66, w * 0.84, h * 0.2, 2 * u)
    ctx.fillStyle = C.navy
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    HG.draw.fitText(ctx, t("box.kounin"), x, y - h * 0.56, w * 0.76, 11 * u, { weight: 800, min: 5 })
    // 台車
    ctx.fillStyle = C.navy
    ctx.fillRect(x - w * 0.6, y - 3 * u, w * 1.2, 4 * u)
    A.dot(ctx, x - w * 0.4, y + 4 * u, 5 * u)
    A.dot(ctx, x + w * 0.4, y + 4 * u, 5 * u)
  }

  function drawClosing() {
    const c = closing
    const { W, H, u, cx } = L
    const dim = smooth(0.25, 0.85, c.t) * 0.66
    ctx.fillStyle = `rgba(14,22,46,${dim})`
    ctx.fillRect(0, 0, W, H)
    // 手形は暗い中で白く浮かぶ
    const glow = smooth(0.4, 1.0, c.t)
    if (glow > 0) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(L.gx0, L.gy0, L.gx1 - L.gx0, L.gh)
      ctx.clip()
      drawPrints(glow)
      drawTagsSide(-1)
      drawTagsSide(1)
      ctx.restore()
    }
    const r = c.result
    // 数字が増えていく
    if (c.t > 1.0) {
      const k = clamp((c.t - 1.0) / 0.75, 0, 1)
      const n = Math.round(r.bonks * (1 - (1 - k) * (1 - k)))
      const y = H * 0.705
      ctx.globalAlpha = Math.min(1, (c.t - 1.0) / 0.15)
      ctx.fillStyle = C.cream
      ctx.textAlign = "center"
      ctx.textBaseline = "alphabetic"
      ctx.font = HG.draw.font(Math.round(15 * Math.max(0.9, u)), 800)
      ctx.fillText(t("close.count"), cx - 78 * u, y - 46 * u)
      ctx.fillStyle = C.verm
      ctx.font = HG.draw.font(Math.round(92 * u), 900)
      const text = String(n)
      const tw = ctx.measureText(text).width
      ctx.fillText(text, cx - 78 * u - 8 * u, y + 44 * u)
      ctx.fillStyle = C.cream
      ctx.font = HG.draw.font(Math.round(22 * u), 800)
      ctx.textAlign = "left"
      ctx.fillText(t("hud.unit"), cx - 78 * u - 8 * u + tw / 2 + 4 * u, y + 44 * u)
      ctx.globalAlpha = 1
    }
    // 判定のスタンプが落ちてくる
    if (c.t > 1.8) {
      const k = clamp((c.t - 1.8) / 0.15, 0, 1)
      const sc = 2.4 - 1.4 * k * k
      ctx.save()
      ctx.globalAlpha = k
      ctx.translate(cx + 84 * u, H * 0.715)
      ctx.scale(sc, sc)
      A.stamp(ctx, 0, 0, 72 * u, t("st.head"), t("st." + r.verdict).split("\n"), { back: "rgba(251,246,234,0.96)" })
      ctx.restore()
    }
    if (run > 1 && c.t > 0.4 && c.t < 2) {
      ctx.fillStyle = C.cream
      ctx.globalAlpha = 0.7
      ctx.textAlign = "center"
      ctx.font = HG.draw.font(Math.round(12 * Math.max(0.9, u)), 700)
      ctx.fillText(t("close.skip"), cx, H * 0.86)
      ctx.globalAlpha = 1
    }
  }

  function render() {
    if (!L || !sim) return
    const { W, H, gx0, gx1, gy0, gh, u } = L
    palette(mode === "attract" ? 0 : sim.t)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.globalAlpha = 1
    ctx.fillStyle = C.cream
    ctx.fillRect(0, 0, W, H)
    drawFloor()
    const sx = shake > 0 ? Math.sin(now * 71) * 4.5 * u * shake * shake : 0
    const sy = shake > 0 ? Math.cos(now * 57) * 1.5 * u * shake * shake : 0
    // 通りと、外にいる人
    ctx.save()
    ctx.beginPath()
    ctx.rect(gx0, gy0, gx1 - gx0, gh)
    ctx.clip()
    drawOutside()
    drawVisitors(false)
    ctx.restore()
    // ガラスと枠（ぶつかると少し揺れる）
    ctx.save()
    ctx.translate(sx, sy)
    drawDoor(0)
    drawFrame()
    ctx.restore()
    drawManager()
    drawKounin()
    drawVisitors(true)
    drawWind()
    drawHud()
    drawCap()
    drawBanner()
    if (mode === "closing") drawClosing()
    drawRing()
  }

  return {
    onResult: null,
    setup(c, a) {
      canvas = c
      api = a
      ctx = canvas.getContext("2d")
      const stage = document.getElementById("hg-stage")
      HG.input.guard(stage)
      HG.input.pointer(canvas, {
        down: (p) => press(p.x, p.y),
        move: (p) => {
          touch.x = p.x
          touch.y = p.y
        },
        up: (p, e) => release(!e || e.type !== "pointerup"),
      })
      // スペースキーを押している間も開く
      document.addEventListener("keydown", (e) => {
        if (e.key !== " " || e.repeat || mode !== "day") return
        e.preventDefault()
        press(L ? L.cx : 0, L ? L.matY : 0)
        touch.on = false
      })
      document.addEventListener("keyup", (e) => {
        if (e.key === " " && mode === "day") release(false)
      })
      sim = DoorSim.create()
      sim.attract()
      mgr.at = false
      loop = HG.loop({ step: 1 / 120, update, render })
      layout()
      loop.start()
    },
    start(o) {
      run = o.run
      const fromDoor = mode === "attract" && attract.begun && run === 1
      if (!fromDoor) {
        sim = DoorSim.create()
        mgr.at = true
        mgr.walk = -1
        touch.on = false
      } else pushCap("cap.morning")
      let first = false
      if (run === 1 && !HG.store.get("played")) first = true
      HG.store.set("played", 1)
      sim.beginDay({ seed: o.seed, first, bot: BOT })
      mode = "day"
      closing = null
      cap = fromDoor ? cap : null
      if (!fromDoor) capQ.length = 0
      banner = { key: "cap.open", t: 0, dur: 0.6 }
      shownBonks = 0
      coldLevel = 0
      kouninT = -1
      wind.length = 0
      crates.length = 0
      mgr.say = null
      sprites.clear()
      layout()
      loop.start()
    },
    resize() {
      if (canvas) layout()
    },
    setLang() {
      cap = null
    },
    debug() {
      if (!sim) return {}
      return {
        t: Math.round(sim.t * 1000) / 1000, clock: clockText(), W: Math.round(sim.W * 1000) / 1000, held: sim.held, temp: Math.round(sim.temp * 10) / 10,
        bonks: sim.bonks, entered: sim.entered, pinches: sim.pinches, presses: sim.presses, phase: mode === "attract" ? "attract" : mode === "day" ? "day" : "closing",
        next: sim.next(), awkward: sim.awkward, gaveUp: sim.gaveUp, pigeons: sim.pigeons,
      }
    },
  }
})()

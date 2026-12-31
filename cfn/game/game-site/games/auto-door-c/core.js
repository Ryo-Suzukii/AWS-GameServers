"use strict"

// 自動ドア（手動）: 遊ぶ場面。店の中からガラスの自動ドアごしに通りを見ている。
// 出来事（だれがいつ来て、どうなったか）は sim.js、絵の部品は art.js。ここは入力と描画と演出。
const Core = (() => {
  const A = DoorArt
  const C = A.C
  const Sim = DoorSim
  const TAU = Math.PI * 2
  const params = new URLSearchParams(location.search)
  const FAST = params.get("fast") === "1" ? 3 : 1
  const BOT = ["perfect", "novice", "always", "never", "tap"].includes(params.get("bot")) ? params.get("bot") : ""
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
  const smooth = (x) => {
    x = clamp(x, 0, 1)
    return x * x * (3 - 2 * x)
  }
  const backOut = (x) => {
    x = clamp(x, 0, 1) - 1
    return 1 + 2.9 * x * x * x + 1.9 * x * x
  }
  const hash2 = (a, b) => {
    let h = (Math.imul(a + 17, 374761393) ^ Math.imul(b + 91, 668265263)) >>> 0
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
    return (h >>> 8) / 16777216
  }

  let canvas, g, api, loop
  let vw = 0
  let vh = 0
  let dpr = 1
  const L = {}
  let phase = "attract" // attract → day → closing → done
  let S = null
  let run = 0
  let now = 0
  let attractT = 0
  let pointerHeld = false
  let keyHeld = false
  let holdDur = 0
  let touched = false
  let tapped = false
  let begun = false
  let extrasIn = false
  let ring = null
  let caption = null
  let banner = null
  let hudT = -1
  let hudPop = -9
  let shakeT = -9
  let fx = []
  let wind = []
  let boxes = []
  let extraPrints = []
  let ghost = null
  let closing = null
  let kouninT = -1
  const mgr = { home: false, bubble: -9, coat: -1, blanket: -1, snow: -1, cold: false, wave: -9 }
  const sprites = new Map()
  let bgCache = null
  let bgKey = ""
  let floorCache = null
  const widths = new Map()

  const t = (key, values) => api.t(key, values)
  const sfx = (name) => {
    const s = SOUNDS[name]
    if (s) HG.sfx.play(s)
  }
  const SOUNDS = {
    open: { wave: "noise", f: [500, 2200], t: 0.2, v: 0.1, q: 1.5 },
    shut: [{ wave: "sine", f: [130, 60], t: 0.09, v: 0.28 }, { wave: "noise", f: [900, 300], t: 0.05, v: 0.06 }],
    bonk: [{ wave: "sine", f: [170, 48], t: 0.2, v: 0.6 }, { wave: "noise", f: [500, 120], t: 0.08, v: 0.35, q: 0.8 }, { wave: "triangle", f: [90, 70], t: 0.3, v: 0.25, at: 0.02 }],
    squeak: [{ wave: "triangle", f: [900, 520], t: 0.13, v: 0.1 }, { wave: "triangle", f: [760, 420], t: 0.16, v: 0.1, at: 0.17 }, { wave: "triangle", f: [620, 340], t: 0.14, v: 0.08, at: 0.36 }],
    chime: [{ wave: "sine", f: 784, t: 0.16, v: 0.13 }, { wave: "sine", f: 1047, t: 0.28, v: 0.13, at: 0.13 }],
    coo: [{ wave: "sine", f: [430, 340], t: 0.14, v: 0.16 }, { wave: "sine", f: [460, 330], t: 0.2, v: 0.16, at: 0.17 }],
    peck: { wave: "square", f: 1900, t: 0.03, v: 0.07 },
    pop: { wave: "triangle", f: [480, 920], t: 0.07, v: 0.12 },
    pinch: [{ wave: "sine", f: [300, 200], t: 0.08, v: 0.25 }, { wave: "triangle", f: [800, 1100], t: 0.08, v: 0.08, at: 0.05 }],
    wind: { wave: "noise", f: [400, 1400], t: 0.5, v: 0.07, q: 0.6 },
    stamp: [{ wave: "sine", f: [110, 45], t: 0.22, v: 0.6 }, { wave: "noise", f: [300, 100], t: 0.1, v: 0.3, q: 0.7 }],
    tick: { wave: "square", f: 1200, t: 0.025, v: 0.05 },
  }

  // ---- 配置 ----
  function layout() {
    const fit = HG.fitCanvas(canvas)
    vw = fit.width
    vh = fit.height
    dpr = fit.dpr
    L.cx = vw / 2
    L.hud = Math.round(vh * 0.11)
    L.ty0 = L.hud
    L.ty1 = Math.round(vh * 0.175)
    L.gy0 = L.ty1
    L.gy1 = Math.round(vh * 0.61)
    L.fx0 = Math.round(vw * 0.06)
    L.fx1 = vw - L.fx0
    L.slide = vw * 0.19
    L.pw = vw * 0.25
    L.feet = L.gy1 - 5
    L.ph = Math.min((L.gy1 - L.gy0) * 0.57, vw * 0.5)
    L.hz = L.feet - L.ph * 0.86
    L.matY = L.gy1 + vh * 0.135
    L.ct = Math.round(vh * 0.815)
    L.mh = L.ph * 1.06
    L.u = vw / 390
    sprites.clear()
    widths.clear()
    bgKey = ""
    floorCache = null
  }
  const sc = (z) => (z <= 1 ? 1 / (1 + (1 - z) * 4) : 1 + (z - 1) * 1.5)
  const px = (x, z) => L.cx + x * vw * sc(z)
  const py = (z) => L.hz + (L.feet - L.hz) * sc(z)

  function font(size, weight = 800, family = "sans") {
    return HG.draw.font(Math.round(size * 10) / 10, weight, family)
  }
  function textW(text, f) {
    const key = f + "|" + text
    let w = widths.get(key)
    if (w === undefined) {
      if (widths.size > 400) widths.clear()
      g.font = f
      w = g.measureText(text).width
      widths.set(key, w)
    }
    return w
  }
  // 幅に収まる大きさの font を返す（測るのは最初の 1 回だけ）
  function fitFont(text, maxW, size, weight = 800, family = "sans") {
    const w = textW(text, font(size, weight, family))
    return w > maxW ? font(Math.max(8, (size * maxW) / w), weight, family) : font(size, weight, family)
  }

  // ---- 入力 ----
  function doorPress(x, y) {
    ring = { x, y, t0: now, up: -1 }
    if (phase === "attract") {
      if (!S.held) {
        S.held = true
        S.soft = false
        if (S.W < 0.02) sfx("open")
      }
      touched = true
      holdDur = 0
    } else if (phase === "day") Sim.press(S)
    else if (phase === "closing" && closing && run > 1 && closing.t > 0.4) closing.t = Math.max(closing.t, closing.total)
  }
  function doorRelease(soft) {
    if (ring && ring.up < 0) ring.up = now
    if (phase === "attract") {
      if (holdDur < 0.3 && S.held) tapped = true
      Sim.release(S, soft)
    } else Sim.release(S, soft)
  }

  // ---- 出来事 ----
  function say(key, values) {
    const lines = t(key, values).split("\n")
    caption = { lines, t0: now, life: lines.length > 1 ? 2.1 : 1.3 }
  }

  function handle(ev) {
    switch (ev.e) {
      case "caption":
        if (phase === "attract" && ev.a === "cap.whirr") break
        say(ev.a)
        break
      case "sfx":
        sfx(ev.a)
        break
      case "shut":
        sfx("shut")
        L.settle = now
        break
      case "bonk": {
        const v = ev.a
        if (phase === "attract") say("cap.manager")
        else hudPop = now + 0.12
        shakeT = now + 0.12
        sfx("bonk")
        HG.buzz(30)
        fx.push({ k: "gon", x: px(v.x, 1), y: py(1) - L.ph * 0.98, t0: now, life: 0.75, seed: v.id })
        break
      }
      case "print":
        sfx("pop")
        break
      case "kidprint":
        extraPrints.push({ k: "kid", x: clamp(0.5 + ev.a.x / 0.88, 0.08, 0.92), n: 0, id: "k" + ev.a.id, on: true })
        break
      case "pinch":
        sfx("pinch")
        HG.buzz(15)
        break
      case "awkward":
        mgr.bubble = now
        sfx("wind")
        for (let i = 0; i < 10; i++) gust(true)
        break
      case "sparkle":
        fx.push({ k: "spark", x: px(ev.a.x, ev.a.z), y: py(ev.a.z) - L.ph * sc(ev.a.z) * 1.05, t0: now, life: 0.5 })
        break
      case "boxes":
        for (let i = 0; i < 3; i++) boxes.push({ t0: now + i * 0.07, i, x0: px(ev.a.x, 1), tx: L.cx + vw * (0.2 + i * 0.09), ty: L.gy1 + vh * (0.1 + 0.035 * i) })
        sfx("pop")
        break
      case "close":
        closing = { t: 0, total: 2.7 + Math.min(S.bonks, 14) * 0.05, result: Sim.result(S), tags: 0, stamped: false, counted: 0 }
        phase = "closing"
        banner = { key: "banner.close", t0: now, life: 0.9 }
        pointerHeld = keyHeld = false
        if (ring && ring.up < 0) ring.up = now
        sfx("shut")
        break
    }
  }

  function gust(strong) {
    if (wind.length > 26) return
    const gap = S.W * L.slide
    const snow = Math.random() < 0.3
    wind.push({ x: L.cx + (Math.random() * 2 - 1) * gap * 0.8, y: L.gy1 - Math.random() * L.ph * 0.5, vx: (Math.random() * 2 - 1) * 70, vy: 150 + Math.random() * 150 + (strong ? 80 : 0), t0: now, life: 0.5 + Math.random() * 0.3, snow })
  }

  // ---- 開店前（題名の画面のうしろで動いている） ----
  function startAttract() {
    phase = "attract"
    S = Sim.create({ seed: 1 })
    S.queue.length = 0
    S.phase = "attract"
    attractT = 0
    const m = Sim.spawn(S, { type: "manager", at: 1.6, lane: 0.015 })
    m.z0 = 0.33
    m.z = 0.33
    m.x0 = 0.03
    m.forever = true
    m.locked = true
    m.age = 1
  }

  function attractStep(dt) {
    attractT += dt
    if (S.held) {
      holdDur += dt
      if (holdDur >= 0.3 && !begun) {
        begun = true
        api.begin()
        return
      }
    }
    if (!extrasIn && !touched && attractT >= 8) {
      // だれも開けないので、列ができる
      extrasIn = true
      const lead = S.visitors.find((v) => v.type === "manager")
      const spots = [["walker", 0.37, 0.92], ["passer", -0.52, 0.88], ["turner", 0.55, 0.85]]
      spots.forEach(([type, x, z], i) => {
        const v = Sim.spawn(S, { type: "walker", at: 99, lane: x })
        v.type = type
        v.state = "dance"
        v.view = "front"
        v.st = lead && lead.state === "dance" ? lead.st : 0
        v.x = x
        v.z = z
        v.side = x < 0 ? -1 : 1
        v.asideX = x
        v.bonked = v.forever = v.locked = true
        v.age = -0.25 * i
      })
      sfx("pop")
    }
  }

  // ---- 1 日 ----
  function startDay(seed) {
    const old = S
    const first = params.get("first") !== null ? params.get("first") === "1" : !HG.store.get("played", false)
    HG.store.set("played", true)
    S = Sim.create({ seed, first, bot: BOT })
    fx = []
    wind = []
    boxes = []
    extraPrints = []
    closing = null
    kouninT = -1
    caption = null
    ghost = null
    mgr.coat = mgr.blanket = mgr.snow = -1
    mgr.cold = false
    mgr.bubble = -9
    hudT = now
    hudPop = -9
    if (phase === "attract" && old) {
      // 開店前に開けていたドアは、そのまま開いている
      S.W = old.W
      S.held = old.held
      S.hang = old.hang
      S.tapMin = old.tapMin
      if (old.prints.length) ghost = { print: old.prints[0], t0: now }
      if (begun) {
        for (const v of old.visitors) {
          if (v.type === "manager") {
            v.locked = false
            S.visitors.push(v)
          } else if (v.state === "dance") {
            v.state = "leave"
            v.st = 0
            v.view = "side"
            v.dir = v.x < 0 ? -1 : 1
            S.visitors.push(v)
          }
        }
        mgr.home = !S.visitors.some((v) => v.type === "manager")
      } else mgr.home = true
    } else {
      mgr.home = true
      pointerHeld = keyHeld = false
    }
    if (mgr.home) mgr.wave = now
    phase = "day"
    banner = { key: "banner.open", t0: now, life: run > 1 ? 0.45 : 0.6 }
    sfx("chime")
  }

  function closingStep(dt) {
    const c = closing
    c.t += dt
    const n = Math.min(c.result.bonks, 14)
    // 札が 1 枚ずつ付く
    while (c.tags < n && c.t >= 0.75 + c.tags * 0.09) {
      c.tags++
      sfx("tick")
    }
    const stampAt = 1.35 + n * 0.09
    if (!c.stamped && c.t >= stampAt) {
      c.stamped = true
      c.stampT = now
      shakeT = now
      sfx("stamp")
      HG.buzz(40)
    }
    c.total = stampAt + 1.25
    if (c.t >= c.total && phase === "closing") {
      phase = "done"
      if (window.DoorBook) window.DoorBook.add(c.result.verdict)
      api.finish(c.result)
      loop.stop()
    }
  }

  function update(dt) {
    now += dt
    for (let i = 0; i < FAST; i++) {
      if (phase === "done") return
      if (phase === "attract") {
        attractStep(dt)
        if (phase !== "attract") continue
      }
      Sim.step(S, dt)
      if (S.events.length) {
        const list = S.events.splice(0)
        for (const ev of list) handle(ev)
      }
      if (phase === "day") {
        if (kouninT < 0 && S.t >= 44.0 && S.flags.includes("kounin")) {
          kouninT = now
          say("cap.kounin")
        }
        for (const v of S.visitors) {
          if (v.type === "manager" && v.state === "inside" && v.st > 0.85) {
            mgr.home = true
            mgr.wave = now
          }
        }
        if (!mgr.home && !S.visitors.some((v) => v.type === "manager")) mgr.home = true
        // 寒さ
        if (S.temp < 15 && !mgr.cold) {
          mgr.cold = true
          mgr.bubble = now
        }
        if (S.temp < 10 && mgr.coat < 0) {
          mgr.coat = now
          sfx("pop")
        }
        if (S.temp < 5 && mgr.blanket < 0) {
          mgr.blanket = now
          sfx("pop")
        }
        if (S.temp <= 0 && mgr.snow < 0) {
          mgr.snow = now
          sfx("pop")
        }
      }
      if (phase === "closing" && closing) closingStep(dt)
    }
    // 風と雪（見た目だけ）
    if (S && S.W > 0.3 && phase !== "attract" && Math.random() < dt * (10 + 22 * S.W)) gust(false)
    for (const v of S ? S.visitors : []) {
      if (v.type === "runner" && v.state === "approach" && Math.random() < dt * 16) fx.push({ k: "dust", wx: v.x + (Math.random() - 0.5) * 0.05, z: v.z - 0.02, t0: now, life: 0.4 })
    }
  }

  // ===========================================================================
  // 描画
  // ===========================================================================

  function paintOutside(dayT) {
    const w = L.fx1 - L.fx0
    const h = L.gy1 - L.gy0
    if (!bgCache) bgCache = document.createElement("canvas")
    const cw = Math.round(w * dpr)
    const ch = Math.round(h * dpr)
    if (bgCache.width !== cw || bgCache.height !== ch) {
      bgCache.width = cw
      bgCache.height = ch
    }
    const b = bgCache.getContext("2d")
    b.setTransform(dpr, 0, 0, dpr, -L.fx0 * dpr, -L.gy0 * dpr)
    const x0 = L.fx0
    const x1 = L.fx1
    const y0 = L.gy0
    const y1 = L.gy1
    const dusk = smooth((dayT - 26) / 5)
    const night = smooth((dayT - 30.5) / 4)
    const by = py(-0.3)
    const sky = by - y0
    const u = L.u

    // 空
    b.fillStyle = C.tint
    b.fillRect(x0, y0, w, sky + 2)
    if (night < 0.6) {
      // 雲
      b.fillStyle = C.paper
      for (const [fx_, fy, s] of [[0.2, 0.2, 1], [0.6, 0.38, 0.7]]) {
        const cx_ = x0 + w * fx_
        const cy = y0 + sky * fy
        HG.draw.roundRect(b, cx_ - 30 * s * u, cy - 7 * s * u, 60 * s * u, 14 * s * u, 7 * s * u)
        b.fill()
        b.beginPath()
        b.arc(cx_ - 8 * s * u, cy - 7 * s * u, 11 * s * u, 0, TAU)
        b.arc(cx_ + 10 * s * u, cy - 5 * s * u, 8 * s * u, 0, TAU)
        b.fill()
      }
    }
    if (dusk > 0.05) {
      const den = [0.8, 0.55, 0.32, 0.14]
      for (let i = 0; i < 4; i++) {
        b.fillStyle = A.dots(b, C.red, Math.round(den[i] * dusk * 20) / 20, 5)
        b.fillRect(x0, by - (sky * (i + 1)) / 4, w, sky / 4 + 1)
      }
    }
    // 太陽
    const su = clamp(dayT / 33, 0, 1)
    const sunX = x0 + w * (0.8 - 0.5 * su)
    const sunY = by - sky * (-0.2 + 0.98 * Math.sin(Math.PI * (0.25 + 0.75 * su)))
    const sr = vw * 0.082
    if (night < 0.9) {
      b.fillStyle = A.dots(b, C.red, 0.28, 4)
      b.beginPath()
      b.arc(sunX, sunY, sr * 1.5, 0, TAU)
      b.fill()
      b.fillStyle = C.navy
      b.beginPath()
      b.arc(sunX - 2, sunY - 1.5, sr, 0, TAU)
      b.fill()
      b.fillStyle = C.red
      b.beginPath()
      b.arc(sunX, sunY, sr, 0, TAU)
      b.fill()
    }
    if (night > 0.05) {
      b.fillStyle = A.dots(b, C.navy, Math.round(night * 0.9 * 20) / 20, 4)
      b.fillRect(x0, y0, w, sky + 2)
    }
    if (night > 0.7) {
      // 月と星
      b.fillStyle = C.paper
      b.beginPath()
      b.arc(x0 + w * 0.22, y0 + sky * 0.24, vw * 0.045, 0, TAU)
      b.fill()
      b.fillStyle = A.dots(b, C.navy, 0.3, 3)
      b.beginPath()
      b.arc(x0 + w * 0.22 + vw * 0.018, y0 + sky * 0.24 - vw * 0.01, vw * 0.034, 0, TAU)
      b.fill()
      b.fillStyle = C.paper
      for (let i = 0; i < 9; i++) b.fillRect(x0 + w * hash2(i, 3), y0 + sky * 0.6 * hash2(i, 5), 2, 2)
    }

    // 街並み
    const dark = night >= 0.5
    const B = [[0, 0.14, 0.44], [0.13, 0.1, 0.66], [0.22, 0.15, 0.36], [0.36, 0.1, 0.8], [0.45, 0.15, 0.5], [0.59, 0.09, 0.3], [0.67, 0.12, 0.7], [0.78, 0.1, 0.46], [0.87, 0.14, 0.58]]
    B.forEach(([fx_, fw, fh], bi) => {
      const bx = x0 + w * fx_
      const bw = w * fw
      const bh = sky * 0.86 * fh
      b.fillStyle = dark ? C.navy : C.paper
      b.fillRect(bx, by - bh, bw, bh + 1)
      if (!dark) {
        b.fillStyle = A.dots(b, dusk > 0.5 ? C.red : C.navy, 0.2, 3)
        b.fillRect(bx + bw * 0.68, by - bh, bw * 0.32, bh)
        if (night > 0.05) {
          b.fillStyle = A.dots(b, C.navy, Math.round(night * 20) / 20, 4)
          b.fillRect(bx, by - bh, bw, bh)
        }
        b.strokeStyle = C.navy
        b.lineWidth = 2
        b.strokeRect(bx, by - bh, bw, bh + 2)
      }
      const cols = Math.max(2, Math.floor(bw / (9 * u)))
      const rows = Math.max(2, Math.floor(bh / (12 * u)))
      for (let r = 0; r < rows - 1; r++) {
        for (let c = 0; c < cols; c++) {
          const hsh = hash2(bi * 31 + c, r)
          if (dark ? hsh > 0.5 : hsh > 0.62) continue
          b.fillStyle = dark ? (hsh < 0.07 ? C.red : C.paper) : C.navy
          b.fillRect(bx + ((c + 0.3) * bw) / cols, by - bh + (r + 0.45) * (bh / rows), (bw / cols) * 0.42, (bh / rows) * 0.45)
        }
      }
      if (bi === 4) {
        // むかいの店のひさし
        b.fillStyle = C.navy
        b.fillRect(bx - 2, by - 15 * u, bw + 6, 9 * u)
        b.fillStyle = C.red
        b.fillRect(bx, by - 16 * u, bw + 2, 8 * u)
        b.fillStyle = C.paper
        for (let i = 0; i < 4; i++) b.fillRect(bx + (bw * (i + 0.3)) / 4, by - 16 * u, bw / 9, 8 * u)
      }
    })

    // 地面: むこうの歩道、車道、手前の歩道
    const yRoad0 = py(0.12)
    const yRoad1 = py(0.62)
    b.fillStyle = C.paper
    b.fillRect(x0, by, w, y1 - by)
    b.fillStyle = A.dots(b, C.navy, dark ? 0.85 : 0.42, 4)
    b.fillRect(x0, yRoad0, w, yRoad1 - yRoad0)
    if (night > 0.05) {
      b.fillStyle = A.dots(b, C.navy, Math.round(night * 0.55 * 20) / 20, 4)
      b.fillRect(x0, by, w, yRoad0 - by)
      b.fillRect(x0, yRoad1, w, y1 - yRoad1)
    }
    b.fillStyle = C.navy
    b.fillRect(x0, by - 1, w, 2.5)
    b.fillRect(x0, yRoad0 - 1, w, 2)
    b.fillRect(x0, yRoad1 - 1.5, w, 3.5)
    b.fillStyle = C.paper
    const yMid = py(0.4)
    for (let i = -4; i <= 4; i++) b.fillRect(L.cx + i * 0.19 * w - 0.05 * w, yMid - 1.5, 0.1 * w, 3)

    // センサーの範囲（夜は店の明かりがもれて、ここだけ明るい）
    const range = () => {
      b.beginPath()
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * Math.PI
        const z = 1 - (1 - Sim.LINE_Z) * Math.sin(a)
        const X = px(Sim.RANGE * Math.cos(a), z)
        const Y = py(z)
        if (i === 0) b.moveTo(X, Y + 6)
        b.lineTo(X, Y)
      }
      b.lineTo(px(-Sim.RANGE, 1), py(1) + 6)
    }
    if (night > 0.05) {
      b.globalAlpha = night
      b.fillStyle = C.paper
      range()
      b.fill()
      b.globalAlpha = 1
    }
    // 敷石の目地
    b.strokeStyle = C.tint
    b.lineWidth = 1.5
    b.beginPath()
    for (let i = -5; i <= 5; i++) {
      b.moveTo(px(i * 0.28, 0.62), yRoad1 + 2)
      b.lineTo(px(i * 0.28, 1.05), py(1.05))
    }
    for (const z of [0.76, 0.9]) {
      b.moveTo(x0, py(z))
      b.lineTo(x1, py(z))
    }
    b.stroke()
    b.strokeStyle = C.red
    b.lineWidth = 3.5 * u
    b.setLineDash([9 * u, 7 * u])
    range()
    b.stroke()
    b.setLineDash([])

    // 街灯
    {
      const z = 0.62
      const s = sc(z) * L.ph
      const lx = px(-0.78, z)
      const ly = py(z)
      const top = ly - s * 1.7
      if (night > 0.3) {
        b.fillStyle = A.dots(b, C.paper, 0.3, 4)
        b.beginPath()
        b.moveTo(lx + s * 0.22, top + s * 0.08)
        b.lineTo(lx + s * 0.75, ly + 4)
        b.lineTo(lx - s * 0.25, ly + 4)
        b.fill()
      }
      b.strokeStyle = C.paper
      b.lineCap = "round"
      b.lineWidth = 7
      b.beginPath()
      b.moveTo(lx, ly)
      b.lineTo(lx, top)
      b.lineTo(lx + s * 0.22, top)
      b.stroke()
      b.strokeStyle = C.navy
      b.lineWidth = 3.5
      b.stroke()
      b.fillStyle = C.navy
      HG.draw.roundRect(b, lx + s * 0.1, top - 3, s * 0.26, s * 0.1, 3)
      b.fill()
      b.fillStyle = night > 0.3 ? C.paper : C.tint
      b.beginPath()
      b.arc(lx + s * 0.23, top + s * 0.1, s * 0.07, 0, Math.PI)
      b.fill()
    }
    // 冬の木
    {
      const z = -0.05
      const s = sc(z) * L.ph
      const tx = px(1.45, z)
      const ty = py(z)
      b.strokeStyle = dark ? C.navy : C.navy
      b.lineCap = "round"
      b.lineWidth = Math.max(2, s * 0.09)
      b.beginPath()
      b.moveTo(tx, ty)
      b.lineTo(tx, ty - s * 1.3)
      b.stroke()
      b.lineWidth = Math.max(1.2, s * 0.045)
      b.beginPath()
      for (const [a0, len, at] of [[-0.7, 0.7, 0.6], [0.6, 0.8, 0.75], [-0.4, 0.6, 1.0], [0.45, 0.55, 1.15], [-1.0, 0.4, 0.9], [0.1, 0.5, 1.3]]) {
        b.moveTo(tx, ty - s * at)
        b.lineTo(tx + Math.sin(a0) * s * len, ty - s * at - Math.cos(a0) * s * len)
      }
      b.stroke()
    }
    // メニューの看板
    {
      const z = 0.83
      const s = sc(z) * L.ph
      const bx = px(0.36, z)
      const yb = py(z)
      b.strokeStyle = C.navy
      b.lineWidth = 3
      b.beginPath()
      b.moveTo(bx - s * 0.13, yb)
      b.lineTo(bx - s * 0.1, yb - s * 0.3)
      b.moveTo(bx + s * 0.13, yb)
      b.lineTo(bx + s * 0.1, yb - s * 0.3)
      b.stroke()
      b.fillStyle = C.paper
      HG.draw.roundRect(b, bx - s * 0.16 - 2, yb - s * 0.5 - 2, s * 0.32 + 4, s * 0.4 + 4, 3)
      b.fill()
      b.fillStyle = C.navy
      HG.draw.roundRect(b, bx - s * 0.16, yb - s * 0.5, s * 0.32, s * 0.4, 2)
      b.fill()
      b.fillStyle = C.red
      b.fillRect(bx - s * 0.12 + 1, yb - s * 0.46 + 1, s * 0.24, s * 0.07)
      b.fillStyle = C.paper
      for (let i = 0; i < 3; i++) b.fillRect(bx - s * 0.11, yb - s * 0.33 + i * s * 0.07, s * (0.2 - i * 0.04), s * 0.025)
    }
  }

  function paintFloor() {
    if (!floorCache) floorCache = document.createElement("canvas")
    const h = vh - L.gy1
    floorCache.width = Math.round(vw * dpr)
    floorCache.height = Math.round(h * dpr)
    const b = floorCache.getContext("2d")
    b.setTransform(dpr, 0, 0, dpr, 0, 0)
    b.fillStyle = C.paper
    b.fillRect(0, 0, vw, h)
    // 市松の床（遠近つき）
    const thr = 8
    const vp = -h * 0.55
    const F = thr - vp
    const ys = []
    for (let k = 0; k < 9; k++) {
      const d = 1 - k * 0.115
      if (d <= 0.1) break
      ys.push(vp + F / d)
    }
    const cw = vw * 0.125
    const xa = (j, y) => vw / 2 + (j * cw * (y - vp)) / (thr - vp)
    b.fillStyle = C.tint
    for (let k = 0; k < ys.length - 1; k++) {
      const ya = ys[k]
      const yb = ys[k + 1]
      if (ya > h) break
      for (let j = -9; j < 9; j++) {
        if ((j + k) & 1) continue
        b.beginPath()
        b.moveTo(xa(j, ya), ya)
        b.lineTo(xa(j + 1, ya), ya)
        b.lineTo(xa(j + 1, yb), yb)
        b.lineTo(xa(j, yb), yb)
        b.fill()
      }
    }
    // しきい
    b.fillStyle = C.navy
    b.fillRect(0, 0, vw, thr)
    b.fillStyle = A.dots(b, C.navy, 0.3, 3)
    b.fillRect(0, thr, vw, 5)
  }

  function mark(kind, x, y, s) {
    g.save()
    g.translate(x, y)
    if (kind === "?" || kind === "!") {
      g.font = `900 ${Math.round(s)}px "Arial Black","Helvetica Neue",Arial,sans-serif`
      g.textAlign = "center"
      g.textBaseline = "alphabetic"
      g.lineJoin = "round"
      g.strokeStyle = C.paper
      g.lineWidth = Math.max(3, s * 0.3)
      g.strokeText(kind, 0, 0)
      g.fillStyle = C.navy
      g.fillText(kind, 1.5, 1.5)
      g.fillStyle = C.red
      g.fillText(kind, 0, 0)
    } else if (kind === "sweat") {
      g.fillStyle = C.paper
      g.strokeStyle = C.navy
      g.lineWidth = 1.5
      for (const [dx, dy, r] of [[0, 0, 1], [s * 0.5, -s * 0.3, 0.7]]) {
        g.beginPath()
        g.moveTo(dx, dy - s * 0.5 * r)
        g.quadraticCurveTo(dx + s * 0.34 * r, dy + s * 0.15 * r, dx, dy + s * 0.25 * r)
        g.quadraticCurveTo(dx - s * 0.34 * r, dy + s * 0.15 * r, dx, dy - s * 0.5 * r)
        g.fill()
        g.stroke()
      }
    } else if (kind === "lines") {
      // びっくりの線
      g.strokeStyle = C.red
      g.lineWidth = Math.max(2, s * 0.12)
      g.lineCap = "round"
      g.beginPath()
      for (const a of [-2.2, -1.57, -0.94]) {
        g.moveTo(Math.cos(a) * s * 0.5, Math.sin(a) * s * 0.5)
        g.lineTo(Math.cos(a) * s, Math.sin(a) * s)
      }
      g.stroke()
    }
    g.restore()
  }

  function shadow(x, y, w) {
    g.fillStyle = A.dots(g, C.navy, 0.5, 3)
    g.beginPath()
    g.ellipse(x, y + 1, w, Math.max(2, w * 0.2), 0, 0, TAU)
    g.fill()
  }

  const STEP_T = { walker: 0.15, phone: 0.14, runner: 0.07, courier: 0.19, granny: 0.3, kid: 0.1, turner: 0.14, passer: 0.13, mirror: 0.15, reader: 0.16, manager: 0.15 }

  // 1 人ぶんの姿勢を決めて描く。layer: 0 = ガラスのむこう, 1 = ドアのところ, 2 = 店の中
  function drawVisitor(v, layer) {
    const type = v.type
    const inDoor = v.inDoor
    const inside = v.state === "inside"
    const want = inside ? 2 : inDoor ? 1 : 0
    if (want !== layer) return
    let z = v.z
    let s = sc(z)
    let x = px(v.x, z)
    let y = py(z)
    let h = L.ph * s
    const stepT = STEP_T[type] || 0.15
    const fr = Math.floor(v.age / stepT)

    if (inside) {
      // 店に入ってきた人は、右へ歩いていく（店長はカウンターへ）
      const p = clamp(v.st / 0.9, 0, 1)
      const x0 = px(v.x, 1.12)
      const y0 = py(1.12)
      if (type === "manager") {
        const e = smooth(p)
        x = x0 + (vw * 0.175 - x0) * e
        y = y0 + (L.ct + L.mh * 0.4 - y0) * e
        h = L.ph * 1.18 + (L.mh - L.ph * 1.18) * e
      } else {
        const e = p * p
        x = x0 + (vw * 1.2 - x0) * e
        y = y0 + vh * 0.13 * Math.sqrt(p)
        h = L.ph * (1.18 + 0.22 * p)
      }
      if (type === "pigeon") {
        A.pigeon(g, { x, y, h, view: "side", dir: 1, f: Math.floor(v.age / 0.08) })
        return
      }
      shadow(x, y, h * 0.2)
      A.figure(g, { x, y, h, type, view: type === "manager" ? "front" : "side", dir: 1, pose: "walk", f: Math.floor(v.age / 0.11), noBoxes: v.noBoxes })
      return
    }

    if (type === "pigeon") {
      const o = { x, y, h, view: "front", dir: v.dir, f: fr }
      if (v.state === "wait") {
        o.view = "side"
        o.dir = v.lane < 0 ? 1 : -1
        o.f = 0
        o.peck = (v.st > 1.2 && v.st < 1.34) || (v.st > 2.0 && v.st < 2.14)
        if (v.nerve > 0.05) o.f = Math.floor(now / 0.08)
      } else if (v.state === "leave") {
        o.view = "side"
        o.f = Math.floor(v.age / 0.09)
      } else o.f = Math.floor(v.age / 0.12)
      if (!inDoor) shadow(x, y, h * 0.07)
      A.pigeon(g, o)
      return
    }

    const o = { x, y, h, type, view: v.view, dir: v.dir, pose: "walk", f: fr, noBoxes: v.noBoxes }
    let mk = null
    switch (v.state) {
      case "approach":
        if (type === "runner") o.pose = "run"
        if (v.turned && v.st < 0.14) {
          o.pose = "stand"
          mk = "!"
        }
        break
      case "cross":
        if (v.peek) mk = "!"
        break
      case "grace":
        o.f = 0
        break
      case "hit": {
        const spread = v.print && v.print.k === "spread"
        o.pose = spread ? "spread" : "flat"
        o.face = 1
        if (S.freeze > 0) {
          // ぶつかった瞬間（止め絵）
          o.sx = 1.46
          o.sy = 0.7
          o.face = 2
        } else {
          const q = Math.exp(-v.st * 16) * Math.cos(v.st * 46)
          o.sx = 1.28 + 0.16 * q
          o.sy = 0.82 - 0.1 * q
        }
        o.view = "front"
        break
      }
      case "slide": {
        const p = clamp(v.st / 0.5, 0, 1)
        // きゅっ、きゅっ、と引っかかりながら落ちる
        const seg = Math.min(2, Math.floor(p * 3))
        const k = (seg + smooth((p * 3 - seg) * 1.8)) / 3
        o.pose = v.print && v.print.k === "spread" ? "spread" : "flat"
        o.k = k * 1.2
        o.face = 1
        o.sx = 1.28
        o.sy = 0.82
        o.view = "front"
        break
      }
      case "peel":
        o.view = "front"
        if (v.st < 0.12) {
          o.pose = "stand"
          o.sx = 0.86
          o.sy = 1.12
          o.lift = h * 0.04
        } else {
          o.pose = "look"
          mk = "?"
        }
        break
      case "aside":
      case "reenter":
        o.view = "front"
        o.f = Math.floor(v.age / 0.08)
        break
      case "dance": {
        o.view = "front"
        o.pose = "dance"
        if (v.back && v.st < 1.5) {
          o.pose = "walk"
          o.f = Math.floor(v.age / 0.08)
          break
        }
        const c = v.st % 1.2
        o.f = c < 0.6 ? Math.floor(c / 0.15) & 1 : c < 0.72 ? 2 : c < 1.02 ? 3 : 4
        break
      }
      case "pass":
        o.view = "front"
        if (type === "runner") o.pose = "run"
        if (v.pinched && v.hold > 0) {
          o.pose = "pinched"
          o.face = 2
          o.sx = 0.84
          o.sy = 1.06
          mk = "lines"
        } else o.f = Math.floor(v.age / (type === "granny" ? 0.2 : 0.1))
        break
      case "squeeze":
        if (v.pinched && v.hold > 0) {
          o.pose = "pinched"
          o.view = "front"
          o.face = 2
          o.sx = 0.84
          o.sy = 1.06
          mk = "lines"
        } else {
          o.pose = "squeeze"
          o.dir = 1
          o.f = Math.floor(v.age / 0.12)
          o.sx = 0.92
          if (v.st < 0.5) mk = "sweat"
        }
        break
      case "jam":
        o.view = "front"
        o.pose = "stand"
        o.x += Math.sin(v.st * 40) * 2
        o.rot = Math.sin(v.st * 20) * 0.05
        mk = "sweat"
        break
      case "wait":
        o.view = "front"
        if (type === "kid") {
          o.pose = "press"
          o.f = Math.floor(v.st / 0.3)
        } else {
          o.pose = "stand"
          o.idle = true
          o.f = Math.floor(v.st / 0.5)
        }
        break
      case "bow": {
        o.view = "front"
        o.pose = "bow"
        o.k = v.st < 0.12 ? v.st / 0.12 : v.st < 0.7 ? 1 : Math.max(0, 1 - (v.st - 0.7) / 0.15)
        mk = "sweat"
        break
      }
      case "mirror":
        o.view = "front"
        o.pose = "mirror"
        o.f = v.st > 1.8 ? 3 : Math.floor(v.st / 0.45) % 3
        break
      case "toBoard":
        break
      case "read":
        o.pose = "read"
        o.f = 0
        break
      case "nod":
        o.pose = "read"
        o.f = Math.floor(v.st / 0.075) & 1
        break
      case "tilt":
        o.pose = "read"
        o.f = 2
        mk = "?"
        break
      case "leave":
        o.f = Math.floor(v.age / (type === "granny" ? 0.26 : 0.12))
        break
    }
    // 遠くで、ぱたんと立ち上がって現れる（切り紙の人形）
    if (v.age < 0.18) {
      if (v.age < 0) return
      o.sy = (o.sy || 1) * backOut(v.age / 0.18)
    }
    const hop = o.pose === "dance" && o.f === 3
    if (layer === 0) shadow(x, y, h * (hop ? 0.14 : 0.2) * (A.SCALE[type] || 1))
    const P = A.figure(g, o)
    if (mk) {
      const hs = (h / 100) * (A.SCALE[type] || 1)
      const hx = o.x + P.hx * hs * (o.sx || 1)
      const hy = y + P.hy * hs * (o.sy || 1)
      if (mk === "sweat") mark("sweat", hx + 15 * hs, hy - 12 * hs, 11 * hs)
      else if (mk === "lines") mark("lines", hx, hy - 6 * hs, 26 * hs)
      else mark(mk, hx + 14 * hs, hy - 16 * hs, 30 * hs)
    }
  }

  function printSprite(p) {
    let s = sprites.get(p.id)
    if (!s) {
      s = A.makePrint(p.k, L.ph, dpr, true)
      sprites.set(p.id, s)
    }
    return s
  }

  // ガラスの跡。まんなかの合わせ目をまたぐ跡は、ドアが開くと 2 つに分かれる
  function drawPrints(list, off, alpha, tags, tagCount) {
    for (const p of list) {
      if (!p.on) continue
      const s = printSprite(p)
      const x = L.fx0 + (L.fx1 - L.fx0) * p.x
      const y = L.feet
      g.globalAlpha = alpha
      for (const side of [-1, 1]) {
        g.save()
        g.beginPath()
        if (side < 0) g.rect(L.fx0, L.gy0, L.cx - off - L.fx0, L.gy1 - L.gy0)
        else g.rect(L.cx + off, L.gy0, L.fx1 - L.cx - off, L.gy1 - L.gy0)
        g.clip()
        g.drawImage(s.canvas, x - s.ox + side * off, y - s.oy, s.w, s.h)
        g.restore()
      }
      g.globalAlpha = 1
    }
    if (!tags) return
    for (const p of list) {
      if (!p.on || !p.n || p.n > tagCount) continue
      const x = L.fx0 + (L.fx1 - L.fx0) * p.x
      const side = x < L.cx ? -1 : 1
      const tx = x + side * off + L.ph * 0.2 * (p.n % 2 ? 1 : -1)
      const ty = L.feet - L.ph * (p.k === "spread" ? 0.9 : 0.86) + (p.n % 3) * 5
      const born = p.tagT || (p.tagT = now)
      A.tag(g, tx, ty, 10.5 * L.u, p.n, backOut((now - born) / 0.18))
    }
  }

  function glassPanel(x, w, night) {
    const y = L.gy0
    const h = L.gy1 - L.gy0
    g.fillStyle = C.tint
    g.globalAlpha = 0.3
    g.fillRect(x, y, w, h)
    // 斜めのハイライト
    g.save()
    g.beginPath()
    g.rect(x, y, w, h)
    g.clip()
    g.globalAlpha = night > 0.5 ? 0.13 : 0.42
    g.fillStyle = C.paper
    const slope = 0.55
    for (const [fx_, bw] of [[0.5, 0.2], [0.82, 0.07]]) {
      const bx = x + w * fx_
      g.beginPath()
      g.moveTo(bx, y)
      g.lineTo(bx + w * bw, y)
      g.lineTo(bx + w * bw - h * slope, y + h)
      g.lineTo(bx - h * slope, y + h)
      g.fill()
    }
    g.restore()
    g.globalAlpha = 1
    g.strokeStyle = C.navy
    g.lineWidth = 3
    g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3)
  }

  function drawDoor(W, night, sdx) {
    const off = W * L.slide
    // とじるときの「がたん」（4 ピクセル行きすぎて戻る）
    let settle = 0
    if (L.settle && now - L.settle < 0.16 && W <= 0) settle = -4 * Math.sin(((now - L.settle) / 0.16) * Math.PI)
    const o = off + settle * 0.5
    g.save()
    g.translate(sdx, 0)
    // はめ殺しのガラス（左右）
    glassPanel(L.fx0, L.slide, night)
    glassPanel(L.fx1 - L.slide, L.slide, night)
    // 動くガラス
    glassPanel(L.cx - L.pw - o, L.pw, night)
    glassPanel(L.cx + o, L.pw, night)
    // シールと貼り紙（左の戸）
    A.sticker(g, L.cx - L.pw / 2 - o, L.gy0 + (L.gy1 - L.gy0) * 0.06, vw * 0.225, t)
    // 跡
    const glow = closing ? smooth((closing.t - 0.35) / 0.4) : 0
    if (ghost) {
      const a = 1 - (now - ghost.t0) / 0.5
      if (a <= 0) ghost = null
      else drawPrints([ghost.print], o, 0.9 * a, false)
    }
    if (phase === "attract") drawPrints(S.prints, o, 0.9, false)
    else {
      drawPrints(extraPrints, o, 0.8, false)
      drawPrints(S.prints, o, 0.9, !closing, 99)
    }
    // 合わせ目の框（かまち）と取っ手
    g.fillStyle = C.navy
    g.fillRect(L.cx - o - 5, L.gy0, 5, L.gy1 - L.gy0)
    g.fillRect(L.cx + o, L.gy0, 5, L.gy1 - L.gy0)
    g.fillStyle = C.paper
    const hy = L.gy0 + (L.gy1 - L.gy0) * 0.52
    HG.draw.roundRect(g, L.cx - o - 13, hy, 4, 34 * L.u, 2)
    g.fill()
    HG.draw.roundRect(g, L.cx + o + 9, hy, 4, 34 * L.u, 2)
    g.fill()
    g.restore()
    return glow
  }

  function drawFrame(dayT, lamp) {
    const u = L.u
    // 壁と枠
    g.fillStyle = C.navy
    g.fillRect(0, L.ty0, L.fx0, L.gy1 - L.ty0 + 8)
    g.fillRect(L.fx1, L.ty0, vw - L.fx1, L.gy1 - L.ty0 + 8)
    g.fillRect(0, L.ty0, vw, L.ty1 - L.ty0)
    g.fillStyle = C.red
    g.fillRect(0, L.ty0 - 4, vw, 4)
    const th = L.ty1 - L.ty0
    const my = L.ty0 + th * 0.52
    // 時計
    g.textBaseline = "middle"
    g.textAlign = "left"
    g.fillStyle = C.paper
    let clock = "8:59"
    if (phase !== "attract") {
      const m = 540 + Math.floor((Math.min(dayT, Sim.DAY) * 16) / 5) * 5
      clock = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`
    }
    g.font = `900 ${Math.round(th * 0.56)}px "Arial Black","Helvetica Neue",Arial,sans-serif`
    g.fillText(clock, L.fx0 + 6 * u, my + 1)
    // 室温
    if (phase !== "attract") {
      const temp = Math.round(S.temp)
      g.textAlign = "right"
      const cold = S.temp < 10
      const num = `${temp}℃`
      g.font = `900 ${Math.round(th * 0.5)}px "Arial Black","Helvetica Neue",Arial,sans-serif`
      const nw = textW(num, g.font)
      if (cold) {
        g.fillStyle = C.red
        HG.draw.roundRect(g, L.fx1 - 10 * u - nw, my - th * 0.33, nw + 8 * u, th * 0.66, 4)
        g.fill()
      }
      g.fillStyle = C.paper
      g.fillText(num, L.fx1 - 6 * u, my + 1)
      g.font = font(th * 0.24, 800)
      g.fillStyle = C.tint
      g.fillText(t("hud.temp"), L.fx1 - 14 * u - nw, my + 1)
    }
    // センサー（あなた）
    const bw = vw * 0.16
    const bh = th * 0.46
    const bx = L.cx - bw / 2
    const byy = L.ty1 - bh * 0.55
    g.fillStyle = C.paper
    HG.draw.roundRect(g, bx - 2.5, byy - 2.5, bw + 5, bh + 5, 7)
    g.fill()
    g.fillStyle = C.navy
    HG.draw.roundRect(g, bx, byy, bw, bh, 5)
    g.fill()
    g.fillStyle = C.red
    HG.draw.roundRect(g, bx + 1.5, byy + 1.5, bw, bh, 5)
    g.fill()
    const ly = byy + bh / 2 + 1.5
    if (lamp) {
      g.strokeStyle = C.paper
      g.lineWidth = 2.5
      g.lineCap = "round"
      g.beginPath()
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * (0.08 + (i / 6) * 0.84)
        g.moveTo(L.cx + Math.cos(a) * bh * 0.62, ly + bh * 0.5 + Math.sin(a) * bh * 0.3)
        g.lineTo(L.cx + Math.cos(a) * bh * 1.15, ly + bh * 0.5 + Math.sin(a) * bh * 0.8)
      }
      g.stroke()
    }
    g.fillStyle = C.navy
    g.beginPath()
    g.arc(L.cx + 1.5, ly, bh * 0.3, 0, TAU)
    g.fill()
    g.fillStyle = lamp ? C.paper : C.tint
    g.beginPath()
    g.arc(L.cx + 1.5, ly, bh * (lamp ? 0.24 : 0.17), 0, TAU)
    g.fill()
    g.textAlign = "center"
    g.fillStyle = C.paper
    const label = t("sensor")
    g.font = fitFont(label, vw * 0.36, th * 0.27, 800)
    g.fillText(label, L.cx, L.ty0 + th * 0.22)
  }

  function drawManager(dayT) {
    const u = L.u
    const mx = vw * 0.175
    const feet = L.ct + L.mh * 0.4
    if (mgr.home) {
      const cold = phase !== "attract" && S.temp < 15
      const waving = now - mgr.wave < 0.7
      const o = { x: mx, y: feet, h: L.mh, type: "manager", view: "front", pose: waving ? "wave" : cold ? "rub" : "stand", f: Math.floor(now / (cold ? 0.14 : 0.6)), idle: true }
      const P = A.figure(g, o)
      const k = L.mh / 100
      if (mgr.coat >= 0) {
        // コート
        const p = backOut((now - mgr.coat) / 0.2)
        g.save()
        g.translate(mx, feet - 56 * k)
        g.scale(p, p)
        g.fillStyle = C.navy
        HG.draw.roundRect(g, -21 * k, -21 * k, 42 * k, 40 * k, 9 * k)
        g.fill()
        g.fillStyle = C.red
        HG.draw.roundRect(g, -20 * k + 2, -20 * k + 2, 40 * k, 40 * k, 8 * k)
        g.fill()
        g.fillStyle = C.paper
        for (let i = 0; i < 3; i++) {
          g.beginPath()
          g.arc(2, (-10 + i * 9) * k, 1.6 * k, 0, TAU)
          g.fill()
        }
        g.fillRect(-1 * k, -20 * k + 2, 1.2 * k, 38 * k)
        g.restore()
      }
      if (mgr.blanket >= 0) {
        // 毛布
        const p = backOut((now - mgr.blanket) / 0.2)
        g.save()
        g.translate(mx, feet - 60 * k)
        g.scale(p, p)
        const path = () => {
          g.beginPath()
          g.moveTo(-27 * k, 22 * k)
          g.lineTo(-25 * k, -22 * k)
          g.quadraticCurveTo(-22 * k, -46 * k, 0, -46 * k)
          g.quadraticCurveTo(22 * k, -46 * k, 25 * k, -22 * k)
          g.lineTo(27 * k, 22 * k)
          g.lineTo(10 * k, 22 * k)
          g.lineTo(11 * k, -16 * k)
          g.quadraticCurveTo(10 * k, -34 * k, 0, -34 * k)
          g.quadraticCurveTo(-10 * k, -34 * k, -11 * k, -16 * k)
          g.lineTo(-10 * k, 22 * k)
          g.closePath()
        }
        path()
        g.fillStyle = C.paper
        g.fill()
        g.fillStyle = A.dots(g, C.red, 0.35, 4)
        g.fill()
        g.strokeStyle = C.navy
        g.lineWidth = 2.5
        g.lineJoin = "round"
        g.stroke()
        g.restore()
      }
      if (now - mgr.bubble < 1.1 && phase !== "attract") {
        const p = backOut((now - mgr.bubble) / 0.12)
        const text = t("mgr.cold")
        const f = font(17 * u, 900)
        const w = textW(text, f) + 20 * u
        const bx = mx + L.mh * 0.2
        const byy = feet - L.mh * 1.0
        g.save()
        g.translate(bx, byy)
        g.scale(p, p)
        g.rotate(-0.06)
        g.fillStyle = C.navy
        HG.draw.roundRect(g, -2, -32 * u - 2, w + 4, 30 * u + 4, 9)
        g.fill()
        g.beginPath()
        g.moveTo(4, -6)
        g.lineTo(-7, 8)
        g.lineTo(20, -6)
        g.fill()
        g.fillStyle = C.paper
        HG.draw.roundRect(g, 0, -32 * u, w, 30 * u, 7)
        g.fill()
        g.beginPath()
        g.moveTo(6, -4)
        g.lineTo(-3, 4)
        g.lineTo(16, -4)
        g.fill()
        g.fillStyle = C.navy
        g.font = f
        g.textAlign = "center"
        g.textBaseline = "middle"
        g.fillText(text, w / 2, -17 * u + 1)
        g.restore()
      }
      void P
    }
    // カウンター
    const cw = vw * 0.33
    g.fillStyle = C.navy
    g.beginPath()
    g.moveTo(-2, L.ct - 2)
    g.lineTo(cw - 10 * u, L.ct - 2)
    g.lineTo(cw + 2, L.ct + 13 * u)
    g.lineTo(cw + 2, vh + 2)
    g.lineTo(-2, vh + 2)
    g.fill()
    g.fillStyle = C.paper
    g.beginPath()
    g.moveTo(0, L.ct)
    g.lineTo(cw - 11 * u, L.ct)
    g.lineTo(cw - 1, L.ct + 11 * u)
    g.lineTo(0, L.ct + 11 * u)
    g.fill()
    g.fillStyle = C.red
    g.fillRect(0, L.ct + 22 * u, cw + 2, 7 * u)
    g.fillStyle = A.dots(g, C.paper, 0.14, 4)
    g.fillRect(0, L.ct + 34 * u, cw + 2, vh - L.ct)
    // レジ
    const rx = vw * 0.025
    const ry = L.ct - 30 * u
    g.fillStyle = C.navy
    HG.draw.roundRect(g, rx - 2, ry - 2, 38 * u + 4, 34 * u + 4, 5)
    g.fill()
    g.fillStyle = C.red
    HG.draw.roundRect(g, rx + 1.5, ry + 1.5, 38 * u, 34 * u, 4)
    g.fill()
    g.fillStyle = C.paper
    g.fillRect(rx + 6 * u, ry + 6 * u, 26 * u, 9 * u)
    g.fillStyle = C.navy
    for (let i = 0; i < 6; i++) g.fillRect(rx + (7 + (i % 3) * 9) * u, ry + (19 + Math.floor(i / 3) * 6) * u, 6 * u, 3.5 * u)
    // 雪だるま（0℃ になると、レジの横に立つ）
    if (mgr.snow >= 0) {
      const p = backOut((now - mgr.snow) / 0.25)
      const sx = vw * 0.265
      const sy = L.ct + 5 * u
      g.save()
      g.translate(sx, sy)
      g.scale(p, p)
      g.strokeStyle = C.navy
      g.lineWidth = 2.5
      g.fillStyle = C.white
      g.beginPath()
      g.arc(0, -13 * u, 13 * u, 0, TAU)
      g.fill()
      g.stroke()
      g.beginPath()
      g.arc(0, -33 * u, 9.5 * u, 0, TAU)
      g.fill()
      g.stroke()
      g.fillStyle = C.navy
      g.beginPath()
      g.arc(-3.5 * u, -35 * u, 1.5 * u, 0, TAU)
      g.arc(3.5 * u, -35 * u, 1.5 * u, 0, TAU)
      g.fill()
      g.fillStyle = C.red
      g.beginPath()
      g.moveTo(0, -32 * u)
      g.lineTo(9 * u, -30.5 * u)
      g.lineTo(0, -29.5 * u)
      g.fill()
      g.fillStyle = C.navy
      g.fillRect(-8 * u - 1, -51 * u - 1, 16 * u + 2, 11 * u + 2)
      g.fillStyle = C.red
      g.fillRect(-8 * u + 1, -51 * u + 1, 16 * u, 10 * u)
      g.restore()
    }
    void dayT
  }

  function drawMat(dip) {
    const u = L.u
    const y0 = L.matY - vh * 0.062 + dip
    const y1 = L.matY + vh * 0.062 + dip
    const a = vw * 0.22
    const b = vw * 0.27
    const shape = (ox, oy, ins) => {
      g.beginPath()
      g.moveTo(L.cx - a + ins + ox, y0 + ins + oy)
      g.lineTo(L.cx + a - ins + ox, y0 + ins + oy)
      g.lineTo(L.cx + b - ins * 1.3 + ox, y1 - ins + oy)
      g.lineTo(L.cx - b + ins * 1.3 + ox, y1 - ins + oy)
      g.closePath()
    }
    g.fillStyle = C.navy
    shape(0, dip ? 1 : 3, -2)
    g.fill()
    g.fillStyle = C.red
    shape(2, 1, 0)
    g.fill()
    g.strokeStyle = C.paper
    g.lineWidth = 2
    shape(2, 1, 7 * u)
    g.stroke()
    g.fillStyle = A.dots(g, C.navy, 0.18, 3)
    shape(2, 1, 9 * u)
    g.fill()
  }

  function drawRing() {
    if (!ring) return
    const held = ring.up < 0
    const age = now - ring.t0
    let r = 28 + 20 * backOut(age / 0.16)
    let alpha = 1
    if (!held) {
      const q = (now - ring.up) / 0.16
      if (q >= 1) {
        ring = null
        return
      }
      r += 16 * q
      alpha = 1 - q
    }
    g.save()
    g.globalAlpha = alpha
    g.lineWidth = 7
    g.strokeStyle = C.navy
    g.beginPath()
    g.arc(ring.x + 2, ring.y + 2, r, 0, TAU)
    g.stroke()
    g.strokeStyle = C.red
    g.beginPath()
    g.arc(ring.x, ring.y, r, 0, TAU)
    g.stroke()
    g.lineWidth = 2.5
    g.strokeStyle = C.paper
    g.beginPath()
    g.arc(ring.x, ring.y, r, 0, TAU)
    g.stroke()
    if (held) {
      // 押しているあいだ、まわりの点がまわる
      g.fillStyle = C.paper
      g.strokeStyle = C.navy
      g.lineWidth = 1.5
      const step = Math.floor(age / 0.09)
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + step * 0.26
        g.beginPath()
        g.arc(ring.x + Math.cos(a) * (r + 12), ring.y + Math.sin(a) * (r + 12), 3.2, 0, TAU)
        g.fill()
        g.stroke()
      }
    }
    if (age < 0.3) {
      g.globalAlpha = alpha * (1 - age / 0.3)
      g.strokeStyle = C.red
      g.lineWidth = 3
      g.beginPath()
      g.arc(ring.x, ring.y, r + 10 + 90 * (age / 0.3), 0, TAU)
      g.stroke()
    }
    g.restore()
  }

  function pill(text, x, y, size, opt = {}) {
    const lines = Array.isArray(text) ? text : [text]
    const u = L.u
    const maxW = vw * 0.88 - 28 * u
    let w = 0
    const fonts = lines.map((line) => {
      const f = fitFont(line, maxW, size, 800)
      w = Math.max(w, textW(line, f))
      return f
    })
    const lh = size * 1.32
    const bw = w + 28 * u
    const bh = lines.length * lh + 10 * u
    g.save()
    g.translate(x, y)
    g.rotate(opt.rot === undefined ? -0.015 : opt.rot)
    const p = opt.pop === undefined ? 1 : opt.pop
    g.scale(1, p)
    g.fillStyle = opt.shade || C.red
    HG.draw.roundRect(g, -bw / 2 + 3, -bh / 2 + 3.5, bw, bh, 6)
    g.fill()
    g.fillStyle = opt.bg || C.navy
    HG.draw.roundRect(g, -bw / 2, -bh / 2, bw, bh, 6)
    g.fill()
    g.fillStyle = opt.fg || C.paper
    g.textAlign = "center"
    g.textBaseline = "middle"
    lines.forEach((line, i) => {
      g.font = fonts[i]
      g.fillText(line, 0, -((lines.length - 1) * lh) / 2 + i * lh + 1)
    })
    g.restore()
  }

  function drawHud() {
    if (hudT < 0 || phase === "attract") return
    const u = L.u
    const p = clamp((now - hudT) / 0.18, 0, 1)
    const dy = (1 - backOut(p)) * -L.hud
    const label = t("hud.bonk")
    const lf = fitFont(label, vw * 0.2, L.hud * 0.21, 900)
    const lw = textW(label, lf) + 14 * u
    const x0 = 12 * u
    const lh = L.hud * 0.34
    const ly = L.hud * 0.5 + dy
    g.fillStyle = C.red
    HG.draw.roundRect(g, x0 + 2, ly - lh / 2 + 2.5, lw, lh, 5)
    g.fill()
    g.fillStyle = C.navy
    HG.draw.roundRect(g, x0, ly - lh / 2, lw, lh, 5)
    g.fill()
    g.fillStyle = C.paper
    g.font = lf
    g.textAlign = "center"
    g.textBaseline = "middle"
    g.fillText(label, x0 + lw / 2, ly + 1)
    // 大きな数字（朱の版が紺からずれている）
    const n = closing ? closing.result.bonks : S.bonks
    const pop = now - hudPop
    let s = 1
    if (pop >= 0 && pop < 0.3) s = pop < 0.09 ? 1.55 : 1 + 0.55 * (1 - backOut((pop - 0.09) / 0.21))
    const size = L.hud * 0.84
    g.save()
    g.translate(x0 + lw + 10 * u, L.hud * 0.82 + dy)
    g.scale(s, s)
    g.font = `900 ${Math.round(size)}px "Arial Black","Helvetica Neue",Arial,sans-serif`
    g.textAlign = "left"
    g.textBaseline = "alphabetic"
    const num = String(n)
    g.fillStyle = C.navy
    g.fillText(num, 2.5, 2.5)
    g.fillStyle = C.red
    g.fillText(num, 0, 0)
    const nw = textW(num, g.font)
    g.fillStyle = C.navy
    g.font = font(L.hud * 0.3, 900)
    g.fillText(t("hud.nin"), nw + 5 * u, -2 * u)
    g.restore()
  }

  function drawBanner() {
    if (!banner) return
    const age = now - banner.t0
    if (age > banner.life) {
      banner = null
      return
    }
    const text = t(banner.key)
    const u = L.u
    const yc = L.gy0 + (L.gy1 - L.gy0) * 0.45
    const inP = clamp(age / 0.1, 0, 1)
    const out = clamp((age - (banner.life - 0.1)) / 0.1, 0, 1)
    const s = 1.5 - 0.5 * backOut(inP)
    g.save()
    g.translate(L.cx + out * vw * 1.1, yc)
    g.rotate(-0.05)
    g.scale(s, s)
    const size = 74 * u
    const f = fitFont(text, vw * 0.78, size, 900)
    const w = textW(text, f) + 60 * u
    const h = size * 1.35
    g.fillStyle = C.red
    g.fillRect(-w / 2 + 6, -h / 2 + 7, w, h)
    g.fillStyle = C.navy
    g.fillRect(-w / 2, -h / 2, w, h)
    g.strokeStyle = C.paper
    g.lineWidth = 2.5
    g.strokeRect(-w / 2 + 7, -h / 2 + 7, w - 14, h - 14)
    g.fillStyle = C.paper
    g.font = f
    g.textAlign = "center"
    g.textBaseline = "middle"
    g.fillText(text, 0, size * 0.04)
    g.restore()
  }

  function drawFx() {
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i]
      const age = now - f.t0
      if (age > f.life) {
        fx.splice(i, 1)
        continue
      }
      if (f.k === "gon") {
        // ゴン
        const u = L.u
        const text = t("fx.bonk")
        const s = age < 0.12 ? 1.45 : 1 + 0.45 * (1 - backOut((age - 0.12) / 0.14))
        const side = f.x < L.cx ? 1 : -1
        g.save()
        g.translate(clamp(f.x + side * L.ph * 0.36, vw * 0.24, vw * 0.76), f.y - L.ph * 0.06)
        g.rotate(side * 0.12)
        g.scale(s, s)
        if (age > f.life - 0.1) g.globalAlpha = (f.life - age) / 0.1
        // 集中線
        g.strokeStyle = C.navy
        g.lineWidth = 3
        g.lineCap = "round"
        g.beginPath()
        for (let k = 0; k < 9; k++) {
          const a = (k / 9) * TAU + 0.2
          g.moveTo(Math.cos(a) * 44 * u, Math.sin(a) * 30 * u)
          g.lineTo(Math.cos(a) * 60 * u, Math.sin(a) * 42 * u)
        }
        g.stroke()
        g.font = fitFont(text, vw * 0.3, 40 * u, 900)
        g.textAlign = "center"
        g.textBaseline = "middle"
        g.lineJoin = "round"
        g.strokeStyle = C.paper
        g.lineWidth = 8
        g.strokeText(text, 0, 0)
        g.fillStyle = C.navy
        g.fillText(text, 3, 3)
        g.fillStyle = C.red
        g.fillText(text, 0, 0)
        g.restore()
      } else if (f.k === "spark") {
        const p = age / f.life
        A.sparkle(g, f.x + 14, f.y, 14 * (1 - p * 0.3), C.paper)
        A.sparkle(g, f.x - 12, f.y + 14, 8 * (1 - p * 0.3), C.red)
      }
    }
  }

  function drawDust() {
    for (const f of fx) {
      if (f.k !== "dust") continue
      const p = (now - f.t0) / f.life
      const s = sc(f.z)
      const r = L.ph * s * (0.05 + 0.08 * p)
      g.fillStyle = C.paper
      g.strokeStyle = C.navy
      g.lineWidth = 1.5
      g.globalAlpha = 1 - p * p
      g.beginPath()
      g.arc(px(f.wx, f.z), py(f.z) - r * 0.6 - p * 6, r, 0, TAU)
      g.fill()
      g.stroke()
      g.globalAlpha = 1
    }
  }

  function drawWind(dt) {
    g.lineCap = "round"
    for (let i = wind.length - 1; i >= 0; i--) {
      const w = wind[i]
      const age = now - w.t0
      if (age > w.life) {
        wind.splice(i, 1)
        continue
      }
      const x = w.x + w.vx * age
      const y = w.y + w.vy * age
      const a = 1 - age / w.life
      g.globalAlpha = Math.min(1, a * 2)
      if (w.snow) {
        g.fillStyle = C.white
        g.strokeStyle = C.navy
        g.lineWidth = 1.2
        g.beginPath()
        g.arc(x + Math.sin(age * 9 + w.x) * 4, y, 2.8, 0, TAU)
        g.fill()
        g.stroke()
      } else {
        g.strokeStyle = C.navy
        g.lineWidth = 2
        g.beginPath()
        g.moveTo(x, y)
        g.quadraticCurveTo(x - w.vx * 0.06, y - w.vy * 0.06, x - w.vx * 0.13 + 4, y - w.vy * 0.13)
        g.stroke()
      }
    }
    g.globalAlpha = 1
    void dt
  }

  function drawBoxes() {
    const u = L.u
    for (let i = boxes.length - 1; i >= 0; i--) {
      const b = boxes[i]
      const age = now - b.t0
      if (age < 0) continue
      if (age > 2.6) {
        boxes.splice(i, 1)
        continue
      }
      const p = clamp(age / 0.45, 0, 1)
      const x = b.x0 + (b.tx - b.x0) * p
      const bounce = p < 1 ? -Math.sin(p * Math.PI) * vh * 0.08 : -Math.abs(Math.sin((age - 0.45) * 14)) * 8 * Math.exp(-(age - 0.45) * 7)
      const y = L.gy1 - L.ph * 0.4 + (b.ty - (L.gy1 - L.ph * 0.4)) * p + bounce
      const s = (30 - b.i * 3) * u * (age > 2.4 ? 1 - (age - 2.4) / 0.2 : 1)
      g.save()
      g.translate(x, y)
      g.rotate(p < 1 ? p * 5 * (b.i % 2 ? 1 : -1) : (b.i - 1) * 0.12)
      g.fillStyle = C.navy
      g.fillRect(-s / 2 - 2, -s * 0.38 - 2, s + 4, s * 0.76 + 4)
      g.fillStyle = C.paper
      g.fillRect(-s / 2 + 1, -s * 0.38 + 1, s, s * 0.76)
      g.fillStyle = C.red
      g.fillRect(-s * 0.08 + 1, -s * 0.38 + 1, s * 0.16, s * 0.76)
      g.restore()
    }
  }

  // 後任（10 人ぶつけると、閉店まぎわに届く）
  function drawKounin() {
    if (kouninT < 0) return
    const u = L.u
    const p = backOut(clamp((now - kouninT) / 0.5, 0, 1))
    const x = vw * 1.3 - vw * 0.52 * p
    const y = L.gy1 + vh * 0.2
    const w = 70 * u
    const h = 150 * u
    g.save()
    g.translate(x, y)
    g.rotate(-0.06)
    g.fillStyle = C.navy
    g.fillRect(-w / 2 - 3, -h - 3, w + 6, h + 6)
    g.fillStyle = C.paper
    g.fillRect(-w / 2 + 1, -h + 1, w, h)
    g.fillStyle = C.red
    g.fillRect(-w / 2 + 1, -h * 0.62, w, h * 0.2)
    g.fillStyle = C.paper
    g.textAlign = "center"
    g.textBaseline = "middle"
    const lines = t("box.label").split("\n")
    lines.forEach((line, i) => {
      g.font = fitFont(line, w * 0.9, 13 * u, 900)
      g.fillText(line, 1, -h * 0.52 + (i - (lines.length - 1) / 2) * 14 * u)
    })
    g.strokeStyle = C.navy
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(-w / 2, -h * 0.3)
    g.lineTo(w / 2, -h * 0.3)
    g.stroke()
    // 台車
    g.lineWidth = 4
    g.lineCap = "round"
    g.beginPath()
    g.moveTo(-w / 2 - 6, 4)
    g.lineTo(w / 2 + 10, 4)
    g.lineTo(w / 2 + 14, -h * 0.75)
    g.stroke()
    g.fillStyle = C.navy
    g.beginPath()
    g.arc(-w / 2 + 6, 11, 7 * u, 0, TAU)
    g.arc(w / 2 - 2, 11, 7 * u, 0, TAU)
    g.fill()
    g.restore()
  }

  function drawClosing(off) {
    const c = closing
    const u = L.u
    const dim = smooth((c.t - 0.3) / 0.4)
    if (dim <= 0) return
    // 明かりが落ちる
    g.fillStyle = C.navy
    g.globalAlpha = 0.66 * dim
    g.fillRect(0, 0, vw, vh)
    g.globalAlpha = 1
    // 跡が浮かび上がる
    drawPrints(extraPrints, off, 0.5 * dim, false)
    drawPrints(S.prints, off, dim, true, c.tags)
    // 数字が数え上がる
    const n = c.result.bonks
    const shown = n <= 14 ? Math.min(c.tags, n) : c.tags >= 14 ? n : c.tags
    if (c.t > 0.6) {
      const y = L.gy1 + vh * 0.16
      const label = t("hud.bonk")
      g.textAlign = "left"
      g.textBaseline = "alphabetic"
      const big = `900 ${Math.round(118 * u)}px "Arial Black","Helvetica Neue",Arial,sans-serif`
      const num = String(shown)
      const nw = textW(num, big)
      const lf = font(30 * u, 900)
      const lw = textW(label, lf)
      const sf = font(34 * u, 900)
      const sw = textW(t("hud.nin"), sf)
      const total = lw + 12 * u + nw + 8 * u + sw
      let x = Math.max(14 * u, vw * 0.36 - total / 2)
      g.fillStyle = C.paper
      g.font = lf
      g.fillText(label, x, y - 6 * u)
      x += lw + 12 * u
      g.font = big
      g.fillStyle = C.navy
      g.fillText(num, x + 4, y + 4)
      g.fillStyle = C.red
      g.fillText(num, x, y)
      g.strokeStyle = C.paper
      g.lineWidth = 2
      g.lineJoin = "round"
      g.strokeText(num, x, y)
      x += nw + 8 * u
      g.fillStyle = C.paper
      g.font = sf
      g.fillText(t("hud.nin"), x, y - 6 * u)
    }
    // はんこ
    if (c.stamped) {
      const age = now - c.stampT
      const s = age < 0.07 ? 1.7 - 0.7 * (age / 0.07) : 1
      const r = vw * 0.2
      const sx = vw * 0.74
      const sy = L.gy1 + vh * 0.17
      g.save()
      g.translate(sx, sy)
      g.scale(s, s)
      g.fillStyle = C.paper
      g.beginPath()
      g.arc(0, 0, r * 1.02, 0, TAU)
      g.fill()
      A.stamp(g, 2, 2, r, t("card.verdict"), t("v." + c.result.verdict), -0.14, C.navy)
      A.stamp(g, 0, 0, r, t("card.verdict"), t("v." + c.result.verdict), -0.14, C.red)
      g.restore()
    }
  }

  function render() {
    if (!S) return
    const u = L.u
    const dayT = phase === "attract" ? 0 : S.t
    const night = smooth((dayT - 30.5) / 4)
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.fillStyle = C.paper
    g.fillRect(0, 0, vw, vh)

    // ガラスのむこう
    const key = `${Math.floor(dayT * 2)}|${vw}|${vh}`
    if (key !== bgKey) {
      bgKey = key
      paintOutside(dayT)
    }
    let sdx = 0
    const sh = now - shakeT
    if (sh >= 0 && sh < 0.32 && !HG.env.reducedMotion) sdx = Math.sin(sh * 80) * 5 * (1 - sh / 0.32)
    g.drawImage(bgCache, L.fx0, L.gy0, L.fx1 - L.fx0, L.gy1 - L.gy0)
    g.save()
    g.beginPath()
    g.rect(L.fx0, L.gy0, L.fx1 - L.fx0, L.gy1 - L.gy0)
    g.clip()
    drawDust()
    const list = S.visitors.slice().sort((a, b) => a.z - b.z)
    for (const v of list) drawVisitor(v, 0)
    g.restore()

    // 床
    if (!floorCache) paintFloor()
    g.drawImage(floorCache, 0, L.gy1, vw, vh - L.gy1)
    drawMat(S.held ? 2 : 0)

    // ドア
    drawDoor(S.W, night, sdx)
    drawFrame(dayT, S.held)
    const off = S.W * L.slide

    // 開店前の手がかり
    if (phase === "attract" && attractT > 2.4 && !S.held) {
      const beat = Math.floor(now / 0.32) & 1
      g.strokeStyle = C.paper
      g.lineWidth = 5
      g.beginPath()
      g.arc(L.cx, L.matY + 1, (beat ? 26 : 20) * u, 0, TAU)
      g.stroke()
      g.fillStyle = C.paper
      g.beginPath()
      g.arc(L.cx, L.matY + 1, 8 * u, 0, TAU)
      g.fill()
      pill(t(tapped ? "hint.keep" : "hint.hold"), L.cx, L.matY + vh * 0.062 + 26 * u, 19 * u, { pop: backOut((attractT - 2.4) / 0.15), rot: 0.012 })
    }

    for (const v of list) drawVisitor(v, 1)
    drawWind()
    drawBoxes()
    for (const v of list) drawVisitor(v, 2)
    drawKounin()
    drawManager(dayT)
    drawFx()
    drawHud()

    // 字幕（ガラスの下のふち）
    if (caption) {
      const age = now - caption.t0
      if (age > caption.life) caption = null
      else pill(caption.lines, L.cx, L.gy1 + 9 * u, 17 * u, { pop: backOut(age / 0.1) })
    }
    drawBanner()
    if (closing) drawClosing(off)
    if (S.held && !ring && phase !== "closing") ring = { x: L.cx, y: L.matY, t0: now, up: -1 }
    if (ring && ring.up < 0 && !S.held && !S.tapMin && phase !== "attract") ring.up = now
    drawRing()
  }

  function nextInfo() {
    let best = null
    if (!S) return null
    for (const v of S.visitors) {
      const e = Sim.eta(S, v)
      if (e !== Infinity && (!best || e < best.eta)) best = { id: v.type, eta: Math.round(e * 100) / 100 }
    }
    if (!best && phase === "day") {
      for (const q of S.queue) {
        if (q.type === "passer" || q.type === "mirror" || (q.type === "reader" && !q.enters)) continue
        const e = (q.type === "reader" ? q.at + 2.8 : q.at) - S.t
        if (!best || e < best.eta) best = { id: q.type, eta: Math.round(e * 100) / 100 }
      }
    }
    return best
  }

  return {
    setup(c, a) {
      canvas = c
      api = a
      g = canvas.getContext("2d")
      layout()
      HG.input.guard(document.getElementById("hg-stage"))
      HG.input.pointer(canvas, {
        down(p) {
          pointerHeld = true
          doorPress(p.x, p.y)
        },
        up(p, e) {
          if (!pointerHeld) return
          pointerHeld = false
          if (!keyHeld) doorRelease(!e || e.type !== "pointerup")
        },
      })
      document.addEventListener("keydown", (e) => {
        if (e.key !== " " || e.repeat || phase === "attract" || phase === "done") return
        if (document.activeElement && document.activeElement.tagName === "SELECT") return
        e.preventDefault()
        keyHeld = true
        doorPress(L.cx, L.matY)
      })
      document.addEventListener("keyup", (e) => {
        if (e.key !== " " || !keyHeld) return
        keyHeld = false
        if (!pointerHeld) doorRelease(false)
      })
      loop = HG.loop({ step: Sim.STEP, update, render })
      startAttract()
      loop.start()
      window.__simulate = (bot, days) => Sim.simulate(bot, days)
    },
    start({ seed, run: r }) {
      run = r
      layout()
      startDay(seed)
      begun = false
      loop.start()
    },
    resize() {
      if (!canvas) return
      layout()
    },
    setLang() {
      widths.clear()
      if (caption) caption = null
    },
    debug() {
      if (!S) return {}
      const m = 540 + Math.floor(S.t * 16)
      return {
        t: Math.round(S.t * 100) / 100,
        clock: phase === "attract" ? "8:59" : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`,
        W: Math.round(S.W * 1000) / 1000,
        held: S.held,
        temp: Math.round(S.temp * 10) / 10,
        bonks: S.bonks,
        entered: S.entered,
        pinches: S.pinches,
        presses: S.presses,
        awkward: S.awkward,
        pigeons: S.pigeons,
        phase: phase === "done" ? "closing" : phase,
        next: nextInfo(),
        verdict: closing ? closing.result.verdict : "",
      }
    },
  }
})()

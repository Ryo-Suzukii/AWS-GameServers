"use strict"

// 絵の部品。案内標識のピクトグラムのような、輪郭線のない平らな形だけで描く。
// 人の大きさは「身長 = 100」の座標で、足もとが原点（上が負）。呼ぶ側が拡大・つぶしを掛ける。
const DoorArt = (() => {
  const TAU = Math.PI * 2
  const C = {
    cream: "#f5ecd8", wall2: "#eadcc0", floor: "#e7d9bb", floor2: "#dbc9a4",
    navy: "#1b2a4e", navy2: "#3b4d78", mist: "#93a1bf", verm: "#e8442a", green: "#2c9c69",
    yellow: "#f2c230", white: "#ffffff", paper: "#fbf6ea", kraft: "#d9bb88", lit: "#f6ecd6",
  }
  // 直前に描いた人の、手や頭の位置（持ち物を描くのに使う）
  const K = { hlx: 0, hly: 0, hrx: 0, hry: 0, hx: 0, hy: 0, shy: 0, hipy: 0 }

  const seg = (ctx, x1, y1, x2, y2) => {
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
  }
  const dot = (ctx, x, y, r) => {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, TAU)
    ctx.fill()
  }
  const rr = (ctx, x, y, w, h, r) => {
    HG.draw.roundRect(ctx, x, y, w, h, r)
    ctx.fill()
  }
  const oval = (ctx, x, y, rx, ry, rot) => {
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, rot || 0, 0, TAU)
    ctx.fill()
  }

  function pose() {
    return {
      view: 0, dir: 1, ph: 0, amp: 0, lift: 7, bob: 0, crouch: 0, spread: 0, stride: 0.5, lean: 0,
      aL: null, aR: null, palms: false, face: 0, headDy: 0, headDx: 0, headK: 1, kind: "", print: false, flat: false,
      ink: C.navy, ink2: C.navy2, paper: C.paper, chin: false, cold: 0,
    }
  }
  function reset(p) {
    p.view = 0; p.dir = 1; p.ph = 0; p.amp = 0; p.lift = 7; p.bob = 0; p.crouch = 0; p.spread = 0; p.stride = 0.5; p.lean = 0
    p.aL = null; p.aR = null; p.palms = false; p.face = 0; p.headDy = 0; p.headDx = 0; p.headK = 1; p.kind = ""; p.print = false; p.flat = false
    p.ink = C.navy; p.ink2 = C.navy2; p.paper = C.paper; p.chin = false; p.cold = 0
    return p
  }
  const armsA = [0, 0]
  const armsB = [0, 0]

  function arm(ctx, side, shY, a, palms, phone) {
    const x0 = side * 18.4
    const y0 = shY + 1.5
    const ex = x0 + side * Math.sin(a[0]) * 14.5
    const ey = y0 + Math.cos(a[0]) * 14.5
    const dx = side * Math.sin(a[1])
    const dy = Math.cos(a[1])
    const hx = ex + dx * 14
    const hy = ey + dy * 14
    ctx.lineWidth = 7.4
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(ex, ey)
    ctx.lineTo(hx, hy)
    ctx.stroke()
    if (phone) {
      // ガラスに押しつけられたスマホ
      ctx.save()
      ctx.translate(hx + dx * 5, hy + dy * 5)
      ctx.rotate(side * 0.18)
      rr(ctx, -5.6, -9, 11.2, 18, 2.2)
      ctx.restore()
    } else if (palms) {
      const px = hx + dx * 3.2
      const py = hy + dy * 3.2
      dot(ctx, px, py, 5.7)
      ctx.lineWidth = 2.8
      for (let i = 0; i < 4; i++) {
        const t = (i - 1.5) * 0.37
        const c = Math.cos(t)
        const s = Math.sin(t)
        const fx = dx * c - dy * s
        const fy = dx * s + dy * c
        seg(ctx, px + fx * 4, py + fy * 4, px + fx * (i === 0 || i === 3 ? 9.6 : 11), py + fy * (i === 0 || i === 3 ? 9.6 : 11))
      }
      // 親指は内側へ
      const t = -side * 1.25
      const c = Math.cos(t)
      const s = Math.sin(t)
      seg(ctx, px, py, px + (dx * c - dy * s) * 8, py + (dx * s + dy * c) * 8)
    }
    if (side < 0) {
      K.hlx = hx
      K.hly = hy
    } else {
      K.hrx = hx
      K.hry = hy
    }
  }

  function boxes(ctx, p, shY, col, tape) {
    const f = p.flat
    ctx.fillStyle = col
    rr(ctx, -17, shY + 11, 34, 19, 2)
    rr(ctx, -14 + (f ? -2 : 1.5), shY - 5, 29, 16.5, 2)
    if (f) {
      // ぶつかった拍子に、いちばん上の箱がずれる
      ctx.save()
      ctx.translate(-27, shY - 30)
      ctx.rotate(-0.42)
      rr(ctx, -12, -7, 24, 14, 2)
      ctx.restore()
    } else rr(ctx, -12.5, shY - 18.5, 24, 14, 2)
    if (p.print) return
    ctx.fillStyle = tape
    ctx.fillRect(-1.3, shY + 11, 2.6, 19)
    ctx.fillRect(f ? -2.8 : 0.7, shY - 5, 2.6, 16.5)
    if (!f) ctx.fillRect(-1.8, shY - 18.5, 2.6, 14)
    ctx.fillStyle = C.verm
    rr(ctx, 7, shY + 15, 6.5, 4.6, 1)
  }

  // 正面を向いた人
  function front(ctx, p) {
    const pr = p.print
    const ink = p.ink
    const ink2 = pr ? ink : p.ink2
    const sn = Math.sin(p.ph)
    const amp = p.amp
    const liftL = Math.max(0, sn) * p.lift * amp
    const liftR = Math.max(0, -sn) * p.lift * amp
    const cr = p.crouch
    const granny = p.kind === "granny"
    const hipY = -42 + p.bob + cr - Math.abs(Math.cos(p.ph)) * 1.6 * amp
    const shY = hipY - 28
    const hk = p.headK
    const headY = shY - 6 - 11.5 * hk + p.headDy
    const headX = p.headDx
    K.shy = shY
    K.hipy = hipY
    K.hx = headX
    K.hy = headY
    ctx.lineCap = "round"
    ctx.lineJoin = "round"
    ctx.strokeStyle = ink
    ctx.fillStyle = ink

    // 脚（しゃがむと、ひざが外に開く）
    ctx.lineWidth = granny ? 7.6 : 9.6
    for (let side = -1; side <= 1; side += 2) {
      const lift = side < 0 ? liftL : liftR
      const hx = side * 6.3
      const hy = hipY + 1
      const fx = side * (6.7 + p.spread)
      const fy = -4.8 - lift
      if (cr > 0.5) {
        const d = Math.hypot(fx - hx, fy - hy)
        const k = Math.sqrt(Math.max(0, 19.5 * 19.5 - (d * d) / 4))
        ctx.beginPath()
        ctx.moveTo(hx, hy)
        ctx.lineTo((hx + fx) / 2 + side * k, (hy + fy) / 2)
        ctx.lineTo(fx, fy)
        ctx.stroke()
      } else seg(ctx, hx, hy, fx, fy)
    }

    // 胴
    if (granny) {
      ctx.beginPath()
      ctx.moveTo(-10, shY - 3.5)
      ctx.lineTo(10, shY - 3.5)
      ctx.quadraticCurveTo(13.5, shY - 2, 14, shY + 4)
      ctx.lineTo(18, hipY + 14)
      ctx.lineTo(-18, hipY + 14)
      ctx.lineTo(-14, shY + 4)
      ctx.quadraticCurveTo(-13.5, shY - 2, -10, shY - 3.5)
      ctx.fill()
    } else rr(ctx, -12.6, shY - 3.5, 25.2, 34.5, 7.5)

    // 腕
    let aL = p.aL
    let aR = p.aR
    if (!aL) {
      const sw = sn * 0.17 * amp
      armsA[0] = 0.1 + sw
      armsA[1] = 0.06 + sw * 1.7
      aL = armsA
    }
    if (!aR) {
      const sw = -sn * 0.17 * amp
      armsB[0] = 0.1 + sw
      armsB[1] = 0.06 + sw * 1.7
      aR = armsB
    }
    const kind = p.kind
    if (kind === "courier") {
      // 箱を下から抱える
      arm(ctx, -1, shY, aL, false, false)
      arm(ctx, 1, shY, aR, false, false)
    } else {
      arm(ctx, -1, shY, aL, p.palms, false)
      arm(ctx, 1, shY, aR, p.palms, kind === "phone" && p.flat)
    }

    // 頭
    ctx.fillStyle = ink
    dot(ctx, headX, headY, 11.5 * hk)

    // 持ち物・身なり
    if (kind === "manager") {
      if (!pr) {
        ctx.fillStyle = C.verm
        rr(ctx, -10.6, shY + 10, 21.2, 27, 4)
        rr(ctx, -6.4, shY + 2, 12.8, 11, 2.5)
      }
      if (p.cold >= 2) {
        // 上着
        ctx.fillStyle = ink2
        rr(ctx, -15.5, shY - 4.5, 31, 47, 8)
        ctx.fillStyle = p.paper
        ctx.fillRect(-0.8, shY + 2, 1.6, 40)
      }
      if (p.cold >= 3) {
        // 毛布
        ctx.fillStyle = C.mist
        ctx.beginPath()
        ctx.moveTo(-9, shY - 9)
        ctx.quadraticCurveTo(-27, shY - 6, -25, shY + 30)
        ctx.lineTo(25, shY + 30)
        ctx.quadraticCurveTo(27, shY - 6, 9, shY - 9)
        ctx.quadraticCurveTo(0, shY + 2, -9, shY - 9)
        ctx.fill()
        ctx.fillStyle = C.paper
        ctx.fillRect(-24.6, shY + 20, 49.2, 2.6)
        ctx.fillRect(-24.9, shY + 25, 49.8, 1.4)
      }
    } else if (kind === "walker" && !pr) {
      ctx.fillStyle = C.verm
      ctx.beginPath()
      ctx.moveTo(0, shY - 2)
      ctx.lineTo(2.9, shY + 1.6)
      ctx.lineTo(1.9, shY + 13)
      ctx.lineTo(0, shY + 16.5)
      ctx.lineTo(-1.9, shY + 13)
      ctx.lineTo(-2.9, shY + 1.6)
      ctx.fill()
      if (!p.palms) {
        ctx.fillStyle = ink2
        rr(ctx, K.hlx - 8, K.hly + 2.5, 16, 11.5, 2.2)
      }
    } else if (kind === "phone" && !p.flat) {
      ctx.fillStyle = pr ? ink : p.paper
      rr(ctx, -4.2, shY + 7, 8.4, 13.5, 1.8)
      if (!pr) {
        ctx.fillStyle = C.green
        rr(ctx, -2.9, shY + 8.6, 5.8, 8.6, 0.8)
      }
    } else if (kind === "runner" && !pr) {
      ctx.save()
      ctx.beginPath()
      ctx.arc(headX, headY, 11.5 * hk, 0, TAU)
      ctx.clip()
      ctx.fillStyle = C.verm
      ctx.fillRect(headX - 12, headY - 7.4, 24, 4.6)
      ctx.restore()
    } else if (kind === "courier") {
      boxes(ctx, p, shY, pr ? ink : C.kraft, ink2)
      if (!pr) {
        ctx.fillStyle = C.green
        ctx.beginPath()
        ctx.arc(headX, headY - 2.5, 11.9, Math.PI, 0)
        ctx.fill()
        rr(ctx, headX - 13.5, headY - 4, 27, 3.4, 1.6)
      }
    } else if (kind === "turner" && !pr && !p.palms) {
      ctx.fillStyle = C.verm
      ctx.beginPath()
      ctx.moveTo(K.hrx - 6, K.hry + 4.5)
      ctx.lineTo(K.hrx + 6, K.hry + 4.5)
      ctx.lineTo(K.hrx + 8, K.hry + 20)
      ctx.lineTo(K.hrx - 8, K.hry + 20)
      ctx.fill()
    } else if (kind === "mirror") {
      ctx.fillStyle = ink
      dot(ctx, headX + 4.5, headY - 10.6, 4.8)
      dot(ctx, headX - 1, headY - 12, 4)
    } else if (granny) {
      ctx.fillStyle = ink
      dot(ctx, headX, headY - 12.6, 5.4)
      if (!pr && !p.palms) {
        ctx.strokeStyle = ink2
        ctx.lineWidth = 2.8
        seg(ctx, K.hrx + 2, K.hry - 2, K.hrx + 5, -1.5)
      }
    } else if (kind === "kid" && !pr) {
      ctx.fillStyle = C.yellow
      ctx.beginPath()
      ctx.arc(headX, headY - 1.5 * hk, 11.9 * hk, Math.PI, 0)
      ctx.fill()
      rr(ctx, headX - 13.6 * hk, headY - 3.2 * hk, 27.2 * hk, 3.6 * hk, 1.8)
    } else if (kind === "reader" && !pr && !p.palms) {
      ctx.fillStyle = ink2
      rr(ctx, K.hlx - 6.5, K.hly + 2.5, 13, 15, 2.2)
    }

    // 顔（ガラスに押しつけられたときだけ現れる）
    if (p.face && !pr) {
      const fy = headY + 0.5 * hk
      ctx.fillStyle = p.paper
      if (p.face === 1) {
        dot(ctx, headX - 4.4 * hk, fy - 2.6 * hk, 1.8 * hk)
        dot(ctx, headX + 4.4 * hk, fy - 2.6 * hk, 1.8 * hk)
      } else {
        ctx.strokeStyle = p.paper
        ctx.lineWidth = 1.5 * hk
        seg(ctx, headX - 6 * hk, fy - 3.4 * hk, headX - 3 * hk, fy - 2.2 * hk)
        seg(ctx, headX + 6 * hk, fy - 3.4 * hk, headX + 3 * hk, fy - 2.2 * hk)
      }
      oval(ctx, headX, fy + 2.2 * hk, 3.5 * hk, 2.3 * hk)
      oval(ctx, headX, fy + 6.6 * hk, 2.1 * hk, 1.05 * hk)
      ctx.fillStyle = C.verm
      dot(ctx, headX - 7.4 * hk, fy + 2.6 * hk, 2.3 * hk)
      dot(ctx, headX + 7.4 * hk, fy + 2.6 * hk, 2.3 * hk)
    }
  }

  // 横を向いた人（右向き。左向きは呼ぶ側で反転）
  function side(ctx, p) {
    const pr = p.print
    const ink = p.ink
    const ink2 = pr ? ink : p.ink2
    const a = Math.sin(p.ph) * p.stride * p.amp
    const LEG = 39
    const hipY = -41 + LEG * (1 - Math.cos(a)) + p.bob
    const shY = hipY - 28
    const granny = p.kind === "granny"
    const hk = p.headK
    const headX = 2 + p.headDx
    const headY = shY - 6 - 11.5 * hk + p.headDy
    ctx.lineCap = "round"
    ctx.lineJoin = "round"
    ctx.strokeStyle = ink
    ctx.fillStyle = ink
    ctx.lineWidth = granny ? 7.6 : 9.6
    seg(ctx, 0, hipY, Math.sin(a) * LEG, hipY + Math.cos(a) * LEG - 4.8)
    seg(ctx, 0, hipY, -Math.sin(a) * LEG, hipY + Math.cos(a) * LEG - 4.8)
    if (granny) {
      ctx.beginPath()
      ctx.moveTo(-7, shY - 3.5)
      ctx.lineTo(7, shY - 3.5)
      ctx.lineTo(13, hipY + 14)
      ctx.lineTo(-12, hipY + 14)
      ctx.fill()
    } else rr(ctx, -8.3, shY - 3.5, 16.6, 34.5, 7.6)
    // 腕
    ctx.lineWidth = 7.2
    const b = -a * 1.25
    const nx = Math.sin(b) * 27
    const ny = shY + 2 + Math.cos(b) * 27
    if (p.chin) {
      // あごに手を当てて読む
      ctx.beginPath()
      ctx.moveTo(0, shY + 2)
      ctx.lineTo(7, shY + 15)
      ctx.lineTo(10.5, shY + 0.5)
      ctx.stroke()
    } else if (p.kind === "phone" || p.kind === "courier") {
      ctx.beginPath()
      ctx.moveTo(0, shY + 2)
      ctx.lineTo(3, shY + 15)
      ctx.lineTo(13, shY + 11)
      ctx.stroke()
    } else {
      seg(ctx, 0, shY + 2, nx, ny)
      seg(ctx, 0, shY + 2, -nx, ny)
    }
    ctx.fillStyle = ink
    dot(ctx, headX, headY, 11.5 * hk)
    const kind = p.kind
    if (kind === "manager" && !pr) {
      ctx.fillStyle = C.verm
      rr(ctx, -1, shY + 9, 10.4, 27, 3.5)
    } else if (kind === "turner" && !pr) {
      ctx.fillStyle = C.verm
      ctx.beginPath()
      ctx.moveTo(nx - 6, ny + 3)
      ctx.lineTo(nx + 6, ny + 3)
      ctx.lineTo(nx + 8, ny + 18)
      ctx.lineTo(nx - 8, ny + 18)
      ctx.fill()
    } else if (kind === "walker" && !pr) {
      ctx.fillStyle = ink2
      rr(ctx, nx - 8, ny + 1.5, 16, 11.5, 2.2)
    } else if (kind === "reader" && !pr) {
      ctx.fillStyle = ink2
      rr(ctx, -9, shY + 16, 12, 15, 2.2)
    } else if (kind === "phone") {
      ctx.fillStyle = pr ? ink : p.paper
      rr(ctx, 12, shY + 3, 4.2, 12, 1.4)
    } else if (kind === "courier") {
      ctx.fillStyle = pr ? ink : C.kraft
      rr(ctx, 8, shY + 9, 22, 20, 2)
      rr(ctx, 9.5, shY - 7, 19, 16, 2)
      if (!pr) {
        ctx.fillStyle = C.green
        ctx.beginPath()
        ctx.arc(headX, headY - 2.5, 11.9, Math.PI, 0)
        ctx.fill()
        rr(ctx, headX - 4, headY - 4, 19, 3.4, 1.6)
      }
    } else if (kind === "runner" && !pr) {
      ctx.save()
      ctx.beginPath()
      ctx.arc(headX, headY, 11.5, 0, TAU)
      ctx.clip()
      ctx.fillStyle = C.verm
      ctx.fillRect(headX - 12, headY - 7.4, 24, 4.6)
      ctx.restore()
    } else if (kind === "mirror") {
      dot(ctx, headX + 6, headY - 10, 4.8)
      dot(ctx, headX, headY - 12, 4)
    } else if (granny) {
      dot(ctx, headX - 6, headY - 10.5, 5.4)
      if (!pr) {
        ctx.strokeStyle = ink2
        ctx.lineWidth = 2.8
        seg(ctx, nx + 2, ny - 2, nx + 4, -1.5)
      }
    } else if (kind === "kid" && !pr) {
      ctx.fillStyle = C.yellow
      ctx.beginPath()
      ctx.arc(headX, headY - 1.5 * hk, 11.9 * hk, Math.PI, 0)
      ctx.fill()
      rr(ctx, headX - 4 * hk, headY - 3.2 * hk, 19 * hk, 3.6 * hk, 1.8)
    }
  }

  function figure(ctx, p) {
    if (p.view === 1) {
      if (p.dir < 0) ctx.scale(-1, 1)
      side(ctx, p)
    } else front(ctx, p)
  }

  // ハト（右向き）。大きさは人と同じ座標
  function pigeon(ctx, p) {
    const body = p.print ? p.ink : p.ink2
    const step = Math.sin(p.ph)
    const peck = p.peck || 0
    ctx.lineCap = "round"
    ctx.strokeStyle = p.print ? p.ink : C.verm
    ctx.lineWidth = 1.5
    seg(ctx, -1.5, -5, -1.5 - step * 2.2, 0)
    seg(ctx, 2.5, -5, 2.5 + step * 2.2, 0)
    ctx.fillStyle = body
    ctx.beginPath()
    ctx.moveTo(-7, -14)
    ctx.lineTo(-17, -9.5)
    ctx.lineTo(-7, -7)
    ctx.fill()
    oval(ctx, 0, -10.5, 9.6, 6.8, -0.16)
    const hx = 8 + Math.max(0, step) * 1.6 + peck * 4.5
    const hy = -18.5 + peck * 7
    ctx.strokeStyle = body
    ctx.lineWidth = 5
    seg(ctx, 5.5, -12.5, hx, hy)
    dot(ctx, hx, hy, 4.1)
    if (p.print) return
    ctx.fillStyle = p.ink
    oval(ctx, -1.5, -10.5, 6, 3.7, -0.2)
    ctx.fillStyle = C.verm
    ctx.beginPath()
    ctx.moveTo(hx + 3.4, hy - 1.3)
    ctx.lineTo(hx + 8.2, hy + 0.6)
    ctx.lineTo(hx + 3.4, hy + 1.8)
    ctx.fill()
    ctx.fillStyle = p.paper
    dot(ctx, hx + 1, hy - 0.8, 0.95)
  }

  // ガラスに貼りついた姿勢
  const FLAT_STD = [1.25, 2.95]
  const FLAT_STAR = [2.2, 2.2]
  const FLAT_KID = [1.45, 3.0]
  const FLAT_BOX = [0.5, -0.9]
  function flatPose(p, name) {
    p.view = 0
    p.flat = true
    p.palms = true
    p.aL = FLAT_STD
    p.aR = FLAT_STD
    p.amp = 0
    if (name === "star") {
      p.aL = FLAT_STAR
      p.aR = FLAT_STAR
      p.spread = 9
    } else if (name === "kid") {
      p.aL = FLAT_KID
      p.aR = FLAT_KID
    } else if (name === "boxes") {
      p.aL = FLAT_BOX
      p.aR = FLAT_BOX
      p.palms = false
      p.spread = 3
    }
    return p
  }

  const PW = 136
  const PH = 104
  const POX = 68
  const POY = 99
  const SPR = pose()
  // 手形・顔形。白い形（昼は細い暗いふち付き）を小さな canvas に描いて返す
  function printSprite(rec, k, edge) {
    const c = document.createElement("canvas")
    c.width = Math.ceil(PW * k)
    c.height = Math.ceil(PH * k)
    const ctx = c.getContext("2d")
    const p = reset(SPR)
    p.print = true
    p.kind = rec.k
    const sc = k * (rec.s || 1)
    const drawOnce = (dx, dy, ink) => {
      ctx.setTransform(sc * 1.28, 0, 0, sc * 0.82, POX * k + dx, POY * k + dy)
      p.ink = ink
      if (rec.p === "kid" || rec.pose === "kid") {
        // 子どもは、鼻と手のひらだけ
        ctx.fillStyle = ink
        ctx.strokeStyle = ink
        ctx.lineCap = "round"
        p.headK = 1.25
        const shY = -70
        const a = FLAT_KID
        for (let side = -1; side <= 1; side += 2) {
          const ex = side * 18.4 + side * Math.sin(a[0]) * 14.5
          const ey = shY + 1.5 + Math.cos(a[0]) * 14.5
          const dx2 = side * Math.sin(a[1])
          const dy2 = Math.cos(a[1])
          const px = ex + dx2 * 17.2
          const py = ey + dy2 * 17.2
          dot(ctx, px, py, 5.7)
          ctx.lineWidth = 2.8
          for (let i = 0; i < 4; i++) {
            const t = (i - 1.5) * 0.37
            const fx = dx2 * Math.cos(t) - dy2 * Math.sin(t)
            const fy = dx2 * Math.sin(t) + dy2 * Math.cos(t)
            seg(ctx, px + fx * 4, py + fy * 4, px + fx * 10.5, py + fy * 10.5)
          }
        }
        oval(ctx, 0, shY - 6 - 11.5 * 1.25 + 3, 4, 2.8)
        return
      }
      flatPose(p, rec.p || rec.pose)
      front(ctx, p)
    }
    if (edge) {
      const e = Math.max(1, k * 0.55)
      for (let i = 0; i < 8; i++) drawOnce(Math.cos((i * TAU) / 8) * e, Math.sin((i * TAU) / 8) * e, edge)
    }
    drawOnce(0, 0, "#ffffff")
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    return { canvas: c, ox: POX * k, oy: POY * k, w: c.width, h: c.height }
  }

  // 判定のスタンプ（朱色の丸印）
  function stamp(ctx, x, y, r, head, lines, o = {}) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(o.rot === undefined ? (-8 * Math.PI) / 180 : o.rot)
    ctx.globalAlpha *= o.alpha === undefined ? 1 : o.alpha
    const col = o.color || C.verm
    ctx.strokeStyle = col
    ctx.fillStyle = col
    if (o.back) {
      ctx.fillStyle = o.back
      dot(ctx, 0, 0, r)
      ctx.fillStyle = col
    }
    ctx.lineWidth = r * 0.085
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.955, 0, TAU)
    ctx.stroke()
    ctx.lineWidth = r * 0.022
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.84, 0, TAU)
    ctx.stroke()
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.font = HG.draw.font(r * 0.17, 800)
    ctx.fillText(head, 0, -r * 0.56)
    ctx.fillRect(-r * 0.5, -r * 0.4, r, r * 0.018)
    // 長い判定は 2〜3 行に分ける。いちばん長い行が収まる大きさにする
    const n = lines.length
    let size = r * (n === 1 ? 0.62 : n === 2 ? 0.36 : 0.27)
    ctx.font = HG.draw.font(size, 900)
    let widest = 1
    for (const line of lines) widest = Math.max(widest, ctx.measureText(line).width)
    const room = r * (n === 1 ? 1.5 : 1.42)
    if (widest > room) size *= room / widest
    ctx.font = HG.draw.font(size, 900)
    const lh = size * 1.16
    const cy = r * 0.1
    for (let i = 0; i < n; i++) ctx.fillText(lines[i], 0, cy + (i - (n - 1) / 2) * lh)
    ctx.restore()
  }

  // 番号札（黄色い丸に数字）
  function tag(ctx, x, y, r, n, text) {
    ctx.fillStyle = C.yellow
    dot(ctx, x, y, r)
    ctx.fillStyle = C.navy
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    const label = text || String(n)
    ctx.font = HG.draw.font(r * (label.length > 1 ? 1.02 : 1.3), 800)
    ctx.fillText(label, x, y + r * 0.06)
  }

  // 「自動ドア」のステッカー（w は幅）
  function sticker(ctx, x, y, w, text) {
    const h = w * 0.36
    ctx.fillStyle = C.green
    rr(ctx, x - w / 2, y - h / 2, w, h, h * 0.22)
    ctx.strokeStyle = "#ffffff"
    ctx.lineWidth = Math.max(1, w * 0.014)
    HG.draw.roundRect(ctx, x - w / 2 + w * 0.03, y - h / 2 + w * 0.03, w * 0.94, h - w * 0.06, h * 0.16)
    ctx.stroke()
    ctx.fillStyle = "#ffffff"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    HG.draw.fitText(ctx, text, x, y + h * 0.04, w * 0.84, h * 0.56, { weight: 800 })
  }

  // テープで貼った手書きのメモ「（手動）」
  function note(ctx, x, y, w, text, rot) {
    const h = w * 0.4
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(rot === undefined ? -0.05 : rot)
    ctx.fillStyle = "rgba(27,42,78,0.16)"
    ctx.fillRect(-w / 2 + w * 0.02, -h / 2 + w * 0.03, w, h)
    ctx.fillStyle = C.paper
    ctx.fillRect(-w / 2, -h / 2, w, h)
    // 手書きらしく、1 文字ずつ少し傾ける
    const chars = Array.from(text)
    let size = h * 0.6
    ctx.font = HG.draw.font(size, 800, "round")
    let total = 0
    for (const ch of chars) total += ctx.measureText(ch).width
    if (total > w * 0.86) {
      size *= (w * 0.86) / total
      ctx.font = HG.draw.font(size, 800, "round")
      total = w * 0.86
    }
    ctx.fillStyle = C.navy
    ctx.textAlign = "left"
    ctx.textBaseline = "middle"
    let cx = -total / 2
    chars.forEach((ch, i) => {
      const cw = ctx.measureText(ch).width
      ctx.save()
      ctx.translate(cx + cw / 2, h * 0.02 + ((i * 7) % 3 - 1) * h * 0.03)
      ctx.rotate((((i * 5) % 4) - 1.5) * 0.045)
      ctx.fillText(ch, -cw / 2, 0)
      ctx.restore()
      cx += cw
    })
    ctx.strokeStyle = C.verm
    ctx.lineWidth = Math.max(1, h * 0.05)
    ctx.lineCap = "round"
    ctx.beginPath()
    ctx.moveTo(-total / 2 + w * 0.06, h * 0.36)
    ctx.quadraticCurveTo(0, h * 0.3, total / 2 - w * 0.04, h * 0.37)
    ctx.stroke()
    // テープ
    ctx.fillStyle = "rgba(242,194,48,0.78)"
    ctx.save()
    ctx.translate(-w * 0.34, -h / 2)
    ctx.rotate(-0.2)
    ctx.fillRect(-w * 0.09, -h * 0.13, w * 0.18, h * 0.26)
    ctx.restore()
    ctx.save()
    ctx.translate(w * 0.36, -h / 2)
    ctx.rotate(0.16)
    ctx.fillRect(-w * 0.09, -h * 0.13, w * 0.18, h * 0.26)
    ctx.restore()
    ctx.restore()
  }

  return { C, K, TAU, seg, dot, rr, oval, pose, reset, figure, front, side, pigeon, flatPose, printSprite, stamp, tag, sticker, note, PW, PH }
})()

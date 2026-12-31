"use strict"

// 自動ドア（手動）: 絵の部品（遊ぶ画面と結果の画像の両方で使う）。
// 刷りものふうに、紙の色・紺・朱の 3 色と、うすい水色 1 色だけで描く。人は切り紙の人形。
const DoorArt = (() => {
  const C = { paper: "#f3e9d2", navy: "#18274a", red: "#e8452a", tint: "#a9d8d3", white: "#ffffff" }
  const TAU = Math.PI * 2
  const SCALE = { granny: 0.8, kid: 0.56 }

  // ---- 網点（あみてん） ----
  const patterns = new Map()
  // density は 0〜1（面積の割合）。cell は点の間隔（CSS ピクセル）
  function dots(g, color, density, cell = 5) {
    const key = `${color}|${density}|${cell}`
    let p = patterns.get(key)
    if (!p) {
      const k = 2
      const c = document.createElement("canvas")
      c.width = c.height = cell * 2 * k
      const x = c.getContext("2d")
      x.fillStyle = color
      const r = cell * k * Math.sqrt(density / Math.PI) * 1.0
      const s = cell * 2 * k
      for (const [px, py] of [[0, 0], [s, 0], [0, s], [s, s], [s / 2, s / 2]]) {
        x.beginPath()
        x.arc(px, py, r, 0, TAU)
        x.fill()
      }
      p = g.createPattern(c, "repeat")
      try {
        p.setTransform(new DOMMatrix().scale(1 / k))
      } catch {
        // 使えないブラウザでは、点が少し大きくなるだけ
      }
      patterns.set(key, p)
    }
    return p
  }

  // ---- 人形（高さ 100 の座標。足もとが原点、上がマイナス） ----
  function rig(o) {
    const side = o.view === "side"
    const f = (o.f || 0) & 3
    const s = [1, 0, -1, 0][f]
    const up = f & 1
    const type = o.type
    const P = {
      side,
      type,
      hr: type === "kid" ? 16.5 : 13,
      tw: side ? 22 : 34,
      tl: 36,
      hip: [0, -39],
      lean: 0,
      bob: 0,
      head: [0, 0],
      aL: side ? [0, -69, -2, -56, -2, -44] : [-17, -69, -21, -56, -21, -44],
      aR: side ? [0, -69, 2, -56, 2, -44] : [17, -69, 21, -56, 21, -44],
      lL: side ? [0, -38, 0, -22, 0, -6] : [-8, -38, -8.5, -22, -8.5, -6],
      lR: side ? [0, -38, 0, -22, 0, -6] : [8, -38, 8.5, -22, 8.5, -6],
      palms: false,
      shoes: true,
      tilt: 0,
    }
    const k = o.k || 0
    const set = (arr, i, x, y) => {
      arr[i] = x
      arr[i + 1] = y
    }
    switch (o.pose) {
      case "walk":
        if (side) {
          if (up) {
            set(P.lR, 2, 8, -25)
            set(P.lR, 4, -3, -15)
            P.bob = -3
            set(P.aL, 4, -3, -45)
            set(P.aR, 4, 3, -45)
          } else {
            set(P.lL, 2, s * 7, -22)
            set(P.lL, 4, s * 15, -6)
            set(P.lR, 2, -s * 6, -23)
            set(P.lR, 4, -s * 15, -7)
            set(P.aL, 2, -s * 6, -57)
            set(P.aL, 4, -s * 13, -47)
            set(P.aR, 2, s * 6, -57)
            set(P.aR, 4, s * 13, -47)
          }
        } else {
          if (s > 0) {
            set(P.lR, 2, 11, -26)
            set(P.lR, 4, 8.5, -13)
          } else if (s < 0) {
            set(P.lL, 2, -11, -26)
            set(P.lL, 4, -8.5, -13)
          } else P.bob = -3
          set(P.aL, 4, -22 - s, -44 + s * 3.5)
          set(P.aR, 4, 22 - s, -44 - s * 3.5)
          P.tilt = s * 0.055
        }
        break
      case "run":
        if (side) {
          P.lean = 0.22
          if (up) {
            set(P.lL, 2, 9, -24)
            set(P.lL, 4, 2, -8)
            set(P.lR, 2, 4, -30)
            set(P.lR, 4, -12, -24)
            P.bob = -2
          } else {
            set(P.lL, 2, s * 14, -27)
            set(P.lL, 4, s * 23, -11)
            set(P.lR, 2, -s * 8, -22)
            set(P.lR, 4, -s * 23, -16)
            P.bob = -6
          }
          set(P.aL, 2, -s * 9 - 3, -58)
          set(P.aL, 4, -s * 4 + 6, -50 - s * 6)
          set(P.aR, 2, s * 9 + 2, -58)
          set(P.aR, 4, s * 12 + 8, -56 + s * 6)
        } else {
          P.bob = up ? -7 : -1
          P.tilt = s * 0.1
          if (s > 0) {
            set(P.lR, 2, 13, -32)
            set(P.lR, 4, 9, -22)
          } else if (s < 0) {
            set(P.lL, 2, -13, -32)
            set(P.lL, 4, -9, -22)
          }
          set(P.aL, 2, -25, -60)
          set(P.aL, 4, -19, s > 0 ? -76 : -52)
          set(P.aR, 2, 25, -60)
          set(P.aR, 4, 19, s < 0 ? -76 : -52)
        }
        break
      case "flat":
      case "spread": {
        const sp = o.pose === "spread"
        const dy = 18 * k
        P.bob = dy
        P.palms = true
        P.aL = sp ? [-17, -69, -31, -80, -43, -95] : [-17, -69, -30, -71, -27, -91]
        P.aR = sp ? [17, -69, 31, -80, 43, -95] : [17, -69, 30, -71, 27, -91]
        const fx = sp ? 25 : 11
        P.lL = [-8, -38, -(sp ? 17 : 10) - 9 * k, -22 + dy * 0.55, -fx, -6 + dy]
        P.lR = [8, -38, (sp ? 17 : 10) + 9 * k, -22 + dy * 0.55, fx, -6 + dy]
        P.footFixed = dy
        break
      }
      case "dance": {
        // 0,1 = 手を振る  2 = しゃがむ  3 = 跳ぶ  4 = 着地
        const d = o.f || 0
        if (d === 0 || d === 1) {
          const m = d ? 1 : -1
          P.aL = [-17, -69, -27 + m * 3, -86, -24 + m * 10, -106]
          P.aR = [17, -69, 27 + m * 3, -86, 24 + m * 10, -106]
          P.tilt = m * 0.07
          P.head = [m * 1.5, -1]
        } else if (d === 2) {
          P.bob = 7
          P.aL = [-17, -69, -27, -58, -30, -46]
          P.aR = [17, -69, 27, -58, 30, -46]
          P.lL = [-8, -38, -15, -19, -9, -6 + 7]
          P.lR = [8, -38, 15, -19, 9, -6 + 7]
          P.footFixed = 7
        } else if (d === 3) {
          P.bob = -15
          P.aL = [-17, -69, -22, -90, -21, -112]
          P.aR = [17, -69, 22, -90, 21, -112]
          P.lL = [-8, -38, -8, -24, -6, -9]
          P.lR = [8, -38, 8, -24, 6, -9]
          P.head = [0, -2]
        } else {
          P.bob = 4
          P.aL = [-17, -69, -30, -80, -35, -98]
          P.aR = [17, -69, 30, -80, 35, -98]
          P.lL = [-8, -38, -14, -20, -10, -6 + 4]
          P.lR = [8, -38, 14, -20, 10, -6 + 4]
          P.footFixed = 4
        }
        P.palms = true
        break
      }
      case "look":
        P.head = [0, -3]
        P.aL = [-17, -69, -22, -56, -20, -45]
        P.aR = [17, -69, 22, -56, 20, -45]
        break
      case "bow":
        if (side) {
          P.lean = 0.2 + 0.55 * k
          set(P.aL, 4, 4, -42)
          set(P.aR, 4, 8, -44)
        } else {
          // 片手を頭のうしろに当てて、小さくおじぎ
          P.tl = 36 - 8 * k
          P.head = [0, 3 * k]
          P.aR = [17, -69, 30, -80 + 6 * k, 15, -94 + 12 * k]
          set(P.aL, 2, -20, -54)
          set(P.aL, 4, -9, -42)
        }
        break
      case "squeeze":
        P.side = true
        P.tw = 20
        P.aL = [0, -69, -2, -56, -1, -45]
        P.aR = [0, -69, 3, -56, 2, -45]
        P.lL = [0, -38, up ? 4 : -2, -22, up ? 5 : -4, -6]
        P.lR = [0, -38, up ? -2 : 3, -22, up ? -4 : 4, -6]
        P.bob = up ? -1 : 0
        break
      case "pinched":
        P.tw = 27
        P.aL = [-13, -70, -15, -57, -13, -46]
        P.aR = [13, -70, 15, -57, 13, -46]
        P.lL = [-6, -38, -6, -22, -6, -6]
        P.lR = [6, -38, 6, -22, 6, -6]
        P.head = [0, -3]
        break
      case "press":
        // 子ども: 鼻と手のひらをガラスに押しつける
        P.palms = true
        P.aL = [-17, -69, -27, -72, -24, -86]
        P.aR = [17, -69, 27, -72, 24, -86]
        P.bob = up ? -2 : 0
        break
      case "mirror": {
        const m = o.f || 0
        if (m === 0 || m === 1) {
          P.aR = [17, -69, 28, -84, 12 - m * 5, -101]
          P.aL = [-17, -69, -27, -56, -17, -45]
          P.head = [m ? -1.5 : 1, 0]
          P.tilt = m ? -0.03 : 0.03
        } else if (m === 2) {
          P.aL = [-17, -69, -28, -84, -10, -101]
          P.aR = [17, -69, 27, -56, 17, -45]
          P.head = [-1, 0]
        } else {
          P.aL = [-17, -69, -28, -56, -17, -44]
          P.aR = [17, -69, 28, -56, 17, -44]
          P.head = [0, -3]
        }
        break
      }
      case "read":
        P.lean = 0.14
        P.aR = [0, -69, 9, -60, 9, -74]
        P.head = [o.f === 1 ? 0 : 0, o.f === 1 ? 4 : 0]
        if (o.f === 2) P.head = [-4, -1]
        break
      case "wave":
        // 店長が手を上げる
        P.aR = [17, -69, 28, -82, 30, -102]
        P.palms = false
        P.bob = up ? -2 : 0
        break
      case "rub":
        // さむい: 腕をさする
        P.aL = [-17, -69, -23, -55, up ? 6 : 10, -58]
        P.aR = [17, -69, 23, -55, up ? -10 : -6, -54]
        P.head = [0, 2]
        P.bob = up ? 1 : 0
        break
      default:
        // stand
        P.bob = up && o.idle ? -1.5 : 0
    }
    // 持ちものに合わせた腕
    const walking = o.pose === "walk" || o.pose === "stand" || !o.pose
    if (type === "phone" && (walking || o.pose === "look")) {
      if (o.pose !== "look") P.head = [side ? 3 : 0, 5]
      if (side) P.aR = [0, -69, 8, -58, 13, -68]
      else P.aR = [17, -69, 24, -57, 9, -66]
    }
    if (type === "courier" && !o.noBoxes && (walking || o.pose === "look")) {
      P.aL = side ? [0, -69, 6, -56, 14, -50] : [-17, -69, -24, -55, -15, -46]
      P.aR = side ? [0, -69, 8, -56, 16, -50] : [17, -69, 24, -55, 15, -46]
      if (!side) P.head = [9, 1]
    }
    if (type === "granny") {
      P.lean = side ? 0.2 : 0
      if (!side) {
        P.tl = 31
        P.head[1] += 2
      }
      if (walking) P.aR = side ? [0, -69, 8, -56, 14, -44] : [17, -69, 23, -56, 23, -43]
    }
    return P
  }

  function limb(g, a, w, dy = 0, fixed = 0) {
    g.lineWidth = w
    g.beginPath()
    g.moveTo(a[0], a[1] + dy)
    g.lineTo(a[2], a[3] + (fixed ? 0 : dy))
    g.lineTo(a[4], a[5] + (fixed ? 0 : dy))
    g.stroke()
  }

  // 体を 1 色で描く。inf は太らせる量（切り紙のふち用）
  function body(g, P, col, inf) {
    const type = P.type
    g.fillStyle = g.strokeStyle = col
    g.lineCap = g.lineJoin = "round"
    const fixed = P.footFixed !== undefined
    const dy = P.bob
    // 足（しゃがむ姿勢では足の先は地面のまま）
    for (const leg of [P.lL, P.lR]) {
      if (fixed) limb(g, [leg[0], leg[1] + dy, leg[2], leg[3], leg[4], leg[5] - (P.footFixed || 0)], 13 + inf * 2, 0, 1)
      else limb(g, leg, 13 + inf * 2, dy)
      if (P.shoes) {
        const fy = fixed ? leg[5] - (P.footFixed || 0) : leg[5] + dy
        g.beginPath()
        g.ellipse(leg[4] + (P.side ? 4 : leg[4] < 0 ? -1.5 : 1.5), fy + 2.2, (P.side ? 9.5 : 8) + inf, 4.6 + inf, 0, 0, TAU)
        g.fill()
      }
    }
    // 胴と頭は、腰を中心に傾ける
    g.save()
    g.translate(P.hip[0], P.hip[1] + dy)
    g.rotate(P.lean)
    const w = P.tw + inf * 2
    HG.draw.roundRect(g, -w / 2, -P.tl - inf, w, P.tl + inf * 2 + 4, Math.min(w / 2, 12 + inf))
    g.fill()
    g.restore()
    // 腕
    const ca = Math.cos(P.lean)
    const sa = Math.sin(P.lean)
    const up = (x, y) => {
      // 腰のまわりに傾けた位置
      const rx = x - P.hip[0]
      const ry = y - P.hip[1]
      return [P.hip[0] + rx * ca - ry * sa, P.hip[1] + rx * sa + ry * ca + dy]
    }
    for (const arm of [P.aL, P.aR]) {
      const a = up(arm[0], arm[1])
      const b = up(arm[2], arm[3])
      const c = up(arm[4], arm[5])
      g.lineWidth = 10.5 + inf * 2
      g.beginPath()
      g.moveTo(a[0], a[1])
      g.lineTo(b[0], b[1])
      g.lineTo(c[0], c[1])
      g.stroke()
      if (P.palms) {
        g.beginPath()
        g.arc(c[0], c[1] - 2, 8 + inf, 0, TAU)
        g.fill()
      }
    }
    const h = up(P.head[0] + (P.side ? 2 : 0), -P.tl - 39 - 11 + P.head[1])
    P.hx = h[0]
    P.hy = h[1]
    g.beginPath()
    g.arc(h[0], h[1], P.hr + inf, 0, TAU)
    g.fill()
    if (P.side) {
      // 鼻（向きが分かるように）
      g.beginPath()
      g.moveTo(h[0] + P.hr - 3, h[1] - 5)
      g.lineTo(h[0] + P.hr + 4.5 + inf, h[1] + 1)
      g.lineTo(h[0] + P.hr - 3, h[1] + 6)
      g.fill()
    }
    // 髪型など、影絵の一部になるもの
    if (type === "granny") {
      g.beginPath()
      g.arc(h[0] - (P.side ? 5 : 0), h[1] - P.hr - 2, 6 + inf, 0, TAU)
      g.fill()
    } else if (type === "mirror") {
      g.beginPath()
      g.ellipse(h[0] + (P.side ? 5 : 3), h[1] - P.hr + 1, 10 + inf, 6.5 + inf, -0.35, 0, TAU)
      g.fill()
    } else if (type === "passer") {
      // 帽子
      HG.draw.roundRect(g, h[0] - 9 - inf, h[1] - P.hr - 7 - inf, 18 + inf * 2, 12 + inf * 2, 4)
      g.fill()
      HG.draw.roundRect(g, h[0] - 15 - inf, h[1] - P.hr + 2 - inf, 30 + inf * 2, 4.5 + inf * 2, 2)
      g.fill()
    }
  }

  // 朱と紙色の持ちもの（版ずれを出すため、少しずらして刷る）
  function extras(g, P, o) {
    const type = P.type
    const side = P.side
    const dy = P.bob
    const off = 1.1
    const ca = Math.cos(P.lean)
    const sa = Math.sin(P.lean)
    const up = (x, y) => {
      const rx = x - P.hip[0]
      const ry = y - P.hip[1]
      return [P.hip[0] + rx * ca - ry * sa, P.hip[1] + rx * sa + ry * ca + dy]
    }
    const handR = up(P.aR[4], P.aR[5])
    const handL = up(P.aL[4], P.aL[5])
    g.lineCap = g.lineJoin = "round"
    const box = (x, y, w, h, fill, r = 2) => {
      g.fillStyle = C.navy
      HG.draw.roundRect(g, x - 1.2, y - 1.2, w + 2.4, h + 2.4, r + 1)
      g.fill()
      g.fillStyle = fill
      HG.draw.roundRect(g, x + off * 0.5, y + off * 0.5, w, h, r)
      g.fill()
    }
    g.fillStyle = C.red
    switch (type) {
      case "walker":
      case "manager":
        if (type === "manager") {
          // エプロン
          g.fillStyle = C.red
          if (side) HG.draw.roundRect(g, -1 + off, -66 + dy + off, 12, 44, 4)
          else HG.draw.roundRect(g, -13 + off, -67 + dy + off, 26, 46, 5)
          g.fill()
          if (!side) {
            g.strokeStyle = C.red
            g.lineWidth = 3
            g.beginPath()
            g.moveTo(-8 + off, -66 + dy)
            g.lineTo(-5 + off, -76 + dy)
            g.moveTo(8 + off, -66 + dy)
            g.lineTo(5 + off, -76 + dy)
            g.stroke()
            g.fillStyle = C.paper
            HG.draw.roundRect(g, -6 + off, -50 + dy, 12, 9, 2)
            g.fill()
          }
        } else if (!o.pose || o.pose === "walk" || o.pose === "stand" || o.pose === "look") {
          if (!side) {
            // ネクタイ
            g.beginPath()
            g.moveTo(-3 + off, -74 + dy)
            g.lineTo(3 + off, -74 + dy)
            g.lineTo(4.5 + off, -58 + dy)
            g.lineTo(0 + off, -52 + dy)
            g.lineTo(-4.5 + off, -58 + dy)
            g.fill()
          }
          const hnd = side ? handL : handL
          box(hnd[0] - 9, hnd[1] + 3, 18, 13, C.red)
        }
        break
      case "phone":
        if (o.pose === "walk" || o.pose === "stand" || !o.pose || o.pose === "look") box(handR[0] - 5 + (side ? 3 : -2), handR[1] - 15, 9, 15, C.paper, 1.5)
        else if (o.pose === "flat") box(21, -112 + dy, 13, 21, C.paper, 2.5)
        break
      case "runner": {
        // はちまき
        g.fillStyle = C.red
        HG.draw.roundRect(g, P.hx - P.hr + off, P.hy - 7 + off, P.hr * 2, 5, 2)
        g.fill()
        const fl = (o.f || 0) & 1 ? 3 : -2
        g.strokeStyle = C.red
        g.lineWidth = 3.4
        g.beginPath()
        if (side) {
          g.moveTo(P.hx - P.hr, P.hy - 4)
          g.lineTo(P.hx - P.hr - 13, P.hy - 8 + fl)
          g.moveTo(P.hx - P.hr, P.hy - 4)
          g.lineTo(P.hx - P.hr - 11, P.hy + 1 - fl)
        } else {
          g.moveTo(P.hx + P.hr - 1, P.hy - 5)
          g.lineTo(P.hx + P.hr + 9, P.hy - 12 + fl)
          g.moveTo(P.hx + P.hr - 1, P.hy - 5)
          g.lineTo(P.hx + P.hr + 11, P.hy - 3 - fl)
        }
        g.stroke()
        break
      }
      case "courier": {
        // 帽子
        g.fillStyle = C.red
        g.beginPath()
        g.arc(P.hx + off, P.hy - 3 + off, P.hr + 0.5, Math.PI, 0)
        g.fill()
        HG.draw.roundRect(g, P.hx - P.hr - (side ? -6 : 3) + off, P.hy - 5 + off, P.hr * 2 + 6 - (side ? 4 : 0), 4.5, 2)
        g.fill()
        if (!o.noBoxes && (!o.pose || o.pose === "walk" || o.pose === "stand" || o.pose === "look" || o.pose === "flat")) {
          const bx = side ? 17 : 0
          const sc = side ? 0.62 : 1
          box(bx - 20 * sc, -68 + dy, 40 * sc, 23, C.paper)
          box(bx - 16 * sc, -89 + dy, 33 * sc, 20, C.paper)
          box(bx - 13 * sc - 2, -107 + dy, 27 * sc, 17, C.paper)
          g.fillStyle = C.red
          g.fillRect(bx - 3 * sc + off, -68 + dy, 6 * sc, 23)
          g.fillRect(bx - 3 * sc + off, -89 + dy, 6 * sc, 20)
          g.fillRect(bx - 4.5 * sc + off, -107 + dy, 6 * sc, 17)
        }
        break
      }
      case "turner": {
        const hnd = handR
        g.strokeStyle = C.navy
        g.lineWidth = 2
        g.beginPath()
        g.arc(hnd[0], hnd[1] + 5, 5, Math.PI, 0)
        g.stroke()
        g.fillStyle = C.navy
        g.beginPath()
        g.moveTo(hnd[0] - 9.5, hnd[1] + 3.5)
        g.lineTo(hnd[0] + 9.5, hnd[1] + 3.5)
        g.lineTo(hnd[0] + 12, hnd[1] + 25)
        g.lineTo(hnd[0] - 12, hnd[1] + 25)
        g.fill()
        g.fillStyle = C.red
        g.beginPath()
        g.moveTo(hnd[0] - 8 + off, hnd[1] + 5 + off)
        g.lineTo(hnd[0] + 8 + off, hnd[1] + 5 + off)
        g.lineTo(hnd[0] + 10.5 + off, hnd[1] + 23.5 + off)
        g.lineTo(hnd[0] - 10.5 + off, hnd[1] + 23.5 + off)
        g.fill()
        break
      }
      case "passer": {
        // マフラー
        g.fillStyle = C.red
        HG.draw.roundRect(g, P.hx - 10 + off, P.hy + P.hr - 4 + off, 20, 7, 3)
        g.fill()
        if (side) HG.draw.roundRect(g, P.hx - 13 + off, P.hy + P.hr - 2, 6, 19, 2)
        else HG.draw.roundRect(g, P.hx + 4 + off, P.hy + P.hr, 6.5, 17, 2)
        g.fill()
        break
      }
      case "mirror":
        // 蝶ネクタイ
        if (!side) {
          g.beginPath()
          g.moveTo(off, -72 + dy)
          g.lineTo(-7 + off, -76.5 + dy)
          g.lineTo(-7 + off, -67.5 + dy)
          g.lineTo(off, -72 + dy)
          g.lineTo(7 + off, -76.5 + dy)
          g.lineTo(7 + off, -67.5 + dy)
          g.fill()
        }
        break
      case "reader": {
        // ベレー帽と手さげ
        g.fillStyle = C.red
        g.beginPath()
        g.ellipse(P.hx - 2 + off, P.hy - P.hr + 2 + off, 13, 6, -0.2, 0, TAU)
        g.fill()
        g.beginPath()
        g.arc(P.hx - 1, P.hy - P.hr - 4, 2, 0, TAU)
        g.fill()
        if (o.pose !== "flat" && o.pose !== "dance") box(handL[0] - 8, handL[1] + 4, 16, 17, C.paper)
        break
      }
      case "granny": {
        // 肩かけと杖
        g.fillStyle = C.red
        g.beginPath()
        if (side) {
          const a = up(-9, -74)
          const b = up(10, -74)
          const c2 = up(11, -53)
          const d = up(-10, -57)
          g.moveTo(a[0], a[1])
          g.lineTo(b[0], b[1])
          g.lineTo(c2[0], c2[1])
          g.lineTo(d[0], d[1])
        } else {
          g.moveTo(-18 + off, -72 + dy)
          g.lineTo(18 + off, -72 + dy)
          g.lineTo(15 + off, -55 + dy)
          g.lineTo(off, -48 + dy)
          g.lineTo(-15 + off, -55 + dy)
        }
        g.fill()
        if (!o.pose || o.pose === "walk" || o.pose === "stand") {
          g.strokeStyle = C.paper
          g.lineWidth = 6.5
          g.beginPath()
          g.moveTo(handR[0] + 1, handR[1])
          g.lineTo(handR[0] + 3, 0)
          g.stroke()
          g.strokeStyle = C.navy
          g.lineWidth = 3.4
          g.stroke()
        }
        break
      }
      case "kid": {
        // 帽子とランドセルの肩ひも
        g.fillStyle = C.red
        g.beginPath()
        g.arc(P.hx + off, P.hy - 4 + off, P.hr + 0.5, Math.PI, 0)
        g.fill()
        HG.draw.roundRect(g, P.hx - P.hr - 4 + off, P.hy - 6 + off, P.hr * 2 + 8, 5, 2.5)
        g.fill()
        if (!side) {
          g.fillRect(-12 + off, -72 + dy, 5, 26)
          g.fillRect(7 + off, -72 + dy, 5, 26)
        } else {
          HG.draw.roundRect(g, -17 + off, -73 + dy, 9, 27, 3)
          g.fill()
        }
        break
      }
    }
  }

  // ガラスに押しつけられた顔（ぶつかった瞬間だけ出る）
  function face(g, P, wide) {
    const x = P.hx
    const y = P.hy
    g.fillStyle = C.paper
    g.beginPath()
    g.ellipse(x - 5.2, y - 2.5, 3.3, wide ? 4.3 : 3.6, 0, 0, TAU)
    g.ellipse(x + 5.2, y - 2.5, 3.3, wide ? 4.3 : 3.6, 0, 0, TAU)
    g.fill()
    g.fillStyle = C.navy
    g.beginPath()
    g.arc(x - 5.2, y - 2.2, 1.3, 0, TAU)
    g.arc(x + 5.2, y - 2.2, 1.3, 0, TAU)
    g.fill()
    g.fillStyle = C.red
    g.beginPath()
    g.arc(x - 8.6, y + 3.6, 2.6, 0, TAU)
    g.arc(x + 8.6, y + 3.6, 2.6, 0, TAU)
    g.fill()
    // つぶれた鼻
    g.fillStyle = C.paper
    g.beginPath()
    g.ellipse(x, y + 3.2, 4.6, 2.5, 0, 0, TAU)
    g.fill()
  }

  /*
   人を 1 人描く。
   o = { x, y: 足もと（画面の座標）, h: おとなの身長（ピクセル）, type, view: "front"|"side", dir: 1|-1,
         pose, f: こま, k: 姿勢の深さ, sx, sy: つぶれ, rot, lift: 浮き（ピクセル）, face, border: 切り紙のふち, noBoxes }
  */
  function figure(g, o) {
    const u = (o.h / 100) * (SCALE[o.type] || 1)
    const P = rig(o)
    g.save()
    g.translate(o.x, o.y - (o.lift || 0))
    g.rotate((o.rot || 0) + P.tilt)
    g.scale(u * (o.sx || 1) * (P.side && o.dir < 0 ? -1 : 1), u * (o.sy || 1))
    if (o.border !== false) body(g, P, C.paper, 2.6)
    body(g, P, o.color || C.navy, 0)
    if (!o.color) extras(g, P, o)
    if (o.face) face(g, P, o.face === 2)
    g.restore()
    return P
  }

  // ハト
  function pigeon(g, o) {
    const u = o.h / 100
    const f = (o.f || 0) & 1
    g.save()
    g.translate(o.x, o.y)
    g.scale(u * (o.dir < 0 ? -1 : 1), u)
    g.lineCap = "round"
    const pk = o.peck ? 5 : 0
    const draw = (col, inf) => {
      g.fillStyle = g.strokeStyle = col
      g.beginPath()
      if (o.view === "side") {
        g.ellipse(0, -9.5, 10 + inf, 6.5 + inf, -0.2, 0, TAU)
        g.fill()
        g.beginPath()
        g.moveTo(-6, -11)
        g.lineTo(-17 - inf, -9 - inf)
        g.lineTo(-15 - inf, -3 + inf)
        g.lineTo(-5, -5)
        g.fill()
        g.beginPath()
        g.arc(7 + (f ? 2 : 0) + pk * 0.6, -18 + pk, 4.4 + inf, 0, TAU)
        g.fill()
        g.lineWidth = 5 + inf * 2
        g.beginPath()
        g.moveTo(4, -11)
        g.lineTo(7 + (f ? 2 : 0) + pk * 0.6, -17 + pk)
        g.stroke()
      } else {
        g.ellipse(0, -9, 7.5 + inf, 7 + inf, 0, 0, TAU)
        g.fill()
        g.beginPath()
        g.arc(0, -18.5 + (f ? 1 : 0) + pk, 4.6 + inf, 0, TAU)
        g.fill()
      }
    }
    draw(C.paper, 2)
    // 足
    g.strokeStyle = C.red
    g.lineWidth = 1.8
    g.beginPath()
    if (o.view === "side") {
      g.moveTo(-1, -4)
      g.lineTo(f ? -4 : 2, 0)
      g.moveTo(2, -4)
      g.lineTo(f ? 5 : -1, 0)
    } else {
      g.moveTo(-3, -3)
      g.lineTo(-3.5, f ? 0 : -1)
      g.moveTo(3, -3)
      g.lineTo(3.5, f ? -1 : 0)
    }
    g.stroke()
    draw(C.navy, 0)
    // くちばしと目
    g.fillStyle = C.red
    g.beginPath()
    if (o.view === "side") {
      const hx = 7 + (f ? 2 : 0) + pk * 0.6
      const hy = -18 + pk
      g.moveTo(hx + 3.5, hy - 1.5)
      g.lineTo(hx + 9, hy + 1)
      g.lineTo(hx + 3.5, hy + 2.5)
      g.fill()
      g.fillStyle = C.paper
      g.beginPath()
      g.arc(hx + 1, hy - 1, 1.2, 0, TAU)
      g.fill()
    } else {
      const hy = -18.5 + (f ? 1 : 0) + pk
      g.moveTo(-1.8, hy + 0.5)
      g.lineTo(1.8, hy + 0.5)
      g.lineTo(0, hy + 4)
      g.fill()
      g.fillStyle = C.paper
      g.beginPath()
      g.arc(-2, hy - 1, 1.1, 0, TAU)
      g.arc(2, hy - 1, 1.1, 0, TAU)
      g.fill()
    }
    g.restore()
  }

  // ---- ガラスに残る跡 ----
  // 足もとを原点に、ぶつかった瞬間の形を 1 色で描く（h はおとなの身長のピクセル数）
  function printShape(g, kind, h, col, inf = 0) {
    const type = kind === "spread" ? "runner" : kind
    const u = (h / 100) * (SCALE[type] || 1)
    g.save()
    g.scale(u * 1.28, u * 0.82)
    if (kind === "kid") {
      // 鼻と手のひらだけ
      g.fillStyle = col
      g.beginPath()
      g.arc(-24, -88, 8 + inf, 0, TAU)
      g.arc(24, -88, 8 + inf, 0, TAU)
      g.fill()
      g.beginPath()
      g.ellipse(0, -84, 5 + inf, 3.4 + inf, 0, 0, TAU)
      g.fill()
      g.restore()
      return
    }
    const P = rig({ type, view: "front", pose: kind === "spread" ? "spread" : "flat" })
    if (kind === "courier") {
      // 箱の形の跡
      g.fillStyle = col
      for (const [x, y, w, hh] of [[-20, -68, 40, 23], [-16, -89, 33, 20], [-15, -107, 27, 17]]) {
        HG.draw.roundRect(g, x - inf, y - inf, w + inf * 2, hh + inf * 2, 2)
        g.fill()
      }
      P.aL = [-17, -69, -29, -62, -30, -78]
      P.aR = [17, -69, 29, -62, 30, -78]
      P.head = [13, 4]
    }
    body(g, P, col, inf)
    if (kind === "phone") {
      g.fillStyle = col
      HG.draw.roundRect(g, 21 - inf, -112 - inf, 13 + inf * 2, 21 + inf * 2, 3)
      g.fill()
    }
    g.restore()
    return P
  }

  // 目と鼻は、白く付かずに抜ける
  function printHoles(g, kind, h, P) {
    if (!P || kind === "courier") return
    const type = kind === "spread" ? "runner" : kind
    const u = (h / 100) * (SCALE[type] || 1)
    g.save()
    g.scale(u * 1.28, u * 0.82)
    g.beginPath()
    g.ellipse(P.hx - 5.2, P.hy - 3, 2.4, 3, 0, 0, TAU)
    g.ellipse(P.hx + 5.2, P.hy - 3, 2.4, 3, 0, 0, TAU)
    g.fill()
    g.beginPath()
    g.ellipse(P.hx, P.hy + 5.5, 3.6, 1.5, 0, 0, TAU)
    g.fill()
    if (kind === "phone") {
      HG.draw.roundRect(g, 23.5, -109, 8, 14, 1.5)
      g.fill()
    }
    g.restore()
  }

  // 跡を小さな画像にしておく（半透明で重ねても、手足の重なりが濃くならないように）
  function makePrint(kind, h, scale, edge) {
    const w = Math.ceil(h * 1.5)
    const hh = Math.ceil(h * 1.12)
    const c = document.createElement("canvas")
    c.width = Math.ceil(w * scale)
    c.height = Math.ceil(hh * scale)
    const g = c.getContext("2d")
    g.setTransform(scale, 0, 0, scale, 0, 0)
    g.translate(w / 2, hh - h * 0.04)
    if (edge) printShape(g, kind, h, C.navy, 1.1)
    const P = printShape(g, kind, h, C.white, 0)
    g.globalCompositeOperation = "destination-out"
    g.fillStyle = "#000"
    printHoles(g, kind, h, P)
    return { canvas: c, w, h: hh, ox: w / 2, oy: hh - h * 0.04, kind, size: h }
  }

  // 番号札（①②③…）
  function tag(g, x, y, r, n, pop = 1) {
    if (pop <= 0) return
    g.save()
    g.translate(x, y)
    g.scale(pop, pop)
    g.fillStyle = C.navy
    g.beginPath()
    g.arc(1.2, 1.4, r + 1, 0, TAU)
    g.fill()
    g.fillStyle = C.red
    g.beginPath()
    g.arc(0, 0, r, 0, TAU)
    g.fill()
    g.strokeStyle = C.paper
    g.lineWidth = Math.max(1, r * 0.13)
    g.beginPath()
    g.arc(0, 0, r * 0.8, 0, TAU)
    g.stroke()
    g.fillStyle = C.paper
    g.font = `900 ${Math.round(r * (n > 9 ? 1.0 : 1.25))}px "Arial Black","Helvetica Neue",Arial,sans-serif`
    g.textAlign = "center"
    g.textBaseline = "middle"
    g.fillText(String(n), 0, r * 0.08)
    g.restore()
  }

  // 「自動ドア」のシールと、その下に貼った手書きの「（手動）」
  function sticker(g, x, y, w, t, tapeColor) {
    const sh = w * 0.3
    g.save()
    g.textAlign = "center"
    g.textBaseline = "middle"
    // シール（朱の版が少しずれている）
    g.fillStyle = C.navy
    HG.draw.roundRect(g, x - w * 0.46, y, w * 0.92, sh, sh * 0.18)
    g.fill()
    g.fillStyle = C.red
    HG.draw.roundRect(g, x - w * 0.46 + w * 0.018, y + w * 0.018, w * 0.92, sh, sh * 0.18)
    g.fill()
    g.fillStyle = C.paper
    HG.draw.fitText(g, t("st.auto"), x + w * 0.018, y + sh * 0.56 + w * 0.018, w * 0.8, sh * 0.62, { weight: 900 })
    // 貼り紙
    const nw = w
    const nh = w * 0.4
    g.translate(x + w * 0.02, y + sh + w * 0.06 + nh / 2)
    g.rotate(-0.05)
    g.fillStyle = C.navy
    g.fillRect(-nw / 2 - 1.5, -nh / 2 - 1.5, nw + 3, nh + 3)
    g.fillStyle = C.paper
    g.fillRect(-nw / 2, -nh / 2, nw, nh)
    g.fillStyle = C.navy
    HG.draw.fitText(g, t("st.manual"), 0, nh * 0.06, nw * 0.9, nh * 0.66, { weight: 800, family: "round" })
    // テープ
    g.fillStyle = tapeColor || C.tint
    g.globalAlpha = 0.9
    g.save()
    g.translate(-nw * 0.36, -nh / 2)
    g.rotate(-0.35)
    g.fillRect(-nw * 0.1, -nh * 0.11, nw * 0.2, nh * 0.22)
    g.restore()
    g.save()
    g.translate(nw * 0.36, -nh / 2)
    g.rotate(0.3)
    g.fillRect(-nw * 0.1, -nh * 0.11, nw * 0.2, nh * 0.22)
    g.restore()
    g.restore()
  }

  // 判定のはんこ（丸、朱、少し傾いている）。label は "\n" で改行できる
  function stamp(g, cx, cy, r, head, label, rot = -0.14, color = C.red) {
    g.save()
    g.translate(cx, cy)
    g.rotate(rot)
    g.strokeStyle = g.fillStyle = color
    g.lineWidth = r * 0.085
    g.beginPath()
    g.arc(0, 0, r * 0.95, 0, TAU)
    g.stroke()
    g.lineWidth = r * 0.03
    g.beginPath()
    g.arc(0, 0, r * 0.83, 0, TAU)
    g.stroke()
    g.textAlign = "center"
    g.textBaseline = "middle"
    g.font = HG.draw.font(r * 0.17, 800)
    g.fillText(head, 0, -r * 0.58)
    g.fillRect(-r * 0.34, -r * 0.45, r * 0.68, r * 0.022)
    const lines = String(label).split("\n")
    let size = lines.length === 1 ? r * 0.52 : lines.length === 2 ? r * 0.36 : r * 0.27
    g.font = HG.draw.font(size, 900)
    let widest = 0
    for (const line of lines) widest = Math.max(widest, g.measureText(line).width)
    const room = r * (lines.length === 1 ? 1.5 : 1.38)
    if (widest > room) size *= room / widest
    g.font = HG.draw.font(size, 900)
    const lh = size * 1.18
    const y0 = r * 0.08 - ((lines.length - 1) * lh) / 2
    lines.forEach((line, i) => g.fillText(line, 0, y0 + i * lh))
    g.restore()
  }

  // きらり
  function sparkle(g, x, y, r, col) {
    g.fillStyle = col
    g.beginPath()
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU
      const rr = i % 2 ? r * 0.28 : r
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
    }
    g.fill()
  }

  return { C, SCALE, dots, rig, figure, pigeon, printShape, printHoles, makePrint, tag, sticker, stamp, sparkle }
})()

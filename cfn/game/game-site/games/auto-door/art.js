"use strict"

// 自動ドア（手動）: 絵の部品。絵本ふうに、線は少しゆれる茶色の太い線、色はパステルで描く。
// このあと sim.js（1 日の進行）、core.js（画面と入力）、card.js（結果の画像）の順に読み込む。

// ---------------------------------------------------------------------------
// Art: 線がゆれる図形と、人・ハトの描き方
// ---------------------------------------------------------------------------
const Art = (() => {
  const TAU = Math.PI * 2
  const INK = "#6b4a3c"
  const SKIN = "#ffe2cc"
  const CHEEK = "#ff9fa8"
  const COATS = ["#a8d0ea", "#f7bfb2", "#f9dc98", "#b8e2c2", "#d6c6f0", "#f8cba0"]
  const PANTS = ["#8793b8", "#b98f8a", "#b8a070", "#86a892", "#9d8fc0", "#b39072"]
  const SCARVES = ["#f0806e", "#5fb39a", "#f2b33d", "#7b98d9", "#e67fa6"]
  const HAIRS = ["#6b4a3c", "#4a3f4d", "#a0683f", "#8a5a3c"]

  // 描くときの状態（人を 1 体描くごとに決める）
  const S = { wob: 1, lw: 3, ink: INK, print: false, pa: 0.3 }
  let boil = 0
  const PX = new Float32Array(32)
  const PY = new Float32Array(32)

  // 線のゆれ。seed と番号とコマ（boil）で決まる -1〜1 の値
  function jit(seed, i) {
    let h = (Math.imul(seed | 0, 374761393) + Math.imul(i | 0, 668265263) + Math.imul(boil, 1274126177)) | 0
    h = Math.imul(h ^ (h >>> 13), 1103515245)
    h ^= h >>> 16
    return (h & 1023) / 511.5 - 1
  }

  // ゆれる円（a0〜a1 を指定すると弓形になる）
  function blobPath(g, cx, cy, rx, ry, seed, a0, a1) {
    const closed = a0 === undefined
    const n = closed ? 10 : 8
    const from = closed ? 0 : a0
    const span = closed ? TAU : a1 - a0
    const m = closed ? n : n + 1
    const big = Math.max(rx, ry, 1)
    const k0 = closed ? 1.05 : 1.02
    for (let i = 0; i < m; i++) {
      const a = from + (span * i) / n
      const k = k0 + (jit(seed, i) * S.wob) / big
      PX[i] = cx + Math.cos(a) * rx * k
      PY[i] = cy + Math.sin(a) * ry * k
    }
    g.beginPath()
    if (closed) {
      g.moveTo((PX[m - 1] + PX[0]) / 2, (PY[m - 1] + PY[0]) / 2)
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m
        g.quadraticCurveTo(PX[i], PY[i], (PX[i] + PX[j]) / 2, (PY[i] + PY[j]) / 2)
      }
    } else {
      g.moveTo(PX[0], PY[0])
      for (let i = 1; i < m - 1; i++) g.quadraticCurveTo(PX[i], PY[i], (PX[i] + PX[i + 1]) / 2, (PY[i] + PY[i + 1]) / 2)
      g.lineTo(PX[m - 1], PY[m - 1])
    }
    g.closePath()
  }

  function paint(g, fill, lw) {
    if (S.print) {
      // ガラスの跡: うすい白の面と、細いふち（昼の明るい通りの前でも読めるように）
      if (fill) {
        g.fillStyle = S.pa >= 0.5 ? "rgba(255,255,255,0.45)" : "rgba(255,255,255,0.2)"
        g.fill()
      }
      if (lw !== 0) {
        g.strokeStyle = "rgba(58,82,120,0.5)"
        g.lineWidth = 1.6
        g.stroke()
      }
      return
    }
    if (fill) {
      g.fillStyle = fill
      g.fill()
    }
    const width = lw === undefined ? S.lw : lw
    if (width > 0) {
      g.strokeStyle = S.ink
      g.lineWidth = width
      g.stroke()
    }
  }

  function blob(g, cx, cy, rx, ry, fill, seed, lw, a0, a1) {
    blobPath(g, cx, cy, rx, ry, seed, a0, a1)
    paint(g, fill, lw)
  }

  // ゆれる角丸の四角
  function rrectPath(g, x, y, w, h, r, seed) {
    const j = (i) => jit(seed, i) * S.wob
    const rr = Math.min(r, w / 2, h / 2)
    const x0 = x + j(0)
    const y0 = y + j(1)
    const x1 = x + w + j(2)
    const y1 = y + j(3)
    const x2 = x + w + j(4)
    const y2 = y + h + j(5)
    const x3 = x + j(6)
    const y3 = y + h + j(7)
    g.beginPath()
    g.moveTo((x0 + x1) / 2, (y0 + y1) / 2)
    g.arcTo(x1, y1, x2, y2, rr)
    g.arcTo(x2, y2, x3, y3, rr)
    g.arcTo(x3, y3, x0, y0, rr)
    g.arcTo(x0, y0, x1, y1, rr)
    g.closePath()
  }

  function rrect(g, x, y, w, h, r, fill, seed, lw) {
    rrectPath(g, x, y, w, h, r, seed)
    paint(g, fill, lw)
  }

  // ゆれる線
  function wline(g, x0, y0, x1, y1, seed, lw, color) {
    g.beginPath()
    g.moveTo(x0, y0)
    g.quadraticCurveTo((x0 + x1) / 2 + jit(seed, 1) * S.wob * 1.5, (y0 + y1) / 2 + jit(seed, 2) * S.wob * 1.5, x1, y1)
    g.strokeStyle = color || S.ink
    g.lineWidth = lw === undefined ? S.lw : lw
    g.stroke()
  }

  // 腕や脚（ふちどりのある太い線）
  function limb(g, x0, y0, x1, y1, w, fill, seed, bend) {
    const mx = (x0 + x1) / 2 + jit(seed, 1) * S.wob + (bend || 0)
    const my = (y0 + y1) / 2 + jit(seed, 2) * S.wob
    g.beginPath()
    g.moveTo(x0, y0)
    g.quadraticCurveTo(mx, my, x1, y1)
    if (S.print) {
      g.strokeStyle = "rgba(255,255,255,0.3)"
      g.lineWidth = w + 2
      g.stroke()
      return
    }
    g.strokeStyle = S.ink
    g.lineWidth = w + S.lw * 2
    g.stroke()
    g.strokeStyle = fill
    g.lineWidth = w
    g.stroke()
  }

  // 人の見た目。kind ごとの持ち物と髪型に、色の番号を組み合わせる
  const STYLE = {
    walker: { style: "short", item: "case" },
    phone: { style: "beanie", item: "phone" },
    runner: { style: "muffs", item: "" },
    courier: { style: "cap", item: "boxes", coat: "#b9d9c0", pants: "#7f9c8c", hat: "#6fae95" },
    turner: { style: "beret", item: "bag" },
    passer: { style: "beanie", item: "" },
    mirror: { style: "fluffy", item: "" },
    reader: { style: "short", item: "" },
    granny: { style: "bun", item: "bag", coat: "#d9c3e6", pants: "#a595b5", hair: "#e9e4ee", size: 0.8 },
    kid: { style: "yellow", item: "randoseru", coat: "#bfe0f2", pants: "#7f9fc4", hat: "#ffd95e", size: 0.6 },
    manager: { style: "short", item: "apron", coat: "#fff6e6", pants: "#9a8f86", hair: "#5a4338", scarf: "" },
    queue: { style: "beanie", item: "" },
  }

  function look(kind, a, b) {
    const base = STYLE[kind] || STYLE.walker
    return {
      kind,
      style: base.style,
      item: base.item,
      size: base.size || 0.93 + 0.035 * ((a * 2 + b * 3) % 5),
      coat: base.coat || COATS[a % COATS.length],
      pants: base.pants || PANTS[a % PANTS.length],
      scarf: base.scarf === "" ? "" : SCARVES[b % SCARVES.length],
      hat: base.hat || SCARVES[(b + 2) % SCARVES.length],
      hair: base.hair || HAIRS[(a + b) % HAIRS.length],
      skin: SKIN,
    }
  }

  // 跡が多いときは、古いものを薄くして、新しい顔が見分けられるようにする（i 番目 / 全 n 個。4 個までは薄くしない）
  function printFade(i, n) {
    if (n <= 4) return 1
    return Math.max(0.42, 1 - 0.58 * ((n - 1 - i) / (n - 1)) * Math.min(1, (n - 4) / 4))
  }

  // 番号の札の置き場所を決める。候補は、跡の左右（side から先に）× 段（prefer から先に）。
  // 先に置いた札（placed = [{x, y}]）と重ならない最初の候補を返す。どこも重なるときは、いちばん近い札がいちばん遠い候補にする
  // （札が別の札の真下に隠れないように）。minX〜maxX の外に出る候補は、ほかに無いときだけ使う。maxY より下には置かない
  function tagPlace(placed, x0, dx, y0, pitch, rows, r, prefer, side, minX, maxX, maxY = Infinity) {
    let best = null
    let bestGap = -1
    for (const pass of [0, 1]) {
      for (const sgn of [side, -side]) {
        const x = x0 + dx * sgn
        if ((x < minX || x > maxX) !== (pass === 1)) continue
        for (let i = 0; i < rows; i++) {
          const row = (prefer + i) % rows
          const y = Math.min(maxY, y0 + row * pitch)
          let gap = Infinity
          for (const t of placed) gap = Math.min(gap, Math.hypot(t.x - x, t.y - y))
          if (gap >= r * 2.15) return { x, y, row, side: sgn }
          if (gap > bestGap) {
            bestGap = gap
            best = { x, y, row, side: sgn }
          }
        }
      }
      if (best) return best
    }
    return best
  }

  // 人のポーズ。描く側が使い回す（毎フレーム作り直さない）
  function pose() {
    return {
      x: 0, y: 0, H: 100, view: 0, dir: 1, ph: 0, amp: 0, sx: 1, sy: 1, lean: 0, hop: 0,
      arms: 0, lhx: 0, lhy: 0, rhx: 0, rhy: 0, face: 0, palms: 0, palmDy: 0, hdx: 0, hdy: 0, down: 0, tilt: 0,
      spread: 0, boxes: 3, look: null, seed: 1, shadow: 1, print: false, puff: 0, blanket: 0, smile: 0,
    }
  }

  function resetPose(P) {
    P.view = 0
    P.dir = 1
    P.ph = 0
    P.amp = 0
    P.sx = 1
    P.sy = 1
    P.lean = 0
    P.hop = 0
    P.arms = 0
    P.face = 0
    P.palms = 0
    P.palmDy = 0
    P.hdx = 0
    P.hdy = 0
    P.down = 0
    P.tilt = 0
    P.spread = 0
    P.boxes = 3
    P.shadow = 1
    P.print = false
    P.puff = 0
    P.blanket = 0
    P.smile = 0
    return P
  }

  const BOX_COLORS = ["#ecc9a0", "#f3d9b4", "#e6bd92"]

  function drawBoxes(g, H, cx, count, seed) {
    const widths = [0.36, 0.3, 0.25]
    let y = -0.29 * H
    for (let i = 0; i < count; i++) {
      const bw = widths[i] * H
      const bh = 0.15 * H
      rrect(g, cx - bw / 2, y - bh, bw, bh, H * 0.02, BOX_COLORS[i], seed + 40 + i)
      if (!S.print) {
        g.fillStyle = "#fbefd9"
        g.fillRect(cx - bw * 0.08, y - bh + S.lw * 0.5, bw * 0.16, bh - S.lw)
      }
      y -= bh
    }
  }

  // 人を描く。P.x, P.y は足もと
  function figure(g, P) {
    const H = P.H
    const L = P.look
    const pr = P.print
    S.print = pr
    S.lw = pr ? Math.max(1, H * 0.01) : Math.max(1.3, Math.min(3.8, H * 0.017))
    S.wob = pr ? 0 : Math.min(1.7, H * 0.009)
    S.ink = pr ? "rgba(70,96,128,0.55)" : INK
    const seed = P.seed
    const side = P.view === 1
    const dir = P.dir
    const sn = Math.sin(P.ph)
    const cs = Math.cos(P.ph)
    const amp = P.amp
    const lw = S.lw

    g.save()
    g.translate(P.x, P.y)
    if (!pr && P.shadow) {
      g.fillStyle = "rgba(92,70,96,0.2)"
      g.beginPath()
      g.ellipse(0, 0, H * 0.2 * P.sx * (1 + P.hop / H), H * 0.04, 0, 0, TAU)
      g.fill()
    }
    g.translate(0, P.hop - Math.abs(sn) * amp * H * 0.022)
    const lean = P.lean + (side ? 0 : sn * amp * 0.04)
    if (lean) g.rotate(lean)
    g.scale(P.sx, P.sy)
    g.lineJoin = "round"
    g.lineCap = "round"

    const shoe = "#7a5a4a"
    const legW = H * 0.088
    const hipY = -H * 0.23
    // 跡に残るのは、ガラスに当たった顔・手のひら・おなかだけ（走ってきた人は全身）
    const full = !pr || P.spread > 0
    // 脚
    if (!full) {
      // 何も描かない
    } else if (side) {
      const sw = sn * amp * 0.11 * H
      const upA = Math.max(0, -cs * amp) * H * 0.04
      const upB = Math.max(0, cs * amp) * H * 0.04
      limb(g, -dir * H * 0.01, hipY, -sw, -H * 0.045 - upA, legW, L.pants, seed + 1)
      blob(g, -sw + dir * H * 0.025, -H * 0.03 - upA, H * 0.062, H * 0.034, shoe, seed + 2)
      limb(g, dir * H * 0.01, hipY, sw, -H * 0.045 - upB, legW, L.pants, seed + 3)
      blob(g, sw + dir * H * 0.025, -H * 0.03 - upB, H * 0.062, H * 0.034, shoe, seed + 4)
    } else {
      const sp = P.spread
      const upA = Math.max(0, sn) * amp * H * 0.055
      const upB = Math.max(0, -sn) * amp * H * 0.055
      const fx = H * (0.085 + sp * 0.13)
      limb(g, -H * 0.075, hipY, -fx, -H * 0.045 - upA, legW, L.pants, seed + 1)
      blob(g, -fx - H * 0.01, -H * 0.03 - upA, H * 0.062, H * 0.034, shoe, seed + 2)
      limb(g, H * 0.075, hipY, fx, -H * 0.045 - upB, legW, L.pants, seed + 3)
      blob(g, fx + H * 0.01, -H * 0.03 - upB, H * 0.062, H * 0.034, shoe, seed + 4)
    }

    // 腕の位置（手の位置を H を 1 とした値で決める）
    const shY = -H * 0.5
    const armW = H * 0.072
    let lhx, lhy, rhx, rhy
    if (P.palms) {
      const hy = -0.745 + P.hdy + P.palmDy
      lhx = -0.3 - P.spread * 0.08
      rhx = 0.3 + P.spread * 0.08
      lhy = rhy = hy - P.spread * 0.12
    } else if (P.arms) {
      lhx = P.lhx
      lhy = P.lhy
      rhx = P.rhx
      rhy = P.rhy
    } else if (side) {
      lhx = sn * amp * 0.13
      rhx = -sn * amp * 0.13
      lhy = rhy = -0.31
    } else {
      lhx = -0.215
      rhx = 0.215
      lhy = -0.31 - sn * amp * 0.03
      rhy = -0.31 + sn * amp * 0.03
    }
    const shx = side ? 0 : H * 0.145
    const sleeve = L.coat
    const armsLate = P.palms || (P.arms && (lhy < -0.52 || rhy < -0.52))
    const hand = (x, y, big) => {
      S.pa = 0.6
      blob(g, x * H, y * H, H * (big ? 0.07 : 0.046), H * (big ? 0.075 : 0.046), L.skin, seed + 30 + (x > 0 ? 1 : 0))
      S.pa = 0.3
      if (big && !pr) {
        g.fillStyle = "#fff4ec"
        g.beginPath()
        g.ellipse(x * H, y * H + H * 0.008, H * 0.038, H * 0.04, 0, 0, TAU)
        g.fill()
      }
    }
    const arm = (sx0, hx, hy, s2) => {
      if (full) limb(g, sx0, shY, hx * H, hy * H, armW, sleeve, s2, 0)
      hand(hx, hy, P.palms)
    }
    // 横向きのとき、奥の腕は体の前に描かない
    if (side && !armsLate) arm(0, rhx, rhy, seed + 6)

    // 体
    const tw = H * (side ? 0.15 : 0.178) * (1 + P.puff * 0.22)
    if (L.item === "randoseru" && side) rrect(g, -dir * H * 0.25, -H * 0.57, H * 0.14, H * 0.24, H * 0.04, "#ee7f78", seed + 20)
    if (full) blob(g, 0, -H * 0.385, tw, H * 0.21, L.coat, seed + 5)
    if (L.item === "apron" && !P.puff && !pr) {
      if (side) rrect(g, dir * H * 0.06, -H * 0.5, H * 0.1, H * 0.3, H * 0.04, "#bfe5d0", seed + 21)
      else {
        rrect(g, -H * 0.115, -H * 0.5, H * 0.23, H * 0.3, H * 0.06, "#bfe5d0", seed + 21)
        if (!pr) {
          wline(g, -H * 0.05, -H * 0.36, H * 0.05, -H * 0.36, seed + 22, lw * 0.7)
          wline(g, -H * 0.08, -H * 0.5, -H * 0.11, -H * 0.57, seed + 23, lw * 0.7)
          wline(g, H * 0.08, -H * 0.5, H * 0.11, -H * 0.57, seed + 24, lw * 0.7)
        }
      }
    }
    if (L.item === "randoseru" && !side && !pr) {
      wline(g, -H * 0.09, -H * 0.56, -H * 0.1, -H * 0.36, seed + 22, lw * 1.6, "#ee7f78")
      wline(g, H * 0.09, -H * 0.56, H * 0.1, -H * 0.36, seed + 23, lw * 1.6, "#ee7f78")
    }
    if (P.blanket) {
      blob(g, 0, -H * 0.4, H * 0.27, H * 0.22, "#f6c9d3", seed + 25)
      if (!pr) {
        wline(g, -H * 0.2, -H * 0.42, H * 0.2, -H * 0.42, seed + 26, lw * 0.8, "#e59ab0")
        wline(g, -H * 0.06, -H * 0.58, -H * 0.08, -H * 0.24, seed + 27, lw * 0.8, "#e59ab0")
        wline(g, H * 0.08, -H * 0.58, H * 0.1, -H * 0.24, seed + 28, lw * 0.8, "#e59ab0")
      }
    }

    // マフラー
    if (L.scarf && !P.blanket && !pr) {
      if (side) limb(g, -dir * H * 0.08, -H * 0.565, -dir * H * (0.21 + 0.07 * amp), -H * (0.53 + 0.025 * sn * amp + 0.03 * amp), H * 0.05, L.scarf, seed + 8)
      else limb(g, H * 0.07, -H * 0.555, H * 0.085, -H * 0.43, H * 0.055, L.scarf, seed + 8)
      blob(g, 0, -H * 0.57, H * (side ? 0.13 : 0.16), H * 0.055, L.scarf, seed + 9)
    }

    if (L.item === "boxes" && !armsLate && P.boxes > 0) {
      // 箱は体の前。腕は箱の下
      const bx = side ? dir * H * 0.17 : 0
      if (side) limb(g, 0, shY, bx, -H * 0.3, armW, sleeve, seed + 7)
      else {
        limb(g, -shx, shY, -H * 0.17, -H * 0.29, armW, sleeve, seed + 6)
        limb(g, shx, shY, H * 0.17, -H * 0.29, armW, sleeve, seed + 7)
      }
    } else if (!armsLate) {
      if (side) arm(0, lhx, lhy, seed + 7)
      else {
        arm(-shx, lhx, lhy, seed + 6)
        arm(shx, rhx, rhy, seed + 7)
      }
    }

    // 持ち物（手に持つもの）
    if (!armsLate) {
      if (L.item === "case") {
        const hx = (side ? lhx : rhx) * H
        const hy = (side ? lhy : rhy) * H
        rrect(g, hx - H * 0.075, hy + H * 0.03, H * 0.15, H * 0.11, H * 0.02, "#c9906c", seed + 41)
      } else if (L.item === "bag") {
        const hx = (side ? rhx : lhx) * H
        const hy = (side ? rhy : lhy) * H
        if (!pr) {
          wline(g, hx + H * 0.03, hy + H * 0.05, hx + H * 0.1, hy - H * 0.12, seed + 43, lw * 1.8, "#8fca8a")
          wline(g, hx + H * 0.02, hy + H * 0.08, hx + H * 0.05, hy - H * 0.02, seed + 44, lw * 1.8, "#f7f7ee")
        }
        rrect(g, hx - H * 0.075, hy + H * 0.035, H * 0.15, H * 0.14, H * 0.025, "#fdf1dc", seed + 42)
      }
    }

    // 頭
    const hx = (P.hdx + (side ? dir * 0.018 : 0)) * H
    const hy = (-0.745 + P.hdy + P.down * 0.05) * H
    const hrx = H * 0.215
    const hry = H * 0.2
    if (P.tilt) {
      g.save()
      g.translate(hx, hy + hry)
      g.rotate(P.tilt)
      g.translate(-hx, -hy - hry)
    }
    if (side) blob(g, hx + dir * hrx * 1.0, hy + H * 0.025, H * 0.04, H * 0.035, L.skin, seed + 10)
    blob(g, hx, hy, hrx, hry, L.skin, seed + 11)
    // 髪と帽子（跡には残らない）
      if (!pr) {
      const rot = side ? -dir * 0.4 : 0
      let a0 = Math.PI + 0.3 - P.down * 0.55 + rot
      let a1 = TAU - 0.3 + P.down * 0.55 + rot
      const st = L.style
      const capColor = st === "beanie" || st === "cap" || st === "yellow" ? L.hat : L.hair
      if (st === "fluffy") {
        blob(g, hx - hrx * 0.55, hy - hry * 0.55, hrx * 0.55, hry * 0.5, L.hair, seed + 12)
        blob(g, hx + hrx * 0.55, hy - hry * 0.55, hrx * 0.55, hry * 0.5, L.hair, seed + 13)
        blob(g, hx, hy - hry * 0.85, hrx * 0.7, hry * 0.5, L.hair, seed + 14)
        a0 += 0.1
        a1 -= 0.1
      }
      if (st === "bun") blob(g, hx - (side ? dir * hrx * 0.5 : 0), hy - hry * 1.1, H * 0.075, H * 0.065, L.hair, seed + 12)
      if (st === "beret") blob(g, hx - H * 0.02, hy - hry * 0.86, hrx * 0.98, hry * 0.42, L.hat, seed + 12)
      else if (!pr) blob(g, hx, hy, hrx * 1.03, hry * 1.04, capColor, seed + 15, lw, a0, a1)
      const chordY = hy + Math.sin(Math.PI + 0.3 - P.down * 0.55) * hry
      if (st === "beanie") blob(g, hx - (side ? dir * hrx * 0.35 : 0), hy - hry * 1.08, H * 0.05, H * 0.048, "#fff8ee", seed + 16)
      if (st === "cap") {
        if (side) blob(g, hx + dir * hrx * 1.0, chordY + H * 0.005, hrx * 0.5, H * 0.028, L.hat, seed + 16)
        else blob(g, hx, chordY + H * 0.004, hrx * 0.86, H * 0.036, L.hat, seed + 16)
      }
      if (st === "yellow") blob(g, hx, chordY + H * 0.005, hrx * 1.28, H * 0.04, L.hat, seed + 16)
      if (st === "muffs") {
        if (!pr) {
          g.beginPath()
          g.ellipse(hx, hy, hrx * 1.08, hry * 1.1, 0, Math.PI + 0.1 + rot, TAU - 0.1 + rot)
          g.strokeStyle = L.hat
          g.lineWidth = lw * 1.6
          g.stroke()
        }
        if (side) blob(g, hx - dir * hrx * 0.1, hy + H * 0.01, H * 0.06, H * 0.065, L.hat, seed + 17)
        else {
          blob(g, hx - hrx * 1.02, hy + H * 0.01, H * 0.05, H * 0.065, L.hat, seed + 17)
          blob(g, hx + hrx * 1.02, hy + H * 0.01, H * 0.05, H * 0.065, L.hat, seed + 18)
        }
      }
    }
    // 顔はガラスに押しつけられたときだけ
    if (P.face > 0 && !side) {
      if (pr) {
        // 跡にも顔が残る（ほお、鼻、目、口）
        g.fillStyle = "rgba(255,255,255,0.55)"
        g.beginPath()
        g.ellipse(hx - H * 0.135, hy + H * 0.06, H * 0.052, H * 0.032, 0, 0, TAU)
        g.ellipse(hx + H * 0.135, hy + H * 0.06, H * 0.052, H * 0.032, 0, 0, TAU)
        g.fill()
        g.fillStyle = "#ffffff"
        g.beginPath()
        g.ellipse(hx, hy + H * 0.04, H * 0.055, H * 0.036, 0, 0, TAU)
        g.fill()
        g.beginPath()
        g.ellipse(hx - H * 0.082, hy - H * 0.012, H * 0.02, H * 0.023, 0, 0, TAU)
        g.ellipse(hx + H * 0.082, hy - H * 0.012, H * 0.02, H * 0.023, 0, 0, TAU)
        g.fill()
        g.beginPath()
        g.moveTo(hx - H * 0.03, hy + H * 0.11)
        g.quadraticCurveTo(hx - H * 0.012, hy + H * 0.095, hx, hy + H * 0.11)
        g.quadraticCurveTo(hx + H * 0.012, hy + H * 0.125, hx + H * 0.03, hy + H * 0.108)
        g.strokeStyle = "#ffffff"
        g.lineWidth = lw * 1.3
        g.stroke()
      } else {
        g.globalAlpha = P.face
        g.fillStyle = CHEEK
        g.beginPath()
        g.ellipse(hx - H * 0.135, hy + H * 0.06, H * 0.052, H * 0.032, 0, 0, TAU)
        g.ellipse(hx + H * 0.135, hy + H * 0.06, H * 0.052, H * 0.032, 0, 0, TAU)
        g.fill()
        blob(g, hx, hy + H * 0.04, H * 0.052, H * 0.034, "#ffd3c4", seed + 19, lw * 0.75)
        g.fillStyle = INK
        g.beginPath()
        g.ellipse(hx - H * 0.082, hy - H * 0.012, H * 0.019, H * 0.022, 0, 0, TAU)
        g.ellipse(hx + H * 0.082, hy - H * 0.012, H * 0.019, H * 0.022, 0, 0, TAU)
        g.fill()
        g.beginPath()
        if (P.smile) {
          g.moveTo(hx - H * 0.04, hy + H * 0.095)
          g.quadraticCurveTo(hx, hy + H * 0.135, hx + H * 0.04, hy + H * 0.095)
        } else {
          g.moveTo(hx - H * 0.03, hy + H * 0.11)
          g.quadraticCurveTo(hx - H * 0.012, hy + H * 0.095, hx, hy + H * 0.11)
          g.quadraticCurveTo(hx + H * 0.012, hy + H * 0.125, hx + H * 0.03, hy + H * 0.108)
        }
        g.strokeStyle = INK
        g.lineWidth = lw * 0.75
        g.stroke()
        g.globalAlpha = 1
      }
    }
    if (P.tilt) g.restore()

    // 顔の前に来るもの
    if (L.item === "phone") {
      const py = armsLate ? hy + H * 0.02 : -H * 0.52
      const px = armsLate ? H * 0.17 : side ? dir * H * 0.2 : 0
      rrect(g, px - H * 0.04, py - H * 0.07, H * 0.08, H * 0.14, H * 0.015, "#fffdf8", seed + 46)
      if (!pr && !armsLate) {
        g.fillStyle = "#bfe6fb"
        g.fillRect(px - H * 0.024, py - H * 0.05, H * 0.048, H * 0.09)
      }
    }
    if (L.item === "boxes" && P.boxes > 0) drawBoxes(g, H, side ? dir * H * 0.17 : 0, P.boxes, seed)
    if (armsLate) {
      arm(-shx, lhx, lhy, seed + 6)
      arm(shx, rhx, rhy, seed + 7)
    }
    g.restore()
  }

  // ハト。x, y は足もと、s は体の長さ
  function pigeon(g, x, y, s, dir, ph, peck, seed) {
    S.print = false
    S.lw = Math.max(1.2, Math.min(3, s * 0.06))
    S.wob = Math.min(1.2, s * 0.03)
    S.ink = INK
    const bob = Math.sin(ph) * 0.05
    g.save()
    g.translate(x, y)
    g.lineCap = "round"
    g.fillStyle = "rgba(92,70,96,0.2)"
    g.beginPath()
    g.ellipse(0, 0, s * 0.38, s * 0.07, 0, 0, TAU)
    g.fill()
    const step = Math.sin(ph) * s * 0.09
    wline(g, -s * 0.04, -s * 0.22, -s * 0.04 + step, 0, seed + 1, S.lw * 0.9, "#e88d7a")
    wline(g, s * 0.06, -s * 0.22, s * 0.06 - step, 0, seed + 2, S.lw * 0.9, "#e88d7a")
    blob(g, -dir * s * 0.36, -s * 0.34, s * 0.2, s * 0.09, "#a9a5c6", seed + 3)
    blob(g, 0, -s * 0.38, s * 0.36, s * 0.25, "#cbc8de", seed + 4)
    blob(g, -dir * s * 0.08, -s * 0.38, s * 0.22, s * 0.14, "#aeaaca", seed + 5)
    const hx = dir * s * (0.3 + bob + peck * 0.16)
    const hy = -s * (0.74 - peck * 0.52)
    limb(g, dir * s * 0.2, -s * 0.5, hx, hy, s * 0.17, "#bfe3c6", seed + 6)
    blob(g, hx, hy, s * 0.15, s * 0.14, "#bab6d2", seed + 7)
    g.beginPath()
    g.moveTo(hx + dir * s * 0.13, hy - s * 0.03)
    g.lineTo(hx + dir * s * 0.27, hy + s * 0.03)
    g.lineTo(hx + dir * s * 0.12, hy + s * 0.06)
    g.closePath()
    g.fillStyle = "#f2a45a"
    g.fill()
    g.strokeStyle = INK
    g.lineWidth = S.lw * 0.7
    g.stroke()
    g.fillStyle = INK
    g.beginPath()
    g.arc(hx + dir * s * 0.04, hy - s * 0.03, Math.max(1, s * 0.03), 0, TAU)
    g.fill()
    g.restore()
  }

  // ガラスに残る跡。P はぶつかった瞬間のポーズ（P.x, P.y は足もと）
  function printPose(P, kind, H, lookObj) {
    resetPose(P)
    P.H = H
    P.look = lookObj
    P.print = true
    P.sx = 1.28
    P.sy = 0.82
    P.face = 1
    P.palms = 1
    P.shadow = 0
    P.seed = 7
    P.boxes = 2
    if (kind === "spread") {
      P.spread = 1
      P.sx = 1.2
      P.sy = 0.9
    }
    return P
  }

  // 番号の札
  function tag(g, x, y, r, n, pop) {
    const k = pop === undefined ? 1 : pop
    if (k <= 0) return
    g.save()
    g.translate(x, y)
    g.scale(k, k)
    g.rotate(-0.12)
    g.beginPath()
    g.arc(0, 0, r, 0, TAU)
    g.fillStyle = "#ffd95e"
    g.fill()
    g.strokeStyle = INK
    g.lineWidth = Math.max(1.5, r * 0.16)
    g.stroke()
    g.fillStyle = INK
    g.font = `800 ${Math.round(r * (n >= 10 ? 1.05 : 1.3))}px system-ui,sans-serif`
    g.textAlign = "center"
    g.textBaseline = "middle"
    g.fillText(String(n), 0, r * 0.08)
    g.restore()
  }

  return {
    TAU, INK, SKIN, CHEEK, S,
    setBoil(n) {
      boil = n | 0
    },
    style(wob, lw, ink) {
      S.wob = wob
      S.lw = lw
      S.ink = ink || INK
      S.print = false
    },
    jit, blobPath, blob, rrectPath, rrect, wline, limb, paint, look, pose, resetPose, figure, pigeon, printPose, tag, printFade, tagPlace,
  }
})()

// 判定のスタンプ（結果の画像と閉店の場面の両方で使う）
Art.stamp = (g, x, y, r, head, label, rot, k, backing) => {
  if (k <= 0) return
  const red = "#e0533f"
  g.save()
  g.translate(x, y)
  g.rotate(rot)
  g.scale(k, k)
  if (backing) {
    g.beginPath()
    g.arc(0, 0, r * 1.04, 0, Art.TAU)
    g.fillStyle = "rgba(255,250,240,0.94)"
    g.fill()
  }
  g.strokeStyle = red
  g.lineWidth = r * 0.085
  g.beginPath()
  g.arc(0, 0, r, 0, Art.TAU)
  g.stroke()
  g.lineWidth = r * 0.03
  g.beginPath()
  g.arc(0, 0, r * 0.85, 0, Art.TAU)
  g.stroke()
  g.fillStyle = red
  g.textAlign = "center"
  g.textBaseline = "middle"
  g.font = HG.draw.font(r * 0.19, 800, "round")
  g.fillText(head, 0, -r * 0.58)
  g.fillRect(-r * 0.46, -r * 0.43, r * 0.92, r * 0.028)
  const lines = String(label).split("\n")
  let size = r * (lines.length === 1 ? 0.46 : lines.length === 2 ? 0.36 : 0.28)
  g.font = HG.draw.font(size, 900, "round")
  let widest = 1
  for (const line of lines) widest = Math.max(widest, g.measureText(line).width)
  const room = r * (lines.length === 1 ? 1.56 : 1.42)
  if (widest > room) {
    size *= room / widest
    g.font = HG.draw.font(size, 900, "round")
  }
  const lh = size * 1.2
  const y0 = r * 0.1 - ((lines.length - 1) * lh) / 2
  lines.forEach((line, i) => g.fillText(line, 0, y0 + i * lh))
  g.restore()
}

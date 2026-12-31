"use strict"

// 自動ドア（手動）: 絵本ふうの絵。線は少しゆれる茶色の太い線、色はパステル。
// Art（描く部品）、Sim（1 日の進行。描画なしでも動く）、Core（画面と入力）の順に並ぶ。card.js も Art を使う。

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
    granny: { style: "bun", item: "cane", coat: "#d9c3e6", pants: "#a595b5", hair: "#e9e4ee", size: 0.8 },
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
      size: base.size || 1,
      coat: base.coat || COATS[a % COATS.length],
      pants: base.pants || PANTS[a % PANTS.length],
      scarf: base.scarf === "" ? "" : SCARVES[b % SCARVES.length],
      hat: base.hat || SCARVES[(b + 2) % SCARVES.length],
      hair: base.hair || HAIRS[(a + b) % HAIRS.length],
      skin: SKIN,
    }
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
      } else if (L.item === "cane") {
        const hx = (side ? lhx : rhx) * H
        const hy = (side ? lhy : rhy) * H
        wline(g, hx, hy, hx + (side ? dir : 1) * H * 0.04, -H * 0.01, seed + 45, lw * 1.5, pr ? "#ffffff" : "#b98a62")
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
    jit, blobPath, blob, rrectPath, rrect, wline, limb, paint, look, pose, resetPose, figure, pigeon, printPose, tag,
  }
})()

// ---------------------------------------------------------------------------
// Sim: ドアと 1 日の進行。1/120 秒きざみで進め、描画には依存しない（__simulate でも使う）
// ---------------------------------------------------------------------------
const Sim = (() => {
  const DAY = 45
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
  const smooth = (p) => p * p * (3 - 2 * p)
  // 初めての 1 日の並び。時刻は「ガラスに着く時刻」（通行人はセンサーの範囲のまんなかを通る時刻）
  const FIRST = [
    [2.6, "walker"], [5.2, "passer"], [7.6, "phone"], [10.4, "granny"],
    [13.0, "pigeon"], [15.0, "mirror"], [18.2, "turner"], [20.6, "reader"], [22.0, "passer"], [25.5, "courier"], [28.0, "kid"],
    [30.6, "runner"], [32.4, "walker"], [33.0, "walker"], [34.6, "passer"], [36.2, "phone"], [37.6, "reader"], [39.6, "walker"], [41.2, "runner"], [43.4, "walker"],
  ]
  const DUR = { walker: 2.4, phone: 1.5, runner: 1.0, courier: 3.0, granny: 4.0, kid: 1.6, pigeon: 3.0, mirror: 1.8 }
  const LEAD = { turner: 2.3, passer: 0.95, reader: 4.35 }
  const REAL = { walker: 1, phone: 1, runner: 1, courier: 1, turner: 1, granny: 1, kid: 1 }
  const PROTECT = { granny: 1, kid: 1, pigeon: 1, manager: 1, queue: 1 }
  const SLOTS = [[-0.62, 0.93], [0.58, 0.94], [-0.95, 0.87], [0.92, 0.86]]
  const PASS_SPEED = 1.73
  const PASS_RANGE = 0.7
  const VERDICTS = ["kabe", "kaiten", "ana", "hanbiraki", "hato", "reitouko", "honmono", "hobo-jidou", "shudou", "tatetsuke", "yaya-kabe", "hobo-kabe", "kabe-kaihei", "yaya-ana", "hobo-ana", "reizouko"]

  function schedule(seed, first) {
    const rnd = HG.rng(seed)
    const list = FIRST.map(([at, kind]) => ({ at, kind }))
    if (!first) {
      // 2 日目からは、朝・昼・夜のそれぞれの中で順番を入れ替える（2 人連れと最後の客は動かさない）
      for (const idx of [[0, 1, 2, 3], [4, 5, 6, 7, 8, 9, 10], [11, 14, 15, 16, 17, 18]]) {
        const kinds = rnd.shuffle(idx.map((i) => list[i].kind))
        idx.forEach((i, n) => (list[i].kind = kinds[n]))
      }
      for (let i = 0; i < list.length; i++) if (i !== 13) list[i].at += rnd.range(-0.1, 0.1)
      list[13].at = list[12].at + 0.6
    }
    let side = rnd.chance(0.5) ? 1 : -1
    let customers = 0
    for (const e of list) {
      e.a = rnd.int(6)
      e.b = rnd.int(5)
      e.x0 = rnd.range(-1, 1)
      e.xc = rnd.range(-0.42, 0.42)
      e.enters = rnd.chance(0.5)
      side = -side
      e.dir = side
      // 初めての日は、最初の 2 人だけ少しゆっくり歩く
      const slow = first && REAL[e.kind] && e.kind !== "granny" && customers < 2 ? 1.15 : 1
      if (REAL[e.kind]) customers++
      e.dur = (DUR[e.kind] || 0) * slow
      e.appear = e.at - (LEAD[e.kind] || e.dur)
      e.lead = e.kind === "pigeon"
    }
    list[12].xc = -0.22
    list[13].xc = 0.24
    return list.sort((p, q) => p.appear - q.appear)
  }

  function create(o) {
    const from = o.from
    const d = {
      seed: o.seed >>> 0, first: !!o.first, bot: o.bot || "", mute: !!o.mute,
      phase: o.attract ? "attract" : "day", t: 0, now: 0, closing: 0,
      W: 0, held: false, hang: 0, soft: false, tapBoost: false, doorMode: "", doorT: 0, pressAt: -9, firstOpen: false,
      temp: 20, bonks: 0, pinches: 0, entered: 0, gaveUp: 0, awkward: 0, guilt: 0, pigeons: 0, presses: 0,
      holdTime: 0, openTime: 0, halfTime: 0, waited: 0,
      flags: {}, prints: [], extras: [], visitors: [], queue: o.attract ? [] : schedule(o.seed, !!o.first), qi: 0, nextId: 1,
      events: [], lastReal: -9, welcome: 0, pigeonStage: 0, slots: [0, 0, 0, 0], botRnd: HG.rng((o.seed ^ 0x5bd1e995) >>> 0),
      begun: false, mgrGo: -1, queued: false, kounin: false, grpIn: -1,
    }
    if (from) {
      // 題名の場面から続けて始める: ドアと、外にいる店長たちを引き継ぐ
      d.W = from.W
      d.held = from.held
      d.hang = from.hang
      d.soft = from.soft
      d.tapBoost = from.tapBoost
      d.pressAt = from.pressAt
      d.now = from.now
      d.visitors = from.visitors
      d.extras = from.extras
      d.mgrGo = from.mgrGo
      d.begun = true
      d.nextId = from.nextId
      if (d.held) {
        d.presses = 1
        d.firstOpen = true
      }
    }
    if (o.attract) {
      const v = spawn(d, { kind: "manager", a: 0, b: 0, x0: -0.1, xc: -0.36, dir: 1, dur: 1.6, appear: 0, at: 1.6 })
      v.z0 = 0.33
    }
    return d
  }

  function emit(d, type, v, key, n) {
    if (!d.mute) d.events.push({ type, v, key, n })
  }
  const say = (d, key, n) => emit(d, "say", null, key, n)

  function set(v, state) {
    v.state = state
    v.st = 0
  }

  function spawn(d, e) {
    const k = e.kind
    const v = {
      id: d.nextId++, kind: k, e, state: "approach", st: 0, age: 0, p: 0, dur: e.dur || 1,
      x: e.x0, z: 0, x0: e.x0, z0: 0, x1: e.xc, z1: 1, dir: e.dir, look: Art.look(k, e.a, e.b), size: 1, ease: 0,
      real: !!REAL[k], protect: !!PROTECT[k], bonked: false, pinched: false, counted: false, saw: false, trig: false, closed: false,
      n: 0, slot: -1, spread: false, sad: false, pecks: 0, lead: !!e.lead, after: "", guilt: false, dodged: false,
      botLate: 0, botFake: false, dead: false, group: e.group || 0, hitW: 0,
    }
    v.size = v.look.size
    v.botLate = d.botRnd.chance(0.3) ? (k === "runner" || k === "phone" || k === "turner" ? 0.45 : 0.25) : 0
    v.botFake = d.botRnd.chance(0.5)
    if (k === "turner") {
      set(v, "cross")
      v.z = 0.6
      v.x = -e.dir * 2.25
    } else if (k === "passer") {
      set(v, "cross")
      v.z = 0.86
      v.x = -e.dir * 1.65
    } else if (k === "reader") {
      set(v, "toBoard")
      v.z = 0.88
      v.x = 1.8
      v.dir = -1
    } else if (k === "mirror") {
      v.z0 = 0.1
      v.z1 = 0.93
      v.x1 = 0.16 * e.dir
      v.ease = 1
    } else if (k === "granny") {
      v.z1 = 0.9
      v.x0 = e.x0 * 0.5
      v.x1 = -0.14
    } else if (k === "kid") {
      v.z1 = 0.985
      v.x1 = 0.1
    } else if (k === "pigeon") {
      v.z0 = 0.3
      v.z1 = 0.97
      v.x0 = e.x0 * 0.7
      v.x1 = e.xc * 2 + (e.lead ? -0.2 : 0.25)
    } else if (k === "queue") {
      v.z0 = 0.1
      v.z1 = e.z1
      v.x1 = e.xc
    }
    // 現れる時刻をすでに過ぎていたら、そのぶん進めておく
    const skip = d.phase === "day" ? d.t - e.appear : 0
    if (skip > 0.02 && v.state === "approach") v.p = Math.min(0.9, skip / v.dur)
    if (v.state === "approach") v.z = v.z0 + (v.z1 - v.z0) * v.p
    d.visitors.push(v)
    return v
  }

  function addPigeons(d, at, grp) {
    for (let i = 0; i < 2; i++) {
      const e = { grp, kind: "pigeon", at: at + i * 0.5, dur: 3, a: i, b: i, x0: i ? 0.8 : -0.6, xc: i ? 0.12 : -0.05, dir: i ? -1 : 1, enters: false, lead: i === 0 }
      e.appear = e.at - 3
      let j = d.qi
      while (j < d.queue.length && d.queue[j].appear <= e.appear) j++
      d.queue.splice(j, 0, e)
    }
  }

  function takeSlot(d, v) {
    const order = v.x <= 0 ? [0, 1, 2, 3] : [1, 0, 3, 2]
    let pick = order[0]
    for (const i of order) {
      if (!d.slots[i]) {
        pick = i
        break
      }
    }
    d.slots[pick] = v.id
    v.slot = pick
    v.x1 = SLOTS[pick][0]
    v.z1 = SLOTS[pick][1]
  }

  function freeSlot(d, v) {
    if (v.slot >= 0 && d.slots[v.slot] === v.id) d.slots[v.slot] = 0
    v.slot = -1
  }

  function leave(d, v) {
    freeSlot(d, v)
    set(v, "leave")
    v.dir = Math.abs(v.x) < 0.08 ? v.e.dir || 1 : v.x > 0 ? 1 : -1
  }

  function enter(d, v, state) {
    set(v, state)
    v.xt = clamp(v.x, -0.07, 0.07)
    if (v.kind === "manager") {
      if (!d.begun) {
        d.begun = true
        d.mgrGo = d.now
        say(d, "cap.morning")
        emit(d, "begin", v)
      }
    } else if (!v.counted) {
      v.counted = true
      if (d.phase !== "attract") {
        d.entered++
        if (state === "squeeze" && !v.bonked) say(d, "cap.shoulder")
        else if (state === "jam") {
          d.flags.boxes = 1
          say(d, "cap.boxes")
        } else if (v.kind === "granny" && v.st0 > 2) say(d, "cap.grannyIn")
        else if (!v.bonked && !v.guilt && d.welcome++ % 3 === 0) say(d, "cap.welcome")
      }
    }
    emit(d, "enter", v, state)
  }

  function tryEnter(d, v) {
    const courier = v.kind === "courier"
    if (d.W >= 0.5) {
      enter(d, v, courier && d.W < 0.9 ? "jam" : "through")
      return true
    }
    if (d.W >= 0.15 || d.held) {
      enter(d, v, courier ? "jam" : "squeeze")
      return true
    }
    return false
  }

  function bonk(d, v) {
    set(v, "bonk")
    v.bonked = true
    v.hitW = d.W
    if (v.kind === "manager") say(d, "cap.mgrBonk")
    else if (d.phase === "day") {
      d.bonks++
      v.n = d.bonks
      if (v.kind === "phone") d.flags["phone-bonk"] = 1
      if (v.kind === "runner" && d.W < 0.02) {
        v.spread = true
        d.flags["runner-print"] = 1
      }
    }
    emit(d, "bonk", v)
  }

  function addPrint(d, v) {
    const print = { k: v.spread ? "spread" : v.kind, x: v.x, s: v.size, n: v.n, born: d.now, a: v.e.a, b: v.e.b }
    if (v.n > 0) d.prints.push(print)
    else d.extras.push(print)
    emit(d, "print", v)
  }

  function startLate(d, v) {
    freeSlot(d, v)
    set(v, "late")
    v.x0 = v.x
    v.z0 = v.z
    v.x1 = clamp(v.x * 0.15, -0.12, 0.12)
    v.z1 = 1
  }

  function pigeonIn(d, v) {
    d.pigeons++
    d.flags.pigeon = 1
    say(d, d.pigeons === 1 ? "cap.pigeon1" : "cap.pigeonN", d.pigeons)
    set(v, "through")
    v.xt = clamp(v.x, -0.2, 0.2)
    emit(d, "enter", v, "through")
    if (v.lead) {
      d.grpIn = v.e.grp || 0
      if (d.pigeonStage < 2 && d.t + 8.5 < 43) {
        d.pigeonStage++
        addPigeons(d, d.t + 8, d.pigeonStage)
      }
    }
  }

  // 入る気のない人の前で、開けてしまったか
  const fakeOpen = (d) => d.phase === "day" && d.W >= 0.5 && d.t - d.lastReal >= 1.0

  // ハトは人のいないときにだけ入る（客のために開けたドアには、まぎれこまない）
  // 2 羽目は、先に入った 1 羽目についていく
  const pigeonOpen = (d, v) => (v.lead ? d.W >= 0.4 && d.t - d.lastReal >= 1.0 : d.W >= 0.25 && d.grpIn === (v.e.grp || 0))

  function retarget(v, x1) {
    const k = smooth(v.p)
    v.x0 = (v.x - x1 * k) / (1 - k)
    v.x1 = x1
  }

  function dodge(d, v) {
    v.dodged = true
    // すでに跡のある場所は、なんとなく避ける（跡が重なりすぎないように）
    if (d.W < 0.4 && d.prints.length + d.extras.length > 0) {
      let best = v.x1
      let bestScore = -1
      for (let i = 0; i < 9; i++) {
        const x = -0.42 + i * 0.105
        let score = 9
        for (const q of d.prints) score = Math.min(score, Math.abs(q.x - x))
        for (const q of d.extras) score = Math.min(score, Math.abs(q.x - x))
        score -= Math.abs(x - v.x1) * 0.15
        if (score > bestScore) {
          bestScore = score
          best = x
        }
      }
      retarget(v, best)
    }
    for (const o of d.visitors) {
      if (o === v || o.z < 0.85) continue
      const s = o.state
      if (s !== "wait" && s !== "press" && s !== "mirror" && s !== "dance" && s !== "aside") continue
      if (Math.abs(o.x - v.x1) < 0.5) {
        retarget(v, clamp(o.x >= v.x1 ? o.x - 0.56 : o.x + 0.56, -0.42, 0.42))
        return
      }
    }
  }

  function arrive(d, v) {
    const k = v.kind
    if (k === "granny") {
      v.st0 = 0
      if (d.W >= 0.5) enter(d, v, "through")
      else set(v, "wait")
    } else if (k === "kid") {
      if (d.W >= 0.4) enter(d, v, "through")
      else {
        d.flags["kid-nose"] = 1
        set(v, "press")
        emit(d, "kidpress", v)
      }
    } else if (k === "pigeon") {
      if (pigeonOpen(d, v)) pigeonIn(d, v)
      else set(v, "wait")
    } else if (k === "mirror") set(v, "mirror")
    else if (k === "queue") set(v, "dance")
    else if (!tryEnter(d, v)) set(v, "pending")
  }

  function stepVisitor(d, v, dt) {
    v.st += dt
    v.age += dt
    const k = v.kind
    if (d.phase === "closing" && !v.closed) {
      // 閉店。まだ外にいる人は帰る
      v.closed = true
      const s = v.state
      if (s !== "through" && s !== "squeeze" && s !== "jam" && s !== "inside" && s !== "leave" && s !== "bonk" && s !== "slide") leave(d, v)
    }
    switch (v.state) {
      case "approach": {
        v.p = Math.min(1, v.p + dt / v.dur)
        const p = v.p
        v.z = v.z0 + (v.z1 - v.z0) * (v.ease ? 1 - (1 - p) * (1 - p) : p)
        v.x = v.x0 + (v.x1 - v.x0) * smooth(p)
        if (v.real && (1 - p) * v.dur < 1) d.lastReal = d.t
        if (!v.dodged && p > 0.45 && p < 0.7 && v.z1 === 1) dodge(d, v)
        // ドアが開いていれば、すきまのまんなかへ寄る
        if (v.z1 === 1 && d.W >= 0.4 && Math.abs(v.x1) > 0.06) v.x1 -= Math.sign(v.x1) * Math.min(Math.abs(v.x1) - 0.06, 2.4 * dt)
        if (p >= 1) arrive(d, v)
        break
      }
      case "pending":
        d.lastReal = d.t
        if (d.held || d.W >= 0.15) tryEnter(d, v)
        else if (v.st >= 0.08) bonk(d, v)
        break
      case "bonk":
        d.lastReal = d.t
        if (d.W >= 0.5) v.saw = true
        if (v.st >= 0.55 || (v.st > 0.22 && d.W > 0.25)) {
          set(v, "slide")
          addPrint(d, v)
        }
        break
      case "slide":
        d.lastReal = d.t
        if (d.W >= 0.5) v.saw = true
        if (d.W > 0.25 && v.st < 0.42) v.st = 0.42
        if (v.st >= 0.6) {
          if (v.spread) say(d, "cap.spread")
          if (d.phase === "closing") leave(d, v)
          else if (v.saw && k !== "manager") {
            say(d, "cap.doumo")
            startLate(d, v)
          } else {
            if (k === "manager") {
              v.x1 = 0
              v.z1 = 0.9
            } else takeSlot(d, v)
            set(v, "aside")
            v.x0 = v.x
            v.z0 = v.z
          }
        }
        break
      case "aside": {
        d.lastReal = d.t
        if (d.W >= 0.5) v.saw = true
        const p = Math.min(1, v.st / 0.45)
        v.x = v.x0 + (v.x1 - v.x0) * smooth(p)
        v.z = v.z0 + (v.z1 - v.z0) * smooth(p)
        if (p >= 1) set(v, "dance")
        break
      }
      case "dance":
        if (k === "manager") {
          if (d.held && d.now - d.pressAt >= 0.3 && d.W >= 0.5 && !d.begun) {
            d.begun = true
            d.mgrGo = d.now
            say(d, "cap.morning")
            startLate(d, v)
            emit(d, "begin", v)
          }
        } else if (k === "queue") {
          if (d.mgrGo >= 0 && d.now - d.mgrGo > 0.5 + 0.4 * v.group) startLate(d, v)
        } else {
          d.lastReal = d.t
          if (d.W >= 0.5) v.saw = true
          if (v.saw && v.st > 0.12) {
            say(d, "cap.doumo")
            startLate(d, v)
          } else if (v.st >= 2.4) {
            d.gaveUp++
            d.flags["gave-up"] = 1
            say(d, "cap.giveup")
            v.sad = true
            leave(d, v)
          }
        }
        break
      case "late": {
        d.lastReal = d.t
        const p = Math.min(1, v.st / 0.35)
        v.x = v.x0 + (v.x1 - v.x0) * smooth(p)
        v.z = v.z0 + (v.z1 - v.z0) * p
        if (p >= 1) {
          v.pinched = true
          enter(d, v, d.W >= 0.5 ? "through" : "squeeze")
        }
        break
      }
      case "through":
        d.lastReal = d.t
        v.z += (1 - v.z) * Math.min(1, dt * 8)
        v.x += (v.xt - v.x) * Math.min(1, dt * 9)
        if (v.st >= (k === "granny" ? 1.1 : k === "pigeon" ? 0.5 : 0.45)) {
          if (k === "pigeon") {
            emit(d, "pigeon-in", v)
            v.dead = true
          } else if (k === "manager") {
            emit(d, "mgr-in", v)
            v.dead = true
          } else set(v, "inside")
        }
        break
      case "squeeze":
        d.lastReal = d.t
        v.z += (1 - v.z) * Math.min(1, dt * 8)
        v.x += (v.xt - v.x) * Math.min(1, dt * 9)
        if (v.st >= 0.9) set(v, "inside")
        break
      case "jam":
        d.lastReal = d.t
        if (v.st >= 0.8) set(v, "through")
        break
      case "inside":
        if (v.st >= 1.4) v.dead = true
        break
      case "leave":
        v.x += v.dir * (v.sad ? 1.0 : k === "kid" ? 2.2 : 1.5) * dt
        v.z += (0.84 - v.z) * Math.min(1, dt * 1.5)
        if (Math.abs(v.x) > 2.3) v.dead = true
        break
      case "cross":
        if (k === "turner") {
          v.x += v.dir * 1.5 * dt
          if (v.st >= 1.3) set(v, "look")
          break
        }
        v.x += v.dir * PASS_SPEED * dt
        if (!v.trig && Math.abs(v.x) < PASS_RANGE && fakeOpen(d)) {
          v.trig = true
          d.awkward++
          say(d, "cap.awkward")
          emit(d, "wind", v)
          v.after = "cross"
          set(v, "bow")
        }
        if (Math.abs(v.x) > 1.7 && v.x * v.dir > 0) v.dead = true
        break
      case "look":
        if (v.st >= 0.3) {
          set(v, "approach")
          v.p = 0
          v.dur = 0.7
          v.x0 = v.x
          v.z0 = v.z
          v.x1 = v.e.xc
          v.z1 = 1
        }
        break
      case "bow":
        if (v.st >= 1.0) {
          if (v.after === "leave") leave(d, v)
          else set(v, v.after)
        }
        break
      case "mirror":
        if (!v.trig && fakeOpen(d)) {
          v.trig = true
          d.awkward++
          d.flags["mirror-eye"] = 1
          say(d, "cap.eye")
          emit(d, "wind", v)
          v.after = "leave"
          set(v, "bow")
        } else if (v.st >= 2.2) {
          d.flags["mirror-used"] = 1
          say(d, "cap.mirror")
          leave(d, v)
        }
        break
      case "toBoard":
        v.x = 1.8 + (0.62 - 1.8) * Math.min(1, v.st / 1.2)
        if (v.st >= 1.2) {
          v.dir = 1
          set(v, "read")
        }
        break
      case "read":
        if (!v.trig && fakeOpen(d)) {
          v.trig = true
          v.guilt = true
          d.guilt++
          d.flags.guilt = 1
          say(d, "cap.guilt")
          emit(d, "wind", v)
          set(v, "nod")
        } else if (v.st >= 2.2) set(v, v.e.enters ? "nod" : "tilt")
        break
      case "nod":
        if (v.st >= 0.35) {
          v.real = true
          set(v, "approach")
          v.p = 0
          v.dur = 0.6
          v.x0 = v.x
          v.z0 = v.z
          v.x1 = v.e.xc
          v.z1 = 1
        }
        break
      case "tilt":
        if (v.st >= 0.5) {
          leave(d, v)
          v.dir = 1
        }
        break
      case "wait":
        if (k === "granny") {
          d.lastReal = d.t
          d.waited += dt
          v.st0 = v.st
          if (d.W >= 0.5) enter(d, v, "through")
          else if (v.st >= 6) {
            d.gaveUp++
            d.flags["granny-left"] = 1
            say(d, "cap.grannyLeft")
            v.sad = true
            leave(d, v)
          }
        } else {
          if (v.pecks < 2 && v.st >= 0.9 + v.pecks * 0.8) {
            v.pecks++
            emit(d, "peck", v)
          }
          if (pigeonOpen(d, v)) pigeonIn(d, v)
          else if (v.st >= 3) {
            if (v.lead) say(d, "cap.pigeonLeft")
            leave(d, v)
          }
        }
        break
      case "press":
        d.lastReal = d.t
        if (d.W >= 0.4 || v.st >= 3) {
          d.extras.push({ k: "kid", x: v.x, s: v.size, n: 0, born: d.now, a: v.e.a, b: v.e.b })
          if (d.W >= 0.4) enter(d, v, "through")
          else {
            say(d, "cap.kidLeft")
            leave(d, v)
          }
        }
        break
    }
  }

  function stepDoor(d, dt) {
    if (d.doorMode === "pinch") {
      d.doorT -= dt
      if (d.doorT <= 0) d.doorMode = "bounce"
      return
    }
    if (d.doorMode === "bounce") {
      d.W = Math.min(0.6, d.W + 3.5 * dt)
      if (d.W >= 0.6) {
        d.doorMode = ""
        d.hang = 0.12
      }
      return
    }
    if (d.held || (d.tapBoost && d.W < 0.35)) {
      // 0 → 0.5 は 0.12 秒（人ひとりぶんまで一気に）、0.5 → 1 は 0.38 秒
      d.W = Math.min(1, d.W + (d.W < 0.5 ? 0.5 / 0.12 : 0.5 / 0.38) * dt)
      if (!d.held && d.W >= 0.35) {
        d.tapBoost = false
        d.hang = 0.12
      }
      return
    }
    d.tapBoost = false
    let protect = false
    let immune = false
    let victim = null
    for (const v of d.visitors) {
      const s = v.state
      if (s !== "through" && s !== "squeeze" && s !== "jam") continue
      if (v.protect) protect = true
      else if (v.pinched || d.soft || d.phase !== "day") immune = true
      else victim = v
    }
    if ((protect || immune) && d.W < 0.3) {
      // はさめない相手のときは、ドアのほうがよける
      d.W = Math.min(0.3, d.W + 3 * dt)
      return
    }
    if (protect) return
    if (d.hang > 0) {
      d.hang -= dt
      return
    }
    if (d.W <= 0) return
    let nw = Math.max(0, d.W - 1.25 * dt)
    if (victim && nw < 0.3) {
      victim.pinched = true
      d.pinches++
      d.flags.pinch = 1
      d.doorMode = "pinch"
      d.doorT = 0.4
      d.W = Math.min(d.W, 0.3)
      say(d, "cap.pinch")
      emit(d, "pinch", victim)
      return
    }
    if (immune && nw < 0.32) nw = Math.min(d.W, 0.32)
    if (nw === 0) emit(d, "shut")
    d.W = nw
  }

  function setHeld(d, on, soft) {
    on = !!on
    if (on === d.held) return
    if (d.phase === "closing" && on) return
    d.held = on
    if (on) {
      d.pressAt = d.now
      d.soft = false
      d.tapBoost = false
      d.hang = 0
      if (d.phase === "day") d.presses++
      if (!d.firstOpen) {
        d.firstOpen = true
        emit(d, "ween")
      }
      emit(d, "press")
    } else {
      // 指が勝手に離れたとき（着信など）は、少し長く待ってから閉まる。はさんだ数にも入れない
      d.soft = !!soft
      d.hang = soft ? 0.3 : 0.12
      if (d.now - d.pressAt < 0.08 && d.W < 0.35) d.tapBoost = true
      emit(d, "release")
    }
  }

  // ---- 自動で遊ぶ（調整とテスト用。?bot= と __simulate） ----
  function botWants(d) {
    const bot = d.bot
    if (bot === "always") return true
    if (bot === "never") return false
    if (bot === "tap") return d.t % (1 / 1.5) < 0.12
    const novice = bot === "novice"
    for (const v of d.visitors) {
      const s = v.state
      if (v.kind === "pigeon" || v.kind === "manager" || v.kind === "queue") continue
      const lead = (v.kind === "courier" ? 0.55 : 0.3) - (novice ? v.botLate : 0)
      if (v.real) {
        if (s === "approach") {
          if ((1 - v.p) * v.dur <= lead) return true
        } else if (s !== "cross" && s !== "look" && s !== "inside" && s !== "leave" && s !== "toBoard" && s !== "read" && s !== "nod" && s !== "tilt" && s !== "bow") {
          if (s === "pending" && novice && v.botLate && v.st < v.botLate - 0.3) continue
          return true
        }
      } else if (novice && v.botFake) {
        if ((s === "cross" && Math.abs(v.x) < 0.5) || (s === "mirror" && v.st > 0.4) || (s === "read" && v.st > 0.8)) return true
      }
    }
    return false
  }

  function step(d, dt) {
    d.now += dt
    if (d.phase === "day") {
      if (d.bot) setHeld(d, botWants(d))
      d.t += dt
      if (d.held) d.holdTime += dt
      if (d.W >= 0.5) d.openTime += dt
      if (d.W >= 0.15 && d.W < 0.7) d.halfTime += dt
      // 室温: 開いているぶんだけ下がり、閉めきっていると少しずつ戻る
      if (d.W > 0) d.temp = Math.max(-2, d.temp - 0.6 * d.W * dt)
      else d.temp = Math.min(20, d.temp + 0.25 * dt)
      while (d.qi < d.queue.length && d.queue[d.qi].appear <= d.t) spawn(d, d.queue[d.qi++])
      if (!d.kounin && d.t >= 44.6 && d.bonks >= 10) {
        d.kounin = true
        d.flags.kounin = 1
        say(d, "cap.kounin")
        emit(d, "kounin")
      }
      if (d.t >= DAY) {
        d.t = DAY
        setHeld(d, false, true)
        d.phase = "closing"
        emit(d, "close")
      }
    } else if (d.phase === "closing") d.closing += dt
    else if (!d.queued && d.now >= 8 && d.pressAt < 0 && !d.begun) {
      // 題名の場面でだれもさわらないと、店長のうしろに人が並ぶ
      d.queued = true
      const spots = [[-0.55, 0.84], [0.5, 0.82], [-0.02, 0.74]]
      spots.forEach(([x, z], i) => {
        const v = spawn(d, { kind: "queue", a: i + 1, b: i + 2, x0: i === 1 ? 1.2 : -1.2 + i * 0.4, xc: x, z1: z, dir: 1, dur: 1.7 + i * 0.35, appear: 0, at: 0, group: i })
        v.protect = true
      })
    }
    stepDoor(d, dt)
    const list = d.visitors
    for (let i = 0; i < list.length; i++) stepVisitor(d, list[i], dt)
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].dead) {
        freeSlot(d, list[i])
        list.splice(i, 1)
      }
    }
  }

  // 次にガラスに着く人と、それまでの秒数（テスト用）
  function next(d) {
    let id = ""
    let eta = Infinity
    const consider = (kind, t) => {
      if (t >= 0 && t < eta) {
        eta = t
        id = kind
      }
    }
    for (const v of d.visitors) {
      const s = v.state
      if (s === "approach" && v.kind !== "mirror" && v.kind !== "queue") consider(v.kind, (1 - v.p) * v.dur)
      else if (v.kind === "turner" && s === "cross") consider(v.kind, 2.3 - v.st)
      else if (s === "look") consider(v.kind, 1.0 - v.st)
      else if ((s === "toBoard" || s === "read") && v.e.enters) consider(v.kind, v.e.at - d.t)
      else if (s === "nod") consider(v.kind, 0.95 - v.st)
    }
    for (let i = d.qi; i < d.queue.length; i++) {
      const e = d.queue[i]
      if (e.kind === "passer" || e.kind === "mirror" || (e.kind === "reader" && !e.enters)) continue
      consider(e.kind, e.at - d.t)
    }
    return eta === Infinity ? { id: "", eta: -1 } : { id, eta: Math.round(eta * 1000) / 1000 }
  }

  function verdict(r) {
    if (r.holdTime < 0.3) return "kabe"
    if (r.presses >= 70) return "kaiten"
    if (r.openRatio >= 0.9) return "ana"
    if (r.halfRatio >= 0.6) return "hanbiraki"
    if (r.pigeons >= 5) return "hato"
    if (r.temp <= 0) return "reitouko"
    if (r.bonks === 0 && r.pinches === 0 && r.gaveUp === 0 && r.temp >= 13) return "honmono"
    if (r.bonks <= 1 && r.pinches <= 1 && r.temp >= 10) return "hobo-jidou"
    if (r.bonks <= 2 && r.temp >= 7.5) return "shudou"
    if (r.bonks >= 4 && r.temp < 7.5) return "tatetsuke"
    if (3 * r.bonks >= 20 - r.temp) return r.bonks <= 3 ? "yaya-kabe" : r.bonks <= 6 ? "hobo-kabe" : "kabe-kaihei"
    return r.temp >= 7.5 ? "yaya-ana" : r.temp >= 3.5 ? "hobo-ana" : "reizouko"
  }

  const MANAGER_VOICE = { kabe: 1, ana: 1, kaiten: 1, hanbiraki: 1, hato: 1, reitouko: 1 }
  function voice(r) {
    if (MANAGER_VOICE[r.verdict]) return "mgr"
    const f = r.flags
    if (f.includes("gave-up")) return "gaveup"
    if (f.includes("phone-bonk")) return "phone"
    if (f.includes("runner-print")) return "runner"
    if (f.includes("pinch")) return "pinch"
    if (r.waited >= 4) return "granny"
    if (f.includes("mirror-used")) return "mirror-used"
    if (f.includes("mirror-eye")) return "mirror-eye"
    if (f.includes("guilt")) return "guilt"
    if (f.includes("pigeon")) return "pigeon"
    if (f.includes("boxes")) return "boxes"
    if (r.temp < 8) return "cold"
    return "plain"
  }

  function result(d) {
    const p = HG.day.parts()
    const r = {
      v: 2, seed: d.seed, date: `${p.y}年${p.m}月${p.d}日`, weekday: "日月火水木金土"[p.w], ymd: [p.y, p.m, p.d, p.w],
      bonks: d.bonks, pinches: d.pinches, entered: d.entered, gaveUp: d.gaveUp, awkward: d.awkward, guilt: d.guilt, pigeons: d.pigeons,
      temp: Math.round(d.temp * 10) / 10,
      openRatio: Math.round((d.openTime / DAY) * 1000) / 1000,
      halfRatio: Math.round((d.halfTime / DAY) * 1000) / 1000,
      presses: d.presses,
      holdTime: Math.round(d.holdTime * 100) / 100,
      waited: Math.round(d.waited * 10) / 10,
      verdict: "",
      prints: d.prints.slice(0, 14).map((q) => ({ k: q.k, x: Math.round((0.5 + q.x / 2) * 1000) / 1000, s: q.s, n: q.n, a: q.a, b: q.b })),
      flags: Object.keys(d.flags),
      voice: "",
    }
    r.verdict = verdict(r)
    r.voice = voice(r)
    return r
  }

  function run(bot, seed, first) {
    const d = create({ seed, first, bot, mute: true })
    while (d.phase === "day") step(d, 1 / 120)
    for (let i = 0; i < 480; i++) step(d, 1 / 120)
    return result(d)
  }

  function simulate(bot, days) {
    const verdicts = {}
    const bonks = []
    const temps = []
    for (let seed = 1; seed <= (days || 100); seed++) {
      const r = run(bot || "perfect", seed, false)
      verdicts[r.verdict] = (verdicts[r.verdict] || 0) + 1
      bonks.push(r.bonks)
      temps.push(r.temp)
    }
    const stat = (list) => {
      list.sort((a, b) => a - b)
      return [list[0], list[list.length >> 1], list[list.length - 1]]
    }
    return { verdicts, bonks: stat(bonks), temp: stat(temps) }
  }

  return { DAY, VERDICTS, create, step, setHeld, next, result, verdict, run, simulate, clamp, smooth }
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
  const FAST = params.get("fast") === "1" ? 3 : 1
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

  function strings() {
    const t = api.t
    T = {
      bonk: t("hud.bonk"), nin: t("hud.nin"), inside: t("hud.inside"), came: t("hud.came"), sensor: t("sign.sensor"),
      auto: t("sign.auto"), manual: t("sign.manual"), hold: t("hint.hold"), keep: t("hint.keep"), open: t("banner.open"),
      close: t("banner.close"), ween: t("fx.ween"), peta: t("fx.peta"), samu: t("fx.samu"), menu: t("sign.menu"),
      judge: t("card.judge"), boss: t("tag.boss"), kounin: t("sign.kounin"), skip: t("hint.skip"),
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
      tagPos(p, off)
      if (PT.x < L.fx0 + 8 || PT.x > L.fx1 - 8) continue
      Art.tag(g, PT.x + shx, PT.y, 11.5 * L.fs, p.n, k)
    }
  }

  function tagPos(p, off) {
    const H = L.HF * p.s
    const tx = L.cx + p.x * L.FW + H * 0.34 * (p.n % 2 ? 1 : -1)
    PT.x = tx + (tx >= L.cx ? off : -off)
    PT.y = L.gy - H * (0.12 + 0.11 * ((p.n >> 1) % 4))
  }
  const PT = { x: 0, y: 0 }

  // ---- 字幕 ----
  function caption(text) {
    g.font = F(15 * L.fs, 800)
    const full = g.measureText(text).width
    const max = L.w * 0.74
    const lines = HG.draw.wrap(g, text, full > max ? Math.max(full * 0.56, L.w * 0.5) : max)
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
    if (BOT && day.phase === "day") return
    if (!on && day.phase === "attract" && !day.begun && day.now - day.pressAt < 0.3) hintKeep = true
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
        cap = capNext = null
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
    HG.store.set("days", (HG.store.get("days", 0) || 0) + 1)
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
        const p = clamp(st / 1.4, 0, 1)
        P.view = 1
        P.dir = 1
        P.ph = v.age * 10
        P.amp = 1
        x = L.cx + v.x * L.FW + L.w * 0.78 * p * (0.35 + 0.65 * p)
        y = L.gy + L.h * 0.035 + L.h * 0.05 * Math.min(1, p * 2.5)
        H = L.HF * v.size * (1.1 + 0.1 * Math.min(1, p * 2.5))
        if (v.jam) P.boxes = 0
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
    for (const p of d.extras) drawPrint(p, off, shx, 0.7 * clamp((d.now - p.born) / 0.5, 0, 1), 0)
    for (const p of d.prints) drawPrint(p, off, shx, 0.88 * clamp((d.now - p.born) / 0.5, 0, 1), 0)
    for (const p of d.extras) {
      if (p.k !== "manager" || d.now - p.born < 0.7) continue
      tagPos(p, off)
      const k = backOut((d.now - p.born - 0.7) / 0.25)
      g.save()
      g.translate(PT.x + shx, PT.y - L.HF * 0.1)
      g.scale(k, k)
      g.rotate(-0.1)
      g.font = F(10.5 * L.fs, 800)
      const bw = g.measureText(T.boss).width + 12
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
      for (const p of d.prints) {
        drawPrint(p, off, 0, 0.3 * glow, 3)
        drawPrint(p, off, 0, glow, 0)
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
      g.save()
      g.translate(cx - w * 0.17, cy)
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
    day = Sim.create({ seed: o.seed, first: first || params.get("first") === "1", bot: BOT, from: cont ? prev : null })
    finished = false
    closeT = 0
    freeze = 0
    shake = 0
    hudIn = 0
    hudPop = 0
    kouninT = -1
    stampOn = false
    cap = capNext = null
    parts.length = 0
    boxesIn.length = 0
    pets.length = 0
    mgr.level = 0
    mgr.pop = 0
    mgr.sayT = 9
    ween = 9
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
    HG.input.pointer(c, {
      down(p) {
        touched = true
        ptr.x = p.x
        ptr.y = p.y
        ptr.on = true
        press(true)
      },
      move(p) {
        ptr.x = p.x
        ptr.y = p.y
      },
      up(p, e) {
        ptr.on = false
        press(false, !e || e.type !== "pointerup")
      },
    })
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

  function resize() {
    if (!canvas) return
    const before = L
    if (!layout()) return
    if (before !== L) buildLayers()
  }

  return {
    setup,
    start,
    resize,
    setLang() {
      strings()
      if (L) buildLayers()
    },
    debug() {
      if (!day) return {}
      const d = day
      return {
        t: Math.round(d.t * 1000) / 1000, clock: clockText(d), W: Math.round(d.W * 1000) / 1000, held: d.held, temp: Math.round(d.temp * 10) / 10,
        bonks: d.bonks, entered: d.entered, pinches: d.pinches, presses: d.presses, phase: d.phase, next: Sim.next(d),
        awkward: d.awkward, pigeons: d.pigeons, gaveUp: d.gaveUp, visitors: d.visitors.map((v) => `${v.kind}:${v.state}`).join(","), pets: pets.map((p) => [Math.round(p.x), Math.round(p.y)]),
      }
    },
  }
})()

// 調整用: 描画なしで何日ぶんも回す。__simulate("novice", 200)
window.__simulate = (bot, days) => Sim.simulate(bot, days)

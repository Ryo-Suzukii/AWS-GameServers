"use strict"

// 結果の画像（勤務報告書）と、投稿に使う 1 文。どちらも結果のオブジェクトだけから作る。
const Card = (() => {
  const W = 1080
  const H = 1350
  const INK = "#4a332a"
  const RED = "#e0533f"
  const TAU = Math.PI * 2

  function s(lang, key, values) {
    let text = STR[lang] && STR[lang][key]
    if (text === undefined) text = STR.ja[key]
    if (text === undefined) return key
    return values ? text.replace(/\{(\w+)\}/g, (m, k) => (k in values ? values[k] : m)) : text
  }

  const font = (size, weight) => HG.draw.font(size, weight || 800, "round")

  // 日付の書き方は言葉ごとに違うので、文言（card.date / card.week / card.months）で決める
  function dateText(r, lang) {
    if (!r.ymd) return `${r.date}（${r.weekday}）`
    const [y, m, d, w] = r.ymd
    const months = s(lang, "card.months").split(",")
    return s(lang, "card.date", { y, m, d, w: s(lang, "card.week").split(",")[w] || "", mon: months[m - 1] || m })
  }

  function stampLabel(r, lang) {
    return s(lang, `stamp.${r.verdict}`)
  }

  function voiceText(r, lang) {
    const id = r.voice || "plain"
    if (id === "mgr") return [s(lang, `line.${r.verdict}`, { presses: r.presses, temp: r.temp }), s(lang, "by.mgr")]
    return [s(lang, `voice.${id}`), s(lang, `by.${id}`)]
  }

  // 証拠写真: 夜、店の中から見た閉まったドア
  // 証拠写真の中の寸法（ガラスの左端・幅、足もとの高さ、人の背の高さ）
  const PHOTO = { x0: 56, y0: 170, w: 968, h: 710, beam: 66, post: 40, floor: 50 }
  function photoGeo() {
    const { x0, y0, w, h, beam, post, floor } = PHOTO
    const gx0 = x0 + post
    const gw = x0 + w - post - gx0
    const gt = y0 + beam
    const gb = y0 + h - floor
    const hz = gt + (gb - gt) * 0.3
    const gy = gb - 12
    return { gx0, gw, gy, HF: (gy - hz) * 0.9 }
  }

  // 番号の札の位置。跡の胸のあたりの横に、ほかの札と重ならないように置く（テストからも呼ぶ）
  const TAG_R = 23
  function tagLayout(prints) {
    const { gx0, gw, gy, HF } = photoGeo()
    const placed = []
    for (const p of prints) {
      const spot = Art.tagPlace(placed, gx0 + gw * p.x, HF * (p.s || 1) * 0.34, gy - HF * 0.6, 50, 5, TAG_R, (p.n >> 1) % 4, p.n % 2 ? 1 : -1, gx0 + TAG_R + 4, gx0 + gw - TAG_R - 4)
      placed.push({ x: spot.x, y: spot.y, n: p.n })
    }
    return placed
  }

  function photo(g, r, lang) {
    const { x0, y0, w, h, beam, post, floor } = PHOTO
    const gx0 = x0 + post
    const gx1 = x0 + w - post
    const gw = gx1 - gx0
    const gt = y0 + beam
    const gb = y0 + h - floor
    const gh = gb - gt
    const cx = x0 + w / 2
    const hz = gt + gh * 0.3
    const gy = gb - 12
    const G = gy - hz
    const HF = G * 0.9
    const leaf = (gw * 0.27) / 0.88
    const rnd = HG.rng(77)

    g.save()
    g.beginPath()
    g.rect(x0, y0, w, h)
    g.clip()
    Art.setBoil(5)

    // 夜の通り
    const sky = g.createLinearGradient(0, gt, 0, hz + G * 0.3)
    sky.addColorStop(0, "#2f3566")
    sky.addColorStop(1, "#595d96")
    g.fillStyle = sky
    g.fillRect(x0, y0, w, h)
    const srnd = HG.rng(5)
    g.fillStyle = "#fff8dc"
    for (let i = 0; i < 34; i++) {
      const sx = gx0 + gw * srnd()
      const sy = gt + 50 + (hz - gt) * 0.9 * srnd()
      const sr = 2 + srnd() * 3.4
      g.beginPath()
      g.moveTo(sx, sy - sr * 2)
      g.quadraticCurveTo(sx, sy, sx + sr * 2, sy)
      g.quadraticCurveTo(sx, sy, sx, sy + sr * 2)
      g.quadraticCurveTo(sx, sy, sx - sr * 2, sy)
      g.quadraticCurveTo(sx, sy, sx, sy - sr * 2)
      g.fill()
    }
    g.fillStyle = "#fff3bf"
    g.beginPath()
    g.arc(gx1 - gw * 0.2, gt + gh * 0.2, 28, 0, TAU)
    g.fill()
    g.fillStyle = "#353b6c"
    g.beginPath()
    g.arc(gx1 - gw * 0.2 + 13, gt + gh * 0.2 - 8, 23, 0, TAU)
    g.fill()
    const yFar = hz + G * 0.27
    const yRoad0 = hz + G * 0.345
    const yRoad1 = hz + G * 0.58
    Art.style(2, 3.5, "#2a2d57")
    const tones = ["#474b82", "#3f4479", "#4d5189", "#434780"]
    let x = gx0 - 30
    let i = 0
    while (x < gx1 + 20) {
      const bw = gw * rnd.range(0.16, 0.23)
      const bh = G * rnd.range(0.5, 1.0)
      const top = yFar - bh
      if (i % 3 === 1) {
        g.beginPath()
        g.moveTo(x - 8, top + 4)
        g.lineTo(x + bw / 2, top - bw * 0.36)
        g.lineTo(x + bw + 8, top + 4)
        g.closePath()
        Art.paint(g, "#5a5e98", 3.5)
      }
      Art.rrect(g, x, top, bw, bh + 10, 8, tones[i % 4], 100 + i)
      Art.rrect(g, x - 6, top - 12, bw + 12, 20, 9, "#c9cdea", 120 + i, 2.5)
      const nx = Math.max(2, Math.round(bw / 46))
      for (let row = 0; row < 4; row++) {
        for (let q = 0; q < nx; q++) {
          const wx = x + (bw * (q + 0.5)) / nx - 10
          const wy = top + 30 + row * 50
          if (wy > yFar - 36) continue
          const lit = rnd.chance(0.62)
          if (lit) {
            g.fillStyle = "rgba(255,226,130,0.25)"
            g.fillRect(wx - 6, wy - 6, 32, 37)
          }
          g.fillStyle = lit ? "#ffe07a" : "#343868"
          g.fillRect(wx, wy, 20, 25)
        }
      }
      x += bw - 2
      i++
    }
    g.fillStyle = "#70749f"
    g.fillRect(x0, yFar, w, yRoad0 - yFar)
    g.fillStyle = "#565a8c"
    g.fillRect(x0, yRoad0, w, yRoad1 - yRoad0)
    g.fillStyle = "#8f93bd"
    for (let k = 0; k < 4; k++) {
      const ya = yRoad0 + ((yRoad1 - yRoad0) * (k + 0.18)) / 4
      const yb = yRoad0 + ((yRoad1 - yRoad0) * (k + 0.72)) / 4
      const ha = gw * 0.21 * ((ya - hz) / G)
      const hb = gw * 0.21 * ((yb - hz) / G)
      g.beginPath()
      g.moveTo(cx - ha, ya)
      g.lineTo(cx + ha, ya)
      g.lineTo(cx + hb, yb)
      g.lineTo(cx - hb, yb)
      g.closePath()
      g.fill()
    }
    g.fillStyle = "#7b7fab"
    g.fillRect(x0, yRoad1, w, gb - yRoad1)
    for (const lx of [cx - gw * 0.35, cx + gw * 0.34]) {
      const ly = yFar + 10
      const lh = G * 0.4
      g.strokeStyle = "#2a2d57"
      g.lineWidth = 6
      g.beginPath()
      g.moveTo(lx, ly)
      g.lineTo(lx, ly - lh)
      g.stroke()
      const glow = g.createRadialGradient(lx, ly - lh, 4, lx, ly - lh, G * 0.32)
      glow.addColorStop(0, "rgba(255,236,170,0.8)")
      glow.addColorStop(1, "rgba(255,236,170,0)")
      g.fillStyle = glow
      g.fillRect(lx - G * 0.32, ly - lh - G * 0.32, G * 0.64, G * 0.64)
      g.fillStyle = "#fff6cf"
      g.beginPath()
      g.arc(lx, ly - lh, 11, 0, TAU)
      g.fill()
    }
    // 点線の半円（センサーの範囲）
    g.setLineDash([18, 16])
    g.beginPath()
    g.ellipse(cx, gy + 5, gw * 0.415, gy + 5 - (hz + G / (1 + 2.3 * 0.2)), 0, Math.PI, TAU)
    g.strokeStyle = "rgba(238,156,136,0.7)"
    g.lineWidth = 6
    g.stroke()
    g.setLineDash([])
    // 日よけ
    const sw = gw / 8
    Art.style(1.6, 4, "#2a2d57")
    for (let k = 0; k < 8; k++) {
      const ax = gx0 + k * sw
      g.beginPath()
      g.moveTo(ax, gt)
      g.lineTo(ax + sw, gt)
      g.lineTo(ax + sw, gt + 26)
      g.quadraticCurveTo(ax + sw / 2, gt + 58, ax, gt + 26)
      g.closePath()
      Art.paint(g, k % 2 ? "#b9b3cf" : "#b77f95", 4)
    }

    // ガラスとドアの枠
    g.fillStyle = "rgba(225,240,255,0.07)"
    g.fillRect(gx0, gt, gw, gh)
    g.fillStyle = "rgba(255,255,255,0.09)"
    for (const lx of [cx - leaf, cx]) {
      g.beginPath()
      g.moveTo(lx + leaf * 0.12, gt + gh * 0.56)
      g.lineTo(lx + leaf * 0.62, gt + gh * 0.36)
      g.lineTo(lx + leaf * 0.62, gt + gh * 0.43)
      g.lineTo(lx + leaf * 0.12, gt + gh * 0.63)
      g.closePath()
      g.fill()
    }
    Art.style(1.8, 4.5, "#3b2a22")
    for (const lx of [cx - leaf, cx]) {
      g.strokeStyle = "rgba(59,42,34,0.7)"
      g.lineWidth = 3.5
      g.strokeRect(lx + 2, gt, leaf - 4, gh)
      g.strokeStyle = "rgba(255,255,255,0.35)"
      g.lineWidth = 2
      g.strokeRect(lx + 6, gt, leaf - 12, gh)
      Art.rrect(g, lx, gt - 6, leaf, 26, 5, "#cdbfae", 321 + lx, 4)
      Art.rrect(g, lx, gb - 38, leaf, 32, 8, "#c4b09a", 322 + lx, 4)
    }
    // 「自動ドア」のシールと、手書きの「（手動）」
    const sy = gt + gh * 0.2
    const sh = 46
    const sw2 = leaf * 0.8
    for (const lx of [cx - leaf, cx]) {
      Art.rrect(g, lx + (leaf - sw2) / 2, sy, sw2, sh, 9, "#58a89f", 330 + lx, 4)
      g.fillStyle = "#f2f7f4"
      g.textAlign = "center"
      g.textBaseline = "middle"
      HG.draw.fitText(g, s(lang, "sign.auto"), lx + leaf / 2, sy + sh / 2 + 2, sw2 - 20, 30, { weight: 900, family: "round" })
    }
    const nw = (gw * 0.235) / 0.88
    const nh = 66
    g.save()
    g.translate(cx - leaf / 2, sy + sh + 10 + nh / 2)
    g.rotate(-0.045)
    Art.rrect(g, -nw / 2, -nh / 2, nw, nh, 3, "#efe6c9", 340, 3.5)
    g.fillStyle = "#3b2a22"
    HG.draw.fitText(g, s(lang, "sign.manual"), 0, 3, nw - 20, 44, { weight: 900, family: "round" })
    g.fillStyle = "rgba(232,200,110,0.9)"
    g.fillRect(-nw * 0.4, -nh / 2 - 8, 36, 15)
    g.fillRect(nw * 0.26, -nh / 2 - 8, 36, 15)
    g.restore()

    // 店の中の枠（あかりは消えている）
    Art.style(2, 5, "#3b2a22")
    g.fillStyle = "#9c8a86"
    g.fillRect(x0, y0, w, beam - 4)
    g.fillRect(x0, gb, w, floor)
    Art.rrect(g, cx - leaf - 6, gt, 10, gh, 3, "#b9a692", 350, 3)
    Art.rrect(g, cx + leaf - 4, gt, 10, gh, 3, "#b9a692", 351, 3)
    Art.rrect(g, x0 - 10, gt - 6, post + 12, gh + 12, 5, "#a98866", 352)
    Art.rrect(g, gx1 - 2, gt - 6, post + 12, gh + 12, 5, "#a98866", 353)
    Art.rrect(g, x0 - 10, y0 - 10, w + 20, beam + 12, 8, "#ae8d6a", 354)
    Art.rrect(g, x0 - 10, gb - 5, w + 20, 18, 6, "#a9a2a6", 355)
    g.fillStyle = "#b89f80"
    g.fillRect(x0, gb + 13, w, floor)
    g.font = font(22, 800)
    const sensor = s(lang, "sign.sensor")
    const sbw = g.measureText(sensor).width + 70
    Art.rrect(g, cx - sbw / 2, y0 + 12, sbw, beam - 22, 14, "#cfc6d6", 356, 4)
    g.fillStyle = "#8f8799"
    g.beginPath()
    g.arc(cx - sbw / 2 + 26, y0 + 12 + (beam - 22) / 2, 9, 0, TAU)
    g.fill()
    g.fillStyle = "#3b2a22"
    g.textAlign = "left"
    g.textBaseline = "middle"
    g.fillText(sensor, cx - sbw / 2 + 46, y0 + 13 + (beam - 22) / 2)
    // 「本日は閉店しました」の札
    const plate = s(lang, "card.closed")
    g.font = font(30, 800)
    const pw = g.measureText(plate).width + 56
    Art.wline(g, cx - pw * 0.3, gt, cx - pw * 0.3, gt + 34, 360, 3.5, "#3b2a22")
    Art.wline(g, cx + pw * 0.3, gt, cx + pw * 0.3, gt + 34, 361, 3.5, "#3b2a22")
    Art.rrect(g, cx - pw / 2, gt + 30, pw, 62, 12, "#f3ead6", 362, 4.5)
    g.fillStyle = "#3b2a22"
    g.textAlign = "center"
    g.fillText(plate, cx, gt + 63)

    // 跡
    const prints = r.prints || []
    const P = Art.pose()
    if (prints.length === 0) {
      g.fillStyle = "rgba(255,255,255,0.92)"
      for (const [px, py, pr] of [[cx + leaf * 0.5, gt + gh * 0.5, 34], [cx - leaf * 0.42, gt + gh * 0.68, 22]]) {
        g.beginPath()
        g.moveTo(px, py - pr * 2)
        g.quadraticCurveTo(px, py, px + pr * 1.4, py)
        g.quadraticCurveTo(px, py, px, py + pr * 2)
        g.quadraticCurveTo(px, py, px - pr * 1.4, py)
        g.quadraticCurveTo(px, py, px, py - pr * 2)
        g.fill()
      }
      g.font = font(34, 800)
      g.textAlign = "center"
      g.fillText(s(lang, "card.clean"), cx, gt + gh * 0.84)
    }
    for (let i = 0; i < prints.length; i++) {
      const p = prints[i]
      const fade = Art.printFade(i, prints.length)
      const ph = HF * (p.s || 1)
      const cw = Math.ceil(ph * 1.3)
      const ch = Math.ceil(ph * 1.02 + 10)
      const cv = document.createElement("canvas")
      cv.width = cw
      cv.height = ch
      const c = cv.getContext("2d")
      const look = Art.look(p.k === "spread" ? "runner" : p.k, p.a || 0, p.b || 0)
      Art.printPose(P, p.k, ph, look)
      P.x = cw / 2
      P.y = ch - 5
      Art.figure(c, P)
      const px = gx0 + gw * p.x - cw / 2
      const py = gy - ch + 5
      // くもった光のにじみ
      g.globalAlpha = 0.16 * fade
      for (const e of [16, 9]) g.drawImage(cv, px - e, py - e, cw + e * 2, ch + e * 2)
      g.globalAlpha = 0.95 * fade
      g.drawImage(cv, px, py)
      // 新しい跡は重ねて描いて、はっきり見せる
      if (fade > 0.8) g.drawImage(cv, px, py)
      g.globalAlpha = 1
    }
    for (const t of tagLayout(prints)) Art.tag(g, t.x, t.y, TAG_R, t.n, 1)
    g.fillStyle = "rgba(255,255,255,0.92)"
    g.font = font(26, 800)
    g.textAlign = "right"
    g.textBaseline = "alphabetic"
    g.fillText("games.hayaa.jp", x0 + w - 18, y0 + h - 16)
    g.restore()
    g.strokeStyle = "#2b211c"
    g.lineWidth = 4
    g.strokeRect(x0, y0, w, h)
  }

  function render(r, { lang }) {
    const cv = document.createElement("canvas")
    cv.width = W
    cv.height = H
    const g = cv.getContext("2d")
    g.lineJoin = "round"
    g.lineCap = "round"
    g.fillStyle = "#fbf6ec"
    g.fillRect(0, 0, W, H)

    // 見出し
    g.textBaseline = "alphabetic"
    g.textAlign = "left"
    g.fillStyle = "#8d7f77"
    g.font = font(28, 700)
    g.fillText(s(lang, "card.report"), 56, 60)
    g.fillStyle = INK
    HG.draw.fitText(g, s(lang, "title"), 56, 132, 600, 64, { weight: 900, family: "round" })
    g.textAlign = "right"
    g.font = font(30, 700)
    g.fillText(dateText(r, lang), 1024, 84)
    g.fillStyle = "#8d7f77"
    g.fillText(s(lang, "card.hours"), 1024, 128)

    photo(g, r, lang)

    // 自動で遊んだ回（確かめるための指定 ?bot=）の結果には、印を付ける
    if (r.auto) {
      g.save()
      g.font = font(30, 900)
      g.textAlign = "center"
      g.textBaseline = "middle"
      const aw = g.measureText("AUTO").width + 36
      g.fillStyle = "rgba(43,33,28,0.86)"
      Art.rrectPath(g, 1024 - aw - 4, 176, aw, 48, 24, 902)
      g.fill()
      g.fillStyle = "#fffaf0"
      g.fillText("AUTO", 1024 - aw / 2 - 4, 201)
      g.restore()
    }

    // 激突の数と判定
    g.textAlign = "left"
    g.textBaseline = "alphabetic"
    g.fillStyle = INK
    g.font = font(48, 800)
    const label = s(lang, "card.bonk")
    g.fillText(label, 56, 1066)
    const lw = g.measureText(label).width
    g.fillStyle = RED
    g.font = font(220, 900)
    const num = String(r.bonks)
    g.fillText(num, 56 + lw + 22, 1076)
    const nw = g.measureText(num).width
    g.fillStyle = INK
    g.font = font(48, 800)
    g.fillText(s(lang, "card.nin"), 56 + lw + 22 + nw + 14, 1066)
    Art.stamp(g, 876, 1028, 134, s(lang, "card.judge"), stampLabel(r, lang), 0.14, 1, false)

    // 数字の 1 行
    const facts = [s(lang, "card.came", { n: r.entered })]
    if (r.awkward) facts.push(s(lang, "card.awk", { n: r.awkward }))
    if (r.pinches) facts.push(s(lang, "card.pinch", { n: r.pinches }))
    facts.push(s(lang, "card.temp", { n: Number(r.temp).toFixed(1) }))
    if (r.pigeons) facts.push(s(lang, "card.pigeon", { n: r.pigeons }))
    g.fillStyle = INK
    g.textBaseline = "middle"
    const sep = s(lang, "card.sep")
    if (facts.length <= 3) HG.draw.fitText(g, facts.join(sep), 56, 1128, 650, 30, { weight: 700, family: "round", min: 20 })
    else {
      // 4 つ以上あるときは 2 行に分ける（1 行に詰めると、スマホでは読めない大きさになる）
      const cut = Math.ceil(facts.length / 2)
      HG.draw.fitText(g, facts.slice(0, cut).join(sep), 56, 1094, 650, 27, { weight: 700, family: "round", min: 20 })
      HG.draw.fitText(g, facts.slice(cut).join(sep), 56, 1127, 650, 27, { weight: 700, family: "round", min: 20 })
    }

    // お客様の声
    const [voice, by] = voiceText(r, lang)
    g.save()
    g.translate(540, 1208)
    g.rotate(-0.012)
    g.fillStyle = "rgba(74,51,42,0.16)"
    g.fillRect(-478, -38, 964, 88)
    g.fillStyle = "#fff3bd"
    g.fillRect(-484, -44, 964, 88)
    g.fillStyle = RED
    g.font = font(21, 800)
    const tagText = s(lang, "card.voice")
    const tw = g.measureText(tagText).width + 28
    HG.draw.roundRect(g, -470, -62, tw, 36, 8)
    g.fill()
    g.fillStyle = "#ffffff"
    g.textAlign = "left"
    g.fillText(tagText, -456, -43)
    g.fillStyle = INK
    const quote = s(lang, "card.quote", { voice, by })
    HG.draw.fitText(g, quote, -456, 6, 916, 30, { weight: 700, family: "round", min: 16 })
    g.restore()

    // 下の帯
    g.fillStyle = "#2b211c"
    g.fillRect(0, 1270, W, 60)
    g.fillStyle = "#ffffff"
    g.textBaseline = "middle"
    g.textAlign = "left"
    HG.draw.fitText(g, s(lang, "card.foot"), 56, 1301, 330, 23, { weight: 700, family: "round", min: 12 })
    g.textAlign = "right"
    g.font = font(23, 700)
    const tag = s(lang, "card.tag")
    g.fillText(tag, 1024, 1301)
    const tagW = g.measureText(tag).width
    g.font = font(27, 900)
    g.fillText("games.hayaa.jp/games/auto-door", 1024 - tagW - 22, 1301)
    return cv
  }

  const HOLE = { "yaya-ana": 1, "hobo-ana": 1, reizouko: 1, reitouko: 1, ana: 1 }

  // 投稿の文。0 番はその日の結果にいちばん合う決まり文句、1 番からは「その日に本当に起きたこと」をひとこと添えたもの。
  // 同じ激突の人数でも、人によって違う文になるようにする
  function sentenceValues(r, lang) {
    return {
      n: r.bonks,
      t: r.temp,
      p: r.pigeons,
      k: r.awkward,
      w: Math.round(r.waited),
      g: r.gaveUp,
      c: r.pinches,
      // 英語は、人数で言い方が変わる（1 person / 2 people、0 人のときは Nobody）
      people: lang === "en" ? (r.bonks === 1 ? "1 person" : `${r.bonks} people`) : r.bonks,
      only: lang === "en" ? (r.bonks === 0 ? "Nobody" : r.bonks === 1 ? "Only 1 person" : `Only ${r.bonks} people`) : r.bonks,
      times: lang === "en" ? (r.pinches === 1 ? "once" : r.pinches === 2 ? "twice" : `${r.pinches} times`) : r.pinches,
      stamp: stampLabel(r, lang).replace(/\n(?=[（(])/g, s(lang, "stamp.joinParen")).replace(/\n/g, s(lang, "stamp.join")),
    }
  }

  // ふつうの判定（めずらしくないもの）。このときだけ、判定の名前よりハトの話を先に出す
  const PLAIN = { shudou: 1, "hobo-jidou": 1, "yaya-kabe": 1, "hobo-kabe": 1 }

  function mainSentence(r, lang, values) {
    if (r.verdict === "kabe") return s(lang, "say.d", values)
    if (HOLE[r.verdict]) return s(lang, "say.e", values)
    if (r.verdict === "honmono") return s(lang, "say.c", values)
    if (r.pigeons > 0 && PLAIN[r.verdict]) {
      // 激突が 0 人のときは「0人ぶつかりました」とは言わず、「激突0人。」の形にする
      if (r.bonks === 0) return s(lang, "say.base0", values) + s(lang, "say.sep") + s(lang, r.pigeons > 1 ? "say.x.pigeons" : "say.x.pigeon", values)
      return s(lang, "say.b", values)
    }
    return s(lang, r.bonks === 0 ? "say.a0" : "say.a", values)
  }

  // その日に起きたことから作れる「ひとこと」の一覧（起きていないことは言わない）
  function clauses(r) {
    const f = r.flags || []
    const list = []
    if (f.includes("kounin")) list.push("kounin")
    if (f.includes("runner-print")) list.push("runner")
    if (r.pigeons > 1) list.push("pigeons")
    else if (r.pigeons === 1) list.push("pigeon")
    if (r.waited >= 3) list.push("granny")
    if (r.awkward > 1) list.push("awks")
    else if (r.awkward === 1) list.push("awk")
    if (f.includes("mirror-used")) list.push("mirror")
    if (f.includes("boxes")) list.push("boxes")
    if (r.pinches > 0) list.push("pinch")
    if (r.gaveUp > 0) list.push("gaveup")
    if (r.temp < 10) list.push("cold")
    list.push("stamp", "ignored")
    return list
  }

  function sentences(r, lang) {
    const values = sentenceValues(r, lang)
    const first = mainSentence(r, lang, values)
    const base = s(lang, r.bonks === 0 ? "say.base0" : "say.base", values)
    const out = [first]
    for (const id of clauses(r)) {
      // 最初の文がもう判定を言っているときは、判定のひとことは出さない
      if (id === "stamp" && first.includes(values.stamp)) continue
      const text = base + s(lang, "say.sep") + s(lang, `say.x.${id}`, values)
      if (!out.includes(text)) out.push(text)
      if (out.length >= 6) break
    }
    return out
  }

  function sentence(r, lang, n) {
    const list = sentences(r, lang)
    return list[(n || 0) % list.length]
  }

  function sentenceCount(r, lang) {
    return sentences(r, lang).length
  }

  // 結果ごとのシェア用ページがあるときだけ、その code（判定の id）を返す
  function code(r) {
    const codes = (HG.config.game && HG.config.game.shareCodes) || []
    return codes.includes(r.verdict) ? r.verdict : ""
  }

  return { render, sentence, sentenceCount, code, tagLayout, TAG_R }
})()

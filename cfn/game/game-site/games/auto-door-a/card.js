"use strict"

// 結果の画像（勤務報告書）と、投稿の文。どちらも result だけから決まる。
const Card = (() => {
  const A = DoorArt
  const C = A.C
  const INK = "#16181d"
  const GREY = "#7b766c"
  const PAPER = "#f6f1e4"
  const RED = "#e23b25"
  const HOLE = { "yaya-ana": 1, "hobo-ana": 1, reizouko: 1, reitouko: 1, ana: 1 }
  const MGR = { kabe: 1, kaiten: 1, ana: 1, hanbiraki: 1, hato: 1, reitouko: 1 }
  const WEEK_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
  const MONTH_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

  // 言葉を指定して文を引く（画像は、表示中の言葉と別の言葉で作られることがある）
  const tr = (lang, key, vals) => {
    const table = (typeof STR !== "undefined" && (STR[lang] || STR.ja)) || {}
    const text = key in table ? table[key] : (STR.ja && STR.ja[key]) || key
    return vals ? String(text).replace(/\{(\w+)\}/g, (m, k) => (k in vals ? vals[k] : m)) : text
  }
  const temp = (r) => (Math.round(r.temp * 10) / 10).toFixed(1).replace(/\.0$/, "")
  const stampName = (r, lang) => tr(lang, "st." + r.verdict).replace(/\n/g, lang === "en" ? " " : "")

  function sentence(r, lang) {
    const vals = { n: r.bonks, t: temp(r), stamp: stampName(r, lang) }
    let key = "sh.A"
    if (r.bonks === 0) key = "sh.C"
    else if (r.verdict === "kabe") key = "sh.D"
    else if (HOLE[r.verdict]) key = "sh.E"
    else if (r.pigeons > 0) key = "sh.B"
    return tr(lang, key, vals)
  }

  function photo(ctx, r, lang) {
    const X = 56
    const Y = 170
    const W = 968
    const H = 710
    ctx.save()
    ctx.beginPath()
    ctx.rect(X, Y, W, H)
    ctx.clip()
    // 店の中（明かりを落としたあと）
    ctx.fillStyle = "#2a3350"
    ctx.fillRect(X, Y, W, H)
    const gx0 = X + 62
    const gx1 = X + W - 62
    const gy0 = Y + 78
    const gy1 = Y + H - 46
    const gh = gy1 - gy0
    const fw = gx1 - gx0
    const cx = X + W / 2
    const half = fw / 2
    const q = (fw * 0.26) / 0.88
    // 夜の通り
    ctx.fillStyle = "#131c3a"
    ctx.fillRect(gx0, gy0, fw, gh)
    ctx.fillStyle = "#1a264c"
    ctx.fillRect(gx0, gy0 + gh * 0.2, fw, gh * 0.22)
    ctx.fillStyle = "#f6ecd6"
    A.dot(ctx, gx0 + fw * 0.8, gy0 + gh * 0.09, 22)
    ctx.fillStyle = "#131c3a"
    A.dot(ctx, gx0 + fw * 0.8 + 11, gy0 + gh * 0.09 - 6, 19)
    const rng = HG.rng(20270104)
    const base = gy0 + gh * 0.405
    let bx = -0.02
    while (bx < 1) {
      const w = rng.range(0.09, 0.17)
      const h = rng.range(0.14, 0.3) * gh
      ctx.fillStyle = "#212e58"
      ctx.fillRect(gx0 + bx * fw, base - h, w * fw, h + 1)
      ctx.fillStyle = "#f7da8c"
      const cols = Math.max(2, Math.floor((w * fw) / 24))
      const rows = Math.max(1, Math.floor(h / 30))
      for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) if (rng.chance(0.42)) ctx.fillRect(gx0 + bx * fw + ((j + 0.5) / cols) * w * fw - 5, base - h + 14 + i * 30, 10, 13)
      bx += w + rng.range(0, 0.02)
    }
    ctx.fillStyle = "#3c4b79"
    ctx.fillRect(gx0, base, fw, gh * 0.06)
    ctx.fillStyle = "#25325c"
    ctx.fillRect(gx0, gy0 + gh * 0.46, fw, gh * 0.17)
    ctx.fillStyle = "#425383"
    ctx.fillRect(gx0, gy0 + gh * 0.63, fw, gh * 0.37)
    ctx.fillStyle = "#7080aa"
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath()
      ctx.moveTo(cx + (i - 0.3) * half * 0.115, gy0 + gh * 0.475)
      ctx.lineTo(cx + (i + 0.3) * half * 0.115, gy0 + gh * 0.475)
      ctx.lineTo(cx + (i + 0.3) * half * 0.15, gy0 + gh * 0.615)
      ctx.lineTo(cx + (i - 0.3) * half * 0.15, gy0 + gh * 0.615)
      ctx.fill()
    }
    // 街灯
    for (let s = -1; s <= 1; s += 2) {
      const lx = cx + s * half * 0.74
      const ly = gy0 + gh * 0.455
      ctx.fillStyle = "#2b3c6e"
      ctx.fillRect(lx - 3, ly - gh * 0.2, 6, gh * 0.2)
      ctx.fillRect(lx - (s > 0 ? 18 : 0), ly - gh * 0.2, 18, 6)
      ctx.fillStyle = "#f7da8c"
      ctx.globalAlpha = 0.16
      A.dot(ctx, lx - s * 15, ly - gh * 0.2 + 8, 50)
      ctx.globalAlpha = 0.3
      A.dot(ctx, lx - s * 15, ly - gh * 0.2 + 8, 24)
      ctx.globalAlpha = 1
      A.dot(ctx, lx - s * 15, ly - gh * 0.2 + 8, 9)
    }
    // ガラス
    ctx.fillStyle = "rgba(255,255,255,0.05)"
    ctx.fillRect(gx0, gy0, fw, gh)
    ctx.fillStyle = "rgba(255,255,255,0.06)"
    for (const [x0, w] of [[gx0, half - q], [cx - q, q], [cx, q], [cx + q, half - q]]) {
      ctx.beginPath()
      ctx.moveTo(x0 + w * 0.62, gy0)
      ctx.lineTo(x0 + w * 0.88, gy0)
      ctx.lineTo(x0 + w * 0.4, gy0 + gh * 0.62)
      ctx.lineTo(x0 + w * 0.14, gy0 + gh * 0.62)
      ctx.fill()
    }
    // 手形（白く、まわりが少し曇っている）
    const fig = gh * 0.62
    const k = fig / 100
    const feet = gy1 - gh * 0.03
    const prints = r.prints || []
    for (const p of prints) {
      const s = A.printSprite(p, k, null)
      const px = cx + (p.x * 2 - 1) * half
      ctx.globalAlpha = 0.085
      for (let i = 0; i < 8; i++) ctx.drawImage(s.canvas, px - s.ox + Math.cos((i * Math.PI) / 4) * 9, feet - s.oy + Math.sin((i * Math.PI) / 4) * 9)
      ctx.globalAlpha = 0.68
      ctx.drawImage(s.canvas, px - s.ox, feet - s.oy)
      ctx.globalAlpha = 1
    }
    // ステッカーとメモ
    A.sticker(ctx, cx - q * 0.5, gy0 + gh * 0.115, q * 0.8, tr(lang, "sign.sticker"))
    A.sticker(ctx, cx + q * 0.5, gy0 + gh * 0.115, q * 0.8, tr(lang, "sign.sticker"))
    A.note(ctx, cx - q * 0.5, gy0 + gh * 0.115 + q * 0.37, q * 0.88, tr(lang, "sign.note"), -0.055)
    // 閉店の札（右の戸に掛かっている）
    const plateW = q * 0.86
    const plateX = cx + q * 0.5
    const plateY = gy0 + gh * 0.3
    ctx.strokeStyle = "#c9cfdd"
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(plateX - plateW * 0.3, plateY - 30)
    ctx.lineTo(plateX, plateY - 66)
    ctx.lineTo(plateX + plateW * 0.3, plateY - 30)
    ctx.stroke()
    ctx.fillStyle = PAPER
    A.rr(ctx, plateX - plateW / 2, plateY - 32, plateW, 64, 8)
    ctx.fillStyle = C.navy
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    HG.draw.fitText(ctx, tr(lang, "card.closed"), plateX, plateY + 2, plateW - 26, 25, { weight: 800 })
    // 番号札
    for (const p of prints) {
      const side = p.n % 2 ? -1 : 1
      const px = cx + (p.x * 2 - 1) * half + side * 17 * (k / 2.05)
      A.tag(ctx, px, feet - fig * (0.25 + (p.n % 3) * 0.075), 23, p.n)
    }
    if (!prints.length) {
      // ぴかぴかのガラス
      ctx.fillStyle = "#ffffff"
      for (const [sx, sy, sr] of [[cx - q * 0.45, gy0 + gh * 0.56, 30], [cx + q * 0.62, gy0 + gh * 0.72, 20]]) {
        ctx.beginPath()
        ctx.moveTo(sx, sy - sr)
        ctx.quadraticCurveTo(sx, sy, sx + sr, sy)
        ctx.quadraticCurveTo(sx, sy, sx, sy + sr)
        ctx.quadraticCurveTo(sx, sy, sx - sr, sy)
        ctx.quadraticCurveTo(sx, sy, sx, sy - sr)
        ctx.fill()
      }
      ctx.globalAlpha = 0.92
      ctx.font = HG.draw.font(34, 800)
      ctx.textAlign = "center"
      ctx.fillText(tr(lang, "card.clean"), cx, gy0 + gh * 0.86)
      ctx.globalAlpha = 1
    }
    // 枠
    ctx.fillStyle = "#0e1630"
    ctx.fillRect(gx0 - 12, gy0 - 62, fw + 24, 62)
    ctx.fillRect(gx0 - 12, gy0, 12, gh + 12)
    ctx.fillRect(gx1, gy0, 12, gh + 12)
    ctx.fillRect(gx0 - 12, gy1, fw + 24, 12)
    for (const x of [cx - q, cx, cx + q]) ctx.fillRect(x - 5, gy0, 10, gh)
    ctx.fillRect(cx - q, gy0, q * 2, 7)
    ctx.fillRect(cx - q, gy1 - 9, q * 2, 9)
    // センサーの箱
    const bw = 360
    ctx.fillStyle = "#cfc9ba"
    A.rr(ctx, cx - bw / 2, gy0 - 51, bw, 40, 12)
    ctx.fillStyle = "#8d94a6"
    A.dot(ctx, cx - bw / 2 + 25, gy0 - 31, 8)
    ctx.fillStyle = C.navy
    ctx.textAlign = "left"
    HG.draw.fitText(ctx, tr(lang, "sign.sensor"), cx - bw / 2 + 46, gy0 - 30, bw - 64, 25, { weight: 700 })
    // 床
    ctx.fillStyle = "#3a4261"
    ctx.fillRect(X, gy1 + 12, W, H)
    // 切り抜かれても、住所が残るように
    ctx.fillStyle = "#ffffff"
    ctx.globalAlpha = 0.92
    ctx.textAlign = "right"
    ctx.textBaseline = "alphabetic"
    ctx.font = HG.draw.font(24, 700)
    ctx.fillText("games.hayaa.jp", X + W - 18, Y + H - 13)
    ctx.globalAlpha = 1
    ctx.restore()
    ctx.strokeStyle = INK
    ctx.lineWidth = 3
    ctx.strokeRect(X, Y, W, H)
  }

  function render(r, o) {
    const lang = (o && o.lang) || "ja"
    const en = lang === "en"
    const c = document.createElement("canvas")
    c.width = 1080
    c.height = 1350
    const ctx = c.getContext("2d")
    ctx.fillStyle = PAPER
    ctx.fillRect(0, 0, 1080, 1350)

    // 見出し
    ctx.textBaseline = "alphabetic"
    ctx.textAlign = "left"
    ctx.fillStyle = GREY
    ctx.font = HG.draw.font(28, 700)
    ctx.fillText(tr(lang, "card.report"), 56, 62)
    ctx.fillStyle = INK
    HG.draw.fitText(ctx, tr(lang, "card.title"), 56, 132, 600, 64, { weight: 900 })
    ctx.textAlign = "right"
    ctx.font = HG.draw.font(30, 700)
    let date = `${r.date}（${r.weekday}）`
    if (en && r.ymd) date = `${WEEK_EN[r.ymd[3]]} ${r.ymd[2]} ${MONTH_EN[r.ymd[1] - 1]} ${r.ymd[0]}`
    ctx.fillText(date, 1024, 86)
    ctx.fillStyle = GREY
    ctx.font = HG.draw.font(28, 700)
    ctx.fillText(tr(lang, "card.hours"), 1024, 130)
    ctx.fillStyle = INK
    ctx.fillRect(56, 150, 968, 4)

    photo(ctx, r, lang)

    // 数字の行
    ctx.textAlign = "left"
    ctx.fillStyle = INK
    ctx.font = HG.draw.font(en ? 40 : 46, 900)
    ctx.fillText(tr(lang, "card.bonk"), 60, 962)
    ctx.fillStyle = RED
    ctx.font = HG.draw.font(220, 900)
    const num = String(r.bonks)
    const nx = en ? 56 : 190
    const baseline = en ? 1150 : 1086
    if (en) ctx.font = HG.draw.font(170, 900)
    ctx.fillText(num, nx, en ? 1100 : baseline)
    const nw = ctx.measureText(num).width
    ctx.fillStyle = INK
    ctx.font = HG.draw.font(64, 900)
    ctx.fillText(tr(lang, "card.unit"), nx + nw + 14, 1082)
    // 判定のスタンプ
    A.stamp(ctx, 858, 996, 150, tr(lang, "st.head"), tr(lang, "st." + r.verdict).split("\n"), { color: RED })

    // 事実の 1 行
    const facts = [tr(lang, "card.entered", { n: r.entered })]
    if (r.awkward) facts.push(tr(lang, "card.awkward", { n: r.awkward }))
    if (r.pinches) facts.push(tr(lang, "card.pinch", { n: r.pinches }))
    facts.push(tr(lang, "card.temp", { t: temp(r) }))
    if (r.pigeons) facts.push(tr(lang, "card.pigeon", { n: r.pigeons }))
    ctx.fillStyle = INK
    ctx.fillRect(56, 1104, 968, 3)
    ctx.textAlign = "left"
    HG.draw.fitText(ctx, facts.join(en ? "  /  " : " ／ "), 56, 1146, 968, 31, { weight: 700 })

    // お客様の声
    const key = r.voice || "normal"
    const line = key === "mgr" ? tr(lang, "ln." + r.verdict, { presses: r.presses, temp: temp(r) }) : tr(lang, "vo." + key)
    const by = tr(lang, "by." + key)
    ctx.save()
    ctx.translate(540, 1210)
    ctx.rotate(-0.012)
    ctx.fillStyle = "rgba(22,24,29,0.13)"
    ctx.fillRect(-478, -38, 964, 88)
    ctx.fillStyle = "#fffdf6"
    ctx.fillRect(-484, -44, 964, 88)
    ctx.fillStyle = INK
    ctx.fillRect(-484, -44, en ? 222 : 188, 88)
    ctx.fillStyle = "#fffdf6"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    HG.draw.fitText(ctx, tr(lang, "card.voice"), -484 + (en ? 111 : 94), 2, en ? 196 : 164, 28, { weight: 800 })
    ctx.fillStyle = INK
    ctx.textAlign = "left"
    const left = -484 + (en ? 222 : 188) + 22
    const room = 480 - left - 20
    ctx.font = HG.draw.font(27, 700)
    const sign = en ? ` (${by})` : `（${by}）`
    const bw = ctx.measureText(sign).width
    HG.draw.fitText(ctx, (en ? `"${line}"` : `「${line}」`) + "", left, 2, room - bw - 6, 29, { weight: 700, min: 16 })
    ctx.fillStyle = GREY
    ctx.textAlign = "right"
    ctx.font = HG.draw.font(24, 700)
    ctx.fillText(sign, 462, 4)
    ctx.restore()

    // 下の帯
    ctx.fillStyle = INK
    ctx.fillRect(0, 1270, 1080, 80)
    ctx.fillStyle = "#ffffff"
    ctx.textBaseline = "middle"
    ctx.textAlign = "left"
    HG.draw.fitText(ctx, tr(lang, "card.foot"), 40, 1311, 380, 25, { weight: 700 })
    ctx.textAlign = "right"
    ctx.font = HG.draw.font(24, 700)
    const tagText = tr(lang, "card.tag")
    ctx.fillText(tagText, 1040, 1311)
    const tw = ctx.measureText(tagText).width
    ctx.font = HG.draw.font(29, 900)
    ctx.fillText("games.hayaa.jp/games/auto-door", 1040 - tw - 22, 1311)
    return c
  }

  return { render, sentence, code: (r) => r.verdict || "" }
})()

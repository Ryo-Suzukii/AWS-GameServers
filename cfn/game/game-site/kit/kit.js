"use strict"

// このサイトのゲームが共通で使う部品。build.py が各ゲームの HTML に埋め込む。
// X などのアプリ内ブラウザで開かれる前提で、画面の高さ・文字の拡大・音・保存・シェアの差を吸収する。
// 使い方は doc/site.md の「共通部品」を参照。
const HG = (() => {
  const doc = document
  const root = doc.documentElement
  const ua = navigator.userAgent || ""

  // ---------------------------------------------------------------------------
  // 設定（build.py が <script type="application/json" id="hg-config"> に入れる）
  // ---------------------------------------------------------------------------
  const config = (() => {
    try {
      return JSON.parse(doc.getElementById("hg-config").textContent)
    } catch {
      return {}
    }
  })()
  const gameId = (config.game && config.game.id) || "site"

  const params = new URLSearchParams(location.search)

  const env = {
    ios: /iP(hone|ad|od)/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
    android: /Android/.test(ua),
    touch: "ontouchstart" in window || navigator.maxTouchPoints > 0,
    // アプリ内ブラウザ（X、LINE、Instagram、Facebook）。判定できないアプリもあるので、壊れていると分かっている機能を隠す用途にだけ使う
    inApp: /Twitter|Line\/|Instagram|FBAN|FBAV/i.test(ua),
    // iPhone の X アプリの中。ファイルの保存ができず、画面の下の端に投稿のボタンの帯が重なる
    xIos: /Twitter for (iPhone|iPad)/i.test(ua),
    reducedMotion: typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches,
  }

  // ---------------------------------------------------------------------------
  // 保存（アプリ内ブラウザでは消えたり使えなかったりするので、失敗しても動き続ける）
  // ---------------------------------------------------------------------------
  const store = (() => {
    const memory = new Map()
    const key = (name) => `hg:${gameId}:${name}`
    return {
      get(name, fallback = null) {
        try {
          const raw = localStorage.getItem(key(name))
          if (raw !== null) return JSON.parse(raw)
        } catch {
          // 読めないときはメモリ上の値を使う
        }
        return memory.has(name) ? memory.get(name) : fallback
      },
      set(name, value) {
        memory.set(name, value)
        try {
          localStorage.setItem(key(name), JSON.stringify(value))
        } catch {
          // 保存できなくても遊べるようにする
        }
      },
    }
  })()

  // 文の中の単語の切れ目を調べる道具（使えるブラウザだけ。言葉を切り替えたら作り直す）
  let segmenter

  // ---------------------------------------------------------------------------
  // 言語（?lang= > 前回の選択 > ブラウザの設定）
  // ---------------------------------------------------------------------------
  const i18n = (() => {
    const supported = (config.game && config.game.langs) || ["ja"]
    const fromBrowser = () => {
      for (const tag of navigator.languages || [navigator.language || ""]) {
        const lower = tag.toLowerCase()
        const code = /^zh-(tw|hk|mo|hant)/.test(lower) ? "zh" : lower.split("-")[0]
        if (supported.includes(code)) return code
      }
      // 日本語でも繁体字でもなければ、英語があれば英語にする
      return supported.includes("en") ? "en" : supported[0]
    }
    const pick = (code) => (supported.includes(code) ? code : null)
    let lang = pick(params.get("lang")) || pick(store.get("lang")) || fromBrowser()
    let tables = {}
    const apply = () => {
      root.lang = lang === "zh" ? "zh-Hant" : lang
    }
    apply()
    return {
      supported,
      get lang() {
        return lang
      },
      set(code) {
        if (!pick(code)) return
        lang = code
        store.set("lang", code)
        apply()
        segmenter = undefined
      },
      // tables = { ja: {key: "..."}, en: {...} }
      define(t) {
        tables = t
      },
      // t("key", {n: 3}) → 文中の {n} を置き換える。その言語に無ければ最初の言語の文を使う
      t(name, values) {
        const text = (tables[lang] && tables[lang][name]) ?? (tables[supported[0]] && tables[supported[0]][name]) ?? name
        return values ? String(text).replace(/\{(\w+)\}/g, (m, k) => (k in values ? values[k] : m)) : text
      },
    }
  })()

  // ---------------------------------------------------------------------------
  // 画面の大きさ
  //   アプリ内ブラウザでは 100vh / 100dvh が実際の表示範囲とずれることがあるので、実測した高さを --app-h に入れる。
  //   アプリ側の設定で文字だけが拡大されることもあるので、拡大率を実測して打ち消す（rem を基準にレイアウトする）。
  // ---------------------------------------------------------------------------
  const viewport = (() => {
    const listeners = new Set()
    let width = 0
    let height = 0

    const measureTextScale = () => {
      // DOM の文字幅と、文字の拡大の影響を受けない canvas の文字幅を比べる
      const probe = doc.createElement("span")
      probe.textContent = "mmmmmmmmmm"
      probe.style.cssText = "display:inline-block !important;position:absolute;left:-9999px;top:0;font:100px monospace;white-space:nowrap;visibility:hidden"
      doc.body.appendChild(probe)
      const domWidth = probe.getBoundingClientRect().width
      probe.remove()
      // 測れなかった（要素が表示されていない）ときは、分からないと答える
      if (!(domWidth > 0)) return null
      const ctx = doc.createElement("canvas").getContext("2d")
      ctx.font = "100px monospace"
      const canvasWidth = ctx.measureText("mmmmmmmmmm").width
      const scale = canvasWidth > 0 ? domWidth / canvasWidth : 1
      return scale > 1.04 || scale < 0.96 ? scale : 1
    }

    const apply = () => {
      const vv = window.visualViewport
      // 指で拡大している間は visualViewport が小さくなるので、拡大率を掛けて元の大きさに戻す
      // （拡大したまま遊び始めても、遊ぶ場面が半分の大きさにならないように）
      const zoom = vv && vv.scale > 0 ? vv.scale : 1
      const w = Math.round(vv ? vv.width * zoom : window.innerWidth)
      const h = Math.round(vv ? vv.height * zoom : window.innerHeight)
      if (w === width && h === height) return
      width = w
      height = h
      root.style.setProperty("--app-w", `${w}px`)
      root.style.setProperty("--app-h", `${h}px`)
      for (const fn of listeners) fn(w, h)
    }

    let textScale = 1
    const fixText = () => {
      if (!doc.body) return
      // 打ち消したあとの倍率を測り直すので、いったん元に戻してから測る
      const before = root.style.fontSize
      root.style.fontSize = ""
      const measured = measureTextScale()
      if (measured === null) {
        // 測れなかったときは、前の打ち消しをそのまま保つ
        root.style.fontSize = before
        return
      }
      textScale = measured
      // ブラウザの標準の文字サイズ（ふつうは 16px）を変えている場合は、rem で決めた文字だけが大きくなる。
      // ゲームの画面は文字の大きさを前提に組んであるので、ゲームのページではこれも打ち消す
      if (config.game) {
        // rem で決めた幅と px で決めた幅を比べる（アプリによる文字の拡大がかかっていても、両方に同じだけかかるので打ち消し合う）
        const width = (font) => {
          const probe = doc.createElement("span")
          probe.textContent = "mmmmmmmmmm"
          probe.style.cssText = `display:inline-block !important;position:absolute;left:-9999px;top:0;font:${font} monospace;white-space:nowrap;visibility:hidden`
          doc.body.appendChild(probe)
          const w = probe.getBoundingClientRect().width
          probe.remove()
          return w
        }
        const px = width("160px")
        const rem = width("10rem")
        const base = px > 0 && rem > 0 ? rem / px : 1
        if (base > 1.04 || base < 0.96) textScale *= base
      }
      if (textScale !== 1) root.style.fontSize = `${(100 / textScale).toFixed(2)}%`
    }

    const init = () => {
      // 画面の端の余白（--hg-top / --hg-bottom）は、ふだんは kit.css が端末の値（safe-area-inset）を入れる。
      // iPhone の X アプリの中では、ページがすでにステータスバーの下から始まるのに上の値が大きく返るので 0 にし、
      // 下は投稿のボタンの帯が重なるぶんを空ける
      if (env.xIos) {
        root.style.setProperty("--hg-top", "0px")
        root.style.setProperty("--hg-bottom", "64px")
      }
      fixText()
      apply()
    }

    if (doc.body) init()
    else doc.addEventListener("DOMContentLoaded", init)
    // アプリが読み込みのあとで文字の拡大を掛けることがあるので、少し待ってからも確かめる
    window.addEventListener("load", () => {
      fixText()
      setTimeout(fixText, 1500)
    })
    window.addEventListener("resize", apply)
    window.addEventListener("orientationchange", () => setTimeout(apply, 250))
    if (window.visualViewport) window.visualViewport.addEventListener("resize", apply)

    return {
      get width() {
        return width
      },
      get height() {
        return height
      },
      get textScale() {
        return textScale
      },
      onResize(fn) {
        listeners.add(fn)
        if (width) fn(width, height)
        return () => listeners.delete(fn)
      },
    }
  })()

  // ---------------------------------------------------------------------------
  // canvas（端末の画素密度に合わせる。密度 3 の端末でも 2 までにして描画の負荷を抑える）
  // ---------------------------------------------------------------------------
  function fitCanvas(canvas, maxDpr = 2) {
    const rect = canvas.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr)
    const w = Math.max(1, Math.round(rect.width * dpr))
    const h = Math.max(1, Math.round(rect.height * dpr))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    return { width: rect.width, height: rect.height, dpr }
  }

  // ---------------------------------------------------------------------------
  // 入力
  // ---------------------------------------------------------------------------
  const input = {
    // 遊んでいる間の、ブラウザ側の動き（スクロール、引っ張って更新、拡大、長押しメニュー、文字の選択）を止める
    guard(el) {
      el.style.touchAction = "none"
      el.style.userSelect = "none"
      el.style.webkitUserSelect = "none"
      el.style.webkitTouchCallout = "none"
      const stop = (e) => e.preventDefault()
      for (const type of ["contextmenu", "selectstart", "dragstart", "gesturestart", "dblclick"]) el.addEventListener(type, stop)
      el.addEventListener("touchmove", stop, { passive: false })
    },
    // 押している指（やマウス）をすべて覚えておく。down は 1 本目が触れたとき、up は最後の 1 本が離れたときに呼ぶ
    // （持ち替えで、次の指が先に触れてから前の指を離しても、押しっぱなしの扱いが続く）。
    // move は、いちばん新しく触れた指の位置。座標は el の左上からの CSS ピクセル
    // accept(e) を渡すと、それが false を返した押し始めは無視する（ボタンやリンクの上を除く、など）
    pointer(el, { down, move, up, accept }) {
      const active = new Set()
      let lead = null
      const point = (e) => {
        const rect = el.getBoundingClientRect()
        return { x: e.clientX - rect.left, y: e.clientY - rect.top, id: e.pointerId, time: e.timeStamp }
      }
      el.addEventListener("pointerdown", (e) => {
        if (active.has(e.pointerId) || (e.pointerType === "mouse" && e.button !== 0)) return
        if (accept && !accept(e)) return
        const first = active.size === 0
        active.add(e.pointerId)
        lead = e.pointerId
        try {
          el.setPointerCapture(e.pointerId)
        } catch {
          // 取れなくても続ける
        }
        if (first) {
          if (down) down(point(e), e)
        } else if (move) move(point(e), e)
      })
      el.addEventListener("pointermove", (e) => {
        if (e.pointerId === lead && move) move(point(e), e)
      })
      const end = (e) => {
        if (!active.delete(e.pointerId)) return
        if (active.size === 0) {
          lead = null
          if (up) up(point(e), e)
        } else if (lead === e.pointerId) lead = [...active].pop()
      }
      // 指が el の外で離れても、押しっぱなしの扱いが残らないよう、画面全体でも受ける（電話の着信などでの中断も「離した」とみなす）
      for (const target of [el, window]) {
        target.addEventListener("pointerup", end)
        target.addEventListener("pointercancel", end)
      }
      el.addEventListener("lostpointercapture", end)
      const releaseAll = () => {
        if (active.size === 0) return
        const id = lead
        active.clear()
        lead = null
        if (up) up({ x: 0, y: 0, id, time: performance.now() }, null)
      }
      window.addEventListener("blur", releaseAll)
      doc.addEventListener("visibilitychange", () => {
        if (doc.hidden) releaseAll()
      })
    },
  }

  // ---------------------------------------------------------------------------
  // ループ（端末ごとに毎秒 30〜120 回とばらつくので、経過時間で進める）
  //   update(dt) は固定の刻みで呼び、render(alpha) は画面の更新ごとに 1 回呼ぶ。
  //   タブが裏に回ったら止め、戻ったら再開する。
  // ---------------------------------------------------------------------------
  function loop({ update, render, step = 1 / 60, maxFrame = 0.1 }) {
    let running = false
    let last = 0
    let acc = 0
    let frame = 0
    const tick = (now) => {
      if (!running) return
      frame = requestAnimationFrame(tick)
      const dt = Math.min((now - last) / 1000, maxFrame)
      last = now
      acc += dt
      // update の中で stop() されたら、残りの刻みは進めない
      while (acc >= step && running) {
        update(step)
        acc -= step
      }
      render(acc / step)
    }
    const api = {
      get running() {
        return running
      },
      start() {
        if (running) return
        running = true
        last = performance.now()
        acc = 0
        frame = requestAnimationFrame(tick)
      },
      stop() {
        running = false
        cancelAnimationFrame(frame)
      },
    }
    doc.addEventListener("visibilitychange", () => {
      if (!running) return
      if (doc.hidden) cancelAnimationFrame(frame)
      else {
        last = performance.now()
        frame = requestAnimationFrame(tick)
      }
    })
    return api
  }

  // ---------------------------------------------------------------------------
  // 乱数と日付（「今日のお題」は全員同じになるよう、日本時間の日付から作る）
  // ---------------------------------------------------------------------------
  function hash(text) {
    let h = 2166136261
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i)
      h = Math.imul(h, 16777619)
    }
    return h >>> 0
  }

  // 種が同じなら同じ並びになる乱数（mulberry32）
  function rng(seed) {
    let a = (typeof seed === "string" ? hash(seed) : seed) >>> 0
    const next = () => {
      a = (a + 0x6d2b79f5) >>> 0
      let t = a
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    next.range = (min, max) => min + next() * (max - min)
    next.int = (n) => Math.floor(next() * n)
    next.pick = (list) => list[Math.floor(next() * list.length)]
    next.chance = (p) => next() < p
    next.shuffle = (list) => {
      const out = list.slice()
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1))
        ;[out[i], out[j]] = [out[j], out[i]]
      }
      return out
    }
    return next
  }

  const JST_OFFSET = 9 * 3600 * 1000
  const day = {
    // 日本時間で数えた通し日数（端末の時刻帯に左右されない）
    number(date = new Date()) {
      return Math.floor((date.getTime() + JST_OFFSET) / 86400000)
    },
    // 日本時間の日付と時刻 { y, m, d, w, h, min }（w は 0 = 日曜）
    parts(date = new Date()) {
      const t = new Date(date.getTime() + JST_OFFSET)
      return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), w: t.getUTCDay(), h: t.getUTCHours(), min: t.getUTCMinutes() }
    },
  }

  // ---------------------------------------------------------------------------
  // 音（最初の操作のあとにだけ鳴らせる。消音スイッチには従う）
  // ---------------------------------------------------------------------------
  const sfx = (() => {
    let ctx = null
    let master = null
    let enabled = store.get("sound", true) !== false
    let noise = null
    const listeners = new Set()

    const ensure = () => {
      if (ctx || !enabled) return ctx
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) return null
      try {
        ctx = new AC()
        master = ctx.createGain()
        master.gain.value = 0.5
        master.connect(ctx.destination)
      } catch {
        ctx = null
      }
      return ctx
    }

    const noiseBuffer = () => {
      if (noise) return noise
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
      const data = noise.getChannelData(0)
      let seed = 12345
      for (let i = 0; i < data.length; i++) {
        seed = (Math.imul(seed, 1103515245) + 12345) | 0
        data[i] = (seed >>> 16) / 32768 - 1
      }
      return noise
    }

    // spec = { wave: "sine"|"square"|"triangle"|"sawtooth"|"noise", f: 周波数 または [開始, 終了], t: 長さ(秒), v: 音量, at: 何秒後に鳴らすか }
    const play = (spec) => {
      if (!enabled || !ensure() || ctx.state !== "running") return
      const list = Array.isArray(spec) ? spec : [spec]
      for (const s of list) {
        const start = ctx.currentTime + (s.at || 0)
        const length = s.t || 0.1
        const gain = ctx.createGain()
        const volume = s.v ?? 0.3
        gain.gain.setValueAtTime(0.0001, start)
        gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.01, length / 4))
        gain.gain.exponentialRampToValueAtTime(0.0001, start + length)
        gain.connect(master)
        let source
        if (s.wave === "noise") {
          source = ctx.createBufferSource()
          source.buffer = noiseBuffer()
          const filter = ctx.createBiquadFilter()
          filter.type = s.filter || "bandpass"
          const f = Array.isArray(s.f) ? s.f : [s.f || 1000, s.f || 1000]
          filter.frequency.setValueAtTime(f[0], start)
          filter.frequency.exponentialRampToValueAtTime(Math.max(1, f[1]), start + length)
          filter.Q.value = s.q ?? 1
          source.connect(filter)
          filter.connect(gain)
        } else {
          source = ctx.createOscillator()
          source.type = s.wave || "sine"
          const f = Array.isArray(s.f) ? s.f : [s.f || 440, s.f || 440]
          source.frequency.setValueAtTime(f[0], start)
          if (f[1] !== f[0]) source.frequency.exponentialRampToValueAtTime(Math.max(1, f[1]), start + length)
          source.connect(gain)
        }
        source.start(start)
        source.stop(start + length + 0.02)
      }
    }

    // ブラウザは操作の中でしか音を出せるようにしない。最初の操作で準備する
    const unlock = () => {
      if (!enabled) return
      ensure()
      if (ctx && ctx.state !== "running" && ctx.state !== "closed") ctx.resume().catch(() => {})
    }
    // タッチでは指を離したとき（pointerup / touchend / click）に初めて「操作」と認められる
    for (const type of ["pointerdown", "pointerup", "touchend", "click", "keydown"]) doc.addEventListener(type, unlock, { capture: true, passive: true })
    doc.addEventListener("visibilitychange", () => {
      if (!ctx) return
      if (doc.hidden) ctx.suspend().catch(() => {})
      else if (enabled) ctx.resume().catch(() => {})
    })

    return {
      play,
      get enabled() {
        return enabled
      },
      set(on) {
        enabled = !!on
        store.set("sound", enabled)
        if (enabled) unlock()
        else if (ctx) ctx.suspend().catch(() => {})
        for (const fn of listeners) fn(enabled)
      },
      toggle() {
        this.set(!enabled)
        return enabled
      },
      onChange(fn) {
        listeners.add(fn)
        fn(enabled)
      },
    }
  })()

  // 振動（Android のみ。iPhone のブラウザには振動させる手段が無い）
  function buzz(pattern) {
    if (!sfx.enabled || env.reducedMotion || typeof navigator.vibrate !== "function") return
    // まだ一度も画面にさわっていないあいだは、ブラウザが振動を止めてエラーを記録するので、呼ばない
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return
    try {
      navigator.vibrate(pattern)
    } catch {
      // 使えない端末では何もしない
    }
  }

  // ---------------------------------------------------------------------------
  // 計測（自分のドメインの小さな画像を読むだけ。Cookie も外部への送信も使わない）
  //   CloudFront の「人気のオブジェクト」レポートやログで、/games/<game>/t/<event>.gif の回数として数えられる。
  // ---------------------------------------------------------------------------
  const sent = new Map()
  function track(event) {
    // 数えるのに失敗しても、ゲームは止めない
    try {
      const events = (config.game && config.game.events) || []
      if (!events.includes(event)) return
      // 同じ画面で連打されても数えすぎないよう、1 ページにつき各イベント 50 回までにする
      const count = (sent.get(event) || 0) + 1
      sent.set(event, count)
      if (count > 50) return
      // ref はどこから来たかの目印。英数字と - _ だけを残す（絵文字の途中で切ると URL にできず、例外になる）
      const ref = (params.get("ref") || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 24)
      const query = `v=${encodeURIComponent(config.build || "")}${ref ? `&ref=${ref}` : ""}&r=${Math.random().toString(36).slice(2, 10)}`
      const url = `${config.gamePath}/t/${event}.gif?${query}`
      // 直後に別のページへ移っても届くよう、keepalive を付ける（使えないブラウザでは画像として読む）
      try {
        fetch(url, { keepalive: true, cache: "no-store", credentials: "omit" }).catch(() => {})
      } catch {
        new Image().src = url
      }
    } catch {
      // 数えられなくてもよい
    }
  }

  // ---------------------------------------------------------------------------
  // シェア
  // ---------------------------------------------------------------------------
  const warned = new Set()
  const share = {
    // X の投稿画面を開く URL。画像は付けられないので、絵は url のページのカード（OGP）か、引用した投稿で見せる。
    // ハッシュタグは text の中に書くこと（X のアプリがこのリンクを受け取ると text と url しか読まない）
    intentUrl({ text, url }) {
      // 空白は + ではなく %20 にする（アプリ側で + がそのまま表示されることがあるため）
      const query = []
      if (text) query.push(`text=${encodeURIComponent(text)}`)
      if (url) query.push(`url=${encodeURIComponent(url)}`)
      return `https://x.com/intent/tweet?${query.join("&")}`
    },
    // 投稿に載せる URL。game.json の share.quote_url（告知の投稿の URL）があればそれを使う。
    // そうすると、遊んだ人の投稿が告知の投稿の「引用」になり、告知の投稿（動画つき）がそのまま紹介になる
    targetUrl(code) {
      const quote = config.game && config.game.quoteUrl
      return quote || share.pageUrl(code, { ref: "share" })
    },
    // <a> を X の投稿画面へのリンクにする。アプリ内ブラウザは新しいタブを開けないことがあるので、同じ画面で開く
    bind(a, { text, url }) {
      a.href = share.intentUrl({ text, url })
      a.rel = "noopener"
      if (env.inApp) a.removeAttribute("target")
      else a.target = "_blank"
    },
    // 結果ごとのシェア用ページ（/games/<game>/s/<code>）の URL。code が無いか、game.json に無い code ならゲームの URL
    // （用意していないページの URL を投稿すると、開いた人には 404 が出てしまう）
    pageUrl(code, extra) {
      const codes = (config.game && config.game.shareCodes) || []
      const known = !!code && codes.includes(String(code))
      if (code && !known && !warned.has(code)) {
        warned.add(code)
        console.warn(`share page "${code}" is not listed in game.json (share.pages); using the game URL`)
      }
      const url = new URL(known ? `${config.gameUrl}/s/${code}` : config.gameUrl)
      for (const [k, v] of Object.entries(extra || {})) url.searchParams.set(k, v)
      return url.toString()
    },
    canShareFiles() {
      if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function") return false
      try {
        return navigator.canShare({ files: [new File([new Blob(["x"], { type: "image/png" })], "x.png", { type: "image/png" })] })
      } catch {
        return false
      }
    },
    // 端末の共有メニューに画像を渡す。操作（タップ）の中から、作成済みの画像で呼ぶこと。
    // iPhone では文と画像を同時に渡すと画像が落ちることがあるので、画像だけを渡す
    async image(blob, filename, text) {
      const file = new File([blob], filename, { type: blob.type || "image/png" })
      const data = env.ios || !text ? { files: [file] } : { files: [file], text }
      try {
        await navigator.share(data)
        return "shared"
      } catch (e) {
        return e && e.name === "AbortError" ? "cancelled" : "failed"
      }
    },
    async copyText(text) {
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch {
        // 古い方法で試す
      }
      const area = doc.createElement("textarea")
      area.value = text
      area.setAttribute("readonly", "")
      area.style.cssText = "position:fixed;left:-9999px;top:0;font-size:16px"
      doc.body.appendChild(area)
      area.select()
      area.setSelectionRange(0, text.length)
      let ok = false
      try {
        ok = doc.execCommand("copy")
      } catch {
        ok = false
      }
      area.remove()
      return ok
    },
    // ファイルとして保存できる見込みがあるか（iPhone のアプリ内ブラウザ（X、LINE、Instagram など）では、保存されずに画像が開くだけになる）
    canDownload() {
      return !(env.ios && env.inApp)
    },
    // ファイルとして保存する。アプリ内ブラウザでは保存できないことがあるので、呼ぶ側は長押しで保存できる画像（<img>）も見せること
    download(blob, filename) {
      const url = URL.createObjectURL(blob)
      const a = doc.createElement("a")
      a.href = url
      a.download = filename
      doc.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    },
  }

  // ---------------------------------------------------------------------------
  // 画像づくりの補助（結果の画像は canvas に描く）
  // ---------------------------------------------------------------------------
  const draw = {
    // canvas の font に入れる文字列。書体は言葉に合わせる（日本語の書体のまま繁体字やハングルを描くと、字形がまざって見える）
    font(size, weight = 700, family = "sans") {
      const lang = i18n.lang
      const families =
        lang === "zh"
          ? {
              sans: '"PingFang TC","Noto Sans TC","Noto Sans CJK TC","Microsoft JhengHei",system-ui,sans-serif',
              round: '"PingFang TC","Noto Sans TC","Noto Sans CJK TC","Microsoft JhengHei",system-ui,sans-serif',
              serif: '"Songti TC","Noto Serif TC","Noto Serif CJK TC","PMingLiU",serif',
            }
          : lang === "ko"
            ? {
                sans: '"Apple SD Gothic Neo","Noto Sans KR","Noto Sans CJK KR","Malgun Gothic",system-ui,sans-serif',
                round: '"Apple SD Gothic Neo","Noto Sans KR","Noto Sans CJK KR","Malgun Gothic",system-ui,sans-serif',
                serif: '"AppleMyungjo","Noto Serif KR","Noto Serif CJK KR","Batang",serif',
              }
            : {
                sans: '"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Noto Sans CJK JP","Yu Gothic UI","Meiryo",system-ui,sans-serif',
                round: '"Hiragino Maru Gothic ProN","Zen Maru Gothic","Arial Rounded MT Bold","Noto Sans JP","Noto Sans CJK JP","Yu Gothic UI",system-ui,sans-serif',
                serif: '"Hiragino Mincho ProN","Noto Serif JP","Noto Serif CJK JP","Yu Mincho",serif',
              }
      families.mono = 'ui-monospace,"SF Mono","Menlo","Consolas","Roboto Mono",monospace'
      return `${weight} ${size}px ${families[family] || family}`
    },
    roundRect(ctx, x, y, w, h, r) {
      const radius = Math.min(r, w / 2, h / 2)
      ctx.beginPath()
      ctx.moveTo(x + radius, y)
      ctx.arcTo(x + w, y, x + w, y + h, radius)
      ctx.arcTo(x + w, y + h, x, y + h, radius)
      ctx.arcTo(x, y + h, x, y, radius)
      ctx.arcTo(x, y, x + w, y, radius)
      ctx.closePath()
    },
    // 幅に収まるまで文字を小さくして 1 行で描く。使った文字の大きさを返す
    fitText(ctx, text, x, y, maxWidth, size, { weight = 700, family = "sans", min = 10 } = {}) {
      let s = size
      ctx.font = draw.font(s, weight, family)
      while (s > min && ctx.measureText(text).width > maxWidth) {
        s -= 1
        ctx.font = draw.font(s, weight, family)
      }
      ctx.fillText(text, x, y)
      return s
    },
    // 日本語を幅で折り返す（行頭に置けない句読点やかっこは前の行に残す）。行の配列を返す
    wrap(ctx, text, maxWidth) {
      if (segmenter === undefined) {
        try {
          segmenter = new Intl.Segmenter(i18n.lang === "zh" ? "zh-Hant" : i18n.lang, { granularity: "word" })
        } catch {
          segmenter = null
        }
      }
      const noStart = "、。，．,.!?！？)）」』】〕］｝〉》ー…‥・ゝゞ々ぁぃぅぇぉっゃゅょァィゥェォッャュョ%％"
      const noEnd = "(（「『【〔［｛〈《"
      const lines = []
      for (const paragraph of String(text).split("\n")) {
        // 英単語・数字・URL は途中で切らない。そのほかは、ブラウザが単語の切れ目を知っていれば（Intl.Segmenter）それに従い、
        // 知らなければ、ハングルは空白で、ほかの文字は 1 文字ずつ切れるものとして扱う
        const tokens = []
        for (const run of paragraph.match(/[A-Za-z0-9#@:/._%+-]+|\s+|[^A-Za-z0-9#@:/._%+\s-]+/gu) || []) {
          if (/^[A-Za-z0-9#@:/._%+\s-]/.test(run)) tokens.push(run)
          else if (segmenter) for (const part of segmenter.segment(run)) tokens.push(part.segment)
          else tokens.push(...(run.match(/[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]+|[\s\S]/gu) || []))
        }
        let line = ""
        for (const token of tokens) {
          if (ctx.measureText(line + token).width <= maxWidth || line === "") {
            line += token
            continue
          }
          if (noStart.includes(token[0])) {
            line += token
            continue
          }
          let carry = ""
          while (line.length > 1 && noEnd.includes(line[line.length - 1])) {
            carry = line[line.length - 1] + carry
            line = line.slice(0, -1)
          }
          lines.push(line.trimEnd())
          line = (carry + token).trimStart()
        }
        lines.push(line.trimEnd())
      }
      return lines
    },
    toBlob(canvas, type = "image/png", quality) {
      return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
    },
  }

  // ---------------------------------------------------------------------------
  // 広告（site.json の ads で有効にするまでは何も読み込まず、枠も表示しない）
  //   遊んでいる最中の画面には置かない。タイトル・結果・説明の画面で、押すボタンから離して置く。
  // ---------------------------------------------------------------------------
  const ads = (() => {
    const cfg = config.ads || {}
    const provider = cfg.provider || "none"
    let scriptLoaded = false

    const loadAdsense = () => {
      if (scriptLoaded || !cfg.adsense_client) return
      scriptLoaded = true
      const s = doc.createElement("script")
      s.async = true
      s.crossOrigin = "anonymous"
      s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(cfg.adsense_client)}`
      doc.head.appendChild(s)
    }

    // ほかの広告サービスのタグ（管理画面でもらう HTML）は、ゲームのページには入れず、
    // タグだけを置いた小さなページ（ビルドが作る /ad/<placement>.html）を iframe で表示する。
    // ゲームのページに直接入れると、タグの中の document.write が画面全体を消してしまうことがある
    const AD_CHECKS = [300, 1000, 2000, 4000, 7000]
    const mountFrame = (el, placement) => {
      const size = /^(\d+)x(\d+)$/.exec(el.dataset.size || "")
      const frame = doc.createElement("iframe")
      frame.src = `/ad/${placement}.html`
      frame.title = "ad"
      frame.setAttribute("scrolling", "no")
      // 広告の中身が、タップされていないのにページ全体を別のサイトへ移動させること（強制リダイレクト）を防ぐ。
      // それ以外（スクリプト、Cookie、タップでの移動、新しいタブ）は、ふつうのページに貼ったときと同じように許す
      frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation")
      frame.style.cssText = `display:block;width:100%;height:${size ? size[2] : 100}px;border:0`
      // 広告の大きさに枠の高さを合わせる。10 秒たっても何も表示されなければ（広告が無い、通信が遮断されている）枠ごと消す
      const inner = () => {
        try {
          const box = frame.contentDocument && frame.contentDocument.getElementById("ad")
          return box ? Math.ceil(box.getBoundingClientRect().height) : -1
        } catch {
          return -1
        }
      }
      const fit = () => {
        const h = inner()
        if (h >= 10) frame.style.height = `${h}px`
      }
      frame.addEventListener("load", () => {
        fit()
        for (const ms of AD_CHECKS) setTimeout(fit, ms)
      })
      // 広告のページそのものが読み込めなかった場合（広告を止める機能や通信の失敗）も含めて、何も出ていなければ枠を消す。
      // 置き場所ごと画面に出ていない間（すぐ次を遊び始めた場合など）は大きさを測れないので、出ているときに確かめる
      const decide = () => {
        if (el.getClientRects().length === 0) {
          setTimeout(decide, 2000)
          return
        }
        const h = inner()
        if (h >= 10) frame.style.height = `${h}px`
        else el.hidden = true
      }
      setTimeout(decide, 10000)
      el.appendChild(frame)
    }

    // 広告が入らなかった枠は消す（AdSense は埋まらなかった枠に data-ad-status="unfilled" を付ける）
    const hideIfUnfilled = (el, ins) => {
      const check = () => {
        if (ins.dataset.adStatus === "unfilled") el.hidden = true
      }
      new MutationObserver(check).observe(ins, { attributes: true, attributeFilter: ["data-ad-status"] })
      // 10 秒たっても何も入らなければ消す（通信が遮断されている場合など）
      setTimeout(() => {
        if (!ins.dataset.adStatus && !ins.firstElementChild) el.hidden = true
      }, 10000)
    }

    return {
      provider,
      get enabled() {
        return provider !== "none"
      },
      // el（<div class="hg-ad" data-placement="result">）に広告を入れる。画面に表示されている状態で呼ぶこと。
      // 1 つの枠に読み込むのは 1 回だけ（同じページの中で枠を作り直して何度も読み込むことはしない）。
      // data-size="320x100" を付けると固定の大きさ、無ければ幅に合わせた大きさになる
      mount(el) {
        if (!el || el.dataset.mounted) return
        const placement = el.dataset.placement || "page"
        if (provider === "adsense" && cfg.adsense_client && cfg.adsense_slots && cfg.adsense_slots[placement]) {
          el.dataset.mounted = "1"
          el.hidden = false
          loadAdsense()
          const ins = doc.createElement("ins")
          ins.className = "adsbygoogle"
          ins.dataset.adClient = cfg.adsense_client
          ins.dataset.adSlot = cfg.adsense_slots[placement]
          const size = /^(\d+)x(\d+)$/.exec(el.dataset.size || "")
          if (size) {
            ins.style.cssText = `display:inline-block;width:${size[1]}px;height:${size[2]}px`
          } else {
            ins.style.display = "block"
            ins.dataset.adFormat = "auto"
            ins.dataset.fullWidthResponsive = "true"
          }
          el.appendChild(ins)
          hideIfUnfilled(el, ins)
          ;(window.adsbygoogle = window.adsbygoogle || []).push({})
        } else if (provider === "custom" && (cfg.custom_slots || []).includes(placement)) {
          el.dataset.mounted = "1"
          el.hidden = false
          mountFrame(el, placement)
        } else {
          el.hidden = true
        }
      },
      mountAll(scope = doc) {
        for (const el of scope.querySelectorAll(".hg-ad")) this.mount(el)
      },
    }
  })()

  // ---------------------------------------------------------------------------
  // ページ内のリンク（<a href="#id">）
  //   ゲームのページは /games/<id> で開かれるが、相対パスのために <base href="/games/<id>/"> を付けている。
  //   そのままだと href="#id" が別の URL とみなされ、ページが読み直されて遊んでいる途中の状態が消えるので、
  //   ここで受け取って、その場所まで動かすだけにする
  // ---------------------------------------------------------------------------
  doc.addEventListener("click", (e) => {
    const a = e.target && e.target.closest ? e.target.closest("a[href]") : null
    const href = a ? a.getAttribute("href") : ""
    if (!href || href[0] !== "#") return
    e.preventDefault()
    let target = null
    try {
      target = href.length > 1 ? doc.getElementById(decodeURIComponent(href.slice(1))) : null
    } catch {
      target = null
    }
    if (target) target.scrollIntoView({ behavior: env.reducedMotion ? "auto" : "smooth", block: "start" })
    else if (href === "#") window.scrollTo(0, 0)
  })

  return { config, env, store, i18n, viewport, fitCanvas, input, loop, hash, rng, day, sfx, buzz, track, share, draw, ads }
})()

"use strict"

// ゲームの画面の流れ（題名 → 遊ぶ → 結果 → シェア）を受け持つ。kit.js のあとに読み込む。
// ゲームごとのコードは、遊ぶ場面（core）と結果の画像（card）と文言（strings）だけを書けばよい。
//
//   HG.shell({ core, card, strings })
//     core.setup(canvas, api)        最初に 1 回。api.finish(result) を呼ぶと結果の画面に移る。
//                                    api.begin() を呼ぶと、ボタンを押したのと同じように遊び始める
//                                    （題名の画面で canvas を直接さわって始めるゲーム用）
//     core.start({ seed, run })      遊び始める（seed が同じなら同じ展開になるようにする）
//     core.resize()                  画面の大きさが変わった（任意）
//     core.setLang(lang)             言葉が変わった（任意）
//     core.debug()                   自動テスト用に、いまの状態を小さなオブジェクトで返す（任意）
//     card.render(result, { lang })  結果の画像（縦 1080x1350）を描いた canvas を返す
//     card.sentence(result, lang, n) 投稿に使う 1 文（ハッシュタグと URL は付けない）。n は言い回しの番号（0 から）
//     card.sentenceCount(result, lang) 言い回しがいくつあるか（任意。2 以上なら「ひとことを変える」ボタンが出る）
//     card.code(result)              結果ごとのシェア用ページの code（無ければ空文字。任意）
//     strings                        { ja: { キー: 文 }, en: {...} }。HTML の data-i18n="キー" の要素に入る
//
// HTML には次の id の要素が要る: hg-stage, hg-canvas, hg-title, hg-start と、
// web/_partials の game_tools.html / game_result.html の中身、結果の下に続く hg-below（任意）。
HG.shell = (game) => {
  const doc = document
  const $ = (id) => doc.getElementById(id)
  const params = new URLSearchParams(location.search)
  const { core, card } = game
  const gameId = (HG.config.game && HG.config.game.id) || "game"

  const SHELL = {
    ja: {
      "hg.start": "あそぶ",
      "hg.retry": "もう一回",
      "hg.shareX": "Xでポスト",
      "hg.shareImage": "画像でシェア",
      "hg.copy": "文をコピー",
      "hg.save": "画像を保存",
      "hg.hint": "画像は長押しでも保存できます",
      "hg.hintIos": "「画像でシェア」を押すと、文がコピーされます。投稿に貼り付けてください",
      "hg.copied": "文をコピーしました",
      "hg.copiedPaste": "文をコピーしました。投稿に貼り付けてください",
      "hg.copyFailed": "コピーできませんでした",
      "hg.saved": "保存を始めました。保存されないときは、画像を長押ししてください",
      "hg.wait": "画像を作っています",
      "hg.sound": "音",
      "hg.vary": "ひとことを変える",
    },
    en: {
      "hg.start": "Play",
      "hg.retry": "Again",
      "hg.shareX": "Post on X",
      "hg.shareImage": "Share image",
      "hg.copy": "Copy text",
      "hg.save": "Save image",
      "hg.hint": "Long-press the image to save it",
      "hg.hintIos": "Share image also copies the text. Paste it into your post",
      "hg.copied": "Text copied",
      "hg.copiedPaste": "Text copied. Paste it into your post",
      "hg.copyFailed": "Could not copy",
      "hg.saved": "Saving started. If nothing is saved, long-press the image",
      "hg.wait": "Making the image",
      "hg.sound": "Sound",
      "hg.vary": "Change the wording",
    },
    zh: {
      "hg.start": "開始",
      "hg.retry": "再玩一次",
      "hg.shareX": "發到 X",
      "hg.shareImage": "分享圖片",
      "hg.copy": "複製文字",
      "hg.save": "儲存圖片",
      "hg.hint": "長按圖片也可以儲存",
      "hg.hintIos": "按「分享圖片」會同時複製文字，請貼到貼文中",
      "hg.copied": "已複製文字",
      "hg.copiedPaste": "已複製文字，請貼到貼文中",
      "hg.copyFailed": "無法複製",
      "hg.saved": "已開始儲存。如果沒有儲存，請長按圖片",
      "hg.wait": "正在製作圖片",
      "hg.sound": "聲音",
      "hg.vary": "換一句",
    },
    ko: {
      "hg.start": "시작",
      "hg.retry": "한 번 더",
      "hg.shareX": "X에 올리기",
      "hg.shareImage": "이미지 공유",
      "hg.copy": "문구 복사",
      "hg.save": "이미지 저장",
      "hg.hint": "이미지를 길게 눌러도 저장할 수 있어요",
      "hg.hintIos": "'이미지 공유'를 누르면 문구가 복사돼요. 게시물에 붙여 넣어 주세요",
      "hg.copied": "문구를 복사했어요",
      "hg.copiedPaste": "문구를 복사했어요. 게시물에 붙여 넣어 주세요",
      "hg.copyFailed": "복사하지 못했어요",
      "hg.saved": "저장을 시작했어요. 저장되지 않으면 이미지를 길게 눌러 주세요",
      "hg.wait": "이미지를 만드는 중이에요",
      "hg.sound": "소리",
      "hg.vary": "문구 바꾸기",
    },
  }
  const LANG_NAMES = { ja: "日本語", en: "English", zh: "繁體中文", ko: "한국어" }

  const tables = {}
  for (const lang of HG.i18n.supported) tables[lang] = { ...(SHELL[lang] || SHELL.en), ...((game.strings && game.strings[lang]) || {}) }
  HG.i18n.define(tables)
  const t = HG.i18n.t

  const el = {
    stage: $("hg-stage"),
    canvas: $("hg-canvas"),
    title: $("hg-title"),
    start: $("hg-start"),
    result: $("hg-result"),
    below: $("hg-below"),
    card: $("hg-card"),
    sentence: $("hg-sentence"),
    retry: $("hg-retry"),
    shareX: $("hg-share-x"),
    shareImage: $("hg-share-image"),
    copy: $("hg-share-copy"),
    save: $("hg-share-save"),
    toast: $("hg-toast"),
    hint: $("hg-hint"),
    vary: $("hg-vary"),
    sound: $("hg-sound"),
    lang: $("hg-lang"),
  }

  let screen = "title"
  let run = 0
  let last = null
  let blob = null
  let blobUrl = ""
  let shareText = ""
  let copyText = ""
  let shownAt = 0
  let armed = false
  let variant = 0
  let renderToken = 0
  let toastTimer = 0
  const storeKey = `hg:${gameId}:last`

  const toast = (message) => {
    el.toast.textContent = message
    el.toast.classList.add("hg-show")
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => el.toast.classList.remove("hg-show"), 2400)
  }

  const applyStrings = () => {
    for (const node of doc.querySelectorAll("[data-i18n]")) node.textContent = t(node.dataset.i18n)
    el.sound.setAttribute("aria-label", t("hg.sound"))
  }

  // 投稿の文を作る（言い回しを変えたときは、ここだけやり直す）
  const renderSentence = () => {
    const lang = HG.i18n.lang
    const count = card.sentenceCount ? card.sentenceCount(last, lang) : 1
    if (variant >= count) variant = 0
    const sentence = card.sentence(last, lang, variant)
    const tag = HG.config.game && HG.config.game.hashtag
    shareText = tag ? `${sentence} #${tag}` : sentence
    el.sentence.textContent = sentence
    el.card.alt = sentence
    HG.share.bind(el.shareX, { text: shareText, url: HG.share.targetUrl(card.code ? card.code(last) : "") })
    // 画像を付けて自分で投稿する人のために、コピーする文にはゲームの URL も入れる（X の投稿画面を開くリンクには、URL を別に渡している）
    copyText = `${shareText}\n${HG.share.pageUrl("", { ref: "copy" })}`
    if (el.vary) el.vary.hidden = count < 2
  }

  // 結果の画像と投稿の文を作り直す（結果が出たときと、言葉を切り替えたとき）
  const renderResult = (animate) => {
    const lang = HG.i18n.lang
    renderSentence()
    el.shareImage.hidden = !HG.share.canShareFiles()
    el.save.hidden = !HG.share.canDownload()
    // iPhone では共有メニューに画像だけを渡すので、文は貼り付けてもらう。押す前に分かるように書いておく
    if (el.hint) el.hint.textContent = t(HG.env.ios && !el.shareImage.hidden ? "hg.hintIos" : "hg.hint")
    // 画像は、ボタンが押される前に作っておく（押されてから作ると、共有メニューを開く権利が切れる）
    const token = ++renderToken
    blob = null
    card.render(last, { lang }).toBlob((made) => {
      if (!made || token !== renderToken) return
      blob = made
      if (blobUrl) URL.revokeObjectURL(blobUrl)
      blobUrl = URL.createObjectURL(made)
      el.card.src = blobUrl
    }, "image/png")
    if (animate) {
      el.result.classList.remove("hg-result-in")
      void el.result.offsetWidth
      el.result.classList.add("hg-result-in")
    }
  }

  const showResult = (animate) => {
    screen = "result"
    shownAt = performance.now()
    armed = false
    doc.body.classList.remove("hg-playing")
    el.stage.hidden = true
    el.result.hidden = false
    if (el.below) el.below.hidden = false
    window.scrollTo(0, 0)
    renderResult(animate)
    // 広告は、結果の画面が見えてから読み込む（設定していなければ何も起きない）
    for (const ad of doc.querySelectorAll('.hg-ad[data-placement="result"]')) HG.ads.mount(ad)
  }

  const finish = (result) => {
    if (screen !== "play") return
    last = result
    variant = 0
    try {
      // どのビルドで出た結果かも残す（デプロイで結果の形が変わったあとに、古い結果を読み込まないため）
      sessionStorage.setItem(storeKey, JSON.stringify({ b: HG.config.build, r: result }))
    } catch {
      // 保存できなくてもよい
    }
    showResult(true)
    HG.track("end")
  }

  const start = () => {
    if (screen === "play") return
    const first = run === 0
    screen = "play"
    run++
    const fixed = params.get("seed")
    const seed = fixed !== null && first ? Number(fixed) >>> 0 : (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0
    el.result.hidden = true
    el.stage.hidden = false
    doc.body.classList.add("hg-playing")
    window.scrollTo(0, 0)
    core.start({ seed, run })
    HG.track(first ? "start" : "retry")
  }

  // ---- 操作 ----
  // 遊びの最後のタップが、ちょうど下に出てきた結果の画面のボタンやリンクを押してしまうのを防ぐ。
  // 結果の画面が出てから押し始めたタップだけを受ける（出る前から押していた指を、あとでゆっくり離した場合も受けない）。
  // そのうえで、出た直後の 0.45 秒は、続けて 2 回タップした場合に備えて受けない。キーボードでの操作（detail が 0）は時間だけを見る
  doc.addEventListener(
    "pointerdown",
    () => {
      if (screen === "result") armed = true
    },
    true,
  )
  doc.addEventListener(
    "click",
    (e) => {
      if (screen !== "result") return
      if (performance.now() - shownAt < 450 || (!armed && e.detail !== 0)) {
        e.preventDefault()
        e.stopPropagation()
      }
    },
    true,
  )
  el.start.addEventListener("click", start)
  el.retry.addEventListener("click", start)

  el.shareX.addEventListener("click", () => HG.track("share-x"))

  if (el.vary) {
    el.vary.addEventListener("click", () => {
      variant++
      renderSentence()
    })
  }

  el.copy.addEventListener("click", () => {
    HG.track("share-copy")
    HG.share.copyText(copyText).then((ok) => toast(t(ok ? "hg.copied" : "hg.copyFailed")))
  })

  el.shareImage.addEventListener("click", () => {
    if (!blob) return toast(t("hg.wait"))
    HG.track("share-image")
    // iPhone では画像だけを渡すので、文はコピーしておいて貼り付けてもらう（コピーできたときだけ、そう知らせる）
    let copied = false
    HG.share.copyText(copyText).then((ok) => {
      copied = ok
    })
    HG.share.image(blob, `${gameId}.png`, copyText).then((status) => {
      if (status === "shared" && HG.env.ios && copied) toast(t("hg.copiedPaste"))
    })
  })

  el.save.addEventListener("click", () => {
    if (!blob) return toast(t("hg.wait"))
    HG.track("share-save")
    HG.share.download(blob, `${gameId}.png`)
    toast(t("hg.saved"))
  })

  HG.sfx.onChange((on) => el.sound.setAttribute("aria-pressed", on ? "true" : "false"))
  el.sound.addEventListener("click", () => HG.sfx.toggle())

  if (HG.i18n.supported.length > 1) {
    for (const lang of HG.i18n.supported) {
      const option = doc.createElement("option")
      option.value = lang
      option.textContent = LANG_NAMES[lang] || lang
      el.lang.appendChild(option)
    }
    el.lang.value = HG.i18n.lang
    el.lang.hidden = false
    el.lang.addEventListener("change", () => {
      HG.i18n.set(el.lang.value)
      applyStrings()
      if (core.setLang) core.setLang(HG.i18n.lang)
      if (screen === "result") renderResult(false)
    })
  }

  doc.addEventListener("keydown", (e) => {
    if (screen !== "title" || e.repeat || (e.key !== "Enter" && e.key !== " ")) return
    if (doc.activeElement && doc.activeElement !== doc.body && doc.activeElement !== el.start) return
    e.preventDefault()
    start()
  })

  // ---- 準備 ----
  applyStrings()
  core.setup(el.canvas, { finish, begin: () => start(), toast, t })
  HG.viewport.onResize(() => {
    if (core.resize) core.resize()
  })

  // 自動テスト用
  window.__debugState = () => ({ screen, run, lang: HG.i18n.lang, last, shareText, copyText, hasImage: !!blob, ...(core.debug ? core.debug() : {}) })

  // X の投稿画面から「戻る」で帰ってきたときは、さっきの結果をもう一度見せる
  const navigation = performance.getEntriesByType && performance.getEntriesByType("navigation")[0]
  if (navigation && navigation.type === "back_forward") {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storeKey))
      // 同じビルドで出た結果だけを戻す（結果の形が変わっていると、文や画像が作れないことがある）
      if (saved && saved.b === HG.config.build && saved.r && typeof saved.r === "object") {
        last = saved.r
        run = 1
        // 文と画像が作れることを確かめてから、画面を切り替える
        card.sentence(last, HG.i18n.lang, 0)
        card.render(last, { lang: HG.i18n.lang })
        showResult(false)
      }
    } catch {
      // 戻せなければ、題名の画面からやり直す
      last = null
      run = 0
      screen = "title"
      blob = null
      el.result.hidden = true
      el.stage.hidden = false
      doc.body.classList.remove("hg-playing")
      try {
        sessionStorage.removeItem(storeKey)
      } catch {
        // 消せなくてもよい
      }
    }
  }
  if (screen === "title" && params.get("autostart") === "1") start()

  return {
    start,
    toast,
    get screen() {
      return screen
    },
    // いま出ている（または最後に出た）結果
    get last() {
      return last
    },
  }
}

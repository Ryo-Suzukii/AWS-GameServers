"use strict"

// 判定スタンプ帳（見つけた判定をこの端末に覚えておく。消えても遊べる）と、ゲームの起動
;(() => {
  const grid = document.getElementById("ad-book-grid")
  const count = document.getElementById("ad-book-count")
  let fresh = ""

  function book() {
    const found = HG.store.get("stamps", []) || []
    grid.textContent = ""
    let n = 0
    for (const id of Sim.VERDICTS) {
      const cell = document.createElement("div")
      const has = found.includes(id)
      cell.className = `ad-stamp${has ? " ad-found" : ""}${has && id === fresh ? " ad-new" : ""}`
      cell.textContent = has ? HG.i18n.t(`stamp.${id}`) : "？"
      grid.appendChild(cell)
      if (has) n++
    }
    count.textContent = `${n} / ${Sim.VERDICTS.length}`
  }

  const core = {
    setup(canvas, api) {
      Core.setup(canvas, {
        ...api,
        finish(result) {
          const found = HG.store.get("stamps", []) || []
          fresh = found.includes(result.verdict) ? "" : result.verdict
          if (fresh) HG.store.set("stamps", found.concat(result.verdict))
          book()
          api.finish(result)
        },
      })
    },
    start: (o) => Core.start(o),
    resize: () => Core.resize(),
    setLang(lang) {
      Core.setLang(lang)
      book()
    },
    debug: () => Core.debug(),
  }

  HG.shell({ core, card: Card, strings: STR })
  book()
})()

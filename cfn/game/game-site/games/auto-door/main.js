"use strict"

// 判定スタンプ帳（見つけた判定をこの端末に覚えておく。消えても遊べる）と、ゲームの起動
;(() => {
  const grid = document.getElementById("door-book-grid")
  const count = document.getElementById("door-book-count")
  let fresh = ""

  function book() {
    const found = HG.store.get("stamps", []) || []
    grid.textContent = ""
    let n = 0
    for (const id of Sim.VERDICTS) {
      const cell = document.createElement("div")
      const has = found.includes(id)
      cell.className = `door-stamp${has ? " is-found" : ""}${has && id === fresh ? " is-new" : ""}`
      cell.textContent = has ? HG.i18n.t(`stamp.${id}`) : "？"
      grid.appendChild(cell)
      if (has) n++
    }
    count.textContent = `${n} / ${Sim.VERDICTS.length}`
  }

  // 店長メモ: 結果の下に 1 行だけ出す、次の日に試したくなるひとこと。
  // まだ見つけていない判定につながるものを先に出し、3 日に 1 回はコツを出す。同じものを 2 回続けては出さない
  const memoBox = document.getElementById("door-memo")
  const memoText = document.getElementById("door-memo-text")
  const MEMO_GOALS = [
    [0, "kabe"],
    [1, "ana"],
    [4, "hato"],
    [2, "kaiten"],
    [3, "hanbiraki"],
    [5, "reitouko"],
    [11, "honmono"],
  ]
  const MEMO_TIPS = [6, 7, 8, 9, 10]
  let memoId = -1

  function showMemo() {
    memoBox.hidden = memoId < 0
    memoText.textContent = memoId < 0 ? "" : HG.i18n.t(`memo.${memoId}`)
  }

  function pickMemo(result) {
    const found = HG.store.get("stamps", []) || []
    // 働いた日数は core.js が数えている（ここに来た時点で、きょうの分も入っている）
    const days = Number(HG.store.get("days", 0)) || 1
    const last = Number(HG.store.get("memo", -1))
    const goals = MEMO_GOALS.filter(([id, verdict]) => id !== last && !found.includes(verdict)).map(([id]) => id)
    const tips = MEMO_TIPS.filter((id) => id !== last)
    memoId = goals.length && days % 3 !== 0 ? goals[0] : HG.rng(result.seed).pick(tips)
    HG.store.set("memo", memoId)
    showMemo()
  }

  const core = {
    setup(canvas, api) {
      Core.setup(canvas, {
        ...api,
        finish(result) {
          // 自動で遊んだ回（?bot=）は、スタンプ帳にも店長メモにも残さない
          if (!result.auto) {
            const found = HG.store.get("stamps", []) || []
            fresh = found.includes(result.verdict) ? "" : result.verdict
            if (fresh) HG.store.set("stamps", found.concat(result.verdict))
            pickMemo(result)
          } else {
            fresh = ""
            memoId = -1
            showMemo()
          }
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
      showMemo()
    },
    debug: () => Core.debug(),
  }

  const shell = HG.shell({ core, card: Card, strings: STR })
  book()
  // X の投稿画面から戻ってきて結果が出し直されたときは、店長メモも出し直す
  if (shell.screen === "result") {
    // 自動で遊んだ回（?bot=）の結果には、店長メモを出さない
    if (!(shell.last && shell.last.auto)) {
      memoId = Number(HG.store.get("memo", -1))
      showMemo()
    }
    Core.pause()
  }
})()

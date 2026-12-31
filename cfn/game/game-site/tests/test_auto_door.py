"""ゲーム「自動ドア（手動）」のテスト。スマホの大きさのブラウザで開き、進行・判定・文言・結果の画面を確かめる。"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright

SITE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
import site_serve

GAME = "auto-door"
LANGS = ["ja", "en", "zh", "ko"]

# 何日ぶんも回して、判定と文を集める（描画なし）
SWEEP = """(() => {
  const langs = %s
  const verdicts = {}
  const bad = []
  const byBot = {}
  let sentences = 0
  let longest = 0
  for (const bot of ["perfect", "novice", "always", "never", "tap"]) {
    byBot[bot] = {}
    for (let seed = 1; seed <= 80; seed++) {
      const r = Sim.run(bot, seed, seed === 1)
      byBot[bot][r.verdict] = (byBot[bot][r.verdict] || 0) + 1
      verdicts[r.verdict] = r
      for (const lang of langs) {
        const n = Card.sentenceCount(r, lang)
        const seen = new Set()
        for (let i = 0; i < n; i++) {
          const t = Card.sentence(r, lang, i)
          sentences++
          longest = Math.max(longest, t.length)
          if (seen.has(t)) bad.push(["duplicate", bot, seed, lang, t])
          seen.add(t)
          if (/undefined|NaN|[{}]|(^|[^0-9])0人ぶつかり|\\b0 people|\\b1 people|(^|[^0-9])0명이 부딪|有0人|  /.test(t)) bad.push(["wording", bot, seed, lang, t])
        }
        if (Card.sentence(r, lang, n) !== Card.sentence(r, lang, 0)) bad.push(["wrap", bot, seed, lang])
      }
    }
  }
  return { byBot, found: Object.keys(verdicts), bad: bad.slice(0, 8), sentences, longest }
})()"""

# 16 種類の判定それぞれで、結果の画像と文が 4 つの言葉で作れること
CARDS = """(() => {
  const langs = %s
  const base = Sim.run("novice", 3, false)
  const out = []
  for (const id of Sim.VERDICTS) {
    const r = JSON.parse(JSON.stringify(base))
    r.verdict = id
    r.voice = ["kabe", "ana", "kaiten", "hanbiraki", "hato", "reitouko"].includes(id) ? "mgr" : r.voice
    for (const lang of langs) {
      const c = Card.render(r, { lang })
      const t = Card.sentence(r, lang, 0)
      if (c.width !== 1080 || c.height !== 1350 || !t || /undefined|[{}]/.test(t)) out.push([id, lang, c.width, c.height, t])
    }
  }
  return out
})()"""


def main():
    tmp = Path(tempfile.mkdtemp(prefix="doortest-"))
    checks = 0

    def ok(cond, msg):
        nonlocal checks
        if not cond:
            raise AssertionError(msg)
        checks += 1

    subprocess.run([sys.executable, "build.py", "--dist", str(tmp / "dist"), "--only", GAME], cwd=SITE, check=True, capture_output=True)
    html = (tmp / "dist" / "games" / GAME / "index.html").read_text(encoding="utf-8")
    game = json.loads((SITE / "games" / GAME / "game.json").read_text(encoding="utf-8"))
    ok(game["langs"] == LANGS, game["langs"])
    # スクリプトが動く前の HTML に、題名と遊び方の文がある（検索エンジンと、読み込み中の表示のため）
    ok("自動ドア（手動）" in html.split("<script")[0] and "押している間だけ" in html.split("<script")[0], "static title and pitch")
    ok(
        'property="og:image" content="https://games.hayaa.jp/games/auto-door/og.png"' in html and (tmp / "dist/games/auto-door/og.png").stat().st_size > 20000,
        "thumbnail",
    )
    ok(len(html.encode("utf-8")) < 400 * 1024, "page weight")

    server = site_serve.start(tmp / "dist")
    base = f"http://127.0.0.1:{server.server_address[1]}"
    url = f"{base}/games/{GAME}"
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
        ctx = browser.new_context(
            viewport={"width": 390, "height": 760}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ja-JP", timezone_id="Asia/Tokyo"
        )
        external = []
        ctx.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base) else (external.append(route.request.url), route.abort()))
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type in ("error", "warning") else None)

        # ---- 文言: 4 つの言葉で、同じキーと同じ差し込み（{n} など）がそろっている ----
        page.goto(url + "?season=none")
        page.wait_for_function("typeof window.__debugState === 'function'")
        diff = page.evaluate(
            """(() => { const out = []; // 英語だけの差し込み（{people}・{only} は {n} の、{mon} は {m} の、{times} は {c} の言い換え）は、同じものとして比べる
            const ph = (t) => [...new Set((t.match(/\\{\\w+\\}/g) || []).map((x) => (x === "{people}" || x === "{only}" ? "{n}" : x === "{mon}" ? "{m}" : x === "{times}" ? "{c}" : x)))].sort().join()
            for (const lang of Object.keys(STR)) for (const key of Object.keys(STR.ja)) {
              if (!(key in STR[lang])) out.push([lang, key, "missing"])
              else if (ph(STR[lang][key]) !== ph(STR.ja[key])) out.push([lang, key, "placeholders"])
              else if ((STR[lang][key].match(/\\n/g) || []).length > (STR.ja[key].match(/\\n/g) || []).length + 1) out.push([lang, key, "lines"]) }
            for (const lang of Object.keys(STR)) for (const key of Object.keys(STR[lang])) if (!(key in STR.ja)) out.push([lang, key, "extra"])
            return [Object.keys(STR), out] })()"""
        )
        ok(diff[0] == LANGS and diff[1] == [], diff)

        # ---- 進行と判定（描画なしで何日ぶんも回す） ----
        sweep = page.evaluate(SWEEP % json.dumps(LANGS))
        ok(sweep["byBot"]["perfect"] == {"honmono": 80}, sweep["byBot"]["perfect"])
        ok(sweep["byBot"]["never"] == {"kabe": 80}, sweep["byBot"]["never"])
        ok(sweep["byBot"]["always"] == {"ana": 80}, sweep["byBot"]["always"])
        ok(sweep["byBot"]["tap"] == {"hanbiraki": 80}, sweep["byBot"]["tap"])
        # 不慣れな人は、ふつうの判定（手動・ほぼ自動ドア）が中心で、たまに「本物」も出る
        novice = sweep["byBot"]["novice"]
        ok(novice.get("shudou", 0) + novice.get("hobo-jidou", 0) >= 40 and novice.get("honmono", 0) <= 30, novice)
        ok(sweep["bad"] == [] and sweep["sentences"] > 5000 and sweep["longest"] <= 120, [sweep["bad"], sweep["sentences"], sweep["longest"]])
        # 同じ種なら同じ 1 日になる。コマの長さ（1/120 秒）が変わらないので、端末の速さにも左右されない
        same = page.evaluate(
            "JSON.stringify(Sim.run('novice', 7, false)) === JSON.stringify(Sim.run('novice', 7, false)) && JSON.stringify(Sim.run('novice', 7, false)) !== JSON.stringify(Sim.run('novice', 8, false))"
        )
        ok(same is True, "deterministic per seed")
        # 初めての日は、来る人の種類と順番が決まっている（細部は種で変わるので、実際のゲームでは種も固定する。下で確かめる）
        first = page.evaluate("[1, 99].map((seed) => { const d = Sim.create({ seed, first: true }); return d.queue.map((e) => e.kind).join() })")
        ok(first[0] == first[1] and first[0].startswith("walker,passer,phone"), first)
        # 題名の場面から押しっぱなしで始めた場合: そのまま 1 日押し続ければ「穴」、開店してすぐ離して何もしなければ「壁」
        carry = page.evaluate(
            """(() => { const day = (releaseAt) => { const a = Sim.create({ seed: 1, attract: true }); for (let i = 0; i < 360; i++) Sim.step(a, 1 / 120)
              Sim.setHeld(a, true); for (let i = 0; i < 48; i++) Sim.step(a, 1 / 120)
              const d = Sim.create({ seed: 1, first: true, from: a }); let n = 0
              while (d.phase === "day") { if (releaseAt >= 0 && n === Math.round(releaseAt * 120)) Sim.setHeld(d, false); Sim.step(d, 1 / 120); n++ }
              for (let i = 0; i < 480; i++) Sim.step(d, 1 / 120)
              const r = Sim.result(d); return [r.verdict, r.presses, r.openRatio >= 0.9] }
            return [day(-1), day(0.25), day(1.0)] })()"""
        )
        ok(carry[0][0] == "ana" and carry[0][2] is True, carry)
        ok(carry[1][0] == "kabe" and carry[2][0] == "kabe", carry)
        # 題名の場面を放っておいて人が並んだあとに始め、開店してすぐ離して何もしない日: 並んでいた人は来店に数えず、その日の客も入れない
        queue = page.evaluate(
            """(() => { const a = Sim.create({ seed: 1, attract: true }); for (let i = 0; i < 1440; i++) Sim.step(a, 1 / 120)
              const queued = a.visitors.filter((v) => v.kind === "queue").length
              Sim.setHeld(a, true); let n = 0; while (!a.begun && n++ < 240) Sim.step(a, 1 / 120)
              const d = Sim.create({ seed: 1, first: true, from: a }); Sim.setHeld(d, false)
              while (d.phase === "day") Sim.step(d, 1 / 120)
              for (let i = 0; i < 480; i++) Sim.step(d, 1 / 120)
              const r = Sim.result(d); return [queued, a.begun, r.verdict, r.entered, r.bonks, r.pinches] })()"""
        )
        ok(queue == [3, True, "kabe", 0, 12, 0], queue)
        # 連打（1 秒に 5 回）の 1 日は「回転ドア」。開きっぱなしに近くなるが「穴」にはしない
        mash = page.evaluate(
            """(() => { const out = []; for (const seed of [1, 2, 3]) { const d = Sim.create({ seed, first: seed === 1 }); let n = 0
              while (d.phase === "day") { const t = (n / 120) % 0.2; Sim.setHeld(d, t < 0.08); Sim.step(d, 1 / 120); n++ }
              for (let i = 0; i < 480; i++) Sim.step(d, 1 / 120)
              const r = Sim.result(d); out.push([r.verdict, r.presses > 150, r.openRatio > 0.9]) } return out })()"""
        )
        ok(all(m == ["kaiten", True, True] for m in mash), mash)
        # 結果の画像の番号の札: 13 人ぶつかった日でも、札が別の札の真下に隠れない（中心どうしが、半径より離れている）
        tags = page.evaluate(
            """(() => { let worst = 1e9, days = 0; for (let seed = 1; seed <= 120; seed++) { const r = Sim.run("never", seed, false); const t = Card.tagLayout(r.prints); days++
              for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) worst = Math.min(worst, Math.hypot(t[i].x - t[j].x, t[i].y - t[j].y)) }
              return [days, Math.round(worst), Card.TAG_R] })()"""
        )
        ok(tags[1] >= tags[2], tags)
        cards = page.evaluate(CARDS % json.dumps(LANGS))
        ok(cards == [], cards)
        ok(
            page.evaluate("Sim.VERDICTS.length") == 16
            and page.evaluate("Sim.VERDICTS.every((id) => Object.keys(STR).every((l) => STR[l]['stamp.' + id] && STR[l]['line.' + id]))"),
            "16 verdicts with labels",
        )

        # ---- 題名の場面: 何もしなくても店長がぶつかる。長押しで始まる ----
        st = page.evaluate("__debugState()")
        ok(st["screen"] == "title" and st["phase"] == "attract" and st["bonks"] == 0, st)
        box = page.evaluate(
            "(() => { const r = document.getElementById('hg-canvas').getBoundingClientRect(); return [r.width, r.height, document.documentElement.scrollWidth] })()"
        )
        ok(box[0] == 390 and box[1] >= 600 and box[2] == 390, box)
        page.mouse.move(195, 585)
        page.mouse.down()
        page.wait_for_function("__debugState().screen === 'play'", timeout=8000)
        ok(
            page.evaluate("__debugState().W") >= 0.5 and page.evaluate("document.body.classList.contains('hg-playing')"),
            "holding opens the door and starts the day",
        )
        page.mouse.up()
        page.wait_for_function("__debugState().W === 0", timeout=4000)
        ok(page.evaluate("__debugState().held") is False, "releasing closes the door")
        # 押している最中に画面が隠れたら（着信など）、離したことにする
        page.mouse.down()
        page.wait_for_function("__debugState().held === true")
        page.evaluate("window.dispatchEvent(new Event('blur'))")
        page.wait_for_function("__debugState().held === false", timeout=3000)
        page.mouse.up()
        page.close()

        # ---- 広い画面（タブレットやパソコン）: 遊ぶ場面の外側の余白を押しても開く。ボタンやリンクの上では始まらない ----
        wide = browser.new_context(viewport={"width": 1100, "height": 800}, locale="ja-JP", timezone_id="Asia/Tokyo")
        page = wide.new_page()
        page.goto(url + "?season=none")
        page.wait_for_function("typeof window.__debugState === 'function'")
        col = page.evaluate("(() => { const r = document.getElementById('hg-stage').getBoundingClientRect(); return [r.left, r.right] })()")
        ok(col[0] > 200 and col[1] < 900, col)
        page.click("#hg-sound")
        page.mouse.move(
            *page.evaluate(
                "(() => { const r = document.getElementById('hg-sound').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()"
            )
        )
        page.mouse.down()
        page.wait_for_timeout(600)
        ok(page.evaluate("[__debugState().screen, __debugState().held]") == ["title", False], "holding a button does not open the door")
        page.mouse.up()
        page.click(".door-how")
        page.wait_for_timeout(700)
        ok(
            page.evaluate("[__debugState().screen, window.scrollY > 100 || document.documentElement.scrollHeight <= innerHeight + 4]") == ["title", True],
            "the how-to link scrolls and does not start the day",
        )
        page.evaluate("window.scrollTo(0, 0)")
        page.mouse.move(60, 400)
        page.mouse.down()
        page.wait_for_function("__debugState().screen === 'play' && __debugState().W >= 0.5", timeout=8000)
        page.mouse.up()
        page.wait_for_function("__debugState().W === 0", timeout=4000)
        ok(page.evaluate("__debugState().held") is False, "pressing the margin beside the stage works as a hold")
        wide.close()

        # ---- 背の低い画面（X のアプリの中など）: 「あそびかた」のリンクが、操作の案内（長押しで ひらく）に重ならない ----
        for size, ua in [
            (
                (320, 568),
                "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Twitter for iPhone/11.0",
            ),
            ((390, 760), None),
        ]:
            opts = {
                "viewport": {"width": size[0], "height": size[1]},
                "device_scale_factor": 2,
                "is_mobile": True,
                "has_touch": True,
                "locale": "ja-JP",
                "timezone_id": "Asia/Tokyo",
            }
            if ua:
                opts["user_agent"] = ua
            small = browser.new_context(**opts)
            page = small.new_page()
            for lang in LANGS:
                page.goto(url + f"?season=none&lang={lang}")
                page.wait_for_function("typeof window.__debugState === 'function'")
                page.wait_for_timeout(300)
                hit = page.evaluate(
                    """(() => { const pill = document.querySelector('.door-how'); const shown = getComputedStyle(pill).visibility !== 'hidden'
                    const c = document.getElementById('hg-canvas').getBoundingClientRect(); const b = __debugState().hint; const r = pill.getBoundingClientRect()
                    // リンクの押せる範囲（見た目より 10px 広い）が、操作の案内に重なっていないこと
                    const overlap = r.right + 10 > c.left + b.x && r.left - 10 < c.left + b.x + b.w && r.bottom + 10 > c.top + b.y && r.top - 10 < c.top + b.y + b.h
                    const hint = document.elementFromPoint(c.left + b.x + 6, c.top + b.y + b.h / 2)
                    return [shown, overlap, !!(hint && hint.closest('.door-how')), Math.round(b.w)] })()"""
                )
                ok(hit[0] is False or (hit[1] is False and hit[2] is False), [size, lang, hit])
                if not ua:
                    ok(hit[0] is True, [size, lang, "the link is shown on an ordinary phone"])
            small.close()

        # ---- 自動で遊ぶ指定（?bot=）: 記録にも回数にも残さない。画面にさわれば、そこからは自分で操作できる ----
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type in ("error", "warning") else None)
        site_serve.LOG.clear()
        page.goto(url + "?autostart=1&bot=never&fast=1&season=none")
        page.wait_for_function("typeof window.__debugState === 'function' && __debugState().screen === 'result' && __debugState().hasImage", timeout=60000)
        page.wait_for_timeout(500)  # 結果の画面は、出た直後のタップを受けない
        auto = page.evaluate(
            "[__debugState().last.auto, __debugState().last.verdict, document.getElementById('door-book-count').textContent, document.getElementById('door-memo').hidden, JSON.stringify(localStorage)]"
        )
        ok(auto[:4] == [True, "kabe", "0 / 16", True] and "stamps" not in auto[4] and "days" not in auto[4], auto)
        ok(not any("/t/" in x for x in site_serve.LOG), site_serve.LOG)
        page.close()
        page = ctx.new_page()
        page.goto(url + "?autostart=1&bot=always&season=none")
        page.wait_for_function("typeof window.__debugState === 'function' && __debugState().W === 1")
        page.mouse.move(195, 585)
        page.mouse.down()
        page.mouse.up()
        page.wait_for_function("__debugState().W === 0", timeout=4000)
        ok(page.evaluate("__debugState().held") is False, "a touch takes control back from the bot")
        page.close()

        # ---- 人が遊ぶ 1 日（何も押さない。時計を早送りする）→ 結果の画面 ----
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type in ("error", "warning") else None)
        site_serve.LOG.clear()
        page.clock.install(time=0)
        page.clock.pause_at(1000)
        page.goto(url + "?autostart=1&season=none", wait_until="load")
        for _ in range(10):
            page.clock.run_for(5000)
        page.clock.resume()
        page.wait_for_function("typeof window.__debugState === 'function' && __debugState().screen === 'result' && __debugState().hasImage", timeout=60000)
        page.wait_for_timeout(500)  # 結果の画面は、出た直後のタップを受けない
        st = page.evaluate("__debugState()")
        last = st["last"]
        ok(
            last["verdict"] == "kabe" and last["bonks"] >= 10 and len(last["prints"]) == min(14, last["bonks"]) and last["entered"] == 0 and "auto" not in last,
            last,
        )
        # 初めての 1 日は種が固定なので、だれが遊んでも同じ 1 日になる
        ok(last["seed"] == 1, last["seed"])
        ok(st["shareText"].endswith(" #自動ドア手動") and str(last["bonks"]) in st["shareText"], st["shareText"])
        q = parse_qs(urlsplit(page.get_attribute("#hg-share-x", "href")).query)
        ok(q["text"] == [st["shareText"]] and q["url"] == ["https://games.hayaa.jp/games/auto-door?ref=share"], q)
        card = page.evaluate("(() => { const i = document.getElementById('hg-card'); return [i.naturalWidth, i.naturalHeight] })()")
        ok(card == [1080, 1350], card)
        ok(page.inner_text("#door-book-count") == "1 / 16" and page.evaluate("document.querySelectorAll('.is-found').length") == 1, "stamp book")
        ok(page.evaluate("document.getElementById('door-memo').hidden") is False and len(page.inner_text("#door-memo-text")) > 5, "manager's note")
        ok(page.inner_text("#hg-retry") == "もう1日はたらく", "retry label")
        # 言い回しを変える
        before = page.inner_text("#hg-sentence")
        ok(page.evaluate("document.getElementById('hg-vary').hidden") is False, "wording button")
        page.click("#hg-vary")
        after = page.inner_text("#hg-sentence")
        ok(after != before and parse_qs(urlsplit(page.get_attribute("#hg-share-x", "href")).query)["text"] == [after + " #自動ドア手動"], [before, after])
        # ボタンは画面の中にあり、広告の枠は（設定していないので）見えない
        geo = page.evaluate(
            "(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(); return [r('hg-retry').bottom, r('hg-share-x').bottom, innerHeight, getComputedStyle(document.querySelector('.hg-ad')).display] })()"
        )
        ok(geo[0] < geo[2] - 64 and geo[1] < geo[2] - 64 and geo[3] == "none", geo)
        page.wait_for_timeout(300)
        names = sorted(x.split("/t/")[1].split(".gif")[0] for x in site_serve.LOG if "/t/" in x)
        ok(names == ["end", "start"], names)
        # 言葉を切り替えると、結果の文と画像、スタンプ帳、店長メモも切り替わる
        for lang, word in [("en", "automatic door"), ("zh", "自動門"), ("ko", "자동문"), ("ja", "自動ドア")]:
            # 言葉の切り替えは題名の画面にあるので、ここでは選択を直接変える
            page.evaluate("(lang) => { const el = document.getElementById('hg-lang'); el.value = lang; el.dispatchEvent(new Event('change')) }", lang)
            page.wait_for_function("__debugState().hasImage")
            text = page.evaluate(
                "[__debugState().shareText, document.getElementById('door-memo-text').textContent, document.querySelector('.is-found').textContent, document.documentElement.lang]"
            )
            ok(word.lower() in text[0].lower() and text[0].endswith("#自動ドア手動") and len(text[1]) > 5 and len(text[2]) > 0, [lang, text])
        # 幅のせまいスマホでも、大きなボタン 2 つは 1 行に並び、文字がはみ出さない（4 つの言葉で）
        page.set_viewport_size({"width": 360, "height": 600})
        for lang in LANGS:
            page.evaluate("(lang) => { const el = document.getElementById('hg-lang'); el.value = lang; el.dispatchEvent(new Event('change')) }", lang)
            row = page.evaluate(
                """(() => { const a = document.getElementById('hg-retry'), b = document.getElementById('hg-share-x'); const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect()
                return { sameRow: Math.abs(ra.top - rb.top) < 2, fits: a.scrollWidth <= a.clientWidth + 1 && b.scrollWidth <= b.clientWidth + 1, inside: ra.left >= 0 && rb.right <= innerWidth,
                         book: [...document.querySelectorAll('.door-stamp.is-found')].every((c) => c.scrollWidth <= c.clientWidth + 1) } })()"""
            )
            ok(row == {"sameRow": True, "fits": True, "inside": True, "book": True}, [lang, row])
        page.evaluate("(() => { const el = document.getElementById('hg-lang'); el.value = 'ja'; el.dispatchEvent(new Event('change')) })()")
        page.set_viewport_size({"width": 390, "height": 760})

        # もう 1 日: 2 日目は題名の場面を飛ばして始まる
        page.click("#hg-retry")
        st = page.evaluate("__debugState()")
        ok(st["screen"] == "play" and st["run"] == 2 and st["phase"] == "day" and st["bonks"] == 0, st)
        ok(page.evaluate("__debugState().seed") != 1, "the second day is shuffled")
        page.close()
        ok(errors == [] and external == [], [errors, external])
        browser.close()

    server.shutdown()

    # ---- 広告を設定したとき: 遊んでいる間は出さず、結果の画面で、押すボタンから 150px 以上離して出す ----
    work = tmp / "site"
    shutil.copytree(SITE, work, ignore=shutil.ignore_patterns("dist", "__pycache__", "tests"))
    site = json.loads((work / "site.json").read_text(encoding="utf-8"))
    site["ads"].update(
        {"provider": "custom", "custom_name": "テスト広告", "custom_html": {"result": '<div id="cx" style="width:320px;height:100px;background:#ccc">AD</div>'}}
    )
    site.update({"operator": "テスト運営者", "contact_url": "https://x.com/example", "contact_label": "X (@example)"})
    (work / "site.json").write_text(json.dumps(site, ensure_ascii=False), encoding="utf-8")
    subprocess.run([sys.executable, "build.py", "--dist", str(tmp / "dist2"), "--only", GAME], cwd=work, check=True, capture_output=True)
    server = site_serve.start(tmp / "dist2")
    base = f"http://127.0.0.1:{server.server_address[1]}"
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
        for width, height in [(390, 664), (360, 600)]:
            ctx = browser.new_context(
                viewport={"width": width, "height": height}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ja-JP", timezone_id="Asia/Tokyo"
            )
            page = ctx.new_page()
            page.goto(f"{base}/games/{GAME}?autostart=1&bot=novice&fast=1&season=none")
            page.wait_for_function("typeof window.__debugState === 'function' && __debugState().screen === 'play'")
            page.wait_for_timeout(1500)
            ok(page.evaluate("document.querySelectorAll('iframe').length") == 0, "no ad while playing")
            page.wait_for_function("__debugState().screen === 'result' && __debugState().hasImage", timeout=60000)
            page.wait_for_timeout(500)  # 結果の画面は、出た直後のタップを受けない
            page.wait_for_function(
                "(() => { const f = document.querySelector('.hg-ad iframe'); return f && f.contentDocument && f.contentDocument.getElementById('cx') })()"
            )
            geo = page.evaluate(
                """(() => { const top = document.querySelector('.hg-ad').getBoundingClientRect().top
                const buttons = [...document.querySelectorAll('#hg-result button, #hg-result a')].filter((b) => b.offsetParent)
                return { gap: top - Math.max(...buttons.map((b) => b.getBoundingClientRect().bottom)), frames: document.querySelectorAll('iframe').length } })()"""
            )
            ok(geo["gap"] >= 150 and geo["frames"] == 1, [width, height, geo])
            ctx.close()
        browser.close()
    server.shutdown()
    shutil.rmtree(tmp, ignore_errors=True)
    print(f"auto-door tests ok ({checks} checks)")


if __name__ == "__main__":
    main()

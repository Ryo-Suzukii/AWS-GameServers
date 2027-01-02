"""kit/shell.js（題名 → 遊ぶ → 結果 → シェアの流れ）を、試験用の小さなゲームで確かめる。"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import site_serve
import test_build

INDEX = """<!doctype html>
<html lang="ja">
<head>
{{> game_head}}
<link rel="stylesheet" href="../../kit/kit.css">
<link rel="stylesheet" href="../../kit/shell.css">
</head>
<body>
<div class="hg-stage" id="hg-stage">
  <canvas id="hg-canvas"></canvas>
  <section class="hg-title" id="hg-title">
    <h1 class="hg-title-name">{{game.title}}</h1>
    <p class="hg-title-pitch" data-i18n="pitch">3回さわると終わります</p>
    <button class="hg-btn hg-btn-big" id="hg-start" type="button" data-i18n="hg.start">あそぶ</button>
  </section>
  {{> game_tools}}
</div>
{{> game_result}}
<div class="hg-below" id="hg-below">
  <h2>遊び方</h2>
  <p>画面を3回さわるだけです。</p>
  <div class="hg-ad" data-placement="result" data-size="320x100" hidden></div>
</div>
<script type="application/json" id="hg-config">{{{config_json}}}</script>
<script src="../../kit/kit.js"></script>
<script src="../../kit/shell.js"></script>
<script src="demo.js"></script>
</body>
</html>
"""

DEMO = """"use strict"
const Core = (() => {
  let api, canvas, taps = 0, seed = 0, playing = false
  return {
    setup(c, a) { canvas = c; api = a; window.demoApi = a; HG.input.guard(c); HG.input.pointer(c, { down() { if (!playing) return; taps++; if (taps >= 3) { playing = false; api.finish({ taps, seed }) } } }) },
    start(o) { taps = 0; seed = o.seed; playing = true },
    debug() { return { taps, seed, playing } },
  }
})()
const Card = {
  render(result, { lang }) {
    if (result.broken) throw new Error("cannot draw this result")
    const c = document.createElement("canvas"); c.width = 1080; c.height = 1350
    const g = c.getContext("2d"); g.fillStyle = "#faf6ee"; g.fillRect(0, 0, 1080, 1350); g.fillStyle = "#1d1b18"; g.font = HG.draw.font(120); g.textAlign = "center"
    g.fillText(lang === "en" ? result.taps + " taps" : result.taps + "回", 540, 700); return c
  },
  sentence(result, lang, n) { const extra = ["", "指は無事です。", "もう一回やります。"][n || 0]; return lang === "en" ? `I touched it ${result.taps} times.` : `${result.taps}回さわりました。${extra}` },
  sentenceCount(result, lang) { return lang === "en" ? 1 : 3 },
  code() { return "a1" },
}
HG.shell({ core: Core, card: Card, strings: { ja: { pitch: "3回さわると終わります" }, en: { pitch: "Touch three times" } } })
"""


def make(tmp, ads=None, quote=""):
    work = test_build.make_site(tmp, ads=ads, game=False)
    g = work / "games" / "shelldemo"
    (g / "static" / "s").mkdir(parents=True)
    (g / "static" / "og.png").write_bytes(test_build.PNG)
    (g / "static" / "s" / "a1.png").write_bytes(test_build.PNG)
    share = {"hashtag": "シェルデモ", "pages": [{"code": "a1", "title": "結果", "image": "s/a1.png"}]}
    if quote:
        share["quote_url"] = quote
    (g / "game.json").write_text(
        json.dumps(
            {
                "title": "シェルのデモ",
                "description": "テスト用",
                "thumbnail": "og.png",
                "langs": ["ja", "en"],
                "events": ["start", "end", "retry", "share-x", "share-image", "share-copy", "share-save"],
                "share": share,
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    (g / "index.html").write_text(INDEX, encoding="utf-8")
    (g / "demo.js").write_text(DEMO, encoding="utf-8")
    subprocess.run([sys.executable, "build.py", "--dist", str(tmp / "dist")], cwd=work, check=True, capture_output=True)
    return tmp / "dist"


def main():
    tmp = Path(tempfile.mkdtemp(prefix="shelltest-"))
    checks = 0

    def ok(cond, msg):
        nonlocal checks
        if not cond:
            raise AssertionError(msg)
        checks += 1

    dist = make(tmp)
    html = (dist / "games/shelldemo/index.html").read_text(encoding="utf-8")
    # 題名の画面は、JavaScript が動く前から HTML にある
    static = html.split("<script")[0]
    ok('id="hg-start"' in static and "シェルのデモ" in static and "あそぶ" in static, "static title screen")
    ok('twitter:card" content="summary_large_image"' in html and 'og:image" content="https://games.hayaa.jp/games/shelldemo/og.png"' in html, "card tags")
    server = site_serve.start(dist)
    base = f"http://127.0.0.1:{server.server_address[1]}"

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
        ctx = browser.new_context(viewport={"width": 390, "height": 760}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ja-JP")
        ctx.grant_permissions(["clipboard-read", "clipboard-write"])
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.goto(f"{base}/games/shelldemo?seed=77")
        page.wait_for_function("typeof window.__debugState === 'function'")
        st = page.evaluate("__debugState()")
        ok(st["screen"] == "title" and st["run"] == 0, st)
        ok(page.evaluate("document.getElementById('hg-result').hidden") is True, "result hidden on title")
        ok(page.evaluate("document.getElementById('hg-lang').options.length") == 2, "language choices")

        # 言葉の切り替え
        page.select_option("#hg-lang", "en")
        ok(
            page.inner_text("#hg-start") == "Play"
            and page.inner_text(".hg-title-pitch") == "Touch three times"
            and page.evaluate("document.documentElement.lang") == "en",
            "english strings",
        )
        page.select_option("#hg-lang", "ja")
        ok(page.inner_text("#hg-start") == "あそぶ", "japanese strings")

        # 音の切り替え
        ok(page.get_attribute("#hg-sound", "aria-pressed") == "true", "sound on")
        page.click("#hg-sound")
        ok(page.get_attribute("#hg-sound", "aria-pressed") == "false" and page.evaluate("HG.sfx.enabled") is False, "sound off")

        # 遊ぶ
        site_serve.LOG.clear()
        page.click("#hg-start")
        st = page.evaluate("__debugState()")
        ok(st["screen"] == "play" and st["seed"] == 77 and st["playing"] is True, st)
        ok(
            page.evaluate(
                "[document.body.classList.contains('hg-playing'), getComputedStyle(document.getElementById('hg-title')).display, getComputedStyle(document.getElementById('hg-lang')).display]"
            )
            == [True, "none", "none"],
            "play state",
        )
        for _ in range(3):
            page.mouse.click(195, 400)
        page.wait_for_function("__debugState().screen === 'result' && __debugState().hasImage")
        page.wait_for_timeout(500)  # 結果の画面は、出た直後のタップを受けない
        st = page.evaluate("__debugState()")
        ok(st["last"] == {"taps": 3, "seed": 77} and st["shareText"] == "3回さわりました。 #シェルデモ", st)
        ok(
            page.evaluate(
                "[document.body.classList.contains('hg-playing'), document.getElementById('hg-stage').hidden, document.getElementById('hg-result').hidden, window.scrollY]"
            )
            == [False, True, False, 0],
            "result state",
        )
        page.wait_for_function("document.getElementById('hg-card').naturalWidth === 1080")
        ok(
            page.evaluate("document.getElementById('hg-card').src.startsWith('blob:')") and page.get_attribute("#hg-card", "alt") == "3回さわりました。",
            "result image",
        )
        href = page.get_attribute("#hg-share-x", "href")
        q = parse_qs(urlsplit(href).query)
        ok(
            href.startswith("https://x.com/intent/tweet?")
            and q == {"text": ["3回さわりました。 #シェルデモ"], "url": ["https://games.hayaa.jp/games/shelldemo/s/a1?ref=share"]},
            href,
        )
        ok(
            page.get_attribute("#hg-share-x", "target") == "_blank" and page.get_attribute("#hg-share-x", "rel") == "noopener",
            "share link opens a new tab in a normal browser",
        )
        ok(page.evaluate("document.getElementById('hg-share-save').hidden") is False, "save is offered in a normal browser")

        # ボタンは、押しやすい大きさで、画面の下の端から離れている
        boxes = page.evaluate(
            "['hg-retry','hg-share-x','hg-share-copy'].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), Math.round(r.bottom)] })"
        )
        ok(all(w >= 44 and h >= 44 for w, h, _ in boxes), boxes)
        ok(all(b <= 760 - 72 for _, _, b in boxes[:2]), f"primary buttons sit above the bottom strip: {boxes}")
        # 広告の枠は、ボタンから 150px 以上離れている（設定していないので見えない）
        gap = page.evaluate(
            "(() => { const ad = document.querySelector('.hg-ad'); ad.hidden = false; const top = ad.getBoundingClientRect().top; ad.hidden = true; return top - document.getElementById('hg-share-copy').getBoundingClientRect().bottom })()"
        )
        ok(gap >= 150, f"ad slot is {gap}px below the buttons")
        ok(page.evaluate("document.querySelector('.hg-ad').hidden") is True, "no ad without a provider")

        # 言い回しを変える: 文と投稿のリンクが変わり、画像は作り直さない
        ok(page.evaluate("document.getElementById('hg-vary').hidden") is False and page.inner_text("#hg-vary") == "ひとことを変える", "vary button")
        src = page.get_attribute("#hg-card", "src")
        page.click("#hg-vary")
        ok(
            page.inner_text("#hg-sentence") == "3回さわりました。指は無事です。"
            and page.evaluate("__debugState().shareText") == "3回さわりました。指は無事です。 #シェルデモ",
            "second wording",
        )
        ok(
            parse_qs(urlsplit(page.get_attribute("#hg-share-x", "href")).query)["text"] == ["3回さわりました。指は無事です。 #シェルデモ"],
            "link follows the wording",
        )
        ok(page.get_attribute("#hg-card", "src") == src, "image is not re-rendered")
        page.click("#hg-vary")
        page.click("#hg-vary")
        ok(page.inner_text("#hg-sentence") == "3回さわりました。", "wording wraps around")

        # 文のコピー
        page.click("#hg-share-copy")
        page.wait_for_function("document.getElementById('hg-toast').classList.contains('hg-show')")
        ok(
            page.inner_text("#hg-toast") == "文をコピーしました"
            and page.evaluate("navigator.clipboard.readText()") == "3回さわりました。 #シェルデモ\nhttps://games.hayaa.jp/games/shelldemo?ref=copy",
            "copy carries the game URL",
        )

        # 計測
        page.wait_for_timeout(300)
        names = sorted(x.split("/t/")[1].split(".gif")[0] for x in site_serve.LOG if "/t/" in x)
        ok(names == ["end", "share-copy", "start"], names)

        # もう一回（2 回目は種を固定しない）
        site_serve.LOG.clear()
        page.click("#hg-retry")
        st = page.evaluate("__debugState()")
        ok(st["screen"] == "play" and st["run"] == 2 and st["seed"] != 77, st)
        for _ in range(3):
            page.mouse.click(195, 400)
        page.wait_for_function("__debugState().screen === 'result' && __debugState().hasImage")
        page.wait_for_timeout(500)  # 結果の画面は、出た直後のタップを受けない
        page.wait_for_timeout(300)
        names = sorted(x.split("/t/")[1].split(".gif")[0] for x in site_serve.LOG if "/t/" in x)
        ok(names == ["end", "retry"], names)

        # ほかのページへ行って「戻る」と、結果の画面に戻る
        page.goto(f"{base}/about")
        page.go_back()
        page.wait_for_function("typeof window.__debugState === 'function' && __debugState().screen === 'result'")
        page.wait_for_timeout(500)  # 結果の画面は、出た直後のタップを受けない
        ok(page.evaluate("__debugState().last.taps") == 3, "result restored after back")
        stored = page.evaluate("JSON.parse(sessionStorage.getItem('hg:shelldemo:last'))")
        ok(stored["r"]["taps"] == 3 and stored["b"] == page.evaluate("HG.config.build"), stored)
        # 別のビルドで出た結果（デプロイで結果の形が変わったあと）は戻さない
        page.evaluate("sessionStorage.setItem('hg:shelldemo:last', JSON.stringify({ b: 'older-build', r: { taps: 9, seed: 1 } }))")
        page.goto(f"{base}/about")
        page.go_back()
        page.wait_for_function("typeof window.__debugState === 'function'")
        st = page.evaluate("[__debugState().screen, document.getElementById('hg-result').hidden, document.getElementById('hg-stage').hidden]")
        ok(st == ["title", True, False], st)
        # 形の違う古い保存（ビルドの印が無い）も戻さない
        page.evaluate("sessionStorage.setItem('hg:shelldemo:last', JSON.stringify({ old: 1 }))")
        page.goto(f"{base}/about")
        page.go_back()
        page.wait_for_function("typeof window.__debugState === 'function'")
        ok(page.evaluate("__debugState().screen") == "title", "old format is ignored")
        # 文や画像が作れない結果は、題名の画面に戻して保存も消す（結果の画面が半分だけ出た状態にしない）
        page.evaluate("sessionStorage.setItem('hg:shelldemo:last', JSON.stringify({ b: HG.config.build, r: { broken: true } }))")
        page.goto(f"{base}/about")
        page.go_back()
        page.wait_for_function("typeof window.__debugState === 'function'")
        st = page.evaluate(
            "[__debugState().screen, __debugState().run, document.getElementById('hg-result').hidden, document.getElementById('hg-stage').hidden, document.body.classList.contains('hg-playing'), sessionStorage.getItem('hg:shelldemo:last')]"
        )
        ok(st == ["title", 0, True, False, False, None], st)
        page.click("#hg-start")
        ok(page.evaluate("__debugState().screen") == "play", "the game can still be started")
        ok(errors == [], errors)
        page.close()

        # 細工した ref（絵文字の途中で切れる長さ）が付いていても、遊べる
        page = ctx.new_page()
        errors2 = []
        page.on("pageerror", lambda e: errors2.append(str(e)))
        page.goto(f"{base}/games/shelldemo?ref=aaaaaaaaaaaaaaaaaaaaaaa%F0%9F%98%80")
        page.wait_for_function("typeof window.__debugState === 'function'")
        page.click("#hg-start")
        for _ in range(3):
            page.mouse.click(195, 400)
        page.wait_for_function("__debugState().screen === 'result' && __debugState().hasImage")
        page.wait_for_timeout(500)  # 結果の画面は、出た直後のタップを受けない
        ok(errors2 == [] and page.evaluate("__debugState().last.taps") == 3, errors2)
        page.close()

        # 結果の画面が出た直後のタップは受けない（遊びの最後のタップが、ちょうど下に出てきたボタンを押してしまわないように）
        page = ctx.new_page()
        page.goto(f"{base}/games/shelldemo?autostart=1")
        page.wait_for_function("typeof window.__debugState === 'function' && __debugState().screen === 'play'")
        for _ in range(3):
            page.mouse.click(195, 400)
        early = page.evaluate(
            "(() => { document.getElementById('hg-retry').click(); document.getElementById('hg-share-copy').click(); return [__debugState().screen, __debugState().run] })()"
        )
        ok(early == ["result", 1], early)
        page.wait_for_timeout(500)
        page.click("#hg-retry")
        ok(page.evaluate("[__debugState().screen, __debugState().run]") == ["play", 2], "retry works after the guard time")
        page.close()

        # ?autostart=1
        page = ctx.new_page()
        page.goto(f"{base}/games/shelldemo?autostart=1&seed=5&lang=en")
        page.wait_for_function("typeof window.__debugState === 'function' && __debugState().screen === 'play'")
        ok(page.evaluate("__debugState().seed") == 5, "autostart with a seed")
        for _ in range(3):
            page.mouse.click(195, 400)
        page.wait_for_function("__debugState().screen === 'result'")
        page.wait_for_timeout(500)  # 結果の画面は、出た直後のタップを受けない
        ok(page.evaluate("__debugState().shareText") == "I touched it 3 times. #シェルデモ" and page.inner_text("#hg-retry") == "Again", "english result")
        ok(page.evaluate("document.getElementById('hg-vary').hidden") is True, "no vary button with a single wording")
        page.close()

        # ゲームの側から始めることもできる（題名の画面で canvas をさわって始めるゲーム用）。題名の文字は指を通す
        page = ctx.new_page()
        page.goto(f"{base}/games/shelldemo")
        page.wait_for_function("typeof window.__debugState === 'function'")
        ok(
            page.evaluate(
                "[getComputedStyle(document.getElementById('hg-title')).pointerEvents, getComputedStyle(document.getElementById('hg-start')).pointerEvents]"
            )
            == ["none", "auto"],
            "title overlay lets touches through",
        )
        ok(page.evaluate("document.elementFromPoint(195, 300).id") == "hg-canvas", "the canvas is reachable under the title")
        site_serve.LOG.clear()
        page.evaluate("demoApi.begin()")
        ok(page.evaluate("__debugState().screen") == "play" and page.evaluate("document.body.classList.contains('hg-playing')"), "begin() starts a run")
        page.wait_for_timeout(200)
        ok(any("/t/start.gif" in x for x in site_serve.LOG), "begin() is counted as a start")
        page.close()

        # キーボードでも始められる
        page = ctx.new_page()
        page.goto(f"{base}/games/shelldemo")
        page.wait_for_function("typeof window.__debugState === 'function'")
        page.keyboard.press("Enter")
        ok(page.evaluate("__debugState().screen") == "play", "enter starts the game")
        page.close()
        ctx.close()

        # iPhone の X アプリの中: 同じ画面で開く、保存のボタンは出さない
        ctx = browser.new_context(
            viewport={"width": 390, "height": 664},
            device_scale_factor=2,
            is_mobile=True,
            has_touch=True,
            user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Twitter for iPhone/11.50",
        )
        page = ctx.new_page()
        page.goto(f"{base}/games/shelldemo?autostart=1")
        page.wait_for_function("typeof window.__debugState === 'function' && __debugState().screen === 'play'")
        for _ in range(3):
            page.mouse.click(195, 300)
        page.wait_for_function("__debugState().screen === 'result'")
        page.wait_for_timeout(500)  # 結果の画面は、出た直後のタップを受けない
        ok(page.get_attribute("#hg-share-x", "target") is None and page.evaluate("document.getElementById('hg-share-save').hidden") is True, "X iPhone viewer")
        boxes = page.evaluate("['hg-retry','hg-share-x'].map(id => Math.round(document.getElementById(id).getBoundingClientRect().bottom))")
        ok(all(b <= 664 - 64 for b in boxes), f"buttons clear the docked bar on a short viewport: {boxes}")
        ctx.close()
        server.shutdown()

        # 告知の投稿の URL を設定すると、引用になる
        dist = make(tmp, quote="https://x.com/example_dev/status/2012345678901234567")
        server = site_serve.start(dist)
        base = f"http://127.0.0.1:{server.server_address[1]}"
        ctx = browser.new_context(viewport={"width": 390, "height": 760})
        page = ctx.new_page()
        page.goto(f"{base}/games/shelldemo?autostart=1")
        page.wait_for_function("typeof window.__debugState === 'function' && __debugState().screen === 'play'")
        for _ in range(3):
            page.mouse.click(195, 400)
        page.wait_for_function("__debugState().screen === 'result'")
        page.wait_for_timeout(500)  # 結果の画面は、出た直後のタップを受けない
        q = parse_qs(urlsplit(page.get_attribute("#hg-share-x", "href")).query)
        ok(q["url"] == ["https://x.com/example_dev/status/2012345678901234567"], q)
        ctx.close()
        server.shutdown()

        # 広告: 結果の画面が出てから読み込む
        dist = make(tmp, ads={"provider": "adsense", "adsense_client": "ca-pub-1234567890123456", "adsense_slots": {"result": "111"}})
        server = site_serve.start(dist)
        base = f"http://127.0.0.1:{server.server_address[1]}"
        ctx = browser.new_context(viewport={"width": 390, "height": 760})
        requested = []
        ctx.route("**/pagead2.googlesyndication.com/**", lambda route: (requested.append(route.request.url), route.abort()))
        page = ctx.new_page()
        page.goto(f"{base}/games/shelldemo")
        page.wait_for_function("typeof window.__debugState === 'function'")
        page.click("#hg-start")
        page.wait_for_timeout(200)
        ok(requested == [] and page.evaluate("document.querySelectorAll('ins').length") == 0, "no ad before the result")
        for _ in range(3):
            page.mouse.click(195, 400)
        page.wait_for_function("__debugState().screen === 'result'")
        page.wait_for_timeout(500)  # 結果の画面は、出た直後のタップを受けない
        page.wait_for_timeout(200)
        ok(
            len(requested) == 1
            and page.evaluate("(() => { const i = document.querySelector('.hg-ad ins'); return [i.style.width, i.dataset.adSlot] })()") == ["320px", "111"],
            "ad on the result screen",
        )
        page.click("#hg-retry")
        for _ in range(3):
            page.mouse.click(195, 400)
        page.wait_for_function("__debugState().screen === 'result' && __debugState().run === 2")
        page.wait_for_timeout(500)  # 結果の画面は、出た直後のタップを受けない
        ok(len(requested) == 1 and page.evaluate("document.querySelectorAll('ins').length") == 1, "the ad is not reloaded on the next result")
        ctx.close()
        server.shutdown()

        # 広告（その他のサービス）: タグが document.write を使っていても、結果の画面は消えない
        dist = make(
            tmp,
            ads={
                "provider": "custom",
                "custom_name": "テスト広告",
                "custom_html": {"result": "<script>document.write('<div id=cx style=\"width:320px;height:100px;background:#ccc\">AD</div>')</script>"},
            },
        )
        server = site_serve.start(dist)
        base = f"http://127.0.0.1:{server.server_address[1]}"
        ctx = browser.new_context(viewport={"width": 390, "height": 760})
        page = ctx.new_page()
        errors3 = []
        page.on("pageerror", lambda e: errors3.append(str(e)))
        page.goto(f"{base}/games/shelldemo")
        page.wait_for_function("typeof window.__debugState === 'function'")
        page.click("#hg-start")
        page.wait_for_timeout(200)
        ok(page.evaluate("document.querySelectorAll('iframe').length") == 0, "no ad frame before the result")
        for _ in range(3):
            page.mouse.click(195, 400)
        page.wait_for_function("__debugState().screen === 'result' && __debugState().hasImage")
        page.wait_for_timeout(500)  # 結果の画面は、出た直後のタップを受けない
        page.wait_for_function(
            "(() => { const f = document.querySelector('.hg-ad iframe'); return f && f.contentDocument && f.contentDocument.getElementById('cx') })()"
        )
        geo = page.evaluate("""(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(); const f = document.querySelector('.hg-ad iframe').getBoundingClientRect();
            return { result: !document.getElementById('hg-result').hidden, card: document.getElementById('hg-card').naturalWidth, gap: f.top + scrollY - (r('hg-share-copy').bottom + scrollY), frames: document.querySelectorAll('iframe').length } })()""")
        ok(geo["result"] and geo["card"] == 1080 and geo["gap"] >= 150 and geo["frames"] == 1 and errors3 == [], [geo, errors3])
        page.click("#hg-retry")
        for _ in range(3):
            page.mouse.click(195, 400)
        page.wait_for_function("__debugState().screen === 'result' && __debugState().run === 2")
        page.wait_for_timeout(500)  # 結果の画面は、出た直後のタップを受けない
        ok(page.evaluate("document.querySelectorAll('iframe').length") == 1, "the ad frame is not reloaded on the next result")
        ctx.close()
        browser.close()

    server.shutdown()
    shutil.rmtree(tmp)
    print(f"shell tests ok ({checks} checks)")


if __name__ == "__main__":
    main()

"""kit.js をブラウザ（スマホ相当の画面）で動かして確かめる。"""

import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import site_serve
import test_build

SITE = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent
test_build.SITE = SITE


def mulberry32(seed):
    a = seed & 0xFFFFFFFF

    def imul(x, y):
        return (x * y) & 0xFFFFFFFF

    def nxt():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = a
        t = imul(t ^ (t >> 15), t | 1)
        t ^= (t + imul(t ^ (t >> 7), t | 61)) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296

    return nxt


def fnv1a(text):
    h = 2166136261
    for ch in text:
        code = ord(ch)
        units = [code] if code < 0x10000 else [0xD800 + ((code - 0x10000) >> 10), 0xDC00 + ((code - 0x10000) & 0x3FF)]
        for u in units:
            h ^= u
            h = (h * 16777619) & 0xFFFFFFFF
    return h


def build(tmp, ads=None):
    work = test_build.make_site(tmp, ads=ads)
    subprocess.run([sys.executable, "build.py", "--dist", str(tmp / "dist")], cwd=work, check=True, capture_output=True)
    return tmp / "dist"


def main():
    tmp = Path(tempfile.mkdtemp(prefix="kittest-"))
    checks = 0

    def ok(cond, msg):
        nonlocal checks
        if not cond:
            raise AssertionError(msg)
        checks += 1

    dist = build(tmp)
    server = site_serve.start(dist)
    base = f"http://127.0.0.1:{server.server_address[1]}"

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
        iphone = {
            "viewport": {"width": 390, "height": 664},
            "device_scale_factor": 3,
            "is_mobile": True,
            "has_touch": True,
            "locale": "ja-JP",
            "user_agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Twitter for iPhone/11.0",
        }
        ctx = browser.new_context(**iphone)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.goto(f"{base}/games/demo")
        page.wait_for_function("window.demo && window.demo.frames > 5")

        # 画面の大きさ
        ok(page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--app-h')") == "664px", "--app-h")
        box = page.evaluate("(() => { const r = document.getElementById('stage').getBoundingClientRect(); return [r.width, r.height] })()")
        ok(box == [390, 664], box)
        ok(page.evaluate("[HG.viewport.width, HG.viewport.height]") == [390, 664], "viewport size")
        canvas = page.evaluate("(() => { const c = document.getElementById('c'); return [c.width, c.height, window.demo.canvas.dpr] })()")
        ok(canvas == [780, 1328, 2], canvas)  # 画素密度 3 の端末でも 2 までに抑える
        page.set_viewport_size({"width": 390, "height": 600})
        page.wait_for_function("HG.viewport.height === 600")
        ok(page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--app-h')") == "600px", "--app-h after resize")

        # 端末の判定
        ok(page.evaluate("[HG.env.ios, HG.env.android, HG.env.inApp, HG.env.touch]") == [True, False, True, True], "env")

        # ループ: 約 1 秒で、更新が毎秒 60 回前後
        u0 = page.evaluate("window.demo.updates")
        page.wait_for_timeout(1000)
        u1 = page.evaluate("window.demo.updates")
        ok(45 <= u1 - u0 <= 75, f"updates per second: {u1 - u0}")

        # 入力: 押す → 動かす → 離すを 1 本目の指だけ追う。外で離しても「離した」が届く
        page.evaluate("""(() => { window.ev = []; const el = document.getElementById('stage'); HG.input.guard(el);
            HG.input.pointer(el, { down: p => ev.push(['down', Math.round(p.x), Math.round(p.y)]), move: p => ev.push(['move', Math.round(p.x)]), up: p => ev.push(['up']) }) })()""")
        page.mouse.move(100, 200)
        page.mouse.down()
        page.mouse.move(150, 220)
        page.mouse.up()
        ok(page.evaluate("ev") == [["down", 100, 200], ["move", 150], ["up"]], page.evaluate("ev"))
        page.evaluate("ev.length = 0")
        page.mouse.move(100, 200)
        page.mouse.down()
        page.evaluate("window.dispatchEvent(new Event('blur'))")
        ok(page.evaluate("ev.map(e => e[0])") == ["down", "up"], "blur releases the press")
        page.mouse.up()
        ok(page.evaluate("ev.map(e => e[0])") == ["down", "up"], "no second up")
        ok(page.evaluate("getComputedStyle(document.getElementById('stage')).touchAction") == "none", "touch-action")
        # 2 本の指: 次の指が先に触れてから前の指を離しても、押しっぱなしのまま。最後の 1 本が離れたときにだけ「離した」になる
        page.evaluate("ev.length = 0")
        multi = page.evaluate(
            """(() => { const el = document.getElementById('stage'); const fire = (type, id, x) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: 300, bubbles: true }))
            fire('pointerdown', 11, 100); fire('pointerdown', 12, 250); const afterSecond = ev.map(e => e[0]).join()
            fire('pointerup', 11, 100); const afterFirstUp = ev.map(e => e[0]).join()
            fire('pointermove', 12, 260); fire('pointerup', 12, 260); fire('pointerup', 12, 260)
            return [afterSecond, afterFirstUp, ev.map(e => e[0]).join()] })()"""
        )
        ok(multi == ["down,move", "down,move", "down,move,move,up"], multi)
        # 取り消された指（pointercancel）も数からはずれる
        page.evaluate("ev.length = 0")
        cancel = page.evaluate(
            """(() => { const el = document.getElementById('stage'); const fire = (type, id) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: 100, clientY: 300, bubbles: true }))
            fire('pointerdown', 21); fire('pointerdown', 22); fire('pointercancel', 21); fire('pointercancel', 22); fire('pointerdown', 23); fire('pointerup', 23)
            return ev.map(e => e[0]).join() })()"""
        )
        ok(cancel == "down,move,up,down,up", cancel)
        # update の中でループを止めたら、それ以上は進まない
        ok(
            page.evaluate("""(async () => { let n = 0; const l = HG.loop({ update() { n++; if (n === 3) l.stop() }, render() {} }); l.start();
            await new Promise(r => setTimeout(r, 300)); return [n, l.running] })()""")
            == [3, False],
            "loop stops inside update",
        )

        # 乱数（種が同じなら同じ並び）と文字列のハッシュ
        ref = mulberry32(123456)
        expect = [ref() for _ in range(5)]
        got = page.evaluate("(() => { const r = HG.rng(123456); return [r(), r(), r(), r(), r()] })()")
        ok(got == expect, (got, expect))
        ok(page.evaluate("HG.hash('定時で帰る')") == fnv1a("定時で帰る"), "hash")
        ok(
            page.evaluate(
                "(() => { const a = HG.rng('today'), b = HG.rng('today'); return a.int(1000) === b.int(1000) && a.pick([1,2,3]) === b.pick([1,2,3]) })()"
            ),
            "string seed",
        )
        ok(page.evaluate("(() => { const s = HG.rng(1).shuffle([1,2,3,4,5,6]); return s.slice().sort().join() === '1,2,3,4,5,6' })()"), "shuffle keeps items")
        ok(
            page.evaluate(
                "(() => { const r = HG.rng(9); for (let i = 0; i < 1000; i++) { const v = r.range(2, 5); if (v < 2 || v >= 5) return false; const n = r.int(3); if (n < 0 || n > 2) return false } return true })()"
            ),
            "range/int bounds",
        )

        # 日付: 日本時間の 0 時に日付が変わる（UTC では 15 時）
        d = page.evaluate("[HG.day.number(new Date('2027-01-01T14:59:59Z')), HG.day.number(new Date('2027-01-01T15:00:00Z'))]")
        ok(d[1] == d[0] + 1, d)
        ok(
            page.evaluate("HG.day.parts(new Date('2027-01-03T15:30:00Z'))") == {"y": 2027, "m": 1, "d": 4, "w": 1, "h": 0, "min": 30},
            "JST parts (Mon 1/4 00:30)",
        )

        # 保存: 通常と、保存できない端末
        page.evaluate("HG.store.set('best', {score: 3})")
        ok(page.evaluate("localStorage.getItem('hg:demo:best')") == '{"score":3}', "store key")
        ok(page.evaluate("HG.store.get('best').score") == 3 and page.evaluate("HG.store.get('none', 7)") == 7, "store get")
        page.evaluate(
            "(() => { Storage.prototype.setItem = () => { throw new Error('quota') }; Storage.prototype.getItem = () => { throw new Error('denied') } })()"
        )
        page.evaluate("HG.store.set('x', 5)")
        ok(page.evaluate("HG.store.get('x')") == 5, "store falls back to memory")

        # 言葉
        ok(page.evaluate("[HG.i18n.lang, document.documentElement.lang]") == ["ja", "ja"], "default lang")
        page.evaluate("HG.i18n.define({ ja: { hi: 'こんにちは {name}', only: '日本語だけ' }, en: { hi: 'Hello {name}' } })")
        ok(page.evaluate("HG.i18n.t('hi', {name: 'A'})") == "こんにちは A", "t ja")
        page.evaluate("HG.i18n.set('en')")
        ok(
            page.evaluate("[HG.i18n.t('hi', {name: 'A'}), HG.i18n.t('only'), HG.i18n.t('nokey'), document.documentElement.lang]")
            == ["Hello A", "日本語だけ", "nokey", "en"],
            "t en + fallback",
        )
        page.evaluate("HG.i18n.set('xx')")
        ok(page.evaluate("HG.i18n.lang") == "en", "unsupported lang ignored")

        # シェア
        url = page.evaluate(
            "HG.share.intentUrl({ text: '退社時刻 18:00 でした。\\nお先に & 失礼 +1 #定時で帰るゲーム', url: 'https://games.hayaa.jp/games/demo/s/a1?ref=s' })"
        )
        ok(
            url.startswith("https://x.com/intent/tweet?text=")
            and "+" not in url.split("?", 1)[1]
            and "%20" in url
            and "%0A" in url
            and "%26" in url
            and "%2B1" in url,
            url,
        )
        from urllib.parse import parse_qs, urlsplit

        q = parse_qs(urlsplit(url).query)
        ok(q == {"text": ["退社時刻 18:00 でした。\nお先に & 失礼 +1 #定時で帰るゲーム"], "url": ["https://games.hayaa.jp/games/demo/s/a1?ref=s"]}, q)
        ok("%23" in url, "hashtag is carried inside the text")
        # 告知の投稿の URL が無ければ、シェア用ページ（どこから来たか分かる印つき）を載せる
        ok(page.evaluate("HG.share.targetUrl('a1')") == "https://games.hayaa.jp/games/demo/s/a1?ref=share", "targetUrl without quote")
        # アプリ内ブラウザでは同じ画面で開く（新しいタブを開けないことがある）
        ok(
            page.evaluate(
                "(() => { const a = document.createElement('a'); a.target = '_blank'; HG.share.bind(a, { text: 'x', url: 'https://games.hayaa.jp/' }); return [a.target, a.rel, a.href] })()"
            )
            == ["", "noopener", "https://x.com/intent/tweet?text=x&url=https%3A%2F%2Fgames.hayaa.jp%2F"],
            "bind in-app",
        )
        ok(
            page.evaluate(
                "[HG.env.xIos, HG.share.canDownload(), getComputedStyle(document.documentElement).getPropertyValue('--hg-top'), getComputedStyle(document.documentElement).getPropertyValue('--hg-bottom')]"
            )
            == [True, False, "0px", "64px"],
            "X iPhone viewer adjustments",
        )
        ok(page.evaluate("HG.share.pageUrl('a1', {ref: 's'})") == "https://games.hayaa.jp/games/demo/s/a1?ref=s", "pageUrl")
        ok(page.evaluate("HG.share.pageUrl()") == "https://games.hayaa.jp/games/demo", "pageUrl without code")
        # game.json に無い code では、シェア用ページの URL を作らない（開くと 404 になるため）
        ok(
            page.evaluate("[HG.share.pageUrl('zz', {ref: 's'}), HG.share.targetUrl('zz'), HG.share.targetUrl('zz')]")
            == ["https://games.hayaa.jp/games/demo?ref=s", "https://games.hayaa.jp/games/demo?ref=share", "https://games.hayaa.jp/games/demo?ref=share"],
            "unknown share code",
        )
        # ページ内のリンク: <base> があっても、ページを読み直さずにその場所へ動く
        moved = page.evaluate("""(() => { window.__mark = 1; const far = document.createElement('div'); far.id = 'far'; far.style.cssText = 'margin-top:3000px;height:10px';
            document.body.appendChild(far); const a = document.createElement('a'); a.href = '#far'; a.id = 'frag'; a.textContent = 'x'; document.body.appendChild(a);
            const before = location.href; a.click(); const b = document.createElement('a'); b.setAttribute('href', '#%E0%A4%A'); document.body.appendChild(b); b.click();
            return new Promise(r => setTimeout(() => r([window.__mark, location.href === before, window.scrollY > 500]), 300)) })()""")
        ok(moved == [1, True, True], moved)
        page.evaluate("(() => { window.scrollTo(0, 0); document.getElementById('far').remove() })()")
        ok(isinstance(page.evaluate("HG.share.canShareFiles()"), bool), "canShareFiles")
        page.evaluate("(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('no')) })()")
        ok(page.evaluate("HG.share.copyText('abc')") in (True, False), "copy fallback does not throw")

        # 折り返し: どの行も幅に収まり、行頭に句読点が来ない
        lines = page.evaluate("""(() => { const ctx = document.createElement('canvas').getContext('2d'); ctx.font = HG.draw.font(20);
            const text = '部長の「ちょうどよかった」に3回捕まりました。退社時刻は 23:47 でした、お先に失礼します。https://games.hayaa.jp';
            return HG.draw.wrap(ctx, text, 200).map(l => [l, ctx.measureText(l).width]) })()""")
        ok(len(lines) >= 3 and all(w <= 200 + 22 for line, w in lines if not line.startswith("https://")), lines)  # 途中で切れない URL だけは幅を超えてよい
        ok(all(line[0] not in "、。」" for line, _ in lines), lines)
        ok(
            "".join(line for line, _ in lines).replace(" ", "")
            == "部長の「ちょうどよかった」に3回捕まりました。退社時刻は23:47でした、お先に失礼します。https://games.hayaa.jp",
            "wrap keeps all text",
        )
        ok(
            page.evaluate(
                "(() => { const ctx = document.createElement('canvas').getContext('2d'); ctx.font = HG.draw.font(20); return HG.draw.wrap(ctx, 'a\\nb', 100) })()"
            )
            == ["a", "b"],
            "wrap newline",
        )
        # 単語の途中では切らない（日本語はブラウザが単語の切れ目を知っている場合。韓国語は空白でだけ切る）
        words = page.evaluate(
            """(() => { const ctx = document.createElement('canvas').getContext('2d'); ctx.font = HG.draw.font(20); const out = {}
            for (const w of [150, 180, 210, 240]) { out['ja' + w] = HG.draw.wrap(ctx, '店長がぶつかりました（始業前なので数えません）', w).join('|'); out['ko' + w] = HG.draw.wrap(ctx, '점장이 부딪혔습니다(개점 전이라 세지 않습니다)', w).join('|') }
            return [typeof Intl.Segmenter === 'function', out] })()"""
        )
        for key, text in words[1].items():
            source = "점장이 부딪혔습니다(개점 전이라 세지 않습니다)" if key.startswith("ko") else "店長がぶつかりました（始業前なので数えません）"
            ok(text.replace("|", "").replace(" ", "") == source.replace(" ", ""), [key, text])
            if key.startswith("ko"):
                ok(all(bad not in text for bad in ("습|니", "이|라", "부|딪", "점|장", "않|습")), [key, text])
            elif words[0]:
                ok(all(bad not in text for bad in ("始|業", "店|長", "数|え", "ぶつか|り", "（|始")), [key, text])
        size = page.evaluate(
            "(() => { const ctx = document.createElement('canvas').getContext('2d'); return HG.draw.fitText(ctx, '伝説の定時退社伝説の定時退社', 0, 0, 120, 40) })()"
        )
        ok(10 <= size < 40, size)

        # 音: 操作の前でも後でも例外を出さない。設定は保存される
        page.evaluate("HG.sfx.play({ f: 440, t: 0.05 })")
        page.mouse.click(100, 100)
        page.evaluate("HG.sfx.play([{ f: [440, 880], t: 0.05 }, { wave: 'noise', f: [2000, 200], t: 0.05, at: 0.02 }])")
        ok(page.evaluate("HG.sfx.enabled") is True, "sound on by default")
        ok(page.evaluate("HG.sfx.toggle()") is False and page.evaluate("HG.sfx.enabled") is False, "toggle")
        page.evaluate("HG.buzz(10)")

        # 計測: 自サイトの画像を読む。知らないイベントは送らない
        site_serve.LOG.clear()
        page.evaluate("HG.track('start'); HG.track('nothing'); HG.track('end')")
        page.wait_for_timeout(300)
        hits = sorted(x for x in site_serve.LOG if "/t/" in x)  # 届く順番は決まっていない
        ok(len(hits) == 2 and hits[0].startswith("/games/demo/t/end.gif?v=") and hits[1].startswith("/games/demo/t/start.gif?v="), hits)
        site_serve.LOG.clear()
        page.evaluate("for (let i = 0; i < 80; i++) HG.track('share')")
        page.wait_for_timeout(500)
        ok(len([x for x in site_serve.LOG if "/t/share.gif" in x]) == 50, "at most 50 per event per page")

        # 広告なし: 枠は出さない
        ok(
            page.evaluate(
                "(() => { HG.ads.mountAll(); return [HG.ads.enabled, document.getElementById('ad').hidden, document.getElementById('ad').children.length] })()"
            )
            == [False, True, 0],
            "no ads",
        )
        ok(errors == [], errors)

        # 文字の拡大の打ち消し（対応している描画エンジンでだけ確かめる）
        page2 = ctx.new_page()
        page2.goto(f"{base}/games/demo")
        page2.wait_for_function("window.demo && window.demo.frames > 2")
        scaled = page2.evaluate("""(() => { document.body.style.setProperty('text-size-adjust', '150%', 'important'); document.body.style.setProperty('-webkit-text-size-adjust', '150%', 'important');
            window.dispatchEvent(new Event('load')); return [HG.viewport.textScale, document.documentElement.style.fontSize] })()""")
        if scaled[0] != 1:
            ok(abs(scaled[0] - 1.5) < 0.05 and scaled[1].startswith("66."), scaled)
            print("text scale compensation checked:", scaled)
        else:
            print("text scale: this engine does not apply text-size-adjust here (skipped)")
        page2.close()

        # ?lang= と ref
        page3 = ctx.new_page()
        page3.goto(f"{base}/games/demo/?lang=zh&ref=launch")
        page3.wait_for_function("window.demo && window.demo.frames > 2")
        ok(page3.evaluate("[HG.i18n.lang, document.documentElement.lang]") == ["zh", "zh-Hant"], "lang param")
        site_serve.LOG.clear()
        page3.evaluate("HG.track('start')")
        page3.wait_for_timeout(300)
        ok(any("ref=launch" in x for x in site_serve.LOG), site_serve.LOG)
        page3.close()
        # 細工した ref（絵文字の途中で切れる長さ、記号）でも、数える処理が例外を出さない
        page4 = ctx.new_page()
        errors4 = []
        page4.on("pageerror", lambda e: errors4.append(str(e)))
        page4.on("console", lambda m: errors4.append(m.text) if m.type == "error" else None)
        page4.goto(f"{base}/games/demo?ref=aaaaaaaaaaaaaaaaaaaaaaa%F0%9F%98%80")
        page4.wait_for_function("window.demo && window.demo.frames > 2")
        site_serve.LOG.clear()
        ok(page4.evaluate("(() => { try { HG.track('start'); return 'ok' } catch (e) { return String(e) } })()") == "ok", "track never throws")
        # まだ画面にさわっていないときの振動は、何もしない（ブラウザのエラーを出さない）
        page4.evaluate("HG.buzz(20)")
        page4.wait_for_timeout(300)
        ok(errors4 == [] and any(x.split("ref=")[-1].split("&")[0] == "a" * 23 for x in site_serve.LOG if "start.gif" in x), [errors4, site_serve.LOG])
        page4.goto(f"{base}/games/demo?ref=%3Cb%3E+x%2F..%26y%3D1")
        page4.wait_for_function("window.demo && window.demo.frames > 2")
        site_serve.LOG.clear()
        page4.evaluate("HG.track('start')")
        page4.wait_for_timeout(300)
        ok(any("ref=bxy1&" in x for x in site_serve.LOG), site_serve.LOG)
        page4.close()
        ctx.close()

        # ふつうのブラウザでは、新しいタブで開き、保存もできる
        c = browser.new_context(viewport={"width": 390, "height": 664})
        pg = c.new_page()
        pg.goto(f"{base}/games/demo")
        pg.wait_for_function("window.demo && window.demo.frames > 2")
        ok(
            pg.evaluate(
                "(() => { const a = document.createElement('a'); HG.share.bind(a, { text: 'x' }); return [a.target, HG.env.xIos, HG.share.canDownload()] })()"
            )
            == ["_blank", False, True],
            "bind in a normal browser",
        )
        c.close()

        # ブラウザの言葉が英語・繁体字のとき
        for locale, want in (("en-US", "en"), ("zh-TW", "zh"), ("ko-KR", "en"), ("ja-JP", "ja")):
            c = browser.new_context(locale=locale, viewport={"width": 390, "height": 664})
            pg = c.new_page()
            pg.goto(f"{base}/games/demo")
            pg.wait_for_function("window.demo && window.demo.frames > 2")
            ok(pg.evaluate("HG.i18n.lang") == want, f"{locale} -> {want}")
            c.close()

        # シェア用ページ: メタ情報を持ち、人が開くとゲームへ移動する（付いていたクエリも渡す）
        c = browser.new_context(viewport={"width": 390, "height": 664})
        pg = c.new_page()
        pg.goto(f"{base}/games/demo/s/a1?ref=s")
        pg.wait_for_url(f"{base}/games/demo?ref=s")
        pg.wait_for_function("window.demo && window.demo.frames > 2")
        # 無いページは 404
        resp = pg.goto(f"{base}/games/none")
        ok(resp.status == 404 and "ページが見つかりません" in pg.content(), "404 page")
        c.close()

        # AdSense: 枠に ins を入れ、スクリプトを 1 回だけ読み込む
        server.shutdown()
        dist = build(tmp, ads={"provider": "adsense", "adsense_client": "ca-pub-1234567890123456", "adsense_slots": {"result": "111", "page": "222"}})
        server = site_serve.start(dist)
        base = f"http://127.0.0.1:{server.server_address[1]}"
        c = browser.new_context(viewport={"width": 390, "height": 664})
        requested = []
        c.route("**/pagead2.googlesyndication.com/**", lambda route: (requested.append(route.request.url), route.abort()))
        pg = c.new_page()
        pg.goto(f"{base}/games/demo")
        pg.wait_for_function("window.demo && window.demo.frames > 2")
        ok(requested == [], "ad script is not loaded before a slot is mounted")
        info = pg.evaluate("""(() => { const el = document.getElementById('ad'); HG.ads.mount(el); HG.ads.mount(el); HG.ads.mountAll();
            const ins = el.querySelector('ins'); return [el.hidden, el.querySelectorAll('ins').length, ins.className, ins.dataset.adClient, ins.dataset.adSlot, ins.dataset.adFormat, ins.dataset.fullWidthResponsive, window.adsbygoogle.length] })()""")
        ok(info == [False, 1, "adsbygoogle", "ca-pub-1234567890123456", "111", "auto", "true", 1], info)
        pg.wait_for_timeout(300)
        ok(len(requested) == 1 and "adsbygoogle.js?client=ca-pub-1234567890123456" in requested[0], requested)
        # 広告が入らなかった枠は消える
        ok(
            pg.evaluate(
                "(() => { const el = document.getElementById('ad'); el.querySelector('ins').setAttribute('data-ad-status', 'unfilled'); return new Promise(r => setTimeout(() => r(el.hidden), 50)) })()"
            )
            is True,
            "unfilled slot is hidden",
        )
        # 固定の大きさの枠
        fixed = pg.evaluate("""(() => { const el = document.createElement('div'); el.className = 'hg-ad'; el.dataset.placement = 'result'; el.dataset.size = '320x100'; document.body.appendChild(el); HG.ads.mount(el);
            const ins = el.querySelector('ins'); return [ins.style.width, ins.style.height, ins.style.display, ins.dataset.adFormat === undefined] })()""")
        ok(fixed == ["320px", "100px", "inline-block", True], fixed)
        pg.goto(f"{base}/")
        pg.wait_for_timeout(300)
        ok(pg.evaluate("document.querySelector('.hg-ad ins').dataset.adSlot") == "222", "portal ad slot")
        c.close()

        # その他の広告サービス: もらったタグは、タグだけのページ（/ad/<枠>.html）に置き、iframe で表示する。
        # タグの中の document.write がゲームの画面を消さないこと、読み込む順番どおりに動くこと
        server.shutdown()
        tag = (
            "<script src=\"data:text/javascript,window.AdLib={show(){document.write('<div id=cx style=&quot;width:300px;height:250px;background:%23ccc&quot;>AD</div>')}}\"></script>"
            "<script>AdLib.show()</script>"
        )
        dist = build(tmp, ads={"provider": "custom", "custom_name": "テスト広告", "custom_html": {"result": tag, "page": "<!-- nothing -->"}})
        server = site_serve.start(dist)
        base = f"http://127.0.0.1:{server.server_address[1]}"
        c = browser.new_context(viewport={"width": 390, "height": 664})
        # 待ち時間（10 秒）を縮めて確かめる
        c.add_init_script("(() => { const st = window.setTimeout; window.setTimeout = (fn, ms, ...a) => st(fn, ms >= 1000 ? ms / 20 : ms, ...a) })()")
        pg = c.new_page()
        errors5 = []
        pg.on("pageerror", lambda e: errors5.append(str(e)))
        pg.goto(f"{base}/games/demo")
        pg.wait_for_function("window.demo && window.demo.frames > 2")
        ok(pg.evaluate("document.querySelectorAll('iframe').length") == 0, "no ad frame before a slot is mounted")
        info = pg.evaluate("""(() => { const el = document.getElementById('ad'); HG.ads.mount(el); HG.ads.mount(el); HG.ads.mountAll();
            const f = el.querySelector('iframe'); return [el.hidden, el.querySelectorAll('iframe').length, f.getAttribute('src'), f.style.height] })()""")
        ok(info == [False, 1, "/ad/result.html", "100px"], info)
        # 広告の枠は、タップなしではページ全体を移動させられない
        sandbox = pg.evaluate("document.querySelector('#ad iframe').getAttribute('sandbox')").split()
        ok(
            "allow-top-navigation-by-user-activation" in sandbox
            and "allow-top-navigation" not in sandbox
            and "allow-scripts" in sandbox
            and "allow-same-origin" in sandbox,
            sandbox,
        )
        pg.wait_for_function(
            "(() => { const f = document.querySelector('#ad iframe'); return f.contentDocument && f.contentDocument.getElementById('cx') && f.style.height === '250px' })()"
        )
        ok(
            pg.evaluate("[!!document.getElementById('c'), !!window.demo, !!document.getElementById('cx'), typeof window.AdLib]")
            == [True, True, False, "undefined"],
            "the game page is untouched by the tag",
        )
        pg.wait_for_timeout(800)
        ok(
            pg.evaluate("[document.getElementById('ad').hidden, document.querySelector('#ad iframe').style.height]") == [False, "250px"] and errors5 == [],
            "filled slot stays",
        )
        # 何も表示しないタグの枠は、しばらく待ってから消す
        empty = pg.evaluate(
            """(() => { const el = document.createElement('div'); el.className = 'hg-ad'; el.dataset.placement = 'page'; el.id = 'ad2'; document.body.appendChild(el); HG.ads.mount(el); return el.hidden })()"""
        )
        ok(empty is False, "empty slot is shown at first")
        pg.wait_for_function("document.getElementById('ad2').hidden === true", timeout=5000)
        # 枠が画面に出ていない間（すぐ次を遊び始めた場合）は、広告の有無を決めない。出てきてから確かめる
        hidden_while_away = pg.evaluate(
            """(() => { const box = document.createElement('div'); box.id = 'away'; box.style.display = 'none'; document.body.appendChild(box)
            for (const [id, placement] of [['ad3', 'result'], ['ad4', 'page']]) { const el = document.createElement('div'); el.className = 'hg-ad'; el.dataset.placement = placement; el.id = id; box.appendChild(el); HG.ads.mount(el) }
            return new Promise((resolve) => setTimeout(() => resolve([document.getElementById('ad3').hidden, document.getElementById('ad4').hidden]), 1200)) })()"""
        )
        ok(hidden_while_away == [False, False], hidden_while_away)
        pg.evaluate("document.getElementById('away').style.display = ''")
        pg.wait_for_function(
            "document.getElementById('ad4').hidden === true && document.getElementById('ad3').hidden === false && document.querySelector('#ad3 iframe').style.height === '250px'",
            timeout=5000,
        )
        # 広告のページが止められて、中の枠がつぶれている（表示されない）ときも、置き場所は消える
        pg.evaluate(
            """(() => { const el = document.createElement('div'); el.className = 'hg-ad'; el.dataset.placement = 'result'; el.id = 'ad5'; document.body.appendChild(el); HG.ads.mount(el)
            el.querySelector('iframe').style.display = 'none' })()"""
        )
        pg.wait_for_function("document.getElementById('ad5').hidden === true", timeout=5000)
        # 遊んでいる間（場面のほかは隠している間）に文字の大きさを測り直しても、打ち消しが外れない
        scale = pg.evaluate(
            """(() => { const style = document.createElement('style'); style.textContent = 'body.hg-playing > :not(#stage) { display: none !important }'; document.head.appendChild(style)
            document.body.classList.add('hg-playing'); window.dispatchEvent(new Event('load'))
            return new Promise((resolve) => setTimeout(() => { document.body.classList.remove('hg-playing'); style.remove(); resolve([HG.viewport.textScale, document.documentElement.style.fontSize]) }, 200)) })()"""
        )
        ok(scale[0] == 1 and "Infinity" not in scale[1] and "NaN" not in scale[1], scale)
        # 用意の無い枠は表示しない
        ok(
            pg.evaluate(
                "(() => { const el = document.createElement('div'); el.className = 'hg-ad'; el.dataset.placement = 'title'; document.body.appendChild(el); HG.ads.mount(el); return [el.hidden, el.childElementCount] })()"
            )
            == [True, 0],
            "unknown placement",
        )
        c.close()
        browser.close()

    server.shutdown()
    shutil.rmtree(tmp)
    print(f"kit tests ok ({checks} checks)")


if __name__ == "__main__":
    main()

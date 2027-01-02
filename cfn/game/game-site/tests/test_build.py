"""build.py と kit.js のテスト。リポジトリの game-site を一時ディレクトリに写し、試験用のゲームを足して確かめる。"""

import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

SITE = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent

PNG = bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082")

DEMO_INDEX = """<!doctype html>
<html lang="ja">
<head>
{{> game_head}}
<link rel="stylesheet" href="../../kit/kit.css">
<link rel="stylesheet" href="demo.css">
</head>
<body>
<div class="hg-stage" id="stage"><canvas id="c"></canvas></div>
<div class="hg-ad" data-placement="result" id="ad" hidden></div>
<script type="application/json" id="hg-config">{{{config_json}}}</script>
<script src="../../kit/kit.js"></script>
<script src="demo.js"></script>
</body>
</html>
"""

DEMO_JS = """"use strict"
window.demo = { frames: 0, updates: 0 }
const info = HG.fitCanvas(document.getElementById("c"))
window.demo.canvas = info
const l = HG.loop({ update() { window.demo.updates++ }, render() { window.demo.frames++ } })
l.start()
// </script> という文字列が入っていても壊れないこと
window.demo.tag = "</script>"
"""


def run(cmd, cwd, expect=0):
    r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, check=False)
    if r.returncode != expect:
        raise AssertionError(f"{cmd} exited {r.returncode}\n{r.stdout}\n{r.stderr}")
    return r.stdout + r.stderr


def make_site(tmp, ads=None, game=True):
    work = tmp / "site"
    if work.exists():
        shutil.rmtree(work)
    shutil.copytree(SITE, work, ignore=shutil.ignore_patterns("dist", "__pycache__", "tests"))
    # リポジトリにあるゲームは対象にしない（試験用のゲームだけで確かめる）
    shutil.rmtree(work / "games", ignore_errors=True)
    (work / "games").mkdir()
    site = json.loads((work / "site.json").read_text(encoding="utf-8"))
    if ads:
        site["ads"].update(ads)
    site["operator"] = "テスト運営者 <b>"
    site["contact_url"] = "https://x.com/example"
    site["contact_label"] = "X (@example)"
    (work / "site.json").write_text(json.dumps(site, ensure_ascii=False), encoding="utf-8")
    if game:
        g = work / "games" / "demo"
        (g / "static" / "s").mkdir(parents=True)
        (g / "static" / "og.png").write_bytes(PNG)
        (g / "static" / "s" / "a1.png").write_bytes(PNG)
        (g / "game.json").write_text(
            json.dumps(
                {
                    "title": "デモ <ゲーム>",
                    "description": "説明 & テスト",
                    "thumbnail": "og.png",
                    "langs": ["ja", "en", "zh"],
                    "events": ["start", "end", "share"],
                    "share": {"hashtag": "デモゲーム", "pages": [{"code": "a1", "title": "結果 A1", "image": "s/a1.png"}]},
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        (g / "index.html").write_text(DEMO_INDEX, encoding="utf-8")
        (g / "demo.js").write_text(DEMO_JS, encoding="utf-8")
        (g / "demo.css").write_text("#stage{background:#123}\n", encoding="utf-8")
        (g / "howto.html").write_text(
            '<!doctype html><html lang=ja><head>{{> head}}<title>遊び方 | {{game.title}}</title><link rel=canonical href="{{game.url}}/howto"></head><body>{{> header}}<main>{{game.description}}</main>{{> footer}}</body></html>',
            encoding="utf-8",
        )
    return work


def main():
    tmp = Path(tempfile.mkdtemp(prefix="sitetest-"))
    checks = 0

    def ok(cond, msg):
        nonlocal checks
        if not cond:
            raise AssertionError(msg)
        checks += 1

    # ---- 広告なし ----
    work = make_site(tmp)
    out = run([sys.executable, "build.py", "--dist", str(tmp / "dist")], work)
    dist = tmp / "dist"
    ok("1 game(s), 1 share page(s)" in out, out)
    game_html = (dist / "games/demo/index.html").read_text(encoding="utf-8")
    ok("<title>デモ &lt;ゲーム&gt; | hayaa games</title>" in game_html, "title escaped")
    ok('<base href="/games/demo/">' in game_html, "base")
    ok("const HG = (() => {" in game_html and "#stage{background:#123}" in game_html and ".hg-stage" in game_html, "kit and game assets inlined")
    ok('window.demo.tag = "<\\/script>"' in game_html, "script end escaped")
    cfg = json.loads(game_html.split('id="hg-config">')[1].split("</script>")[0])
    ok(cfg["gamePath"] == "/games/demo" and cfg["gameUrl"] == "https://games.hayaa.jp/games/demo", cfg)
    ok(
        cfg["game"]
        == {
            "id": "demo",
            "title": "デモ <ゲーム>",
            "hashtag": "デモゲーム",
            "quoteUrl": "",
            "langs": ["ja", "en", "zh"],
            "events": ["start", "end", "share"],
            "shareCodes": ["a1"],
        },
        cfg["game"],
    )
    ok(cfg["ads"] == {"provider": "none", "adsense_client": "", "adsense_slots": {}, "custom_slots": []}, cfg["ads"])
    ok(
        '<meta property="og:image" content="https://games.hayaa.jp/games/demo/og.png">' in game_html and 'og:image:width" content="1200"' in game_html,
        "og image",
    )
    ok((dist / ".hg-dist").is_file() and not (dist / "ad").exists(), "the build marker is kept and there are no ad pages")
    for event in ("start", "end", "share"):
        data = (dist / f"games/demo/t/{event}.gif").read_bytes()
        ok(data[:6] == b"GIF89a" and len(data) == 43, "pixel gif")
    howto = (dist / "games/demo/howto/index.html").read_text(encoding="utf-8")
    ok("説明 &amp; テスト" in howto and 'class="site-header"' in howto and 'href="https://games.hayaa.jp/games/demo/howto"' in howto, "sub page")
    share = (dist / "games/demo/s/a1/index.html").read_text(encoding="utf-8")
    ok(
        'content="https://games.hayaa.jp/games/demo/s/a1.png"' in share and 'name="robots" content="noindex"' in share and "summary_large_image" in share,
        "share page",
    )
    sitemap = (dist / "sitemap.xml").read_text(encoding="utf-8")
    locs = [x.split("</loc>")[0] for x in sitemap.split("<loc>")[1:]]
    ok(
        sorted(locs)
        == sorted(
            [
                "https://games.hayaa.jp/",
                "https://games.hayaa.jp/about",
                "https://games.hayaa.jp/privacy",
                "https://games.hayaa.jp/games/demo",
                "https://games.hayaa.jp/games/demo/howto",
            ]
        ),
        locs,
    )
    ok(not (dist / "ads.txt").exists(), "no ads.txt without ads")
    ok(not (dist / "_partials").exists(), "partials are not published")
    index = (dist / "index.html").read_text(encoding="utf-8")
    ok('<a class="game-card" href="/games/demo"><img src="/games/demo/og.png"' in index and "デモ &lt;ゲーム&gt;" in index, "portal card")
    ok("google-adsense-account" not in index, "no adsense meta")
    ok((dist / "games/index.html").read_text(encoding="utf-8") == index, "/games is the portal")
    privacy = (dist / "privacy/index.html").read_text(encoding="utf-8")
    ok("現在、このサイトに広告は掲載していません" in privacy and "Google AdSense" not in privacy, "privacy without ads")
    ok("7. お問い合わせ" in privacy and 'href="https://x.com/example"' in privacy, "contact")
    about = (dist / "about/index.html").read_text(encoding="utf-8")
    ok("テスト運営者 &lt;b&gt;" in about and "現在、広告は掲載していません" in about, "about")
    for page in dist.rglob("*.html"):
        text = page.read_text(encoding="utf-8")
        ok("{{" not in text.split("<script")[0], f"leftover in {page}")

    # ---- AdSense ----
    work = make_site(tmp, ads={"provider": "adsense", "adsense_client": "ca-pub-1234567890123456", "adsense_slots": {"result": "111", "page": "222"}})
    run([sys.executable, "build.py", "--dist", str(dist)], work)
    ok((dist / "ads.txt").read_text() == "google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n", "ads.txt")
    index = (dist / "index.html").read_text(encoding="utf-8")
    ok('<meta name="google-adsense-account" content="ca-pub-1234567890123456">' in index, "adsense meta")
    privacy = (dist / "privacy/index.html").read_text(encoding="utf-8")
    ok(
        "「Google AdSense」を利用しています" in privacy
        and "掲載を準備しています" not in privacy
        and "現在、このサイトに広告は掲載していません" not in privacy
        and "adssettings.google.com" in privacy,
        "privacy with adsense",
    )
    about = (dist / "about/index.html").read_text(encoding="utf-8")
    ok("運営の費用をまかなうために広告を掲載しています" in about and "現在、広告は掲載していません" not in about, "about with ads")

    # ---- 審査中（ID はあるが広告はまだ出さない） ----
    work = make_site(tmp, ads={"provider": "none", "adsense_client": "ca-pub-1234567890123456"})
    run([sys.executable, "build.py", "--dist", str(dist)], work)
    index = (dist / "index.html").read_text(encoding="utf-8")
    ok("google-adsense-account" in index and (dist / "ads.txt").exists(), "review mode keeps the tag and ads.txt")
    # 審査中は「広告は掲載していない。AdSense を準備している」と書く（「利用しています」と食い違わないこと）
    privacy = (dist / "privacy/index.html").read_text(encoding="utf-8")
    ok(
        "現在、このサイトに広告は掲載していません。</p>" in privacy
        and "掲載を準備しています" in privacy
        and "「Google AdSense」を利用しています" not in privacy
        and "掲載を始めるときは" not in privacy,
        "privacy in review mode",
    )

    # ---- その他の広告サービス ----
    work = make_site(
        tmp,
        ads={
            "provider": "custom",
            "custom_name": "テスト広告",
            "custom_policy_url": "https://ads.example/policy",
            "custom_html": {"result": "<div id=x></div><script>window.customAd=1</script>"},
        },
    )
    run([sys.executable, "build.py", "--dist", str(dist)], work)
    privacy = (dist / "privacy/index.html").read_text(encoding="utf-8")
    ok("「テスト広告」" in privacy and "https://ads.example/policy" in privacy and "Google AdSense" not in privacy, "privacy with custom ads")
    # タグはゲームのページには入れず、枠ごとの小さなページに置く
    ad_page = (dist / "ad/result.html").read_text(encoding="utf-8")
    ok(
        '<div id="ad">\n<div id=x></div><script>window.customAd=1</script>\n</div>' in ad_page
        and 'content="noindex"' in ad_page
        and ad_page.startswith("<!doctype html>"),
        ad_page,
    )
    game_html = (dist / "games/demo/index.html").read_text(encoding="utf-8")
    cfg = json.loads(game_html.split('id="hg-config">')[1].split("</script>")[0])
    ok(cfg["ads"] == {"provider": "custom", "adsense_client": "", "adsense_slots": {}, "custom_slots": ["result"]} and "customAd" not in game_html, cfg["ads"])
    ok("/ad/" not in (dist / "sitemap.xml").read_text(encoding="utf-8"), "ad pages are not in the sitemap")
    ok('<base target="_top">' in ad_page, "links in the ad page open in the whole tab")
    # ほかのサービスで配信しながら AdSense の審査を待っている状態: 配信中のサービスと、準備中の AdSense を書き分ける
    work = make_site(
        tmp, ads={"provider": "custom", "custom_name": "テスト広告", "custom_html": {"result": "<b>x</b>"}, "adsense_client": "ca-pub-1234567890123456"}
    )
    run([sys.executable, "build.py", "--dist", str(dist)], work)
    privacy = (dist / "privacy/index.html").read_text(encoding="utf-8")
    ok(
        "「テスト広告」を利用しています" in privacy
        and "掲載を準備しています" in privacy
        and "「Google AdSense」を利用しています" not in privacy
        and "現在、このサイトに広告は掲載していません" not in privacy,
        "privacy with a live service and AdSense pending",
    )

    # ---- 失敗するべき入力 ----
    for ads, message in [
        ({"provider": "adsense"}, "adsense_client is required"),
        ({"provider": "adsense", "adsense_client": "pub-123"}, "must look like"),
        ({"provider": "xyz"}, "ads.provider must be"),
        ({"provider": "custom"}, "custom_name"),
        ({"provider": "custom", "custom_name": "x", "custom_policy_url": "www.example.jp/policy"}, "custom_policy_url must start with https://"),
        ({"provider": "custom", "custom_name": "x", "custom_policy_url": "javascript:alert(1)"}, "custom_policy_url must start with https://"),
        ({"provider": "custom", "custom_name": "x", "custom_html": {"../x": "<b>"}}, "bad ad placement name"),
    ]:
        work = make_site(tmp, ads=ads)
        out = run([sys.executable, "build.py", "--dist", str(tmp / "bad")], work, expect=1)
        ok(message in out, out)
    work = make_site(tmp)
    (work / "games/demo/index.html").write_text("<html>{{game.nothing}}</html>", encoding="utf-8")
    ok("unknown placeholder" in run([sys.executable, "build.py", "--dist", str(tmp / "bad")], work, expect=1), "unknown placeholder")
    work = make_site(tmp)
    (work / "games/demo/index.html").write_text("<html>{{#if game.title}}x</html>", encoding="utf-8")
    ok("unresolved placeholder" in run([sys.executable, "build.py", "--dist", str(tmp / "bad")], work, expect=1), "unclosed block")
    work = make_site(tmp)
    (work / "games/demo/index.html").write_text('<html><script src="../../../../etc/passwd"></script></html>', encoding="utf-8")
    ok("outside the site directory" in run([sys.executable, "build.py", "--dist", str(tmp / "bad")], work, expect=1), "path escape")
    work = make_site(tmp)
    (work / "games/demo/index.html").unlink()
    ok("index.html is required" in run([sys.executable, "build.py", "--dist", str(tmp / "bad")], work, expect=1), "missing index")
    work = make_site(tmp)
    game = json.loads((work / "games/demo/game.json").read_text(encoding="utf-8"))
    game["events"] = ["Bad Event"]
    (work / "games/demo/game.json").write_text(json.dumps(game), encoding="utf-8")
    ok("bad event name" in run([sys.executable, "build.py", "--dist", str(tmp / "bad")], work, expect=1), "bad event")

    # 広告（や審査用のタグ）を有効にするには、運営者と連絡先が要る
    for ads in (
        {"provider": "none", "adsense_client": "ca-pub-1234567890123456"},
        {"provider": "custom", "custom_name": "x", "custom_html": {"result": "<b>x</b>"}},
    ):
        for missing in ("operator", "contact_url"):
            work = make_site(tmp, ads=ads)
            site = json.loads((work / "site.json").read_text(encoding="utf-8"))
            site[missing] = ""
            if missing == "contact_url":
                site["contact_label"] = ""
            (work / "site.json").write_text(json.dumps(site, ensure_ascii=False), encoding="utf-8")
            ok(
                "operator and contact_url are required" in run([sys.executable, "build.py", "--dist", str(tmp / "bad")], work, expect=1),
                [ads["provider"], missing],
            )

    # ad- や ads- で始まる名前は、広告を止める機能に消されるので、ゲームでは使わせない（hg-ad や data-ad-… は別）
    for name, text in [
        ("demo.css", ".ad-new{color:red}\n"),
        ("demo.js", DEMO_JS + 'document.body.className = "ads-box"\n'),
        ("index.html", DEMO_INDEX.replace("<body>", '<body><div id="ad-book"></div>')),
    ]:
        work = make_site(tmp)
        (work / "games/demo" / name).write_text(text, encoding="utf-8")
        ok("is hidden by ad blockers" in run([sys.executable, "build.py", "--dist", str(tmp / "bad")], work, expect=1), name)
    work = make_site(tmp)
    (work / "games/demo/demo.css").write_text(
        ".hg-ad{margin:0}[data-ad-status]{margin:0}.load-ad{x:1}.bad-name{x:1}.x{grid-area:ad-slot}\n/* ad-free while playing */\n", encoding="utf-8"
    )
    # コメントや文章の中の言葉（ad-free、ad-hoc）は、名前ではないので通す
    (work / "games/demo/demo.js").write_text(
        DEMO_JS + '// This game is ad-free while playing, and uses no ad-hoc tricks.\nwindow.demo.note = "No ads-just play"\n', encoding="utf-8"
    )
    run([sys.executable, "build.py", "--dist", str(dist)], work)
    for name, text in [
        ("demo.js", DEMO_JS + 'el.className = `demo${on ? " ad-new" : ""}`\n'),
        ("demo.js", DEMO_JS + 'document.querySelector(".ad-box")\n'),
        ("demo.css", "#ad-top{x:1}\n"),
    ]:
        work = make_site(tmp)
        (work / "games/demo" / name).write_text(text, encoding="utf-8")
        ok("is hidden by ad blockers" in run([sys.executable, "build.py", "--dist", str(tmp / "bad")], work, expect=1), [name, text[-40:]])

    # サムネイル: 名前の間違いは失敗にする。指定が無ければサイトの画像を使う
    work = make_site(tmp)
    game = json.loads((work / "games/demo/game.json").read_text(encoding="utf-8"))
    for bad in ("nope.png", "../../web/og.png", "/og.png"):
        game["thumbnail"] = bad
        (work / "games/demo/game.json").write_text(json.dumps(game), encoding="utf-8")
        ok("does not exist under static/" in run([sys.executable, "build.py", "--dist", str(tmp / "bad")], work, expect=1), bad)
    del game["thumbnail"]
    (work / "games/demo/game.json").write_text(json.dumps(game), encoding="utf-8")
    run([sys.executable, "build.py", "--dist", str(dist)], work)
    game_html = (dist / "games/demo/index.html").read_text(encoding="utf-8")
    ok('<meta property="og:image" content="https://games.hayaa.jp/og.png">' in game_html and game_html.count('property="og:image"') == 1, "fallback og image")
    ok('<a class="game-card" href="/games/demo"><span class="game-title">' in (dist / "index.html").read_text(encoding="utf-8"), "card without an image")

    # 埋め込まれない書き方の CSS / JS は失敗にする（公開先にファイルが無く、気づかないまま壊れるため）
    for tag in (
        '<link href="demo.css" rel="stylesheet">',
        '<script defer src="demo.js"></script>',
        "<link rel='stylesheet' href='demo.css'>",
        "<script src=demo.js></script>",
    ):
        work = make_site(tmp)
        page = work / "games/demo/index.html"
        page.write_text(page.read_text(encoding="utf-8").replace("</body>", tag + "</body>"), encoding="utf-8")
        ok("is not inlined" in run([sys.executable, "build.py", "--dist", str(tmp / "bad")], work, expect=1), tag)
    # 外部の URL と、JS の中の文字列は対象にしない
    work = make_site(tmp)
    page = work / "games/demo/index.html"
    page.write_text(page.read_text(encoding="utf-8").replace("</body>", '<script async src="https://example.org/x.js"></script></body>'), encoding="utf-8")
    (work / "games/demo/demo.js").write_text(
        DEMO_JS + 'window.demo.html = \'<script src="x.js"></scr\' + \'ipt><link rel="stylesheet" href="y.css">\'\n', encoding="utf-8"
    )
    run([sys.executable, "build.py", "--dist", str(dist)], work)

    # <base> のあるページでは url(#id) を使わせない（CSS の中も対象。JS の中は対象外）
    for bad in ('<svg><rect fill="url(#g)"/></svg>', "<style>.x{clip-path:url( '#c')}</style>"):
        work = make_site(tmp)
        page = work / "games/demo/index.html"
        page.write_text(page.read_text(encoding="utf-8").replace("</body>", bad + "</body>"), encoding="utf-8")
        ok("url(#...) is unreliable" in run([sys.executable, "build.py", "--dist", str(tmp / "bad")], work, expect=1), bad)
    work = make_site(tmp)
    (work / "games/demo/demo.js").write_text(DEMO_JS + 'window.demo.fill = "url(#g)"\n', encoding="utf-8")
    (work / "games/demo/demo.css").write_text("#stage{background:url(data:image/gif;base64,R0lGODlhAQABAAAAACw=)}\n", encoding="utf-8")
    run([sys.executable, "build.py", "--dist", str(dist)], work)

    # 補足ページとゲームの名前: 点のある名前や、特別な意味を持つ名前は使えない
    for name in ("how.to.html", "assets.html", "s.html", "t.html", "How.html"):
        work = make_site(tmp)
        (work / "games/demo" / name).write_text("<!doctype html><title>x</title>", encoding="utf-8")
        ok("page names must be" in run([sys.executable, "build.py", "--dist", str(tmp / "bad")], work, expect=1), name)
    work = make_site(tmp)
    (work / "games/demo").rename(work / "games/assets")
    ok("the directory name must be" in run([sys.executable, "build.py", "--dist", str(tmp / "bad")], work, expect=1), "reserved game id")
    work = make_site(tmp)
    game = json.loads((work / "games/demo/game.json").read_text(encoding="utf-8"))
    game["share"]["pages"][0]["code"] = "assets"
    (work / "games/demo/game.json").write_text(json.dumps(game), encoding="utf-8")
    ok("bad share code" in run([sys.executable, "build.py", "--dist", str(tmp / "bad")], work, expect=1), "reserved share code")

    # シンボリックリンクは公開しない（リンク先のファイルが外に出てしまうため）
    secret = tmp / "secret.txt"
    secret.write_text("SECRET", encoding="utf-8")
    for link in ("games/demo/static/notes.txt", "web/leak.txt", "kit/leak.js"):
        work = make_site(tmp)
        (work / link).symlink_to(secret)
        ok("symbolic links are not allowed" in run([sys.executable, "build.py", "--dist", str(tmp / "bad")], work, expect=1), link)
    work = make_site(tmp)
    (work / "games/demo/static/dirlink").symlink_to(tmp, target_is_directory=True)
    ok("symbolic links are not allowed" in run([sys.executable, "build.py", "--dist", str(tmp / "bad")], work, expect=1), "directory link")

    # 出力先: ソースや、ビルドの出力でないディレクトリは消さない
    work = make_site(tmp)
    for bad in (".", "..", "games", "web/x", "kit"):
        ok("refusing to use" in run([sys.executable, "build.py", "--dist", bad], work, expect=1), bad)
    ok((work / "build.py").is_file() and (work / "games/demo/index.html").is_file() and (work / "web/index.html").is_file(), "sources survive")
    other = tmp / "other"
    other.mkdir()
    (other / "keep.txt").write_text("keep", encoding="utf-8")
    ok(
        "refusing to delete" in run([sys.executable, "build.py", "--dist", str(other)], work, expect=1) and (other / "keep.txt").is_file(),
        "foreign directory survives",
    )
    (other / "keep.txt").unlink()
    run([sys.executable, "build.py", "--dist", str(other)], work)
    run([sys.executable, "build.py", "--dist", str(other)], work)
    ok((other / "index.html").is_file(), "an empty directory and a previous output can be used")
    run([sys.executable, "build.py"], work)
    ok((work / "dist/index.html").is_file(), "default output directory")
    # 途中で失敗した出力（目印が残る）も、次のビルドで作り直せる
    work = make_site(tmp)
    (work / "games/demo/index.html").write_text("<html>{{game.nothing}}</html>", encoding="utf-8")
    half = tmp / "half"
    run([sys.executable, "build.py", "--dist", str(half)], work, expect=1)
    ok((half / ".hg-dist").is_file(), "marker of an unfinished build")
    work = make_site(tmp)
    run([sys.executable, "build.py", "--dist", str(half)], work)
    ok((half / "index.html").is_file() and (half / ".hg-dist").is_file(), "rebuilt over an unfinished build")
    # sitemap.xml や robots.txt があっても、目印が無ければ別のサイトのフォルダーかもしれないので消さない
    blog = tmp / "blog"
    blog.mkdir()
    for name in ("sitemap.xml", "robots.txt", "index.html"):
        (blog / name).write_text("mine", encoding="utf-8")
    ok(
        "refusing to delete" in run([sys.executable, "build.py", "--dist", str(blog)], work, expect=1) and (blog / "index.html").read_text() == "mine",
        "another site's folder survives",
    )

    # --domain: 指定したホスト名で URL を作る
    work = make_site(tmp)
    run([sys.executable, "build.py", "--dist", str(dist), "--domain", "dev.example.org"], work)
    game_html = (dist / "games/demo/index.html").read_text(encoding="utf-8")
    ok(
        '<link rel="canonical" href="https://dev.example.org/games/demo">' in game_html
        and "games.hayaa.jp" not in (dist / "sitemap.xml").read_text(encoding="utf-8"),
        "domain option",
    )

    # 告知の投稿の URL（引用でシェアする設定）
    work = make_site(tmp)
    game = json.loads((work / "games/demo/game.json").read_text(encoding="utf-8"))
    game["share"]["quote_url"] = "https://x.com/example_dev/status/2012345678901234567"
    del game["events"]
    (work / "games/demo/game.json").write_text(json.dumps(game), encoding="utf-8")
    run([sys.executable, "build.py", "--dist", str(dist)], work)
    cfg = json.loads((dist / "games/demo/index.html").read_text(encoding="utf-8").split('id="hg-config">')[1].split("</script>")[0])
    ok(cfg["game"]["quoteUrl"] == "https://x.com/example_dev/status/2012345678901234567" and cfg["game"]["events"] == ["start", "share"], cfg["game"])
    ok(not (dist / "games/demo/t/end.gif").exists() and (dist / "games/demo/t/start.gif").exists(), "default events")
    for bad in ("https://example.com/x/status/1", "http://x.com/a/status/123456", "https://x.com/a/status/123456?s=20", "javascript:alert(1)"):
        game["share"]["quote_url"] = bad
        (work / "games/demo/game.json").write_text(json.dumps(game), encoding="utf-8")
        ok("share.quote_url must look like" in run([sys.executable, "build.py", "--dist", str(tmp / "bad")], work, expect=1), bad)

    # --only: 指定したゲームだけをビルドする（ほかのゲームが壊れていても影響しない）
    work = make_site(tmp)
    (work / "games" / "broken").mkdir()
    (work / "games" / "broken" / "game.json").write_text("{", encoding="utf-8")
    ok("broken" in run([sys.executable, "build.py", "--dist", str(tmp / "bad")], work, expect=1), "a broken game fails the full build")
    out = run([sys.executable, "build.py", "--dist", str(dist), "--only", "demo"], work)
    ok("1 game(s)" in out and (dist / "games/demo/index.html").exists(), out)
    ok("does not exist" in run([sys.executable, "build.py", "--dist", str(tmp / "bad"), "--only", "nothing"], work, expect=1), "unknown game")

    # 入れ子の条件
    sys.path.insert(0, str(SITE))
    import build

    values = {"a": "1", "b": "", "c": {"d": "x"}}
    r = build.render(
        "[{{#if a}}A{{#if b}}B{{/if}}{{#unless b}}notB{{#if c.d}}{{c.d}}{{/if}}{{/unless}}{{/if}}{{#unless a}}Z{{/unless}}{{#if missing.key}}M{{/if}}]",
        values,
        "t",
    )
    ok(r == "[AnotBx]", r)

    shutil.rmtree(tmp)
    print(f"build tests ok ({checks} checks)")


if __name__ == "__main__":
    main()

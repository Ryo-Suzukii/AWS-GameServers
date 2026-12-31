"""X のカードと一覧に出す画像（1200x630）を作る。ゲームの実際の画面の 1 コマと、題名を並べる（開発時に実行し、出力をリポジトリに入れる）。

使い方:
  python3 tests/make_og.py <game-id> --query "?autostart=1&bot=never&seed=1" --when "__debugState().bonks >= 1" --delay 260 \\
      --clip 0,56,390,400 [--out games/<game-id>/static/og.png] [--pitch "ひとこと"] [--bg "#fff3e0"] [--ink "#5b4034"] [--accent "#d9523e"]

  --query  ゲームを開くときの問い合わせ文字列（自動で遊ばせる指定など）
  --when   この JavaScript の式が真になったコマを使う（--delay ミリ秒だけ待ってから撮る）
  --clip   画面のどこを切り取るか（x,y,幅,高さ。CSS ピクセル）
題名と説明は game.json から、サイト名は site.json から読む。
"""

import argparse
import base64
import html
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

SITE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
import site_serve

PAGE = """<!doctype html>
<html lang="ja">
<meta charset="utf-8">
<style>
  html, body { margin: 0; }
  body {
    width: 1200px; height: 630px; overflow: hidden; display: flex; align-items: center; gap: 52px; box-sizing: border-box; padding: 0 60px 0 48px;
    background: @@BG@@; color: @@INK@@;
    font-family: "Hiragino Maru Gothic ProN", "Zen Maru Gothic", "Arial Rounded MT Bold", "Hiragino Sans", "Noto Sans JP", sans-serif;
  }
  .shot { flex: none; height: 534px; border: 8px solid @@INK@@; border-radius: 34px; box-shadow: 0 10px 0 @@INK@@; transform: rotate(-1.6deg); }
  .text { flex: 1; min-width: 0; }
  .site { font-size: 30px; font-weight: 700; opacity: 0.72; }
  h1 { margin: 10px 0 0; font-size: @@SIZE@@px; line-height: 1.16; font-weight: 900; letter-spacing: 0.01em; white-space: nowrap; }
  .pitch { margin: 26px 0 0; font-size: @@PITCH_SIZE@@px; line-height: 1.45; font-weight: 700; white-space: nowrap; }
  .url { display: inline-block; margin-top: 34px; padding: 10px 26px; border-radius: 999px; background: @@ACCENT@@; color: #fff; font-size: 30px; font-weight: 800; }
</style>
<img class="shot" src="data:image/png;base64,@@SHOT@@" alt="">
<div class="text">
  <div class="site">@@SITE_NAME@@</div>
  <h1>@@TITLE@@</h1>
  <p class="pitch">@@PITCH@@</p>
  <div class="url">@@URL@@</div>
</div>
</html>
"""


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("game")
    ap.add_argument("--query", default="")
    ap.add_argument("--when", default="true")
    ap.add_argument("--delay", type=int, default=0)
    ap.add_argument("--clip", default="0,0,390,400")
    ap.add_argument("--out", default="")
    ap.add_argument("--pitch", default="")
    ap.add_argument("--bg", default="#fff3e0")
    ap.add_argument("--ink", default="#5b4034")
    ap.add_argument("--accent", default="#d9523e")
    args = ap.parse_args()

    game = json.loads((SITE / "games" / args.game / "game.json").read_text(encoding="utf-8"))
    site = json.loads((SITE / "site.json").read_text(encoding="utf-8"))
    domain = json.loads((SITE / "cfn_params" / "param_common.json").read_text(encoding="utf-8"))["Parameters"]["DomainName"]
    out = Path(args.out).resolve() if args.out else SITE / "games" / args.game / "static" / "og.png"
    x, y, w, h = (int(v) for v in args.clip.split(","))

    tmp = Path(tempfile.mkdtemp(prefix="hg-og-"))
    subprocess.run([sys.executable, "build.py", "--dist", str(tmp / "dist"), "--only", args.game], cwd=SITE, check=True, capture_output=True)
    server = site_serve.start(tmp / "dist")
    base = f"http://127.0.0.1:{server.server_address[1]}"
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
        # ゲームの画面を、スマホの大きさで開いて 1 コマ撮る
        ctx = browser.new_context(
            viewport={"width": 390, "height": 760}, device_scale_factor=3, is_mobile=True, has_touch=True, locale="ja-JP", timezone_id="Asia/Tokyo"
        )
        ctx.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
        page = ctx.new_page()
        page.goto(f"{base}/games/{args.game}{args.query}")
        page.wait_for_function(f"typeof window.__debugState === 'function' && ({args.when})", timeout=90000)
        page.wait_for_timeout(args.delay)
        shot = page.screenshot(clip={"x": x, "y": y, "width": w, "height": h})
        ctx.close()

        # 題名と並べて 1200x630 にする
        title = html.escape(game["title"])
        if "（" in title:
            title = title.replace("（", "<br>（", 1)
        # 文字の大きさは、右側の幅（およそ 500px）に収まるように決める
        longest = max(len(part) for part in title.replace("<br>", "\n").split("\n"))
        size = max(64, min(116, int(480 / max(1, longest))))
        pitch_size = max(24, min(36, int(490 / max(1, len(args.pitch)))))
        doc = PAGE
        for key, value in {
            "BG": args.bg,
            "INK": args.ink,
            "ACCENT": args.accent,
            "SIZE": str(size),
            "PITCH_SIZE": str(pitch_size),
            "SHOT": base64.b64encode(shot).decode("ascii"),
            "SITE_NAME": html.escape(site["name"]),
            "TITLE": title,
            "PITCH": html.escape(args.pitch),
            "URL": html.escape(f"{domain}/games/{args.game}"),
        }.items():
            doc = doc.replace(f"@@{key}@@", value)
        ctx = browser.new_context(viewport={"width": 1200, "height": 630}, device_scale_factor=1)
        page = ctx.new_page()
        page.set_content(doc)
        page.wait_for_timeout(300)
        out.parent.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(out))
        browser.close()
    server.shutdown()
    print(f"wrote {out} ({out.stat().st_size} bytes)")


if __name__ == "__main__":
    main()

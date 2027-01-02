"""サイトのアイコンと OGP 画像を作る（開発時に 1 回だけ実行し、出力をリポジトリに入れる）。"""

import os
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

WEB = Path(sys.argv[1]).resolve()
TMP = Path(sys.argv[2]).resolve()
TMP.mkdir(parents=True, exist_ok=True)
MARK = '<path d="M20 18v28M20 32h14a10 10 0 0 1 10 10v4" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>'
ROUND = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="16" fill="#e5472d"/>{MARK}</svg>'
SQUARE = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#e5472d"/>{MARK}</svg>'

OG = """<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>
html,body{margin:0}
body{width:1200px;height:630px;background:#faf6ee;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:26px;
font-family:"Hiragino Maru Gothic ProN","Zen Maru Gothic","Noto Sans JP","IPAGothic",sans-serif;color:#1d1b18}
.row{display:flex;align-items:center;gap:30px}
svg{width:150px;height:150px}
h1{margin:0;font-size:112px;font-weight:900;letter-spacing:.01em}
p{margin:0;font-size:44px;font-weight:700;color:#6b655c}
.url{font-size:34px;font-weight:700;color:#e5472d;letter-spacing:.04em}
</style></head><body><div class="row">%s<h1>hayaa games</h1></div><p>ブラウザですぐ遊べる、ひまつぶしゲーム</p><div class="url">games.hayaa.jp</div></body></html>"""

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
    for name, svg, size in [("icon-16", ROUND, 16), ("icon-32", ROUND, 32), ("icon-48", ROUND, 48), ("apple-touch-icon", SQUARE, 180)]:
        page = browser.new_page(viewport={"width": size, "height": size})
        page.set_content(f"<style>html,body{{margin:0;background:transparent}}svg{{display:block;width:{size}px;height:{size}px}}</style>{svg}")
        page.screenshot(path=str(TMP / f"{name}.png"), omit_background=True)
        page.close()
    page = browser.new_page(viewport={"width": 1200, "height": 630})
    page.set_content(OG % ROUND)
    page.screenshot(path=str(TMP / "og.png"))
    browser.close()

subprocess.run(["convert", str(TMP / "icon-16.png"), str(TMP / "icon-32.png"), str(TMP / "icon-48.png"), str(WEB / "favicon.ico")], check=True)
for name in ("apple-touch-icon.png", "og.png"):
    # 余分な情報を落として小さくする
    subprocess.run(["convert", str(TMP / name), "-strip", "-define", "png:compression-level=9", str(WEB / name)], check=True)
print("icons written")

"""ゲームの動画（告知用のクリップ）を、コマ送りで録る。時計を止めて 1 コマずつ進めるので、機械の速さに関係なく、なめらかで高精細な動画になる。

使い方:
  python3 tests/record_clip.py <game-id> --actions actions.json --seconds 18 --out clip.mp4 \\
      [--query "?seed=1"] [--fps 30] [--crop 0,0,390,488] [--width 1080] [--gif clip.gif] [--from 0]

  --actions  [[ミリ秒, "down"|"up"|"tap", x, y], ...]（playtest.js と同じ書き方。座標は CSS ピクセル）
  --crop     画面のどこを録るか（x,y,幅,高さ）。X のタイムラインで切られにくい 4:5 にするなら 0,0,390,488
  --width    出力する動画の幅（ピクセル）
  --from     この秒数から後ろだけを動画にする（前置きを捨てる）
ffmpeg が必要。
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

SITE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
import site_serve


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("game")
    ap.add_argument("--actions", default="")
    ap.add_argument("--seconds", type=float, default=15)
    ap.add_argument("--out", required=True)
    ap.add_argument("--query", default="")
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--crop", default="0,0,390,488")
    ap.add_argument("--width", type=int, default=1080)
    ap.add_argument("--gif", default="")
    ap.add_argument("--from", dest="start", type=float, default=0)
    args = ap.parse_args()

    actions = sorted(json.loads(Path(args.actions).read_text(encoding="utf-8")), key=lambda a: a[0]) if args.actions else []
    x, y, w, h = (int(v) for v in args.crop.split(","))
    tmp = Path(tempfile.mkdtemp(prefix="hg-clip-"))
    subprocess.run([sys.executable, "build.py", "--dist", str(tmp / "dist"), "--only", args.game], cwd=SITE, check=True, capture_output=True)
    server = site_serve.start(tmp / "dist")
    base = f"http://127.0.0.1:{server.server_address[1]}"
    frames = tmp / "frames"
    frames.mkdir()
    count = 0
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
        ctx = browser.new_context(
            viewport={"width": 390, "height": 760}, device_scale_factor=3, is_mobile=True, has_touch=True, locale="ja-JP", timezone_id="Asia/Tokyo"
        )
        ctx.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
        page = ctx.new_page()
        # 時計を止めてからページを開く（読み込みにかかった時間でゲームが進んでしまわないようにする）
        page.clock.install(time=0)
        page.clock.pause_at(1000)
        page.goto(f"{base}/games/{args.game}{args.query}", wait_until="load")
        if not page.evaluate("typeof window.__debugState === 'function'"):
            raise SystemExit("the game did not start")
        step = 1000 / args.fps
        now = 0.0
        pending = list(actions)
        total = round(args.seconds * args.fps)
        for i in range(total):
            # このコマまでに起きる操作を済ませる
            while pending and pending[0][0] <= now:
                act = pending.pop(0)
                if act[1] == "down":
                    page.mouse.move(act[2], act[3])
                    page.mouse.down()
                elif act[1] == "up":
                    page.mouse.up()
                elif act[1] == "tap":
                    page.mouse.click(act[2], act[3])
            page.clock.run_for(step)
            now += step
            if now / 1000 >= args.start:
                page.screenshot(path=str(frames / f"f{count:05d}.png"), clip={"x": x, "y": y, "width": w, "height": h})
                count += 1
            if i % (args.fps * 5) == 0:
                print(f"  {now / 1000:5.1f}s / {args.seconds:.0f}s", flush=True)
        state = page.evaluate("window.__debugState()")
        browser.close()
    server.shutdown()

    out = Path(args.out).resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    height = round(args.width * h / w / 2) * 2
    scale = f"scale={args.width}:{height}:flags=lanczos"
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-framerate",
            str(args.fps),
            "-i",
            str(frames / "f%05d.png"),
            "-vf",
            scale,
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-crf",
            "17",
            "-preset",
            "slow",
            "-movflags",
            "+faststart",
            str(out),
        ],
        check=True,
    )
    print(f"wrote {out} ({out.stat().st_size // 1024} KiB, {count} frames, {args.width}x{height})")
    if args.gif:
        gif = Path(args.gif).resolve()
        vf = "fps=15,scale=360:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(args.fps), "-i", str(frames / "f%05d.png"), "-vf", vf, str(gif)], check=True)
        print(f"wrote {gif} ({gif.stat().st_size // 1024} KiB)")
    print(json.dumps({"screen": state.get("screen"), "bonks": state.get("bonks"), "entered": state.get("entered")}, ensure_ascii=False))
    shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()

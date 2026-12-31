#!/usr/bin/env node
/*
ゲームをビルドして、スマホ相当の画面で開き、操作を再生して録画する（開発用）。

使い方:
  node playtest.js <game-id> --out <出力ディレクトリ> [--actions actions.json] [--seconds 12] [--query "?debug=1"]
                   [--shots 1,5,10] [--fps 2] [--cols 6] [--width 390] [--height 760] [--name run] [--site <game-site のパス>]
                   [--path /howto] [--desktop] [--android] [--inapp] [--reduced-motion] [--lang ja-JP] [--keep-dist]

出力（JSON を 1 行で表示）:
  video   録画（webm）
  sheet   コマを並べた一覧画像（左上から右へ時間順、1 コマ = 1/fps 秒）。Read ツールで見られる
  shots   --shots で指定した秒の、原寸のスクリーンショット
  errors  ページのエラーと警告
  blocked_external  外部（https://）への通信（遮断して記録する。ゲームは外部に通信しない決まり）
  state   終了時の window.__debugState() の戻り値（ゲームが用意していれば）
  log     読み込まれた計測用の画像（/t/*.gif）

actions.json は [[ミリ秒, 種類, x, y], ...]。種類は down / up / move / tap / key（x にキー名）/ eval（x に JavaScript の式）。
座標は画面左上からの CSS ピクセル。down のあと up までが「長押し」になる。move の 5 番目の値は分割数（なめらかなドラッグ用）。
*/
"use strict"
const { chromium } = require("playwright")
const { execFileSync, spawnSync } = require("child_process")
const fs = require("fs")
const http = require("http")
const path = require("path")

const DEFAULT_SITE = path.resolve(__dirname, "..")
const UA = {
  ios: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  inapp: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Twitter for iPhone/11.50",
  android: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
}
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".json": "application/json", ".png": "image/png", ".gif": "image/gif", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml" }

function parseArgs(argv) {
  const args = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith("--")) args._.push(a)
    else if (["desktop", "android", "inapp", "reduced-motion", "keep-dist"].includes(a.slice(2))) args[a.slice(2)] = true
    else args[a.slice(2)] = argv[++i]
  }
  return args
}

// template.yaml の CloudFront Function と同じ読み替え
function rewrite(uri) {
  if (uri.endsWith("/")) return uri + "index.html"
  if (uri.lastIndexOf(".") < uri.lastIndexOf("/")) return uri + "/index.html"
  return uri
}

function serve(root, log) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x")
    log.push(req.url)
    let file = path.join(root, rewrite(decodeURIComponent(url.pathname)))
    let status = 200
    if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      file = path.join(root, "404.html")
      status = 404
    }
    res.writeHead(status, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" })
    res.end(fs.readFileSync(file))
  })
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)))
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const game = args._[0]
  if (!game || !args.out) {
    console.error("usage: node playtest.js <game-id> --out <dir> [options]  (see the comment at the top of this file)")
    process.exit(2)
  }
  const name = args.name || "run"
  const out = path.resolve(args.out)
  fs.mkdirSync(out, { recursive: true })
  const dist = path.join(out, `_dist_${name}`)
  const site = args.site || DEFAULT_SITE
  // ほかのゲームが作りかけでも影響を受けないよう、このゲームだけをビルドする
  const build = spawnSync("python3", ["build.py", "--dist", dist, "--only", game], { cwd: site, encoding: "utf8" })
  if (build.status !== 0) {
    console.log(JSON.stringify({ build_error: (build.stdout + build.stderr).trim() }))
    process.exit(1)
  }
  const log = []
  const server = await serve(dist, log)
  const base = `http://127.0.0.1:${server.address().port}`
  const url = `${base}/games/${game}${args.path || ""}${args.query || ""}`
  const seconds = parseFloat(args.seconds || "12")
  const fps = parseFloat(args.fps || "2")
  const cols = parseInt(args.cols || "6", 10)
  const actions = args.actions ? JSON.parse(fs.readFileSync(args.actions, "utf8")) : []
  actions.sort((a, b) => a[0] - b[0])
  const shots = (args.shots || "").split(",").filter(Boolean).map(parseFloat).sort((a, b) => a - b)
  const errors = []
  const blocked = []
  const shotFiles = []
  const size = args.desktop ? { width: 1280, height: 800 } : { width: parseInt(args.width || "390", 10), height: parseInt(args.height || "760", 10) }
  const context = { viewport: size, locale: args.lang || "ja-JP", timezoneId: "Asia/Tokyo", recordVideo: { dir: path.join(out, `_video_${name}`), size } }
  if (!args.desktop) Object.assign(context, { deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: args.android ? UA.android : args.inapp ? UA.inapp : UA.ios })
  if (args["reduced-motion"]) context.reducedMotion = "reduce"

  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] })
  const ctx = await browser.newContext(context)
  // このサーバー以外への通信は、すべて止めて記録する（ゲームは外部に通信しない決まり）。
  // 以前は "https://**" という書き方で止めていたが、それでは 1 件も引っかからなかったので、すべての通信を見て判定する
  await ctx.route("**/*", (route) => {
    const url = route.request().url()
    if (url.startsWith(base) || url.startsWith("data:") || url.startsWith("blob:")) return route.continue()
    blocked.push(url)
    return route.abort()
  })
  const page = await ctx.newPage()
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`))
  page.on("console", (m) => {
    if (["error", "warning"].includes(m.type())) errors.push(`console.${m.type()}: ${m.text()}`)
  })
  await page.goto(url)
  const start = Date.now()
  let i = 0
  let s = 0
  for (;;) {
    const now = Date.now() - start
    while (i < actions.length && actions[i][0] <= now) {
      const [, kind, x = 0, y = 0, steps = 1] = actions[i]
      try {
        if (kind === "down") {
          await page.mouse.move(x, y)
          await page.mouse.down()
        } else if (kind === "up") await page.mouse.up()
        else if (kind === "move") await page.mouse.move(x, y, { steps })
        else if (kind === "tap") await page.mouse.click(x, y)
        else if (kind === "key") await page.keyboard.press(x)
        else if (kind === "eval") await page.evaluate(x)
        else errors.push(`unknown action ${JSON.stringify(actions[i])}`)
      } catch (e) {
        errors.push(`action ${JSON.stringify(actions[i])} failed: ${e.message.split("\n")[0]}`)
      }
      i++
    }
    while (s < shots.length && shots[s] * 1000 <= now) {
      const file = path.join(out, `${name}-${shots[s].toFixed(1).padStart(5, "0")}s.png`)
      await page.screenshot({ path: file })
      shotFiles.push(file)
      s++
    }
    if (now >= seconds * 1000) break
    await page.waitForTimeout(8)
  }
  let state = null
  try {
    state = await page.evaluate("typeof window.__debugState === 'function' ? window.__debugState() : null")
  } catch (e) {
    state = `__debugState failed: ${e.message.split("\n")[0]}`
  }
  await page.close()
  const video = await page.video().path()
  await ctx.close()
  await browser.close()
  server.close()

  const webm = path.join(out, `${name}.webm`)
  fs.renameSync(video, webm)
  fs.rmSync(path.join(out, `_video_${name}`), { recursive: true, force: true })
  if (!args["keep-dist"]) fs.rmSync(dist, { recursive: true, force: true })
  const frames = Math.max(1, Math.floor(seconds * fps))
  const rows = Math.ceil(frames / cols)
  const sheet = path.join(out, `${name}-sheet.png`)
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", webm, "-vf", `fps=${fps},scale=${args.desktop ? 320 : 260}:-1,tile=${cols}x${rows}:padding=4:color=white`, "-frames:v", "1", sheet])
  console.log(JSON.stringify({ url: url.replace(base, ""), video: webm, sheet, shots: shotFiles, errors: errors.slice(0, 30), blocked_external: blocked.slice(0, 10), state, log: log.filter((x) => x.includes("/t/")).slice(0, 30) }))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})

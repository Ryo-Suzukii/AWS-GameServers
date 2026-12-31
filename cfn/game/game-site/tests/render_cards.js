#!/usr/bin/env node
/*
ゲームが描くカード画像（X のカード用の og.png や、結果ごとのシェア用画像）を PNG に書き出す（開発時に実行し、出力をリポジトリに入れる）。

使い方:
  node render_cards.js <game-id> --out <games/<id>/static のパス> --cards "og,s/kabe,s/ana" [--site <game-site のパス>] [--lang ja]

ゲームのページを ?render=<名前> つきで開くと、ゲームは <canvas id="hg-render"> にその画像を原寸（例 1200x630）で描き、
描き終わったら document.documentElement.dataset.rendered = "1" にする決まり。ここではその canvas を PNG にして保存する。
*/
"use strict"
const { chromium } = require("playwright")
const { spawnSync } = require("child_process")
const fs = require("fs")
const http = require("http")
const os = require("os")
const path = require("path")

const DEFAULT_SITE = path.resolve(__dirname, "..")
const TYPES = { ".html": "text/html; charset=utf-8", ".png": "image/png", ".gif": "image/gif", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".css": "text/css", ".js": "application/javascript" }

function parseArgs(argv) {
  const args = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) args[argv[i].slice(2)] = argv[++i]
    else args._.push(argv[i])
  }
  return args
}

function rewrite(uri) {
  if (uri.endsWith("/")) return uri + "index.html"
  if (uri.lastIndexOf(".") < uri.lastIndexOf("/")) return uri + "/index.html"
  return uri
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const game = args._[0]
  if (!game || !args.out || !args.cards) {
    console.error("usage: node render_cards.js <game-id> --out <static dir> --cards og,s/name,...")
    process.exit(2)
  }
  const site = args.site || DEFAULT_SITE
  const out = path.resolve(args.out)
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), "hg-render-"))
  const build = spawnSync("python3", ["build.py", "--dist", dist, "--only", game], { cwd: site, encoding: "utf8" })
  if (build.status !== 0) {
    console.error((build.stdout + build.stderr).trim())
    process.exit(1)
  }
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x")
    let file = path.join(dist, rewrite(decodeURIComponent(url.pathname)))
    let status = 200
    if (!file.startsWith(dist) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      file = path.join(dist, "404.html")
      status = 404
    }
    res.writeHead(status, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" })
    res.end(fs.readFileSync(file))
  })
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 1400 }, deviceScaleFactor: 1, locale: "ja-JP", timezoneId: "Asia/Tokyo" })
  const results = []
  for (const name of args.cards.split(",").map((x) => x.trim()).filter(Boolean)) {
    const page = await ctx.newPage()
    const errors = []
    page.on("pageerror", (e) => errors.push(e.message))
    await page.goto(`${base}/games/${game}?render=${encodeURIComponent(name)}&lang=${args.lang || "ja"}`)
    await page.waitForFunction("document.documentElement.dataset.rendered === '1'", null, { timeout: 15000 })
    const data = await page.evaluate("document.getElementById('hg-render').toDataURL('image/png')")
    const size = await page.evaluate("[document.getElementById('hg-render').width, document.getElementById('hg-render').height]")
    const file = path.join(out, `${name}.png`)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, Buffer.from(data.split(",")[1], "base64"))
    // 余分な情報を落として小さくする
    spawnSync("convert", [file, "-strip", "-define", "png:compression-level=9", file])
    results.push({ name, file, size, bytes: fs.statSync(file).size, errors })
    await page.close()
  }
  await browser.close()
  server.close()
  fs.rmSync(dist, { recursive: true, force: true })
  console.log(JSON.stringify(results))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})

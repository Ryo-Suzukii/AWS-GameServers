#!/usr/bin/env node
/*
CloudFront Functions のテスト。テンプレート（template.yaml）に書いてある関数のコードを取り出して、そのまま動かして確かめる。

使い方: node test_functions.js
*/
"use strict"
const fs = require("fs")
const path = require("path")
const vm = require("vm")

const REPO = path.resolve(__dirname, "../../../..")

// template.yaml の「FunctionCode: |」に続く、字下げされたかたまりを取り出す
function functionCode(file, vars = {}) {
  const lines = fs.readFileSync(path.join(REPO, file), "utf8").split("\n")
  const start = lines.findIndex((line) => /^\s*FunctionCode:\s*(!Sub\s*)?\|\s*$/.test(line))
  if (start < 0) throw new Error(`${file}: FunctionCode not found`)
  const indent = lines[start].search(/\S/)
  const body = []
  for (const line of lines.slice(start + 1)) {
    if (line.trim() !== "" && line.search(/\S/) <= indent) break
    body.push(line)
  }
  let code = body.join("\n")
  for (const [name, value] of Object.entries(vars)) code = code.split("${" + name + "}").join(value)
  if (/[^\x00-\x7f]/.test(code)) throw new Error(`${file}: the function code must be ASCII only`)
  if (code.includes("${")) throw new Error(`${file}: unresolved variable in the function code`)
  const sandbox = {}
  vm.runInNewContext(`${code}\nthis.handler = handler`, sandbox)
  return sandbox.handler
}

let checks = 0
function equal(got, want, label) {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    console.error(`FAIL ${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)
    process.exit(1)
  }
  checks++
}

// サイト: 拡張子の無い URL を <path>/index.html に読み替える
const rewrite = functionCode("cfn/game/game-site/template.yaml")
for (const [uri, want] of [
  ["/", "/index.html"],
  ["/games", "/games/index.html"],
  ["/games/", "/games/index.html"],
  ["/games/auto-door", "/games/auto-door/index.html"],
  ["/games/auto-door/", "/games/auto-door/index.html"],
  ["/games/auto-door/s/kabe", "/games/auto-door/s/kabe/index.html"],
  ["/games/auto-door/howto", "/games/auto-door/howto/index.html"],
  ["/games/auto-door/og.png", "/games/auto-door/og.png"],
  ["/games/auto-door/t/start.gif", "/games/auto-door/t/start.gif"],
  ["/games/v1.2/play", "/games/v1.2/play/index.html"],
  ["/ads.txt", "/ads.txt"],
  ["/ad/result.html", "/ad/result.html"],
  ["/privacy", "/privacy/index.html"],
  ["/favicon.ico", "/favicon.ico"],
]) {
  equal(rewrite({ request: { uri, querystring: {} } }).uri, want, `rewrite ${uri}`)
}

// 親ドメイン: すべてのアクセスをゲームのサイトへ転送する（問い合わせ文字列も引き継ぐ）
const redirect = functionCode("cfn/root/root-apex-redirect/template.yaml", { TargetHost: "games.example.org" })
for (const [request, want] of [
  [{ uri: "/", querystring: {} }, "https://games.example.org/"],
  [{ uri: "/ads.txt", querystring: {} }, "https://games.example.org/ads.txt"],
  [{ uri: "/games/x", querystring: { ref: { value: "a" }, b: { value: "" } } }, "https://games.example.org/games/x?ref=a&b"],
  [{ uri: "/p", querystring: { a: { value: "1", multiValue: [{ value: "1" }, { value: "2" }] } } }, "https://games.example.org/p?a=1&a=2"],
  [{ uri: "//evil.example/x", querystring: {} }, "https://games.example.org//evil.example/x"],
]) {
  const res = redirect({ request })
  equal([res.statusCode, res.headers.location.value], [301, want], `redirect ${request.uri}`)
}

console.log(`function tests ok (${checks} checks)`)

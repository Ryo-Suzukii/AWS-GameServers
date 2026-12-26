"use strict"

// 権限の無いアカウント向けのページ: 管理者に閲覧を申請する
const button = document.getElementById("request")
const error = document.getElementById("request-error")

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

button.addEventListener("click", async () => {
  button.disabled = true
  error.hidden = true
  try {
    const body = "{}"
    // CloudFront が Lambda 関数 URL へのリクエストに署名するため、本文のハッシュを付ける必要がある
    const headers = { "content-type": "application/json", "x-amz-content-sha256": await sha256Hex(body) }
    const res = await fetch("/api/access/request", { method: "POST", headers, body })
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `エラーが発生しました (${res.status})`)
    location.reload()
  } catch (e) {
    error.textContent = e.message
    error.hidden = false
    button.disabled = false
  }
})

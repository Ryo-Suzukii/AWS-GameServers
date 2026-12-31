"""コンソールへの HTTP リクエストの記録と、その確認（不正なリクエストが来ていないかを見るため）。

記録は 1 リクエスト 1 行の JSON を標準出力に書くだけで、Lambda のログ（CloudWatch Logs）に残る。
確認は CloudWatch Logs Insights でそのログを集計する。

量を抑えるため、ログイン済みの画面が定期的に行う読み取り（成功した GET /api/* と静的ファイル）は記録しない。
ログイン、書き込み、エラー、存在しない URL へのアクセスはすべて記録する。
"""

import json
import re
import time

import access

MAX_TEXT = 200
RECENT_LIMIT = 300
SUMMARY_LIMIT = 300
# 入力の誤りや不正な操作で返すステータス（未ログインのときに不審とみなす）
REJECT_STATUSES = (400, 403, 405)

RECENT_QUERY = 'filter type = "access" | fields @timestamp, method, path, status, ip, ua, user, known, ms | sort @timestamp desc | limit {limit}'
SUMMARY_QUERY = 'filter type = "access" | stats count(*) as c, count_distinct(ip) as ips, max(@timestamp) as last by method, path, status, known | sort c desc | limit {limit}'
GAME_QUERY = "filter {condition} | fields @timestamp, @message | sort @timestamp desc | limit 1000"
ANSI_RE = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")
IP_RE = re.compile(r"(\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?")


def client_ip(event):
    """閲覧者の IP。CloudFront が X-Forwarded-For の末尾に付けたものを使う（先頭は送信者が偽装できる）。"""
    forwarded = (event.get("headers") or {}).get("x-forwarded-for", "")
    return forwarded.split(",")[-1].strip() or event.get("requestContext", {}).get("http", {}).get("sourceIp", "")


def should_log(method, path, status, known):
    quiet = method == "GET" and (path.startswith("/api/") or path not in ("/", "/auth/login", "/auth/callback", "/auth/logout"))
    return not (known and status < 400 and quiet)


def log_access(event, response, *, known, user, started):
    http = event.get("requestContext", {}).get("http", {})
    method, path, status = http.get("method", ""), event.get("rawPath") or "/", response["statusCode"]
    if not should_log(method, path, status, known):
        return
    record = {
        "type": "access",
        "method": method[:16],
        "path": path[:MAX_TEXT],
        # クエリ文字列は、ログイン用のコードなどを残さないよう長さだけ記録する
        "query_length": len(event.get("rawQueryString") or ""),
        "status": status,
        "ip": client_ip(event)[:64],
        "ua": (event.get("headers") or {}).get("user-agent", "")[:MAX_TEXT],
        "user": user or "",
        "known": known,
        "ms": int((time.time() - started) * 1000),
    }
    print(json.dumps(record, ensure_ascii=False))


def is_suspicious(row):
    """存在しない URL へのアクセスと、未ログインでの不正な操作を不審とみなす。"""
    return not row["known"] or (row["status"] in REJECT_STATUSES and not row.get("user"))


def to_bool(value):
    return str(value).lower() in ("1", "true")


def to_ms(value):
    """Logs Insights の時刻をミリ秒にする（@timestamp は文字列、max(@timestamp) はミリ秒の数値で返る）。"""
    text = str(value)
    if text.replace(".", "", 1).isdigit():
        return int(float(text))
    return access.parse_bin(text)


def collect(hours, *, logs_home, log_group, logs_target, games, now=None):
    """games は [{"displayName", "logGroup", "patterns": {"connect": ..., "rejected": ...}}]。"""
    end = int(now or time.time()) + 60
    start = end - hours * 3600
    queries = [
        (logs_home, log_group, RECENT_QUERY.format(limit=RECENT_LIMIT), start, end),
        (logs_home, log_group, SUMMARY_QUERY.format(limit=SUMMARY_LIMIT), start, end),
    ]
    for game in games:
        condition = " or ".join(f'@message like "{p}"' for p in game["patterns"].values())
        queries.append((logs_target, game["logGroup"], GAME_QUERY.format(condition=condition), start, end))
    recent_rows, summary_rows, *game_rows = access.run_queries(queries)

    recent = []
    for row in recent_rows:
        item = {
            "t": to_ms(row["@timestamp"]),
            "method": row.get("method", ""),
            "path": row.get("path", ""),
            "status": int(row.get("status", 0)),
            "ip": row.get("ip", ""),
            "ua": row.get("ua", ""),
            "user": row.get("user", ""),
            "known": to_bool(row.get("known")),
        }
        item["suspicious"] = is_suspicious(item)
        recent.append(item)

    summary = []
    for row in summary_rows:
        item = {
            "method": row.get("method", ""),
            "path": row.get("path", ""),
            "status": int(row.get("status", 0)),
            "known": to_bool(row.get("known")),
            "count": int(row.get("c", 0)),
            "ips": int(row.get("ips", 0)),
            "last": to_ms(row["last"]) if row.get("last") else 0,
        }
        # 集計には利用者の有無が無いので、存在しない URL と、通常は起きないステータスを不審とみなす
        item["suspicious"] = not item["known"] or item["status"] in REJECT_STATUSES
        summary.append(item)

    return {
        "hours": hours,
        "recent": recent,
        "summary": summary,
        "total": sum(s["count"] for s in summary),
        "suspiciousTotal": sum(s["count"] for s in summary if s["suspicious"]),
        "games": [{"displayName": g["displayName"], "sources": game_sources(rows, g["patterns"])} for g, rows in zip(games, game_rows, strict=True)],
    }


def game_sources(rows, patterns):
    """ゲームのログの接続の行を、接続元の IP ごとにまとめる（接続回数、サーバーに切断された回数、最後の時刻）。"""
    sources = {}
    for row in rows:
        message = ANSI_RE.sub("", row.get("@message", "")).strip()
        match = IP_RE.match(message)
        if not match:
            continue
        source = sources.setdefault(match[1], {"ip": match[1], "connects": 0, "rejected": 0, "last": 0, "reasons": []})
        source["last"] = max(source["last"], to_ms(row["@timestamp"]))
        if patterns.get("rejected") and patterns["rejected"] in message:
            source["rejected"] += 1
            reason = message[match.end() :].strip(" :")[:MAX_TEXT]
            if reason and reason not in source["reasons"] and len(source["reasons"]) < 3:
                source["reasons"].append(reason)
        elif patterns["connect"] in message:
            source["connects"] += 1
    return sorted(sources.values(), key=lambda s: (-s["rejected"], -s["connects"], s["ip"]))

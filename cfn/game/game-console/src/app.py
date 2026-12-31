"""ゲームサーバーの起動状況とログを見る Web コンソール（Lambda 関数 URL 用）。

認証は Google の OAuth 2.0 認可コードフロー。ログイン後は署名付き Cookie でセッションを持ち、
リクエストのたびに権限（管理者 / 閲覧者）を確認するので、閲覧者の削除はすぐに反映される。
"""

import base64
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import UTC, datetime, timedelta
from pathlib import Path

import access
import audit
import boto3
import terraria
from botocore.exceptions import ClientError

logger = logging.getLogger()
logger.setLevel(logging.INFO)

SITE_DOMAIN = os.environ["SITE_DOMAIN"]
SITE_ORIGIN = f"https://{SITE_DOMAIN}"
REDIRECT_URI = f"{SITE_ORIGIN}/auth/callback"
ADMIN_EMAILS = {e.strip().lower() for e in os.environ["ADMIN_EMAILS"].split(",") if e.strip()}
TARGET_REGION = os.environ["TARGET_REGION"]
LOG_GROUP_PREFIX = os.environ["LOG_GROUP_PREFIX"]
LOG_STREAM = "game"
STATS_BUCKET_TEMPLATE = os.environ["STATS_BUCKET_TEMPLATE"]

SESSION_COOKIE = "__Host-session"
STATE_COOKIE = "__Host-oauth-state"
SESSION_SECONDS = 7 * 24 * 3600
MAX_LOG_LINES = 500

# 閲覧者のテーブルの status。承認待ちが多すぎるときは新しい申請を受け付けない（いたずら対策）
STATUS_APPROVED = "approved"
STATUS_PENDING = "pending"
STATUS_REJECTED = "rejected"
MAX_PENDING_REQUESTS = 50

# ゲームサーバーが 1 分ごとに送っている CPU / メモリ使用率（game-server.yaml の game-metrics）
METRIC_NAMESPACE = "GameServers"
METRICS = {"cpu": "CPUUtilization", "mem": "MemoryUtilization"}
# 表示範囲（分）ごとの集計間隔（秒）
METRIC_RANGES = {60: 60, 180: 60, 720: 300, 1440: 300}

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
ANSI_RE = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")

STATIC_DIR = Path(__file__).parent / "static"
STATIC_FILES = {
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/app.css": ("app.css", "text/css; charset=utf-8"),
    "/request.js": ("request.js", "text/javascript; charset=utf-8"),
    "/favicon.svg": ("favicon.svg", "image/svg+xml"),
}

SECURITY_HEADERS = {
    "cache-control": "no-store",
    "content-security-policy": "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    "referrer-policy": "no-referrer",
    "strict-transport-security": "max-age=31536000",
    "x-content-type-options": "nosniff",
}

ssm = boto3.client("ssm")
users_table = boto3.resource("dynamodb").Table(os.environ["USERS_TABLE"])
ec2 = boto3.client("ec2", region_name=TARGET_REGION)
logs = boto3.client("logs", region_name=TARGET_REGION)
cloudwatch = boto3.client("cloudwatch", region_name=TARGET_REGION)
s3 = boto3.client("s3", region_name=TARGET_REGION)
# このスタックと同じリージョン（us-east-1）にあるもの: DNS の問い合わせログと CloudFront のメトリクス
logs_home = boto3.client("logs")
cloudwatch_home = boto3.client("cloudwatch")
cloudfront = boto3.client("cloudfront")

ACCESS_CACHE_SECONDS = 300
_access_cache = {}
REQUESTS_CACHE_SECONDS = 60
_requests_cache = {}
# このリクエストの記録用（route() の中で、既知の URL かどうかとログイン中の利用者を入れる）
_request_info = {}

# ゲーム内の統計に対応しているゲーム（表示名 → 集計関数）。結果は少しの間キャッシュする
STATS_CACHE_SECONDS = 30
_stats_cache = {}

_oauth_config = None


class HttpError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message


# ---------------------------------------------------------------------------
# レスポンス
# ---------------------------------------------------------------------------
def respond(status, body="", content_type="text/plain; charset=utf-8", headers=None, cookies=None):
    res = {
        "statusCode": status,
        "headers": {**SECURITY_HEADERS, "content-type": content_type, **(headers or {})},
        "body": body,
    }
    if cookies:
        res["cookies"] = cookies
    return res


def json_response(data, status=200):
    return respond(status, json.dumps(data, ensure_ascii=False), "application/json; charset=utf-8")


def redirect(location, cookies=None):
    return respond(302, "", headers={"location": location}, cookies=cookies)


def static(name, content_type):
    return respond(200, (STATIC_DIR / name).read_text(encoding="utf-8"), content_type)


def page(name, **values):
    html = (STATIC_DIR / name).read_text(encoding="utf-8")
    for key, value in values.items():
        html = html.replace("{{" + key + "}}", escape(value))
    return respond(200, html, "text/html; charset=utf-8")


def escape(text):
    return str(text).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;").replace("'", "&#39;")


def cookie(name, value, max_age):
    return f"{name}={value}; Path=/; Max-Age={max_age}; HttpOnly; Secure; SameSite=Lax"


# ---------------------------------------------------------------------------
# 認証
# ---------------------------------------------------------------------------
def oauth_config():
    """手動で作る SecureString（{"client_id": "...", "client_secret": "..."}）を読む。未設定なら None。"""
    global _oauth_config
    if _oauth_config is None:
        try:
            value = ssm.get_parameter(Name=os.environ["OAUTH_PARAMETER"], WithDecryption=True)["Parameter"]["Value"]
            config = json.loads(value)
            _oauth_config = {"client_id": config["client_id"], "client_secret": config["client_secret"]}
        except (ClientError, ValueError, KeyError):
            logger.exception("google oauth parameter is not available")
            return None
    return _oauth_config


def session_key(config):
    return hashlib.sha256(("session:" + config["client_secret"]).encode()).digest()


def b64url(data):
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def b64url_decode(text):
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def sign_session(config, email):
    payload = b64url(json.dumps({"email": email, "exp": int(time.time()) + SESSION_SECONDS}).encode())
    signature = hmac.new(session_key(config), payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}.{signature}"


def read_session(config, value):
    """署名と有効期限を確認してメールアドレスを返す。無効なら None。"""
    try:
        payload, signature = value.split(".")
        expected = hmac.new(session_key(config), payload.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(signature.encode(), expected.encode()):
            return None
        data = json.loads(b64url_decode(payload))
        if data["exp"] < time.time():
            return None
        return data["email"]
    except (ValueError, KeyError, TypeError):
        return None


def get_cookies(event):
    cookies = {}
    for item in event.get("cookies") or []:
        name, _, value = item.partition("=")
        cookies[name.strip()] = value.strip()
    return cookies


def get_access(email):
    """権限（admin / viewer / None）と、閲覧の申請の状態（none / pending / rejected）を返す。"""
    if email in ADMIN_EMAILS:
        return "admin", "none"
    item = users_table.get_item(Key={"email": email}).get("Item")
    if not item:
        return None, "none"
    # status が無いのは、申請の仕組みを入れる前に追加された閲覧者
    status = item.get("status", STATUS_APPROVED)
    if status == STATUS_APPROVED:
        return "viewer", "none"
    return None, status


def exchange_code(config, code):
    """認可コードを Google のトークンエンドポイントで ID トークンに交換し、検証済みのメールアドレスを返す。"""
    body = urllib.parse.urlencode(
        {
            "code": code,
            "client_id": config["client_id"],
            "client_secret": config["client_secret"],
            "redirect_uri": REDIRECT_URI,
            "grant_type": "authorization_code",
        }
    ).encode()
    req = urllib.request.Request(GOOGLE_TOKEN_URL, data=body, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=10) as res:
            token = json.loads(res.read())
    except urllib.error.HTTPError as e:
        logger.warning("token exchange failed: %s %s", e.code, e.read()[:300])
        raise HttpError(400, "Google でのログインに失敗しました。もう一度お試しください") from e

    # ID トークンは Google から TLS で直接受け取っているので、署名検証は省略できる（OpenID Connect Core 3.1.3.7）
    claims = json.loads(b64url_decode(token["id_token"].split(".")[1]))
    if claims.get("iss") not in GOOGLE_ISSUERS or claims.get("aud") != config["client_id"]:
        raise HttpError(403, "ID トークンの発行元が不正です")
    if claims.get("exp", 0) < time.time() or claims.get("email_verified") not in (True, "true"):
        raise HttpError(403, "メールアドレスを確認できませんでした")
    return claims["email"].lower()


def auth_login(config):
    state = secrets.token_urlsafe(24)
    query = urllib.parse.urlencode(
        {
            "client_id": config["client_id"],
            "redirect_uri": REDIRECT_URI,
            "response_type": "code",
            "scope": "openid email",
            "state": state,
            "prompt": "select_account",
        }
    )
    return redirect(f"{GOOGLE_AUTH_URL}?{query}", cookies=[cookie(STATE_COOKIE, state, 600)])


def auth_callback(config, event):
    params = event.get("queryStringParameters") or {}
    state = get_cookies(event).get(STATE_COOKIE)
    if not state or not hmac.compare_digest(state.encode(), params.get("state", "").encode()):
        raise HttpError(400, "ログインをやり直してください（state が一致しません）")
    if "code" not in params:
        raise HttpError(400, "ログインがキャンセルされました")
    email = exchange_code(config, params["code"])
    logger.info("login: %s", email)
    return redirect("/", cookies=[cookie(SESSION_COOKIE, sign_session(config, email), SESSION_SECONDS), cookie(STATE_COOKIE, "", 0)])


# ---------------------------------------------------------------------------
# ゲームサーバー
# ---------------------------------------------------------------------------
def list_servers():
    servers = []
    paginator = ec2.get_paginator("describe_instances")
    filters = [
        {"Name": "tag-key", "Values": ["GameFqdn"]},
        {"Name": "instance-state-name", "Values": ["pending", "running", "stopping", "stopped"]},
    ]
    for page_ in paginator.paginate(Filters=filters):
        for reservation in page_["Reservations"]:
            for instance in reservation["Instances"]:
                tags = {t["Key"]: t["Value"] for t in instance.get("Tags", [])}
                state = instance["State"]["Name"]
                servers.append(
                    {
                        "name": tags.get("Name", instance["InstanceId"]),
                        # スタック名（<env>-<project>-game-<ゲーム名>）からゲーム名を取り出して表示名にする
                        "displayName": tags.get("Name", instance["InstanceId"]).rsplit("-game-", 1)[-1],
                        "hasStats": tags.get("Name", "").rsplit("-game-", 1)[-1] in STATS_PROVIDERS,
                        "fqdn": tags["GameFqdn"],
                        "instanceId": instance["InstanceId"],
                        "instanceType": instance["InstanceType"],
                        "state": state,
                        "publicIp": instance.get("PublicIpAddress"),
                        "launchTime": instance["LaunchTime"].isoformat() if state in ("pending", "running") else None,
                    }
                )
    add_latest_metrics(servers)
    return sorted(servers, key=lambda s: s["fqdn"])


def metric_query(query_id, server_name, metric, period):
    return {
        "Id": query_id,
        "MetricStat": {
            "Metric": {"Namespace": METRIC_NAMESPACE, "MetricName": METRICS[metric], "Dimensions": [{"Name": "Server", "Value": server_name}]},
            "Period": period,
            "Stat": "Average",
        },
    }


def add_latest_metrics(servers):
    """起動中のサーバーに、直近の CPU / メモリ使用率（cpu / mem）を付ける。"""
    for server in servers:
        server["cpu"] = server["mem"] = None
    running = [s for s in servers if s["state"] == "running"]
    if not running:
        return
    queries = [metric_query(f"{metric}{i}", s["name"], metric, 60) for i, s in enumerate(running) for metric in METRICS]
    now = datetime.now(UTC)
    res = cloudwatch.get_metric_data(MetricDataQueries=queries, StartTime=now - timedelta(minutes=5), EndTime=now, ScanBy="TimestampDescending")
    for result in res["MetricDataResults"]:
        if result["Values"]:
            metric, index = result["Id"][:3], int(result["Id"][3:])
            running[index][metric] = round(result["Values"][0], 1)


def get_metrics(name, minutes):
    server = find_server(name)
    period = METRIC_RANGES[minutes]
    now = datetime.now(UTC)
    kwargs = {
        "MetricDataQueries": [metric_query(metric, server["name"], metric, period) for metric in METRICS],
        "StartTime": now - timedelta(minutes=minutes),
        "EndTime": now,
        "ScanBy": "TimestampAscending",
    }
    series = {metric: [] for metric in METRICS}
    while True:
        res = cloudwatch.get_metric_data(**kwargs)
        for result in res["MetricDataResults"]:
            series[result["Id"]].extend([int(t.timestamp() * 1000), round(v, 1)] for t, v in zip(result["Timestamps"], result["Values"], strict=True))
        if "NextToken" not in res:
            break
        kwargs["NextToken"] = res["NextToken"]
    return {"start": int((now - timedelta(minutes=minutes)).timestamp() * 1000), "end": int(now.timestamp() * 1000), "period": period, **series}


def find_server(name):
    for server in list_servers():
        if server["name"] == name:
            return server
    raise HttpError(404, "サーバーが見つかりません")


def get_logs(name, limit):
    server = find_server(name)
    try:
        res = logs.get_log_events(
            logGroupName=LOG_GROUP_PREFIX + server["name"],
            logStreamName=LOG_STREAM,
            limit=limit,
            startFromHead=False,
        )
    except ClientError as e:
        if e.response["Error"]["Code"] == "ResourceNotFoundException":
            return []
        raise
    return [{"t": e["timestamp"], "m": ANSI_RE.sub("", e["message"]).rstrip()} for e in res["events"]]


def terraria_stats(server):
    """Terraria: 入退室のログからプレイ時間、S3 にコピーされたワールドファイルから図鑑の記録を出す。"""
    events = []
    kwargs = {"logGroupName": LOG_GROUP_PREFIX + server["name"], "logStreamNames": [LOG_STREAM], "filterPattern": terraria.LOG_FILTER}
    try:
        while True:
            res = logs.filter_log_events(**kwargs)
            events.extend({"t": e["timestamp"], "m": ANSI_RE.sub("", e["message"]).strip()} for e in res["events"])
            if "nextToken" not in res:
                break
            kwargs["nextToken"] = res["nextToken"]
    except ClientError as e:
        if e.response["Error"]["Code"] != "ResourceNotFoundException":
            raise
    events.sort(key=lambda e: e["t"])
    players = terraria.player_stats(events, int(time.time() * 1000), server["state"] == "running")

    world = None
    bucket = STATS_BUCKET_TEMPLATE.replace("{name}", server["name"])
    try:
        objects = s3.list_objects_v2(Bucket=bucket, Prefix="files/").get("Contents", [])
        worlds = [o for o in objects if o["Key"].endswith(".wld")]
        if worlds:
            latest = max(worlds, key=lambda o: o["LastModified"])

            def read_range(start, end):
                return s3.get_object(Bucket=bucket, Key=latest["Key"], Range=f"bytes={start}-{end - 1}")["Body"].read()

            world = terraria.world_summary(terraria.parse_world(read_range, latest["Size"]))
            world["savedAt"] = int(latest["LastModified"].timestamp() * 1000)
    except ClientError as e:
        if e.response["Error"]["Code"] not in ("NoSuchBucket", "NoSuchKey", "AccessDenied"):
            raise
    except terraria.WorldFormatError:
        # 保存の途中でコピーされた場合など。次のコピーで直るので、プレイ時間だけ返す
        logger.exception("failed to parse world file")
    return {"players": players, "world": world}


STATS_PROVIDERS = {"terraria": terraria_stats}
# ゲームのログで、クライアントの接続を表す行に含まれる文字列（「アクセス」の接続試行のグラフ用）
CONNECT_PATTERNS = {"terraria": terraria.CONNECT_PATTERN}
REJECTED_PATTERNS = {"terraria": terraria.REJECTED_PATTERN}


def get_request_details(hours):
    """コンソールへのリクエストの記録と、ゲームサーバーへの接続元（管理者用）。"""
    cached = _requests_cache.get(hours)
    if cached and cached[0] > time.time():
        return cached[1]
    games = [
        {
            "displayName": s["displayName"],
            "logGroup": LOG_GROUP_PREFIX + s["name"],
            "patterns": {"connect": CONNECT_PATTERNS[s["displayName"]], "rejected": REJECTED_PATTERNS.get(s["displayName"])},
        }
        for s in list_servers()
        if s["displayName"] in CONNECT_PATTERNS
    ]
    for game in games:
        game["patterns"] = {k: v for k, v in game["patterns"].items() if v}
    try:
        data = audit.collect(hours, logs_home=logs_home, log_group=os.environ["AWS_LAMBDA_LOG_GROUP_NAME"], logs_target=logs, games=games)
    except access.QueryTimeoutError as e:
        raise HttpError(504, "集計に時間がかかっています。少し待ってからもう一度お試しください") from e
    _requests_cache[hours] = (time.time() + REQUESTS_CACHE_SECONDS, data)
    return data


def get_access_stats(hours):
    """ドメインへのアクセスの集計。Logs Insights の実行に数秒かかるので、少しの間キャッシュする。"""
    cached = _access_cache.get(hours)
    if cached and cached[0] > time.time():
        return cached[1]
    games = [
        {"name": s["name"], "displayName": s["displayName"], "logGroup": LOG_GROUP_PREFIX + s["name"], "pattern": CONNECT_PATTERNS[s["displayName"]]}
        for s in list_servers()
        if s["displayName"] in CONNECT_PATTERNS
    ]
    try:
        data = access.collect(
            hours,
            logs_home=logs_home,
            logs_target=logs,
            cloudwatch_home=cloudwatch_home,
            cloudfront=cloudfront,
            query_log_group=os.environ["QUERY_LOG_GROUP"],
            site_domain=SITE_DOMAIN,
            games=games,
        )
    except access.QueryTimeoutError as e:
        raise HttpError(504, "集計に時間がかかっています。少し待ってからもう一度お試しください") from e
    _access_cache[hours] = (time.time() + ACCESS_CACHE_SECONDS, data)
    return data


def get_stats(name):
    server = find_server(name)
    if not server["hasStats"]:
        raise HttpError(404, "このゲームの統計には対応していません")
    cached = _stats_cache.get(name)
    if cached and cached[0] > time.time() and cached[1] == server["state"]:
        return cached[2]
    stats = STATS_PROVIDERS[server["displayName"]](server)
    _stats_cache[name] = (time.time() + STATS_CACHE_SECONDS, server["state"], stats)
    return stats


def start_server(name, email):
    server = find_server(name)
    if server["state"] != "stopped":
        raise HttpError(409, "停止中のサーバーだけ起動できます")
    ec2.start_instances(InstanceIds=[server["instanceId"]])
    logger.info("start %s by %s", name, email)


def stop_server(name, email):
    server = find_server(name)
    if server["state"] != "running":
        raise HttpError(409, "起動中のサーバーだけ停止できます")
    ec2.stop_instances(InstanceIds=[server["instanceId"]])
    logger.info("stop %s by %s", name, email)


# ---------------------------------------------------------------------------
# 閲覧者の管理
# ---------------------------------------------------------------------------
def scan_users():
    items = []
    kwargs = {}
    while True:
        res = users_table.scan(**kwargs)
        items.extend(res["Items"])
        if "LastEvaluatedKey" not in res:
            break
        kwargs["ExclusiveStartKey"] = res["LastEvaluatedKey"]
    return items


def list_viewers():
    by_status = {STATUS_APPROVED: [], STATUS_PENDING: [], STATUS_REJECTED: []}
    for item in scan_users():
        entry = {
            "email": item["email"],
            "addedBy": item.get("added_by"),
            "addedAt": int(item.get("added_at", 0)),
            "requestedAt": int(item.get("requested_at", 0)),
        }
        by_status.get(item.get("status", STATUS_APPROVED), []).append(entry)
    return {
        "admins": sorted(ADMIN_EMAILS),
        "viewers": sorted(by_status[STATUS_APPROVED], key=lambda v: v["email"]),
        "requests": sorted(by_status[STATUS_PENDING], key=lambda v: v["requestedAt"]),
        "rejected": sorted(by_status[STATUS_REJECTED], key=lambda v: v["email"]),
    }


def request_access(email):
    """ログイン済みで権限の無い人が、閲覧を申請する。すでに記録がある（申請中・拒否済み・閲覧者）場合は何もしない。"""
    if sum(1 for i in scan_users() if i.get("status") == STATUS_PENDING) >= MAX_PENDING_REQUESTS:
        raise HttpError(429, "申請が混み合っています。管理者に直接連絡してください")
    try:
        users_table.put_item(
            Item={"email": email, "status": STATUS_PENDING, "requested_at": int(time.time())},
            ConditionExpression="attribute_not_exists(email)",
        )
    except ClientError as e:
        if e.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise
        return
    logger.info("access requested by %s", email)


def decide_request(target, approve, email):
    """申請を許可または拒否する。拒否済みの人をあとから許可することもできる。"""
    target = str(target or "").strip().lower()
    item = users_table.get_item(Key={"email": target}).get("Item")
    if not item or item.get("status") not in (STATUS_PENDING, STATUS_REJECTED):
        raise HttpError(404, "申請が見つかりません")
    item.update({"status": STATUS_APPROVED if approve else STATUS_REJECTED, "added_by": email, "added_at": int(time.time())})
    users_table.put_item(Item=item)
    logger.info("%s request of %s by %s", "approve" if approve else "reject", target, email)


def add_viewer(target, email):
    target = str(target or "").strip().lower()
    if not EMAIL_RE.match(target) or len(target) > 254:
        raise HttpError(400, "メールアドレスの形式が正しくありません")
    if target in ADMIN_EMAILS:
        raise HttpError(409, "すでに管理者です")
    users_table.put_item(Item={"email": target, "status": STATUS_APPROVED, "added_by": email, "added_at": int(time.time())})
    logger.info("add viewer %s by %s", target, email)


def remove_viewer(target, email):
    target = str(target or "").strip().lower()
    users_table.delete_item(Key={"email": target})
    logger.info("remove viewer %s by %s", target, email)


# ---------------------------------------------------------------------------
# ルーティング
# ---------------------------------------------------------------------------
def read_json(event):
    headers = event.get("headers") or {}
    # 別サイトからの書き込み（CSRF）を防ぐ: 自サイトからの JSON リクエストだけ受け付ける
    if headers.get("origin") != SITE_ORIGIN or not headers.get("content-type", "").startswith("application/json"):
        raise HttpError(403, "不正なリクエストです")
    body = event.get("body") or "{}"
    if event.get("isBase64Encoded"):
        body = base64.b64decode(body).decode()
    try:
        data = json.loads(body)
    except ValueError as e:
        raise HttpError(400, "JSON が不正です") from e
    if not isinstance(data, dict):
        raise HttpError(400, "JSON が不正です")
    return data


def require_admin(role):
    if role != "admin":
        raise HttpError(403, "管理者だけが実行できます")


def api(method, path, event, email, role):
    params = event.get("queryStringParameters") or {}
    route = (method, path)

    if route == ("GET", "/api/me"):
        return json_response({"email": email, "role": role})
    if route == ("GET", "/api/servers"):
        return json_response({"servers": list_servers()})
    if route == ("GET", "/api/logs"):
        try:
            limit = max(1, min(int(params.get("limit", "200")), MAX_LOG_LINES))
        except ValueError as e:
            raise HttpError(400, "limit が不正です") from e
        return json_response({"lines": get_logs(params.get("server", ""), limit)})
    if route == ("GET", "/api/metrics"):
        try:
            minutes = int(params.get("minutes", "60"))
        except ValueError as e:
            raise HttpError(400, "minutes が不正です") from e
        if minutes not in METRIC_RANGES:
            raise HttpError(400, "minutes が不正です")
        return json_response(get_metrics(params.get("server", ""), minutes))
    if route == ("GET", "/api/access"):
        try:
            hours = int(params.get("hours", "24"))
        except ValueError as e:
            raise HttpError(400, "hours が不正です") from e
        if hours not in access.RANGES:
            raise HttpError(400, "hours が不正です")
        return json_response(get_access_stats(hours))
    if route == ("GET", "/api/requests"):
        require_admin(role)
        try:
            hours = int(params.get("hours", "24"))
        except ValueError as e:
            raise HttpError(400, "hours が不正です") from e
        if hours not in access.RANGES:
            raise HttpError(400, "hours が不正です")
        return json_response(get_request_details(hours))
    if route == ("GET", "/api/stats"):
        return json_response(get_stats(params.get("server", "")))
    if route == ("GET", "/api/viewers"):
        require_admin(role)
        return json_response(list_viewers())

    if method == "POST":
        data = read_json(event)
        if path == "/api/servers/start":
            start_server(data.get("name"), email)
            return json_response({"ok": True})
        if path == "/api/servers/stop":
            require_admin(role)
            stop_server(data.get("name"), email)
            return json_response({"ok": True})
        if path == "/api/viewers/add":
            require_admin(role)
            add_viewer(data.get("email"), email)
            return json_response(list_viewers())
        if path in ("/api/viewers/approve", "/api/viewers/reject"):
            require_admin(role)
            decide_request(data.get("email"), path.endswith("/approve"), email)
            return json_response(list_viewers())
        if path == "/api/viewers/remove":
            require_admin(role)
            remove_viewer(data.get("email"), email)
            return json_response(list_viewers())

    raise HttpError(404, "Not Found")


def route(event):
    method = event["requestContext"]["http"]["method"]
    path = event.get("rawPath") or "/"
    _request_info["known"] = path in KNOWN_PATHS

    if method == "GET" and path in STATIC_FILES:
        return static(*STATIC_FILES[path])

    config = oauth_config()
    if config is None:
        return page(
            "message.html",
            title="セットアップが必要です",
            message="Google OAuth の設定（SSM パラメーター）がまだ登録されていません。doc/console.md を参照してください。",
        )

    if method == "GET" and path == "/auth/login":
        return auth_login(config)
    if method == "GET" and path == "/auth/callback":
        return auth_callback(config, event)
    if method == "GET" and path == "/auth/logout":
        return redirect("/", cookies=[cookie(SESSION_COOKIE, "", 0)])

    email = read_session(config, get_cookies(event).get(SESSION_COOKIE, ""))
    role, request_status = get_access(email) if email else (None, "none")
    _request_info["user"] = email

    if path.startswith("/api/"):
        if not email:
            raise HttpError(401, "ログインが必要です")
        # 閲覧の申請だけは、権限の無いログイン済みユーザーが使える
        if (method, path) == ("POST", "/api/access/request"):
            read_json(event)
            if not role and request_status == "none":
                request_access(email)
            return json_response({"ok": True})
        if not role:
            raise HttpError(403, "このアカウントには閲覧権限がありません")
        return api(method, path, event, email, role)

    if method == "GET" and path == "/":
        if not email:
            return page("login.html")
        if not role:
            return page("denied.html", email=email, state=request_status)
        return page("index.html")

    raise HttpError(404, "Not Found")


# アプリが応答する URL。これ以外へのアクセスは「存在しない URL」として記録する
KNOWN_PATHS = {
    "/",
    "/auth/login",
    "/auth/callback",
    "/auth/logout",
    *STATIC_FILES,
    *(f"/api/{name}" for name in ("me", "servers", "logs", "metrics", "access", "requests", "stats", "viewers", "access/request")),
    *(f"/api/servers/{name}" for name in ("start", "stop")),
    *(f"/api/viewers/{name}" for name in ("add", "remove", "approve", "reject")),
}


def respond_to(event):
    try:
        return route(event)
    except HttpError as e:
        if (event.get("rawPath") or "").startswith("/api/"):
            return json_response({"error": e.message}, e.status)
        return {**page("message.html", title="エラー", message=e.message), "statusCode": e.status}
    except Exception:
        logger.exception("unhandled error")
        if (event.get("rawPath") or "").startswith("/api/"):
            return json_response({"error": "サーバーでエラーが発生しました"}, 500)
        return {**page("message.html", title="エラー", message="サーバーでエラーが発生しました"), "statusCode": 500}


def handler(event, context):
    started = time.time()
    _request_info.clear()
    response = respond_to(event)
    try:
        audit.log_access(event, response, known=_request_info.get("known", False), user=_request_info.get("user"), started=started)
    except Exception:
        logger.exception("failed to write the access record")
    return response

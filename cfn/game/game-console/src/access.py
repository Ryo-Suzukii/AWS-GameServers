"""*.games.hayaa.jp へのアクセスの集計（「アクセス」のグラフ用）。

- DNS の問い合わせ: Route 53 のクエリログを CloudWatch Logs Insights で集計する（存在しない名前への問い合わせも含む）
- コンソールへの HTTP リクエスト: CloudFront の標準メトリクス
- ゲームサーバーへの接続の試行: ゲームのログの接続の行を Logs Insights で数える

DNS の問い合わせ数はアクセス数そのものではない（途中の DNS サーバーが結果を覚えている間は数に入らない）。
"""

import time
from datetime import UTC, datetime

# 表示範囲（時間）ごとの集計の刻み（秒）
RANGES = {24: 3600, 168: 6 * 3600, 720: 86400, 2160: 86400}
BIN_LABELS = {3600: "1h", 6 * 3600: "6h", 86400: "1d"}
TOP_HOSTS = 12
OTHER = "その他"
QUERY_WAIT_SECONDS = 20

# クエリログの形式: <version> <timestamp> <zone id> <query name> <type> <rcode> <protocol> <edge> <resolver ip> <subnet>
DNS_QUERY = 'parse @message "* * * * * * *" as v, ts, zone, host, qtype, rcode, rest | stats count(*) as c by bin({bin}) as t, host | limit 10000'
CONNECT_QUERY = 'filter @message like "{pattern}" | stats count(*) as c by bin({bin}) as t | limit 10000'


class QueryTimeoutError(Exception):
    pass


def time_range(hours, now=None):
    """刻みの境界にそろえた (開始, 終了, 刻み) を秒で返す。終了は今を含む刻みの終わり。"""
    step = RANGES[hours]
    end = (int(now or time.time()) // step + 1) * step
    return end - hours * 3600, end, step


def parse_bin(value):
    """Logs Insights の bin() の値（UTC の "YYYY-MM-DD HH:MM:SS.mmm"）をミリ秒にする。"""
    return int(datetime.strptime(value[:19], "%Y-%m-%d %H:%M:%S").replace(tzinfo=UTC).timestamp() * 1000)


def run_queries(queries):
    """[(logs クライアント, ロググループ, クエリ文字列, 開始, 終了)] を並行して実行し、結果の行（辞書）のリストを順に返す。

    ロググループがまだ無い場合は、空の結果にする。
    """
    pending = {}
    results = [[] for _ in queries]
    for index, (client, group, query, start, end) in enumerate(queries):
        try:
            pending[index] = (client, client.start_query(logGroupName=group, startTime=start, endTime=end, queryString=query, limit=10000)["queryId"])
        except client.exceptions.ResourceNotFoundException:
            continue
    deadline = time.time() + QUERY_WAIT_SECONDS
    delay = 0.3
    while pending:
        for index, (client, query_id) in list(pending.items()):
            res = client.get_query_results(queryId=query_id)
            if res["status"] == "Complete":
                results[index] = [{f["field"]: f["value"] for f in row} for row in res["results"]]
                del pending[index]
            elif res["status"] not in ("Scheduled", "Running"):
                raise RuntimeError(f"query {res['status']}")
        if pending:
            if time.time() > deadline:
                raise QueryTimeoutError
            time.sleep(delay)
            delay = min(delay * 1.5, 2)
    return results


def fill(points, start, end, step):
    """{ミリ秒: 件数} を、範囲内のすべての刻みを含む [[ミリ秒, 件数], ...] にする（記録の無い刻みは 0）。"""
    return [[t * 1000, points.get(t * 1000, 0)] for t in range(start, end, step)]


def summarize_dns(rows, start, end, step):
    """ホスト名ごとの件数（多い順）と、上位のホスト名・その他・合計の時系列を返す。"""
    by_host = {}
    for row in rows:
        host = row.get("host", "").lower().rstrip(".")
        if not host or "t" not in row:
            continue
        series = by_host.setdefault(host, {})
        t = parse_bin(row["t"])
        series[t] = series.get(t, 0) + int(row["c"])
    ranked = sorted(by_host, key=lambda h: (-sum(by_host[h].values()), h))
    series = {}
    total = {}
    for rank, host in enumerate(ranked):
        target = series.setdefault(host if rank < TOP_HOSTS else OTHER, {})
        for t, c in by_host[host].items():
            target[t] = target.get(t, 0) + c
            total[t] = total.get(t, 0) + c
    return {
        "hosts": [{"name": h, "count": sum(by_host[h].values())} for h in ranked[:100]],
        "hostCount": len(ranked),
        "total": fill(total, start, end, step),
        "series": {name: fill(points, start, end, step) for name, points in series.items()},
    }


def find_distribution(cloudfront, domain):
    paginator = cloudfront.get_paginator("list_distributions")
    for page in paginator.paginate():
        for item in page.get("DistributionList", {}).get("Items", []):
            if domain in item.get("Aliases", {}).get("Items", []):
                return item["Id"]
    return None


def http_requests(cloudwatch, distribution_id, start, end, step):
    """CloudFront のリクエスト数（合計）。メトリクスは us-east-1 の Region=Global にある。"""
    if not distribution_id:
        return fill({}, start, end, step)
    res = cloudwatch.get_metric_data(
        MetricDataQueries=[
            {
                "Id": "requests",
                "MetricStat": {
                    "Metric": {
                        "Namespace": "AWS/CloudFront",
                        "MetricName": "Requests",
                        "Dimensions": [{"Name": "DistributionId", "Value": distribution_id}, {"Name": "Region", "Value": "Global"}],
                    },
                    "Period": step,
                    "Stat": "Sum",
                },
            }
        ],
        StartTime=datetime.fromtimestamp(start, UTC),
        EndTime=datetime.fromtimestamp(end, UTC),
    )
    result = res["MetricDataResults"][0]
    points = {int(t.timestamp() * 1000): int(v) for t, v in zip(result["Timestamps"], result["Values"], strict=True)}
    return fill(points, start, end, step)


def collect(hours, *, logs_home, logs_target, cloudwatch_home, cloudfront, query_log_group, site_domain, games, now=None):
    """games は [{"name": ロググループ名の末尾, "displayName": 表示名, "logGroup": ..., "pattern": 接続の行に含まれる文字列}]。"""
    start, end, step = time_range(hours, now)
    bin_label = BIN_LABELS[step]
    queries = [(logs_home, query_log_group, DNS_QUERY.format(bin=bin_label), start, end)]
    queries += [(logs_target, g["logGroup"], CONNECT_QUERY.format(pattern=g["pattern"], bin=bin_label), start, end) for g in games]
    dns_rows, *game_rows = run_queries(queries)
    return {
        "start": start * 1000,
        "end": end * 1000,
        "step": step,
        "dns": summarize_dns(dns_rows, start, end, step),
        "http": http_requests(cloudwatch_home, find_distribution(cloudfront, site_domain), start, end, step),
        "games": [
            {"name": g["name"], "displayName": g["displayName"], "points": fill({parse_bin(r["t"]): int(r["c"]) for r in rows if "t" in r}, start, end, step)}
            for g, rows in zip(games, game_rows, strict=True)
        ],
    }

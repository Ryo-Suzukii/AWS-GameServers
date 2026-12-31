#!/usr/bin/env python3
"""サイトのファイルを dist/ に組み立てる（Python の標準ライブラリだけで動く）。

入力:
  site.json     サイト全体の設定（サイト名、運営者、広告の ID など）
  kit/          ゲームが共通で使う部品（画面の大きさ、音、シェア、広告の枠など）
  web/          サイト共通のページ（ゲームの一覧、規約、404）。そのままサイトのルートに置かれる
    _partials/  ページに差し込む部品（ヘッダー、フッターなど）。{{> 名前}} で差し込む
  games/<id>/   ゲームごとのソース。https://<ドメイン>/games/<id> で公開される
    game.json   ゲームの情報（名前、説明、シェア用ページの一覧）
    index.html  ゲームのページ。相対パスで参照している CSS と JS は、この 1 ファイルに埋め込む
    <名前>.html  ゲームの補足ページ（遊び方など）。/games/<id>/<名前> で公開される
    static/     そのままコピーするファイル（画像など）

出力（dist/）の配置は S3 上の配置と同じで、doc/site.md にまとめている。

HTML の中の書き方:
  {{name}}                    設定値に置き換える（HTML として安全な形にエスケープする）
  {{{name}}}                  エスケープせずに置き換える（JSON や、ビルドが作った HTML の断片用）
  {{> name}}                  web/_partials/name.html を差し込む
  {{#if name}}...{{/if}}       設定値が空でないときだけ残す（{{#unless name}} はその逆）
"""

import argparse
import html
import json
import re
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PLACEHOLDER_RE = re.compile(r"\{\{(\{?)\s*([A-Za-z0-9_.]+)\s*\}?\}\}")
PARTIAL_RE = re.compile(r"\{\{>\s*([A-Za-z0-9_-]+)\s*\}\}")
# 入れ子を内側から順に処理できるよう、中に別の {{#if}} / {{#unless}} を含まないブロックにだけ一致させる
BLOCK_RE = re.compile(r"\{\{#(if|unless)\s+([A-Za-z0-9_.]+)\s*\}\}((?:(?!\{\{#(?:if|unless)\s)[\s\S])*?)\{\{/\1\}\}")
LEFTOVER_RE = re.compile(r"\{\{[#/>]?\s*[A-Za-z0-9_. -]*\}?\}\}")
STYLESHEET_RE = re.compile(r'<link\s+rel="stylesheet"\s+href="([^"]+)"\s*/?>')
SCRIPT_RE = re.compile(r'<script\s+src="([^"]+)"\s*></script>')
GAME_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,30}$")


class BuildError(Exception):
    pass


def read_json(path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        raise BuildError(f"{path.relative_to(ROOT)}: {e}") from e


def lookup(values, name):
    """a.b.c の形の名前で、入れ子の辞書から値を取り出す。"""
    value = values
    for key in name.split("."):
        if not isinstance(value, dict) or key not in value:
            raise BuildError(f"unknown placeholder {{{{{name}}}}}")
        value = value[key]
    return value


def include_partials(text, source, depth=0):
    """{{> name}} を web/_partials/name.html の中身に置き換える（部品の中の部品も差し込む）。"""
    if depth > 5:
        raise BuildError(f"{source}: partials are nested too deeply")

    def replace(match):
        path = ROOT / "web" / "_partials" / f"{match.group(1)}.html"
        try:
            return include_partials(path.read_text(encoding="utf-8").rstrip("\n"), source, depth + 1)
        except OSError as e:
            raise BuildError(f"{source}: cannot read partial {match.group(1)}: {e}") from e

    return PARTIAL_RE.sub(replace, text)


def truthy(values, name):
    try:
        return bool(lookup(values, name))
    except BuildError:
        return False


def render(text, values, source):
    text = include_partials(text, source)

    def block(match):
        kind, name, body = match.groups()
        return body if truthy(values, name) == (kind == "if") else ""

    # 内側のブロックから順に解決する
    while True:
        text, count = BLOCK_RE.subn(block, text)
        if not count:
            break

    def replace(match):
        raw, name = match.group(1) == "{", match.group(2)
        try:
            value = lookup(values, name)
        except BuildError as e:
            raise BuildError(f"{source}: {e}") from e
        if isinstance(value, (dict, list, bool)) or value is None:
            raise BuildError(f"{source}: placeholder {name} is not text")
        return str(value) if raw else html.escape(str(value), quote=True)

    return PLACEHOLDER_RE.sub(replace, text)


def is_local(url):
    return not re.match(r"^([a-z][a-z0-9+.-]*:)?//|^/|^data:", url)


def inline_assets(text, base_dir, source):
    """相対パスで参照している CSS と JS を HTML に埋め込む（1 回の通信で全部届くようにする）。"""

    def load(url):
        path = (base_dir / url).resolve()
        if ROOT not in path.parents:
            raise BuildError(f"{source}: {url} is outside the site directory")
        try:
            return path.read_text(encoding="utf-8")
        except OSError as e:
            raise BuildError(f"{source}: cannot read {url}: {e}") from e

    def style(match):
        url = match.group(1)
        return f"<style>\n{load(url)}</style>" if is_local(url) else match.group(0)

    def script(match):
        url = match.group(1)
        if not is_local(url):
            return match.group(0)
        # HTML の中の <script> が途中で閉じないようにする
        code = load(url).replace("</script", "<\\/script")
        return f"<script>\n{code}</script>"

    return SCRIPT_RE.sub(script, STYLESHEET_RE.sub(style, text))


def json_for_html(value):
    """<script type="application/json"> の中に安全に入れられる JSON にする。"""
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")


def copy_tree(src, dst):
    if src.is_dir():
        shutil.copytree(src, dst, dirs_exist_ok=True)


def git_revision():
    try:
        return subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return "dev"


def load_site(domain):
    site = read_json(ROOT / "site.json")
    if not domain:
        domain = read_json(ROOT / "cfn_params" / "param_common.json")["Parameters"]["DomainName"]
    for key in ("name", "tagline", "description", "policy_updated"):
        if not site.get(key):
            raise BuildError(f"site.json: {key} is required")
    for key in ("operator", "contact_url", "contact_label"):
        site.setdefault(key, "")
    if site["contact_url"] and not (site["contact_url"].startswith("https://") and site["contact_label"]):
        raise BuildError("site.json: contact_url must start with https:// and needs contact_label")
    site["domain"] = domain
    site["url"] = f"https://{domain}"
    site["build"] = git_revision()
    # 手元の古い Python でも動くよう、datetime.UTC（3.11 以降）ではなく timezone.utc を使う
    site["year"] = str(datetime.now(timezone.utc).year)  # noqa: UP017
    site["ads"] = load_ads(site.get("ads") or {})
    return site


def load_ads(ads):
    """広告の設定を確かめて、ページとゲームのスクリプトが使う形にそろえる。"""
    provider = ads.get("provider") or "none"
    if provider not in ("none", "adsense", "custom"):
        raise BuildError(f"site.json: ads.provider must be none, adsense or custom (got {provider!r})")
    client = ads.get("adsense_client") or ""
    if client and not re.match(r"^ca-pub-\d{10,20}$", client):
        raise BuildError("site.json: ads.adsense_client must look like ca-pub-0000000000000000")
    if provider == "adsense" and not client:
        raise BuildError("site.json: ads.adsense_client is required when ads.provider is adsense")
    lines = [line.strip() for line in ads.get("ads_txt") or [] if line.strip()]
    if client:
        # AdSense の販売者の宣言（f08c47fec0942fa0 は Google の認証 ID で、全サイト共通）
        google = f"google.com, {client.removeprefix('ca-')}, DIRECT, f08c47fec0942fa0"
        if google not in lines:
            lines.insert(0, google)
    if provider == "custom" and not ads.get("custom_name"):
        raise BuildError("site.json: ads.custom_name (the ad service's name, shown in the privacy policy) is required when ads.provider is custom")
    return {
        "provider": provider,
        "enabled": provider != "none",
        # 審査用のタグは、広告を出す前（provider が none のあいだ）でも入れられるよう、ID があれば有効にする
        "adsense_client": client,
        "adsense_slots": ads.get("adsense_slots") or {},
        "custom_name": ads.get("custom_name") or "" if provider == "custom" else "",
        "custom_policy_url": ads.get("custom_policy_url") or "",
        "custom_html": ads.get("custom_html") or {},
        "ads_txt": lines,
    }


def client_config(site, game=None):
    """ページのスクリプト（kit/kit.js）が読む設定。"""
    ads = site["ads"]
    config = {
        "siteUrl": site["url"],
        "build": site["build"],
        "ads": {k: ads[k] for k in ("provider", "adsense_client", "adsense_slots", "custom_html")},
    }
    if game:
        share = game.get("share") or {}
        config.update(
            {
                "gameUrl": site["url"] + game["path"],
                "gamePath": game["path"],
                "game": {
                    "id": game["id"],
                    "title": game["title"],
                    "hashtag": share.get("hashtag", ""),
                    "quoteUrl": quote_url(game),
                    "langs": game.get("langs") or ["ja"],
                    "events": game_events(game),
                    "shareCodes": [str(page["code"]) for page in share.get("pages") or []],
                },
            }
        )
    return json_for_html(config)


def quote_url(game):
    """告知の投稿の URL。設定すると、遊んだ人の投稿がその投稿の引用になる。"""
    url = (game.get("share") or {}).get("quote_url") or ""
    if url and not re.match(r"^https://(x|twitter)\.com/[A-Za-z0-9_]{1,15}/status/\d{5,25}$", url):
        raise BuildError(f"games/{game['id']}/game.json: share.quote_url must look like https://x.com/<account>/status/<number>")
    return url


def game_events(game):
    events = game.get("events") or ["start", "share"]
    for event in events:
        if not re.match(r"^[a-z0-9][a-z0-9-]{0,23}$", str(event)):
            raise BuildError(f"games/{game['id']}/game.json: bad event name {event!r}")
    return events


def load_games(only=""):
    games = []
    for path in sorted((ROOT / "games").glob("*/game.json")):
        game_id = path.parent.name
        if only and game_id != only:
            continue
        game = read_json(path)
        if not GAME_ID_RE.match(game_id):
            raise BuildError(f"games/{game_id}: the directory name must be lowercase letters, digits and hyphens")
        for key in ("title", "description"):
            if not game.get(key):
                raise BuildError(f"games/{game_id}/game.json: {key} is required")
        game["id"] = game_id
        game["path"] = f"/games/{game_id}"
        games.append(game)
    return sorted(games, key=lambda g: (g.get("order", 100), g["id"]))


SHARE_PAGE = """<!doctype html>
<html lang="{{lang}}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{{title}}</title>
<meta name="description" content="{{description}}">
<meta name="robots" content="noindex">
<link rel="canonical" href="{{game_url}}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="{{site_name}}">
<meta property="og:title" content="{{title}}">
<meta property="og:description" content="{{description}}">
<meta property="og:url" content="{{page_url}}">
<meta property="og:image" content="{{image_url}}">
<meta property="og:image:width" content="{{image_width}}">
<meta property="og:image:height" content="{{image_height}}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{{title}}">
<meta name="twitter:description" content="{{description}}">
<meta name="twitter:image" content="{{image_url}}">
<script>location.replace({{{game_path_json}}} + location.search + location.hash)</script>
</head>
<body>
<p><a href="{{game_path}}">{{title}}</a></p>
</body>
</html>
"""


def build_share_pages(game, site, out_dir):
    """結果ごとのシェア用ページを作る。X のカードはここのメタ情報を読み、人が開くとゲームに移動する。"""
    share = game.get("share") or {}
    pages = share.get("pages") or []
    for page in pages:
        code = str(page["code"])
        if not re.match(r"^[A-Za-z0-9_-]{1,32}$", code):
            raise BuildError(f"games/{game['id']}: bad share code {code!r}")
        image = page["image"]
        if not (out_dir / image).is_file():
            raise BuildError(f"games/{game['id']}: share image {image} does not exist under static/")
        values = {
            "lang": page.get("lang", "ja"),
            "title": page["title"],
            "description": page.get("description", game["description"]),
            "site_name": site["name"],
            "game_url": site["url"] + game["path"],
            "game_path": game["path"],
            "game_path_json": json_for_html(game["path"]),
            "page_url": f"{site['url']}{game['path']}/s/{code}",
            "image_url": f"{site['url']}{game['path']}/{image}",
            "image_width": str(page.get("image_width", 1200)),
            "image_height": str(page.get("image_height", 630)),
        }
        write(out_dir / "s" / code / "index.html", render(SHARE_PAGE, values, f"games/{game['id']} share page {code}"))
    return len(pages)


# 1x1 の透明な GIF。ゲームの中の出来事（開始、終了、シェア）を、この画像の読み込み回数として数える
PIXEL_GIF = bytes.fromhex("47494638396101000100800000000000ffffff21f90401000000002c00000000010001000002024401003b")


def build_game(game, site, dist):
    src = ROOT / "games" / game["id"]
    out_dir = dist / "games" / game["id"]
    copy_tree(src / "static", out_dir)

    values = {
        "site": site,
        "game": {**game, "url": site["url"] + game["path"], "base": game["path"] + "/"},
        # ゲームのスクリプトが読む設定（サイトの URL、広告の ID など）
        "config_json": client_config(site, game),
        "games_html": "",
    }
    pages = sorted(src.glob("*.html"))
    if src / "index.html" not in pages:
        raise BuildError(f"games/{game['id']}/index.html is required")
    for page in pages:
        source = f"games/{game['id']}/{page.name}"
        text = render(page.read_text(encoding="utf-8"), values, source)
        # index.html はゲーム本体、ほかは /games/<id>/<名前> の補足ページになる
        target = out_dir / "index.html" if page.name == "index.html" else out_dir / page.stem / "index.html"
        write(target, inline_assets(text, src, source))

    for event in game_events(game):
        path = out_dir / "t" / f"{event}.gif"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(PIXEL_GIF)
    return build_share_pages(game, site, out_dir)


def game_cards(games):
    cards = []
    for game in games:
        thumbnail = game.get("thumbnail")
        image = f'<img src="{html.escape(game["path"] + "/" + thumbnail)}" alt="" width="1200" height="630" loading="lazy">' if thumbnail else ""
        cards.append(
            f'<a class="game-card" href="{html.escape(game["path"])}">{image}'
            f'<span class="game-title">{html.escape(game["title"])}</span>'
            f'<span class="game-description">{html.escape(game["description"])}</span></a>'
        )
    return "\n".join(cards)


def build_site_pages(site, games, dist):
    values = {"site": site, "games_html": game_cards(games), "config_json": client_config(site)}
    web = ROOT / "web"
    for path in sorted(web.rglob("*")):
        relative = path.relative_to(web)
        # _ で始まるもの（_partials など）はビルドの材料で、公開しない
        if path.is_dir() or any(part.startswith("_") for part in relative.parts):
            continue
        target = dist / relative
        if path.suffix == ".html":
            source = f"web/{relative}"
            write(target, inline_assets(render(path.read_text(encoding="utf-8"), values, source), path.parent, source))
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, target)
    # /games はゲームの一覧（トップページと同じ内容）にする
    if (dist / "index.html").is_file():
        write(dist / "games" / "index.html", (dist / "index.html").read_text(encoding="utf-8"))


def build_meta_files(site, games, dist):
    # 検索エンジンに知らせるページ: トップ、ゲーム、補足ページ（シェア用ページと /games の一覧の写しは含めない）
    urls = [site["url"] + "/"]
    for page in sorted(dist.rglob("index.html")):
        parts = page.parent.relative_to(dist).parts
        if not parts or parts == ("games",) or (len(parts) > 2 and parts[0] == "games" and parts[2] == "s"):
            continue
        urls.append(f"{site['url']}/{'/'.join(parts)}")
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")  # noqa: UP017
    entries = "".join(f"<url><loc>{html.escape(u)}</loc><lastmod>{today}</lastmod></url>\n" for u in urls)
    write(dist / "sitemap.xml", f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{entries}</urlset>\n')
    write(dist / "robots.txt", f"User-agent: *\nAllow: /\n\nSitemap: {site['url']}/sitemap.xml\n")
    # 広告の販売者の宣言。広告の ID を設定するまでは作らない
    if site["ads"]["ads_txt"]:
        write(dist / "ads.txt", "\n".join(site["ads"]["ads_txt"]) + "\n")


def check_output(dist):
    """置き換え忘れの {{...}} が残っていないかを確かめる（埋め込んだ JS と CSS の中は対象外）。"""
    for path in dist.rglob("*.html"):
        text = re.sub(r"<(script|style)\b.*?</\1>", "", path.read_text(encoding="utf-8"), flags=re.DOTALL)
        left = LEFTOVER_RE.search(text)
        if left:
            raise BuildError(f"{path.relative_to(dist)}: unresolved placeholder {left.group(0)}")


def build(dist, domain, only=""):
    site = load_site(domain)
    games = load_games(only)
    if only and not games:
        raise BuildError(f"games/{only}/game.json does not exist")
    if dist.exists():
        shutil.rmtree(dist)
    dist.mkdir(parents=True)
    share_pages = sum(build_game(game, site, dist) for game in games)
    build_site_pages(site, games, dist)
    build_meta_files(site, games, dist)
    check_output(dist)
    if not (dist / "index.html").is_file() or not (dist / "404.html").is_file():
        raise BuildError("web/index.html and web/404.html are required")
    files = [p for p in dist.rglob("*") if p.is_file()]
    size = sum(p.stat().st_size for p in files)
    print(f"built {site['url']}: {len(games)} game(s), {share_pages} share page(s), {len(files)} files, {size / 1024:.0f} KiB -> {dist}")


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--dist", default=str(ROOT / "dist"), help="output directory (default: dist)")
    parser.add_argument("--domain", default="", help="host name of the site (default: DomainName in cfn_params/param_common.json)")
    parser.add_argument("--only", default="", help="build only this game (for local testing; never use for a deploy)")
    args = parser.parse_args()
    try:
        build(Path(args.dist).resolve(), args.domain, args.only)
    except BuildError as e:
        print(f"build failed: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

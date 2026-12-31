"""Terraria（バニラ）のサーバーから取れる統計。

- プレイヤーごとのプレイ時間: サーバーのログに出る入退室（"<名前> has joined." / "<名前> has left."）から集計する
- ワールド全体の情報: ワールドファイル（.wld）のヘッダーと図鑑（ベスティアリ）のセクションから読む

バニラのサーバーはプレイヤーごとの討伐数を持っていない（キャラクターのデータは各プレイヤーの PC にある）ので、
討伐数はワールド全体（全員の合計）になる。
"""

import re
import struct

# ログから拾う行（コンソールの言語が英語 = LANGUAGE=en-US のときの表記）
LOG_FILTER = '?"has joined." ?"has left." ?"Starting the server"'
JOIN_RE = re.compile(r"^(?P<name>.+) has joined\.$")
LEAVE_RE = re.compile(r"^(?P<name>.+) has left\.$")
BOOT_MARKER = "Starting the server"
# クライアントが接続してきたときにコンソールに出る行（"<IP>:<ポート> is connecting..."）
CONNECT_PATTERN = "is connecting"
# サーバーが通信を不正とみなして切断したときに出る行（"<IP>:<ポート> was booted: <理由>"）
REJECTED_PATTERN = "was booted"

# .wld のセクションの並び（先頭のポインター表の順）
SECTION_HEADER = 0
SECTION_BESTIARY = 8
MIN_VERSION = 225  # 1.4.0 以降（図鑑とゲームモードがある）
HEAD_BYTES = 8192
MAX_ENTRIES = 5000

WORLD_SIZES = {4200: "小", 6400: "中", 8400: "大"}
GAME_MODES = {0: "クラシック", 1: "エキスパート", 2: "マスター", 3: "ジャーニー"}

# 図鑑の ID からボスの討伐状況を出す（どれか 1 つでも倒していれば討伐済み）
BOSSES = [
    ("キングスライム", ["KingSlime"]),
    ("クトゥルフの目", ["EyeofCthulhu"]),
    ("ワールドイーター", ["EaterofWorldsHead", "EaterofWorldsBody", "EaterofWorldsTail"]),
    ("クトゥルフの脳", ["BrainofCthulhu"]),
    ("クイーンビー", ["QueenBee"]),
    ("スケルトロン", ["SkeletronHead"]),
    ("ディアクロプス", ["Deerclops"]),
    ("ウォール・オブ・フレッシュ", ["WallofFlesh"]),
    ("クイーンスライム", ["QueenSlimeBoss"]),
    ("デストロイヤー", ["TheDestroyer"]),
    ("ツインズ", ["Retinazer", "Spazmatism"]),
    ("スケルトロン・プライム", ["SkeletronPrime"]),
    ("プランテラ", ["Plantera"]),
    ("ゴーレム", ["Golem"]),
    ("デューク・フィッシュロン", ["DukeFishron"]),
    ("光の女帝", ["HallowBoss"]),
    ("ルナティック・カルティスト", ["CultistBoss"]),
    ("ムーンロード", ["MoonLordCore"]),
]

# よく出る敵の日本語名（無いものは ID を単語に区切って表示する）
NPC_NAMES = {
    "BlueSlime": "ブルースライム",
    "GreenSlime": "グリーンスライム",
    "PurpleSlime": "パープルスライム",
    "RedSlime": "レッドスライム",
    "YellowSlime": "イエロースライム",
    "BlackSlime": "ブラックスライム",
    "IceSlime": "アイススライム",
    "SandSlime": "サンドスライム",
    "JungleSlime": "ジャングルスライム",
    "MotherSlime": "マザースライム",
    "LavaSlime": "ラヴァスライム",
    "Pinky": "ピンキー",
    "Zombie": "ゾンビ",
    "DemonEye": "デーモンアイ",
    "Skeleton": "スケルトン",
    "CaveBat": "ケイブバット",
    "JungleBat": "ジャングルバット",
    "GiantWorm": "ジャイアントワーム",
    "EaterofSouls": "イーター・オブ・ソウル",
    "Crimera": "クリメラ",
    "FaceMonster": "フェイスモンスター",
    "Hornet": "ホーネット",
    "Harpy": "ハーピー",
    "Vulture": "ハゲタカ",
    "Antlion": "アントライオン",
    "Piranha": "ピラニア",
    "Demon": "デーモン",
    "FireImp": "ファイアインプ",
    "Hellbat": "ヘルバット",
    "GoblinScout": "ゴブリンスカウト",
    "Bunny": "ウサギ",
    "Bird": "トリ",
    "Squirrel": "リス",
    "Goldfish": "キンギョ",
    **{bid: label for label, ids in BOSSES for bid in ids[:1]},
    "Retinazer": "レチナザー",
    "Spazmatism": "スパズマティズム",
}


SEGMENT_ALIASES = {"EaterofWorldsBody": "EaterofWorldsHead", "EaterofWorldsTail": "EaterofWorldsHead"}


class WorldFormatError(Exception):
    pass


class Reader:
    def __init__(self, data, offset=0):
        self.data = data
        self.offset = offset

    def unpack(self, fmt):
        size = struct.calcsize(fmt)
        if self.offset + size > len(self.data):
            raise WorldFormatError("unexpected end of data")
        values = struct.unpack_from(fmt, self.data, self.offset)
        self.offset += size
        return values[0] if len(values) == 1 else values

    def skip(self, size):
        self.offset += size

    def string(self):
        """.NET の BinaryWriter 形式の文字列（7 ビット可変長の長さ + UTF-8）。"""
        length = shift = 0
        while True:
            byte = self.unpack("<B")
            length |= (byte & 0x7F) << shift
            shift += 7
            if not byte & 0x80:
                break
            if shift > 28:
                raise WorldFormatError("bad string length")
        if self.offset + length > len(self.data):
            raise WorldFormatError("unexpected end of data")
        text = self.data[self.offset : self.offset + length].decode("utf-8", errors="replace")
        self.offset += length
        return text


def parse_world(read_range, size):
    """ワールドファイルから、名前・サイズ・難易度と図鑑の記録を読む。

    read_range(start, end) は [start, end) のバイト列を返す関数。ファイル全体（数 MB）は読まず、
    先頭と図鑑のセクションだけを読む。
    """
    head = Reader(read_range(0, min(HEAD_BYTES, size)))
    version = head.unpack("<i")
    magic = head.data[head.offset : head.offset + 7]
    head.skip(7)
    file_type = head.unpack("<B")
    if magic != b"relogic" or file_type != 2:
        raise WorldFormatError("not a Terraria world file")
    if version < MIN_VERSION:
        raise WorldFormatError(f"unsupported world version {version}")
    head.skip(4 + 8)  # revision, favorite
    pointers = [head.unpack("<i") for _ in range(head.unpack("<h"))]
    if len(pointers) <= SECTION_BESTIARY + 1 or not all(0 < p <= size for p in pointers[: SECTION_BESTIARY + 2]):
        raise WorldFormatError("bad section pointers")

    header = Reader(head.data, pointers[SECTION_HEADER])
    name = header.string()
    seed = header.string()
    header.skip(8 + 16 + 4 + 16)  # generator version, GUID, world id, bounds
    height, width = header.unpack("<ii")
    game_mode = header.unpack("<i")

    start, end = pointers[SECTION_BESTIARY], pointers[SECTION_BESTIARY + 1]
    if not start < end <= size:
        raise WorldFormatError("bad bestiary section")
    bestiary = Reader(read_range(start, end))
    kills = {}
    for _ in range(count(bestiary)):
        npc = bestiary.string()
        kills[npc] = bestiary.unpack("<i")
    sights = [bestiary.string() for _ in range(count(bestiary))]
    chats = [bestiary.string() for _ in range(count(bestiary))]

    return {
        "version": version,
        "name": name,
        "seed": seed,
        "width": width,
        "height": height,
        "gameMode": game_mode,
        "kills": kills,
        "sights": sights,
        "chats": chats,
    }


def count(reader):
    value = reader.unpack("<i")
    if not 0 <= value <= MAX_ENTRIES:
        raise WorldFormatError("bad entry count")
    return value


def npc_label(npc_id):
    return NPC_NAMES.get(npc_id) or re.sub(r"(?<=[a-z])(?=[A-Z])", " ", npc_id)


def world_summary(world):
    # 体が複数の部位に分かれている敵は、1 種類にまとめる
    kills = {}
    for npc, value in world["kills"].items():
        npc = SEGMENT_ALIASES.get(npc, npc)
        kills[npc] = kills.get(npc, 0) + value
    return {
        "name": world["name"],
        "seed": world["seed"],
        "size": WORLD_SIZES.get(world["width"], f"{world['width']}×{world['height']}"),
        "difficulty": GAME_MODES.get(world["gameMode"], "不明"),
        "totalKills": sum(kills.values()),
        "kinds": len(kills),
        "sights": len(world["sights"]),
        "kills": [{"id": k, "label": npc_label(k), "count": v} for k, v in sorted(kills.items(), key=lambda kv: (-kv[1], kv[0]))],
        "bosses": [{"label": label, "count": sum(kills.get(i, 0) for i in ids)} for label, ids in BOSSES],
    }


def player_stats(events, now_ms, running):
    """ログの行（{"t": ミリ秒, "m": 本文} の時刻順）から、プレイヤーごとのプレイ時間を集計する。

    退室の記録が無いままサーバーが再起動した場合は、その直前に記録があった時刻で打ち切る（短めに出る）。
    サーバーが起動中で退室の記録が無いプレイヤーは、オンラインとして現在時刻まで数える。
    """
    players = {}
    open_sessions = {}
    last_seen_event = None

    def close(name, end):
        start = open_sessions.pop(name)
        players[name]["ms"] += max(end - start, 0)
        players[name]["lastSeen"] = max(players[name]["lastSeen"], end)

    for event in events:
        t, message = event["t"], event["m"]
        if BOOT_MARKER in message:
            for name in list(open_sessions):
                close(name, last_seen_event or open_sessions[name])
            last_seen_event = t
            continue
        if message.startswith("<"):  # チャットの行（"<名前> 本文"）は入退室として数えない
            continue
        joined, left = JOIN_RE.match(message), LEAVE_RE.match(message)
        if joined:
            name = joined["name"]
            player = players.setdefault(name, {"name": name, "ms": 0, "sessions": 0, "lastSeen": t})
            if name in open_sessions:
                close(name, t)
            player["sessions"] += 1
            player["lastSeen"] = max(player["lastSeen"], t)
            open_sessions[name] = t
        elif left and left["name"] in open_sessions:
            close(left["name"], t)
        if joined or left:
            last_seen_event = t

    online = set()
    for name in list(open_sessions):
        if running:
            online.add(name)
            close(name, now_ms)
        else:
            close(name, last_seen_event or open_sessions[name])

    result = [
        {"name": p["name"], "seconds": p["ms"] // 1000, "sessions": p["sessions"], "lastSeen": p["lastSeen"], "online": p["name"] in online}
        for p in players.values()
    ]
    return sorted(result, key=lambda p: (-p["seconds"], p["name"]))

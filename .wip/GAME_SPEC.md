# Game spec v2: 自動ドア（手動） / Automatic Door (Manual)

- Game id (directory and URL): `auto-door` → `https://games.hayaa.jp/games/auto-door`
- Title: `自動ドア（手動）` (en `Automatic Door (Manual)`, zh `自動門（手動）`, ko `자동문(수동)`)
- Hashtag: `自動ドア手動`
- Launch sentence: 「自動ドアを手動でやるゲームを作りました。押している間だけ開きます。開けないと、お客さんがガラスにぶつかります。」
- Languages for the prototype: `["ja", "en"]` (ja is the source; write natural, dry copy in each)

## 1. The joke and the tone

You ARE a shop's automatic door, and you are manual. Hold = open, release = close. If you are not holding when a customer arrives, they walk face-first into the glass and leave a print. If you open for someone who was only walking past, winter air blows in and they give a small embarrassed bow.

Tone: sunny daytime slapstick, deadpan captions, nobody is hurt. Cartoon-soft collisions only: flatten on the glass, slide down, look up at the "sensor", wave and hop. No blood, no falling over, no broken glass, no anger, nothing eerie, nothing ghostly. It must not look like a horror elevator game: bright winter morning, glass you can see through, pictogram people, a pigeon. The old lady, the child and the pigeon NEVER collide and are never pinched.

The title joke must be readable without the page title: a printed sticker 「自動ドア」 on the glass with a handwritten paper note taped under it reading 「（手動）」 (the note is at least 22% of the canvas width), and the sensor box above the door is labelled 「センサー（あなた）」.

## 2. First ten seconds (attract mode replaces a start button)

The first paint is the game itself. The static HTML title overlay shows only the name 「自動ドア（手動）」 near the top and the line 「押している間だけ、開きます。」; the `#hg-start` button is present for keyboards and screen readers but visually hidden (`class="hg-sr"` plus the shell's button classes are not needed). The title overlay lets touches through to the canvas.

T = seconds since `Core.setup`:

- T 0.0: closed glass door, the sticker and the taped note, clock at 8:59. The manager (apron) is already walking toward the door from the street.
- T 1.6: he walks into the glass: flatten, slide, print. Caption: 「店長がぶつかりました（始業前なので数えません）」. First laugh, no input needed.
- T 2.6: he steps back, waves at the sensor, hops. A ring pulses on the doormat with 「長押しで ひらく」. He keeps dancing until the player acts. If nobody touches for 8 s, more people queue behind him and all do the sensor dance in step.
- First touch: a short tap makes the door twitch to 35% and the hint changes to 「押しっぱなしで」. A hold of 0.3 s lets the manager in (「おはようございます」), and at that moment the core calls `api.begin()` (the shell then calls `Core.start`).
- `Core.start` (day time t = 0, 9:00): 「開店」 for 0.6 s, the HUD appears, the manager takes his place at the counter.
- Retry (`run > 1`): no manager scene; 9:00 again in under 0.5 s.
- Activating the hidden start button (Enter/Space) or `?autostart=1` also starts the day directly.

## 3. View and layout (portrait stage, reference 390x760 CSS px; everything scales with the stage)

View from INSIDE the shop looking out through a glass double sliding door at the street.

- HUD (top 8%, drawn on the canvas, appears at 開店): `激突 0人` (large), the clock (`9:00` to `21:00`), `店内 20℃`.
- Door glass (about 8-60% of the height): frame about 88% of the stage width, two panels sliding apart symmetrically. Through the glass: pavement with a dashed half-ellipse (the sensor range), a road, the far pavement, a simple skyline. The sky follows the clock: bright morning, orange from about 16:30, dark with lit windows and street lamps from about 18:00. A menu board stands beside the door on the pavement.
- Shop floor (about 60-88%): doormat in the middle (only a hint of where a thumb is comfortable), the manager at his counter on the left.
- The bottom 12% holds nothing that matters (X's docked bar may cover it).
- Input: press and hold ANYWHERE on the canvas = open; release = close. Space held = open. No other input during play.

## 4. The door

`W` is the opening from 0 to 1. Game logic runs in fixed steps of 1/120 s (`HG.loop({ step: 1 / 120, ... })`) on simulation time, so judgement is identical at 30, 60 and 120 fps.

- Holding: 0 → 0.5 in 0.12 s (a snap to a person-wide gap), then 0.5 → 1.0 in 0.38 s (a glide). The door starts moving in the same frame as the touch.
- Releasing: the door hangs for 0.12 s, then closes at a constant rate (1.0 → 0 in 0.8 s) with a 4-pixel settle when the panels meet. Pressing again reverses it at once.
- Visible confirmation of the hold (it also makes the hold readable in a screen recording, where no thumb is visible): an expanding ring at the touch point, large enough to show around a thumb, that stays while held; the sensor lamp lights; the doormat dips 2 px. On the first opening of each day a small caption: 「ウィーン（口で言っています）」.
- A tap shorter than 80 ms still opens the door to 35% so that it visibly does something.
- Involuntary releases (`pointercancel`, lost pointer capture, window blur) are soft: a 0.3 s hang instead of 0.12 s, and no pinch can be scored from them. A hidden page pauses the clock.

When a visitor's body reaches the glass (judged on timestamps):

| state at contact | outcome |
| --- | --- |
| `W >= 0.5` | walks through, 0.45 s in the doorway. 来店 +1, caption 「いらっしゃいませ」 (not every time) |
| `0.15 <= W < 0.5`, or a hold that begins no later than 80 ms after contact | turns sideways and squeezes through in 0.9 s. 来店 +1, caption 「肩がつかえました」 |
| not holding and `W < 0.15` | 激突 +1. The impact frame is drawn only after the 80 ms check, so a bonk is never shown and then taken back |

- はさむ: if `W` falls under 0.3 while a body is in the doorway, the panels stop softly on the shoulders for 0.4 s, bounce back to 0.6, then obey the thumb again. `pinches += 1`, caption 「はさみました。すぐ離しました」. Never a 激突. The door refuses to close on the old lady, the child and the pigeon.
- Test for the feel: after a bonk the player thinks 「あ、今のは自分だ」, never 「え、開けたのに」.

## 5. 激突 (spend the polish budget here first)

1. Impact: hit-stop of 120 ms; the figure flattens against the glass facing the camera (about 1.28x wide, 0.82x tall), a face appears pressed on the glass (two eyes, flattened nose, cheeks), both palms up beside the face, anything carried flattens too. The glass shakes a few pixels and settles (skip the shake when `HG.env.reducedMotion`). The counter pops.
2. Slide: they slide down about 34 px, peel off, and leave a white print of that exact pose with a numbered tag (①②③...). During the day prints need a thin dark edge so they read against the bright street. A print that straddles the centre seam splits in two whenever the door opens. The print stays for the rest of the day.
3. Sensor dance: the visitor steps ASIDE (never blocks the doorway, nobody ever walks into anybody) and for 2.4 s waves both arms at the sensor and hops, twice. If the door is at least half open at some point during the dance they come in (「…どうも」, 来店 +1); otherwise they leave (「あきらめました」, `gaveUp += 1`). One visitor is at most one 激突.

Special prints: a runner against a fully closed door leaves a complete spread-eagle print (「きれいな人型がとれました」); the phone-walker's print includes a phone-shaped rectangle; the delivery stack leaves box-shaped prints; the child presses nose and palms on the glass on purpose (small prints, not counted).

## 6. Visitors (20 a day: 11-13 who can collide, 3 who wait, 4-6 who never come in)

One body rig (circle head, rounded torso, capsule limbs, a four-frame walk, squash-on-glass, sensor dance, small bow) plus accessories. Faces exist only at the moment of impact. Depth `z` runs from far to the glass; scale grows toward the camera; constant speed per visitor; a ground shadow under everyone. Whole-body facing is the tell: front view and growing = coming to the door; profile = walking past.

The learnable timing rule: feet on the dashed sensor line means 0.2 s (runner) to 0.5 s (walker) before contact, and the door is passable 0.12 s after a press, so "feet on the line = press" is always in time. The real question is whether they are coming in at all.

| id | who | behaviour | time from appearing to the glass |
| --- | --- | --- | --- |
| `walker` | 会社員 | straight at the door | 2.4 s |
| `phone` | スマホ歩き | head down, never slows | 1.5 s |
| `runner` | 走る人 | dust puffs; on screen for a full second | 1.0 s |
| `courier` | 配達員, box stack | needs `W >= 0.9`; with less: 「荷物だけ先に入りました」 and a 0.8 s jam (not a 激突). Against a shut door it is a 激突 like anyone else | 3.0 s |
| `turner` | 急に曲がる人, shopping bag | passes in profile, looks at the shop, turns, reaches the glass 0.7 s after the turn | - |
| `passer` | 通行人 | crosses the sensor range in profile in 0.8 s, never enters | - |
| `mirror` | 髪を直す人 | walks up, slows, stops one step short and uses the glass as a mirror for 2.2 s, then leaves | - |
| `reader` | メニューを見る人 | reads the board beside the door for 2.2 s, then nods and enters (0.6 s to the glass) or tilts the head and leaves, 50/50 | - |
| `granny` | おばあちゃん | stops one step short and waits up to 6 s; the wait is recorded | 4.0 s |
| `kid` | 子ども | stops, presses nose and palms on the glass, waits up to 3 s | 1.6 s |
| `pigeon` | ハト | walks up, waits up to 3 s, pecks the glass twice, leaves. If let in: 「ハト1羽、ご来店。お買い上げはありません。」 and it comes back later with friends (1, then 2 more, then 2 more); refuse the first and no more come | 3.0 s |

空振り: opening at least half for a `passer`, `mirror` or `reader` while no real customer is within 1.0 s of the door. Wind blows in, the manager says 「さむっ」, the person bows: 「入りませんでした」 (`awkward += 1`). A `reader` comes in out of guilt instead (来店 +1, 「入る気はなかったそうです。開いたので入りました」). Opening for the `mirror`: 「目が合いました」. Staying shut for the `mirror`: 「鏡として使われました。前髪は決まったようです」.

Customers who enter stay in (no exits at launch).

## 7. The day (45.0 s; clock 9:00 → 21:00, 3.75 s per hour)

The very first run on a device uses this fixed order (and the first two customers walk 15% slower). Later runs shuffle inside each act with at least 1.2 s between arrivals, seeded by `HG.rng(seed)`; the same seed gives the same day. Every new type first appears with nothing else on screen.

- 朝 9-12時 (t 0-11 s): easy `walker` at 2.6, `passer` at 5.2, the first `phone` at 7.6, `granny` at 10.4.
- 昼 12-17時 (t 11-30 s): `pigeon` 13.0, `mirror` 15.0, `turner` 18.2, `reader` 20.6, `passer` 22.0, `courier` 25.5, `kid` 28.0. The sky starts turning orange at t 27.
- 夕方から夜 17-21時 (t 30-45 s, dark street, lamps on): `runner` 30.6, a pair of walkers at 32.4 and 33.0, `passer` 34.6, `phone` 36.2, `reader` 37.6, `walker` 39.6, `runner` 41.2, the last customer at 43.4.
- t 45.0: 21:00, 「閉店」, input off. Lights dim, the prints glow, tags pop one by one, the number counts up, the stamp lands. About 2.5 s on the first run (tap to skip from the second), then `api.finish(result)`.

There is no game over: mistakes pile up on the glass.

## 8. Cold (shown, never managed)

20.0℃ inside, -2℃ outside. Open: `temp -= 0.6 * W * dt`. Fully closed: `temp += 0.25 * dt`. Limits -2..20. It affects only the verdict and the text.

The manager shows it: under 15℃ 「さむっ」 and rubbing arms; under 10℃ a coat pops on; under 5℃ a blanket; at 0℃ a snowman stands beside the register. Wind lines and a few snowflakes blow in through the gap while the door is open.

Expected: a perfect day has the door at least half open about 37% of the time and ends near 15℃; never closing reaches -2℃ at about 18:50; never opening gives 11-13 激突. These numbers come from a desk simulation, so check them with the bots (section 12) and retune.

## 9. Result

```js
{
  v: 2, seed, date: "2027年1月4日", weekday: "月",    // JST date of play
  bonks, pinches, entered, gaveUp, awkward, guilt, pigeons,
  temp,           // closing temperature, one decimal
  openRatio,      // share of the day with W >= 0.5
  halfRatio,      // share of the day with 0.15 <= W < 0.7
  presses,        // number of presses during the day
  holdTime,       // seconds held during the day
  waited,         // seconds the granny waited
  verdict,        // id below
  prints: [{ k: "phone", x: 0.42, s: 1.0, n: 1 }, ...],   // counted prints, at most 14 kept
  flags: [...],   // things that happened: "pigeon", "boxes", "mirror-used", "mirror-eye", "guilt", "runner-print", "gave-up", "pinch", "kid-nose"
  voice           // id of the customer-voice line
}
```

Verdict (判定), the red stamp; first match wins; each has one line from the manager:

| id | condition | stamp | manager's line |
| --- | --- | --- | --- |
| `kabe` | `holdTime < 0.3` | 壁 | 一度も開きませんでした。あなたは壁です。 |
| `kaiten` | `presses >= 70` | 回転ドア | 開閉{presses}回。それは回転ドアです。 |
| `ana` | `openRatio >= 0.9` | 穴 | 一度も閉まりませんでした。あなたは穴です。 |
| `hanbiraki` | `halfRatio >= 0.6` | 半開き | 一日じゅう半開きでした。いちばん入りにくいドアです。 |
| `hato` | `pigeons >= 5` | ハトの店 | ハト5羽。ハトの店になりました。 |
| `reitouko` | `temp <= 0` | 冷凍庫 | 店内{temp}℃。レジの横に雪だるまがあります。 |
| `honmono` | `bonks == 0 && pinches == 0 && gaveUp == 0 && temp >= 13` | 自動ドア（本物） | 激突0人。誰もあなたが手動だと気づきませんでした。 |
| `hobo-jidou` | `bonks <= 1 && pinches <= 1 && temp >= 10` | ほぼ自動ドア | たまに、人間が出ます。 |
| `shudou` | `bonks <= 2 && temp >= 7.5` | 自動ドア（手動） | 看板に偽りなし。 |
| `tatetsuke` | `bonks >= 4 && temp < 7.5` | 立て付けの悪い引き戸 | ぶつかるうえに、寒い。 |
| wall side | otherwise, if `3 * bonks >= 20 - temp`: `yaya-kabe` (bonks <= 3) やや壁 / `hobo-kabe` (4-6) ほぼ壁 / `kabe-kaihei` (7+) 壁（開閉式） | | 慎重すぎます。お客様は敵ではありません。 / 開ける勇気を持ってください。 / 開くこともある壁、という評価です。 |
| hole side | otherwise: `yaya-ana` (temp >= 7.5) やや穴 / `hobo-ana` (3.5-7.5) ほぼ穴 / `reizouko` (< 3.5) 冷蔵庫 | | 人がよすぎます。通行人はお客様ではありません。 / 来る者も、来ない者も、拒みませんでした。 / 店内{temp}℃。牛乳の保存に最適です。 |

With 10 or more 激突 a hand truck delivers a boxed door at 20:55 labelled 「自動ドア（自動）」 (a flag `kounin` and a caption 「後任が届きました」; the verdict is still computed as above).

Every label is an object, never a grade of the person. Cautious players turn out to be walls, obliging players turn out to be holes: that lean is the self-revealing part. Target for first runs: about a third on the wall side, a third on the hole side, a quarter 自動ドア（手動）, and 本物 under 2%.

Customer voice (お客様の声), one line picked from what happened, most specific first:

- `gave-up`: 「反応しないドアかと思い、3回ジャンプしました。」（会社員）
- phone bonk: 「画面を見ていました。お互いに。」（スマホの方）
- `runner-print`: 「急いでいました。ドアは急いでいませんでした。」（走ってきた方）
- `pinch`: 「はさまれましたが、すぐ離してくれました。」（来店客）
- granny waited 4 s or more: 「待つのは慣れています。」（おばあちゃん）
- `mirror-used`: 「前髪が決まりました。ありがとうございます。」（鏡としてご利用の方）
- `mirror-eye`: 「髪を直していたら開きました。目が合いました。」（通行人）
- `guilt`: 「開いたので入りました。用はありません。」（通行人）
- `pigeon`: 「クルッ。」（ハト）
- `boxes`: 「荷物だけ先に入りました。」（配達員）
- cold (`temp < 8`): 「店の中のほうが寒いです。」（来店客）
- nothing notable: 「ふつうの自動ドアだと思います。」（来店客）
- For `kabe`, `ana`, `kaiten`, `hanbiraki`, `hato`, `reitouko` the slip is the manager's line, signed （店長）.

Result image (`Card.render`, 1080x1350, a deadpan shift report on off-white paper):

- y 0-150, header. Left (x 56): small grey 「勤務報告書」 and under it the title 「自動ドア（手動）」 in bold 64 px. Right-aligned (x 1024): the date 「2027年1月4日（月）」 and 「9:00〜21:00」.
- y 170-880, evidence photo (x 56-1024, thin black frame): the closed glass door at night seen from inside, a 「本日は閉店しました」 plate, the 「自動ドア」 sticker with its 「（手動）」 note, and EVERY counted print where and how it happened: white at 60-70% opacity with a fogged halo, each with a yellow numbered tag. Bottom-right inside the photo: small white 「games.hayaa.jp」 so a crop still carries the address. With 0 prints: spotless glass, two sparkles, 「指紋ひとつありません」.
- y 900-1090, the number row. Left: 「激突」, a 220 px red numeral, 「人」. Right: a round red stamp 300 px across, tilted 8 degrees, reading 「判定」 and the label (long labels on two or three lines).
- y 1100-1150, one line of facts: 「来店 12人 ／ 空振り 2回 ／ 閉店時の室温 9.5℃ ／ ハト 1羽」 (omit zero items except 来店 and 室温).
- y 1160-1250, a slightly tilted note slip tagged 「お客様の声」.
- y 1270-1330, black footer band, white type. Left: 「自動ドアを手動でやるゲーム」. Right: 「games.hayaa.jp/games/auto-door」 bold, then 「#自動ドア手動」.
- Thumbnail test: at 300 px wide the prints, the red number and the stamp must still read.

Share sentence (`Card.sentence`, first person, funny with no image). Selection: 激突 0 → C; `kabe` → D; hole side, `reizouko`, `reitouko`, `ana` → E; a pigeon came in → B; otherwise A.

- A: 「自動ドアを1日やりました。{n}人ぶつかりました。判定は「{stamp}」です。」
- B: 「自動ドアを1日やりました。{n}人ぶつかりました。ハトは通しました。」
- C: 「自動ドアを1日やりました。激突0人。誰もわたしが手動だと気づいていません。」
- D: 「一度も開けなかったら{n}人ぶつかり、「あなたは壁です」と言われました。そうかもしれません。」
- E: 「自動ドアを1日やりました。激突は{n}人でしたが、店内が{t}℃になりました。判定は「{stamp}」です。」
- English A: "I worked a full day as an automatic door. {n} people walked into me. Verdict: {stamp}." / B: "I was an automatic door for a day. {n} people hit the glass. I let the pigeon in." / D: "I never opened once. {n} people hit me and the report says: 'You are a wall.' Fair." Write C and E in the same voice.

`Card.code(result)` returns the verdict id.

## 10. Result screen extras (DOM, below the shell's buttons)

- 判定スタンプ帳 at the top of `#hg-below`: a 4x4 grid of the 16 stamps. Found ones are red with their label; the rest are grey outlines with 「？」 (store found ids with `HG.store`, best effort). It is not tappable. Heading: 「判定スタンプ帳 {found} / 16」.
- Then real text: あそびかた (3 lines), コツ (the dashed line, body facing, both lazy strategies lose), このゲームについて (free, no login, results stay on the device, videos and streaming welcome), then the ad slot, then links to `/`, `/about`, `/privacy`.
- The retry button label for this game: 「もう1日はたらく」 (override the string `hg.retry` in `STR`); the X button stays 「Xでポスト」.

## 11. Captions and sound

- In-play captions are drawn on the canvas, short, one at a time (about 1.2 s each), near the bottom of the glass area.
- Sound is optional and minimal through `HG.sfx` (door slide, soft thud, bonk thump plus a rubbery squeak, a generic two-note chime, a pigeon coo). Do NOT imitate any real shop melody. The game must be just as funny muted.

## 12. Test hooks (required)

- `Core.debug()` returns `{ t, clock, W, held, temp, bonks, entered, pinches, presses, phase, next: { id, eta } }`, where `next` is the next figure that will reach the glass and the seconds until it does (`eta`), and `phase` is `"attract" | "day" | "closing"`.
- `?bot=perfect|novice|always|never|tap` plays the day inside the core: perfect = hold from 0.3 s before each real arrival until it has passed; novice = like perfect but reacts 0.25 s late 30% of the time and opens for half of the fakes; always; never; tap = 1.5 presses per second. Not linked from the UI.
- `window.__simulate(bot, days)` runs the day logic without rendering for `days` seeds and returns `{ verdicts: { id: count }, bonks: [min, median, max], temp: [min, median, max] }`. Use it to tune sections 8 and 9 and put its output in your report.
- `?fast=1` may run the day at 3x speed.

## 13. Order of work and scope

1. The hold and the door (section 4) on a bare scene, including the touch ring.
2. A "bonk lab": one walker hitting the glass on loop until hit-stop, squash, shake, slide, peel-off, print and sensor dance are right (section 5).
3. The five behaviours and the fixed first day (sections 6-7), attract mode (section 2).
4. Cold and the manager (section 8).
5. Result object, verdicts, `Card.render`, share sentences (section 9), stamp book (section 10).
6. English strings, shuffle for later runs, secrets, sound.

Out of scope: backend, ranking, daily mode, exits, seasonal visitors, more visitor types, anything ghostly. Ideas beyond the spec go into your report, not into the build.

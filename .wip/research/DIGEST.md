# Research digest (as of 2026-12-31 JST) — browser games that spread on X

Source: 15 web-research sweeps (jp-viral, global-viral, daily-puzzles, skill-tests, portals, io-collab,
postmortems-jp, postmortems-global, x-platform, ads, tech-mobile, aws, seasonal-jp, funny-mechanics, kids-genz).
Raw per-angle notes are in /tmp/claude-0/s/452358730237/scratchpad/research/<angle>.txt (jp-viral.txt and
funny-mechanics.txt are the most relevant for concept work). Numbers are creator-reported or press snapshots.

## 1. The market right now: a Japanese solo-dev browser-game boom on X
- Took off late Sep/Oct 2026, peaked Nov-Dec. One tracker: 113 game posts with 5,000+ likes in 28 days;
  62 of 75 accounts behind them were first-timers; a ~200-follower account reached 400k impressions.
  Aggregators list 100-270 titles. Media (電ファミ, AUTOMATON, ファミ通, GameWith, Togetter, GIGAZINE) write a
  game up 1-3 days after its launch post takes off. Taiwan/Korea/English outlets pick up wordless ones.
- Base rate is still harsh: a typical launch gets ~30 visitors. Novelty decays in days.

### Hits (title — what you do — numbers — why it spread)
- 今日からお前は (11/16): handwrite your name on a contract; strokes get stripped; you are forcibly renamed.
  1.1M plays overnight, 21M+ total, post 69M views. Share text is a first-person sentence:
  「今日から私の名前は「ミ」です。よろしくお願いします。」 Result exports as image/video. Odd inputs = 大喜利.
- だし巻き (10/11): cook a rolled omelette with real steps. 10M+ impressions, 10.5M plays. Failures look like
  tempura/charcoal/a drill; rare golden result. Players post both failures and wins.
- 最後のエレベーター (12/13): one 閉 button; shut out monsters posing as people over 50 floors, ~3 min.
  540k plays in 2 days, post 12-16M views. An 18-second clip is the whole tutorial. EN/JA/KO/ZH on day one.
- 斬撃豆腐 (12/19): you are tofu; dodge the chef's slashes for 60 s; score = % of tofu left; <10% = miso soup.
  ~24-27M impressions.
- 猫撫でシミュレーター (11/22): just pet a cat; fur deforms. No score. 200k+ likes, global press. One 300-600 KB
  HTML file on static hosting. (Creator chose no ads.)
- brush-jjaemu (4/2026, KR): brush a cat only while it looks away (red light/green light) or it bites.
  65k reposts / 230k likes; reaction clips + survival score.
- 無意識にしたいこと (12/21): harmless-looking 診断 that slides into horror; 8 endings + bonus. 39M views.
- 80億分の1 (10/5): born as a random baby per real statistics; live a text life. Clones within a day.
- 文字ブレード (10/1): type any character, it becomes a spinning top that fights. Meta debate (◯ is top tier).
  Online mode suspended after 3 days (server cost).
- 現在この名前は使われていません (10月): claim a name nobody used (needs backend). Fixed share sentence.
- Age guesses: あなたの年齢を当てます (11/23), 遊んだゲームで年齢がバレる (11/26), #精神年齢診断 — 3 hits in 5 weeks.
- Score attacks with relatable units: ブランコマスター (jump distance shown as 東京→仙台 / 日本→フランス / the Moon,
  negative records for backward jumps), 一撃ハンバーガー (one throw sets the burger's price), 県境王 (draw
  prefecture borders in 30 s), Colormatching (mix paint to match, % score, 98% near-miss).
- Satire/inversion: 多数派にならないと死ぬゲーム, ブロック崩し(ブロック側), スワイプで加速する牛 (cow → light speed),
  炎上シミュレーター, 面接中ですが、踊ります, 人生のレールから外れないようにするゲーム, お釣りミニマム.
- Food/craft one-gesture simulator clones: TKG道, オムライス, ぐるぐるポテト, ソフトクリーム, たこ焼き日和, 太巻き,
  モンブラン工房, 芋をながーく切る, トルコアイス, おえかきパンケーキ, なかよしケーキ(等分) — this template is SATURATED.
- Global: Dialed (recreate a colour from memory; 30M plays in 90 days; cheeky copy), neal.fun (Perfect Circle,
  I'm Not a Robot, Stimulation Clicker, Password Game), Country Draw (draw a country outline, accuracy %),
  Krillion (daily trivia), enclose.horse, Clues by Sam. December 2026 X wave: stranger-pairing games
  (Half & Half 48M views, Smartest Country) — all need realtime backends (ruled out for us).

## 2. What the hits have in common (design rules)
1. Title = pitch = joke. The launch post is one plain sentence 「〇〇するゲームを作りました」 + a 10-20 s silent
   gameplay clip that is the whole tutorial. If the clip does not explain and amuse, the game fails.
2. One input (tap / hold / one drag). First payoff or first laugh within ~10-15 s. No login, no tutorial wall.
3. Session 20 s - 3 min, instant retry, an ending reachable in 5-10 min.
4. The OUTPUT IS THE POST: a personal, varied, funny artifact (image) + one comparable number or label in a
   relatable unit (%, 円, 歳, 距離, 時刻) + a share button with a ready first-person sentence, hashtag, URL.
5. Failure is content: distinct, visible, funny fail artifacts (not a generic GAME OVER) plus a rare perfect one.
6. Player-supplied input (name, character, drawing) makes every result "about me" and turns play into 大喜利.
7. Mundane universal subjects (food, cats, names, elevators, age, commuting). Gentle tone, cute against cruel.
8. Hidden depth / secrets / multiple endings / a debatable meta extend the cycle by days.
9. Three comedy engines: escalation of a mundane act to absurdity; inversion of a familiar role or game;
   deadpan rigor about a silly task.
10. Wordless/visual games spill over to TW/KR/EN. JA first, EN second; 繁體中文 is cheap extra reach.
11. Frontend-only static pages are the survival condition: every per-play backend ended in suspension or bills.
12. A daily same-for-everyone challenge works as an ADD-ON to unlimited play, not as the core.
13. Theme alone is not enough: 社畜/満員電車-themed browser games exist and none went viral. The joke must be in
    the mechanic and the result artifact.
14. Self-revealing results beat raw skill scores in Japan; commodity tests (reaction time, 10 秒, typing) get
    no traction. A new axis is required (age guess is used up).
15. Result framing: most players should get something flattering, funny or safely self-deprecating; add a
    named rank/称号. Avoid insulting or stereotyping labels.

## 3. Saturated / avoid
- Another food one-gesture simulator, age guess, 80億分の1-style life sim, cat/animal petting, Wordle/kanji
  clone, colour matching, perfect circle, country/prefecture outline drawing, name-registry, 書き初め with a
  stranger (だれかと書き初め, late Dec 2026), 除夜の鐘 (resurfaces yearly), pancake art, cake 等分.
- Anything needing a backend, login, LLM calls, UGC shown to other players, third-party IP (anime, characters,
  songs, real people, brand names, registered marks like オセロ/耳年齢/MBTI), pseudo-medical claims, gore.
- Audio-dependent mechanics (iOS silent switch mutes WebAudio; many phones are on silent).
- Motion sensors, typed Japanese input as the core, edge swipes, long vertical drags, bottom-edge UI.

## 4. Platform facts that constrain the design
- Players arrive in X's in-app browser: iOS = X's own WebView with the post's like/repost bar docked at the
  bottom; Android = Chrome Custom Tabs. Assume 60 fps cap (30 in Low Power Mode), no haptics on iOS, storage
  not shared with Safari, viewport units unreliable, system edge gestures. Portrait, single non-scrolling screen
  during play, tap or centre drags, fully enjoyable muted.
- Sharing: x.com/intent/tweet?text=&url=&hashtags= (cannot attach an image). The picture comes from the URL's
  summary_large_image card (static meta tags, ~1200x630 image, cached ~7 days) — so per-result cards need a
  FINITE set of pre-rendered share pages. Web Share with an image file is an optional enhancement. The card
  title is tiny and the description hidden: the hook must be inside the image.
- X ranking rewards replies, quotes, reposts, dwell; link posts from small accounts underperform, so the share
  text itself must be interesting without a click. Hashtags: one branded tag.
- Clones/fake sites appear in 1-2 days: bake title + official URL into the result image.

## 5. Ads (the user requires ads, no purchases)
- Realistic stack: AdSense display units after site approval; H5 Games Ads (interstitial/rewarded) is a second
  application and not guaranteed; 忍者AdMax as a no-review fallback. Game-only thin sites get rejected as
  「有用性の低いコンテンツ」 → the site needs real text pages (how to play, tips, about, privacy, dev notes).
- Placement rules: no ads near tap targets or during play (150 px guidance; accidental clicks get accounts
  restricted); ads on title/result/content areas only; full-screen ads only at natural breaks via the API.
- Revenue per play is small (order of 100-450 yen per 1,000 visits) → optimise for plays, shares and RETURN
  visits; a result screen that people look at for several seconds is the main ad surface.

## 6. Calendar (launch window)
- Today is Thu 2026-12-31. 2027 is ひつじ年 (未). 元日 Fri 1/1; 仕事始め Mon 1/4; 成人の日 Mon 1/11 (3-day weekend);
  共通テスト Sat-Sun 1/16-17 (expected); 節分 Wed 2/3; Lunar New Year 2/6; バレンタイン Sun 2/14; 猫の日 2/22.
- Avoid disaster motifs/jokey promotion on 1/1, 1/17, 3/11. New-Year-only themes have a ~2-week shelf life:
  prefer an evergreen core with a seasonal skin or launch hook.
- 2026 mood: pitiable-cute small creatures, collect-and-reveal, 平成レトロ, 言語化 (crisp verbal labels),
  human-vs-AI (人間証明書 is a 2027 forecast keyword), cost/time pressure (free + instant fits).

## 7. Build constraints for THIS project
- One static HTML file per game (CSS/JS inlined), served from S3+CloudFront at https://games.hayaa.jp/games/<id>/.
  Target well under 1 MB, zero third-party requests except the ad tag. No backend at all.
- Art must be drawn procedurally (Canvas 2D / SVG / CSS) by the implementer: flat vector, pictogram, pixel or
  typographic styles are feasible; photo-real art, hand-painted illustration, voice and licensed music are not.
  System fonts only (Hiragino / Noto on phones). Sound = optional WebAudio blips, off by default.
- Result image is rendered on a canvas client-side; a finite set of OGP cards is pre-rendered at build time.
- The site is a multi-game portal (games.hayaa.jp/games/{game}); this is the first game and should make the
  developer's X launch post work from a small account.

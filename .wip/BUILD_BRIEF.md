# Build brief: games on games.hayaa.jp

Read this before writing any game code. It is the contract between the site and a game.

## Where things live

- Site root: `/home/user/AWS-GameServers/cfn/game/game-site/`
  - `build.py` — builds `dist/` (stdlib only). `python3 build.py --dist <dir>`
  - `kit/kit.js`, `kit/kit.css` — shared runtime (READ BOTH FILES; they are short and are the API)
  - `web/_partials/game_head.html` — common `<head>` for game pages (`{{> game_head}}`)
  - `games/<id>/` — one directory per game: `game.json`, `index.html`, CSS/JS files, optional `<page>.html`, `static/`
- Docs: `/home/user/AWS-GameServers/doc/site.md` (layout, kit, sharing, ads rules). Read the sections 共通部品, ゲームを追加する, シェアのしくみ, 広告.
- Do NOT edit `kit/`, `build.py`, `web/`, `site.json`, templates, or anything outside your assigned files unless your task says so. If the kit lacks something, say so in your report instead of patching it.
- Do NOT run git commands that change state (no commit, checkout, stash, reset). Do not install packages. No network access is needed.

## Page skeleton and the shell

The site provides a shared shell (`kit/shell.js`, `kit/shell.css`) that owns the whole flow: static title screen, start, play state, result screen with the result image, the share buttons (X intent link, share sheet with image, copy text, save image), toasts, language switch, sound toggle, ad slot mounting, counting beacons, back-navigation restore and the debug hooks. READ `kit/shell.js` (about 250 lines). A game supplies only three things: `core` (the play scene), `card` (the result image and share sentence) and `strings`.

```html
<!doctype html>
<html lang="ja">
<head>
{{> game_head}}
<link rel="stylesheet" href="../../kit/kit.css">
<link rel="stylesheet" href="../../kit/shell.css">
<link rel="stylesheet" href="game.css">
</head>
<body>
<div class="hg-stage" id="hg-stage">
  <canvas id="hg-canvas"></canvas>
  <section class="hg-title" id="hg-title">
    <h1 class="hg-title-name">{{game.title}}</h1>
    <p class="hg-title-pitch" data-i18n="pitch">...</p>
    <button class="hg-btn hg-btn-big" id="hg-start" type="button" data-i18n="hg.start">あそぶ</button>
  </section>
  {{> game_tools}}
</div>
{{> game_result}}
<div class="hg-below" id="hg-below">
  ... how-to-play text (real content, static HTML) ...
  <div class="hg-ad" data-placement="result" data-size="320x100" hidden></div>
  ... footer links ...
</div>
<script type="application/json" id="hg-config">{{{config_json}}}</script>
<script src="../../kit/kit.js"></script>
<script src="../../kit/shell.js"></script>
<script src="strings.js"></script>
<script src="core.js"></script>
<script src="card.js"></script>
<script src="main.js"></script>   <!-- HG.shell({ core: Core, card: Card, strings: STR }) -->
</body>
</html>
```

Interfaces (keep them exactly; other agents build against them):

```js
// core.js — the play scene. Owns the canvas while playing and may draw an idle scene behind the title.
const Core = {
  setup(canvas, api) {},      // once. api.finish(result) ends the run and shows the result screen; api.begin() starts a run exactly like the
                              // start button does (for games that start from a touch on the canvas); api.toast(text); api.t(key, values)
  start({ seed, run }) {},    // begin a run from a tap. Same seed => same run. run is 1 for the first play of the page
  resize() {},                // optional: viewport changed
  setLang(lang) {},           // optional: language changed
  debug() { return {} },      // optional: small JSON-serialisable state for automated playtests
}
// card.js — pure functions of the result object
const Card = {
  render(result, { lang }) {},   // returns a 1080x1350 canvas: the personal result image (title, big number/label, games.hayaa.jp)
  sentence(result, lang, n) {},  // one first-person sentence for the post (no hashtag, no URL); n = wording variant (0-based)
  sentenceCount(result, lang) { return 1 },  // optional: number of wording variants; with 2 or more the shell shows a "change the wording" button
  code(result) { return "" },    // optional share-page code
}
// strings.js
const STR = { ja: { key: "..." }, en: { ... } }   // used via data-i18n="key" in HTML and api.t("key", {n: 3}) in JS
```

- The title overlay (`.hg-title`) lets touches through to the canvas; only buttons and links inside it catch them. A game that starts from the canvas keeps `#hg-start` in the HTML (the shell binds it, and Enter/Space on the title screen activates it) but may hide it visually with `class="hg-sr"`.
- The `result` object passed to `api.finish` must be plain JSON (the shell stores it in sessionStorage and passes it to `Card`).
- The build inlines every relative `<link rel="stylesheet" href>` and `<script src></script>` (exactly these two forms) into one HTML file. `{{name}}` placeholders are replaced at build time; `{{` must not appear in your HTML for any other reason. Inside JS/CSS files anything goes.
- Theme the shell by overriding CSS variables in `game.css` (`--g-bg`, `--g-ink`, `--g-sub`, `--g-card`, `--g-line`, `--g-accent`, `--g-accent-ink`, `--g-round`).
- `game.json` must list `"events": ["start", "end", "retry", "share-x", "share-image", "share-copy", "share-save"]` (the shell sends them).

## Hard platform rules (players arrive inside the X app's in-app browser on phones)

1. Portrait, one thumb, single screen. The stage is `.hg-stage` (max-width 500 px, height `var(--app-h)`). Never use `100vh`. Design for 360x600 up to 430x900 CSS px; also fine on desktop (the stage is a centred phone-sized column).
2. Zero external requests: no CDN, no web fonts, no images from other hosts, no analytics. Everything is inline or under `static/`. Art is procedural (Canvas 2D / CSS / inline SVG). System fonts only (`HG.draw.font()` families: sans, round, serif, mono).
3. Total page weight target: under 300 KB uncompressed for the game page (hard limit 600 KB).
4. Text in the DOM uses `rem` for font sizes; boxes use px/%/`--app-w`/`--app-h`. Prefer drawing in-play text on the canvas. (The kit cancels host-app text zoom by shrinking `rem`.)
5. Touch: use `HG.input.guard(stage)` and `HG.input.pointer(...)`. No edge swipes, no long vertical drags, no pinch, no hover dependence. Tap targets >= 48 px. Treat `pointercancel` as release. Keep critical controls out of the bottom strip: pad with `var(--hg-bottom)` and keep primary buttons at least 72 px above the bottom edge of the stage. Use `var(--hg-top)` for top padding (never raw `env(safe-area-inset-top)`).
6. Time: all simulation through `HG.loop({update, render})` (fixed 60 Hz update with dt; render may run at 30-120 fps). No frame-counted timers. Pause cleanly when the tab is hidden (the loop stops; do not let timers run ahead).
7. Sound is optional sugar: `HG.sfx.play(...)` only; the game must be fully playable and funny muted. Provide a small sound toggle (`HG.sfx.toggle()`), state persists.
8. Storage only through `HG.store` and it may vanish: never gate play on stored state.
9. Randomness through `HG.rng(seed)` so a run is reproducible from its seed (needed for tests and the daily mode). `Math.random()` only for cosmetic particles.
10. No `window.open`, no `alert/confirm/prompt`, no custom URL schemes, no `<a download>` when `HG.share.canDownload()` is false. External links are real `<a>` elements.
11. While playing, add `hg-playing` to `<body>`; remove it on title/result so the page can scroll to the text content and the ad slot.
12. The title screen (at least the name and a one-line pitch) must be static HTML/CSS that shows before JS runs (X prefetches pages with JS off). JS then enhances it.
13. Performance: 60 fps on a mid-range phone. Canvas via `HG.fitCanvas(canvas)` (DPR capped at 2). Avoid per-frame allocations in hot loops, avoid `shadowBlur`, avoid re-measuring text every frame, avoid full-canvas filters.
14. Accessibility basics: respect `HG.env.reducedMotion` (no screen shake / flashes), sufficient contrast, buttons are `<button>`/`<a>` with text labels.

## Ads (the user requires ads; none are configured yet)

- The only ad slot is `<div class="hg-ad" data-placement="result" data-size="320x100" hidden></div>` inside `#hg-below`, after at least one block of real text. The shell mounts it when the first result appears. With no provider configured it stays hidden and takes no space.
- Never put anything ad-like on the canvas or near the buttons, and never create, hide/show-cycle or reload ad elements yourself.

## Sharing (the growth loop — the shell implements the buttons; you supply the image and the sentence)

- `Card.render` draws the personal result image: portrait 1080x1350, containing the game title, the big number/label and `games.hayaa.jp`, so that re-posts and screenshots advertise the official site. It is shown as an `<img>` (long-press save) and handed to the share sheet.
- `Card.sentence` returns one first-person line that reads like something a person would actually post: dry, specific to this result, no emoji spam, no hashtag, no URL. Different outcomes need different sentences. Provide every language in `game.json` `langs`.
- The shell appends ` #<hashtag>` and the URL, so keep the sentence under about 60 Japanese characters.

## Debug hooks (the shell provides them; `Core.debug()` adds your state)

- `?seed=<n>` fixes the seed of the first run; `?autostart=1` skips the title screen; `?lang=ja|en|zh`.
- `window.__debugState()` returns `{screen: "title"|"play"|"result", run, lang, last, shareText, hasImage, ...Core.debug()}`. Put the fields a test needs into `Core.debug()` (time, score, positions of things to tap).
- You may honour extra query parameters for testing (for example `?fast=1`), but they must not be needed for normal play.

## How to run and look at your work

```sh
# build + open in a phone-sized Chromium + replay inputs + record; prints one JSON line
node /tmp/claude-0/s/452358730237/scratchpad/sitetest/playtest.js <game-id> --out <your own output dir> \
  --actions <actions.json> --seconds 20 --query "?seed=1&autostart=1" --shots 3,10,19 --name run1
```

- `actions.json`: `[[ms, "down", x, y], [ms, "up"], [ms, "tap", x, y], [ms, "move", x, y, steps], [ms, "eval", "js expression"]]` in CSS px of a 390x760 viewport.
- Output: `sheet` (a contact sheet PNG of frames at 2 fps — open it with the Read tool and LOOK at it), `shots` (full-size screenshots), `errors` (must be empty), `blocked_external` (must be empty), `state`, `log` (beacons).
- Other flags: `--inapp` (X iPhone user agent), `--android`, `--desktop`, `--reduced-motion`, `--lang en-US`, `--width/--height`, `--fps`, `--cols`.
- Use your own output directory under `/tmp/claude-0/s/452358730237/scratchpad/work/<your-name>/`. Several agents run at once: never write into another agent's directory.
- Syntax-check JS with `node --check <file>`. There is no bundler and no npm install.

## Quality bar

The game will be judged by strangers within 10 seconds of opening a link on X. That means:
- the first interaction is obvious without reading; the first laugh arrives within 15 seconds;
- motion has weight: easing, squash and stretch, anticipation, little pauses for comic timing; nothing teleports;
- every failure is a specific, funny, readable outcome, never a generic GAME OVER;
- copy is dry, short, natural Japanese (no try-hard slang); English is equally dry;
- visual style is deliberate: a limited palette, consistent line weights, pictogram-like figures with expressive poses; it must look like a designed thing, not a tech demo;
- look at your own screenshots and fix what looks wrong before reporting.

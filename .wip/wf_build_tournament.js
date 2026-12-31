export const meta = {
  name: 'game-prototype-tournament',
  description: 'Several builders each build a complete playable prototype of the chosen browser game from the same spec with different art directions, playtest it in a phone-sized browser, and report with recordings',
  phases: [
    { title: 'Build', detail: 'one builder per art direction, each in its own game directory' },
  ],
}

// args: { gameId, specPath, variants: [{ key, direction }] }
const BRIEF = '/tmp/claude-0/s/452358730237/scratchpad/BUILD_BRIEF.md'
const SITE = '/home/user/AWS-GameServers/cfn/game/game-site'
const WORK = '/tmp/claude-0/s/452358730237/scratchpad/work'
const DEMO = '/tmp/claude-0/s/452358730237/scratchpad/work/shelldemo/site/games/shelldemo'

const S = { type: 'string' }
const SA = { type: 'array', items: S }
const REPORT = {
  type: 'object',
  properties: {
    game_dir: S,
    implemented: SA,
    not_implemented: SA,
    showcase_command: S,
    sheet_path: S,
    shot_paths: SA,
    errors_seen: SA,
    page_bytes: { type: 'integer' },
    self_assessment: S,
    known_issues: SA,
    ideas: SA,
  },
  required: ['game_dir', 'implemented', 'not_implemented', 'showcase_command', 'sheet_path', 'shot_paths', 'errors_seen', 'page_bytes', 'self_assessment', 'known_issues', 'ideas'],
}

phase('Build')
const reports = await parallel(args.variants.map((v) => () => agent(`You are building a complete, playable prototype of a small browser game. Several builders are making the same game from the same spec with different art directions; the best one will be shipped, so make yours the one that gets picked.

READ FIRST, IN FULL, IN THIS ORDER:
1. ${BRIEF} (the contract between the site and a game: platform rules, the shell, the interfaces, how to run playtests)
2. ${args.specPath} (the game spec: rules, numbers, outcomes, copy, result image)
3. ${SITE}/kit/kit.js, ${SITE}/kit/shell.js, ${SITE}/kit/shell.css, ${SITE}/kit/kit.css (the shared runtime you build on)
4. ${DEMO}/index.html and ${DEMO}/demo.js (a minimal working example of a game on the shell)

YOUR GAME DIRECTORY: ${SITE}/games/${args.gameId}-${v.key}/  (create it; write ONLY inside it)
YOUR OUTPUT DIRECTORY for playtest recordings: ${WORK}/${args.gameId}-${v.key}/
Your game id for playtest.js is "${args.gameId}-${v.key}".

YOUR ART DIRECTION: ${v.direction}

WHAT TO BUILD (files): game.json, index.html, game.css, strings.js (ja and en at least, zh if the spec lists it), core.js, card.js, main.js. Follow the interfaces in the brief exactly. Implement the whole spec; if you must cut something, cut secondary content (rare outcomes, secrets), never the core feel, the result image or the share sentence.

HOW TO WORK:
- Get a thin vertical slice running first (title -> play -> result), then iterate. After every meaningful change run the playtest tool and LOOK at the contact sheet and screenshots with the Read tool. Fix what looks wrong: overlapping text, clipped elements, dead time, unreadable figures, stiff motion, anything a stranger would not understand in three seconds.
- The feel of the single input and the comic timing of failures matter more than the amount of content. Spend effort on easing, squash and stretch, anticipation, little pauses before a punchline, and readable poses.
- Write an input script (${WORK}/${args.gameId}-${v.key}/showcase.json) that plays one representative full run from the title screen to the result screen and shows at least one success and two different funny failures. Use ?seed= so it is reproducible. Also test a run with no input at all and a run with frantic random tapping; neither may break the game.
- Check these with the tool flags: --inapp (X iPhone viewer, 390x664 viewport via --height 664), a small phone (--width 360 --height 600), and --lang en-US.
- "errors" and "blocked_external" in the tool output must be empty. Run node --check on every JS file.
- Do not edit anything outside your game directory. Do not run git commands that change state. Do not install anything.

FINISH by running your showcase one last time with --shots at the title, at two or three key moments of play, and on the result screen, then return the report: game_dir, what is implemented and not, the exact showcase command, the sheet and shot paths, any errors you saw, the built page size in bytes (size of the built index.html: use --keep-dist once and stat it), an honest self-assessment of how it feels to play and how the clip would look in a post, known issues, and ideas you did not have time for.`, { label: `build:${v.key}`, phase: 'Build', schema: REPORT, effort: 'high' }).then((r) => r && ({ variant: v.key, direction: v.direction, report: r }))))

return { gameId: args.gameId, reports: reports.filter(Boolean) }

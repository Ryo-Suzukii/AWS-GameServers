export const meta = {
  name: 'game-site-review',
  description: 'Multi-lens review of the browser game and its site stack: each reviewer finds issues in its own dimension, then a second agent tries to refute every finding',
  phases: [
    { title: 'Review', detail: 'one reviewer per dimension' },
    { title: 'Verify', detail: 'adversarial check of each reviewer\'s findings' },
  ],
}

// args: { gameId, notes, only: ["security", ...] }  (gameId may be "" to review only the kit and the site)
const REPO = '/home/user/AWS-GameServers'
const SITE = `${REPO}/cfn/game/game-site`
const GAME = `${SITE}/games/${args.gameId}`
const BRIEF = '/tmp/claude-0/s/452358730237/scratchpad/BUILD_BRIEF.md'
const SPEC = '/tmp/claude-0/s/452358730237/scratchpad/GAME_SPEC.md'
const TOOLS = '/tmp/claude-0/s/452358730237/scratchpad/sitetest'
const WORK = '/tmp/claude-0/s/452358730237/scratchpad/work'

const COMMON = `You are reviewing a small browser game and the static site that serves it, before a public launch on X (Twitter) where most players arrive inside the X app's in-app browser on phones.

Read first:
- ${BRIEF} (the contract between the site and a game, and how to run playtests)
- ${SPEC} (what the game is supposed to do)
- ${REPO}/doc/site.md (site layout, sharing, ads, costs)
Code under review:
${args.gameId ? `- the game: ${GAME}/ (index.html, game.css, strings.js, core.js, card.js, main.js, game.json, any other files)` : '- (the game itself is not built yet: review only the shared kit, the shell, the site build and the infrastructure; a minimal example game using the shell is at /tmp/claude-0/s/452358730237/scratchpad/work/shelldemo/site/games/shelldemo/ and can be played with the playtest tool by passing --site /tmp/claude-0/s/452358730237/scratchpad/work/shelldemo/site and the game id shelldemo)'}
- the shared kit: ${SITE}/kit/ (kit.js, kit.css, shell.js, shell.css)
- the site: ${SITE}/build.py, ${SITE}/web/, ${SITE}/site.json, ${SITE}/template.yaml, ${SITE}/deploy.sh
- shared deploy helpers: ${REPO}/env_params/env_common.sh, ${REPO}/.github/workflows/deploy.yml
- the optional parent-domain stack: ${REPO}/cfn/root/root-apex-redirect/

You may run the game with the playtest tool described in the brief (game id "${args.gameId || 'shelldemo'}", write recordings only under ${WORK}/review-<your dimension>/), run node --check, python3, and read any file. Do NOT modify any file in the repository, do not run git commands that change state, do not install anything.

Report only real problems that would matter to a player, the site owner, or the launch. For each finding give the file and line, a one-sentence summary, a concrete failure scenario (inputs or state leading to the wrong result), the severity (blocker = breaks play, sharing, deploy or policy; major = clearly hurts; minor = worth fixing), and a specific suggested fix. Do not report style preferences. If you verified a finding by running something, say how.
${args.notes ? 'Notes from the orchestrator: ' + args.notes : ''}`

const DIMENSIONS = [
  { key: 'gameplay', prompt: 'YOUR DIMENSION: gameplay logic and fairness. Trace the state machine of a day from attract mode to the result: door curve, contact judgement (the 80 ms grace, the squeeze band, pinches, gentleness rules), every visitor behaviour, the sensor dance, cold, the verdict ladder and its thresholds, the result object, seeding and determinism (same seed = same day), the bots and window.__simulate. Run the bots and the simulation and compare the verdict distribution with the targets in the spec. Look for: a bonk scored while holding, double counting, visitors stuck forever, the day never ending, NaN temperatures, verdicts that can never occur or that swallow others, results that differ between 30 and 120 fps, state that leaks from one run into the next, input that keeps the door open after release or pointercancel.' },
  { key: 'mobile', prompt: 'YOUR DIMENSION: phones and in-app browsers. Check viewport sizing (no 100vh, resize handling, small 360x600 and short 390x664 viewports, desktop), touch handling (hold anywhere, pointercancel, multi-touch, blur, long-press callouts, scroll lock while playing and scroll back after), text scaling resilience (in-play text on canvas, DOM text in rem), safe areas and the bottom strip, visibility pause and resume, audio unlock and the sound toggle, storage failures, performance (per-frame allocations, canvas size, expensive drawing such as shadowBlur or large gradients every frame, layout thrash), memory growth over 20 consecutive runs, and total page weight. Use the playtest tool with --inapp, --android, --width/--height, --reduced-motion and look at the recordings.' },
  { key: 'share', prompt: 'YOUR DIMENSION: the result and share loop. Check the result image at full size and at thumbnail size (legibility, clipping, overflow with long labels, every verdict, 0 prints, 14 prints, each language), the share sentence for every verdict and language (natural, correct numbers, under the length that fits a post with the hashtag and a URL), the X intent link (text, url, quote mode when share.quote_url is set), the buttons (image share, copy, save, their visibility rules), the back-navigation restore, the stamp book, the counting beacons, and all strings in every language listed in game.json (missing keys, untranslated text, placeholders left unreplaced, awkward wording). Run the game with ?lang= for each language and with the bots to reach different verdicts.' },
  { key: 'policy', prompt: 'YOUR DIMENSION: ads, privacy and brand safety. Check that no ad element can appear during play or near tap targets, that the ad slot is only mounted on the result screen and never reloaded, that nothing is requested from other hosts with ads disabled (run the playtest tool and read blocked_external), that the privacy policy page says exactly what the code does (localStorage and sessionStorage keys, the counting beacons and what they carry, ad providers by configuration), that the about page and the game text make no claims the code does not honour, that there is no third-party IP (melodies, logos, brand names, lookalike characters), and that the content is safe for a general audience (no injury, no humiliation of real groups). Also check the site against common AdSense review pitfalls: thin pages, broken links, missing operator or contact info when configured, ads.txt generation.' },
  { key: 'security', prompt: 'YOUR DIMENSION: security. Review build.py templating (HTML escaping, the JSON config embedded in a script tag, partial includes, path handling of inlined assets and static files, share pages and their redirect script, quote_url and contact_url validation), kit.js and shell.js (DOM injection sinks such as innerHTML and template.innerHTML, URL handling, sessionStorage restore of the last result being fed back into rendering, query parameters such as lang, seed, ref, render and bot reaching any sink), the ad snippet injection path (who controls custom_html), the CloudFront and S3 configuration in template.yaml (bucket exposure, OAC policy, headers, error responses, function code), the optional parent-domain redirect (open redirect via path or query), deploy.sh and env_common.sh (shell injection, sync --delete safety), and the GitHub Actions workflow. Give a concrete exploit for each finding.' },
  { key: 'infra', prompt: 'YOUR DIMENSION: infrastructure and build correctness. Validate template.yaml and the root-apex-redirect template (run cfn-lint from /tmp/claude-0/s/452358730237/scratchpad/venv/bin/cfn-lint with --regions us-east-1), resource properties, cross-stack imports, first-deploy ordering inside the GitHub Actions workflow, the CloudFront function logic for every URL shape the site uses, cache headers set by publish_site (two aws s3 sync passes and their --exclude/--include/--delete interaction, content types of .gif/.txt/.xml/.ico), invalidation, build.py behaviour on edge cases (no games, a game without static files, unknown placeholders, --only), reproducibility, Python 3.9 compatibility, and whether the documentation in doc/site.md matches what the code really does. Also run the existing tests: python3 ' + TOOLS + '/test_build.py, and /tmp/claude-0/s/452358730237/scratchpad/venv/bin/python ' + TOOLS + '/test_kit.py and test_shell.py.' },
  { key: 'feel', prompt: 'YOUR DIMENSION: first impression, feel and comedy, judged from recordings. Record a first-time experience with no input for 10 seconds, then a clumsy human-like run (script taps and holds that are sometimes late), then the bots never, always and tap, with --shots at the funniest moments, and LOOK at the contact sheets and screenshots. Judge: is the first laugh there within two seconds with no input; is the hold visibly connected to the door (touch ring, same-frame motion); is arrival readable (sensor line, shadows); is each bonk funny (hit-stop, squash, slide, print, sensor dance); are captions readable and not overlapping; is there dead air; does the evening build up; does the result arrive quickly and look worth posting; is anything ugly, misaligned, clipped or confusing; does it look unlike a horror elevator game. Report concrete visual or timing problems with the timestamp and screenshot path where they are visible.' },
]

const FINDINGS = {
  type: 'object',
  properties: {
    findings: { type: 'array', items: { type: 'object', properties: {
      file: { type: 'string' }, line: { type: 'integer' }, severity: { type: 'string', enum: ['blocker', 'major', 'minor'] },
      summary: { type: 'string' }, failure_scenario: { type: 'string' }, suggested_fix: { type: 'string' }, how_verified: { type: 'string' },
    }, required: ['file', 'severity', 'summary', 'failure_scenario', 'suggested_fix', 'how_verified'] } },
    checked: { type: 'array', items: { type: 'string' } },
    not_checked: { type: 'array', items: { type: 'string' } },
  },
  required: ['findings', 'checked', 'not_checked'],
}
const VERDICTS = {
  type: 'object',
  properties: {
    verdicts: { type: 'array', items: { type: 'object', properties: {
      index: { type: 'integer' }, verdict: { type: 'string', enum: ['confirmed', 'plausible', 'refuted'] }, reason: { type: 'string' }, better_fix: { type: 'string' },
    }, required: ['index', 'verdict', 'reason'] } },
  },
  required: ['verdicts'],
}

const selected = args.only ? DIMENSIONS.filter((d) => args.only.includes(d.key)) : DIMENSIONS
const results = await pipeline(
  selected,
  (d) => agent(`${COMMON}\n\n${d.prompt}\n\nReturn at most 12 findings, most severe first, plus what you checked and what you could not check.`, { label: `review:${d.key}`, phase: 'Review', schema: FINDINGS, effort: 'high' }),
  (r, d) => {
    if (!r || !r.findings || !r.findings.length) return { dimension: d.key, findings: [], verdicts: [], checked: r ? r.checked : [], not_checked: r ? r.not_checked : ['reviewer returned nothing'] }
    return agent(`${COMMON}\n\nAnother reviewer (dimension: ${d.key}) reported the findings below. Your job is to try to REFUTE each one: read the cited code, reproduce the scenario where you can (playtest tool, node, python), and decide whether it is real. Mark "confirmed" only if you reproduced it or the code path plainly leads there; "plausible" if it is likely but you could not reproduce it; "refuted" if the code already handles it, the scenario cannot happen, or it is only a preference. If you see a better fix than the one suggested, give it. Return one verdict per finding, using its index in the list (0-based).\n\nFINDINGS:\n${JSON.stringify(r.findings.map((f, i) => ({ index: i, ...f })))}`, { label: `verify:${d.key}`, phase: 'Verify', schema: VERDICTS, effort: 'high' })
      .then((v) => ({ dimension: d.key, findings: r.findings, verdicts: (v && v.verdicts) || [], checked: r.checked, not_checked: r.not_checked }), (e) => ({ dimension: d.key, findings: r.findings, verdicts: [], error: String(e && e.message), checked: r.checked, not_checked: r.not_checked }))
  },
)

const out = []
for (const r of results.filter(Boolean)) {
  r.findings.forEach((f, i) => {
    const v = r.verdicts.find((x) => x.index === i)
    out.push({ dimension: r.dimension, ...f, verdict: v ? v.verdict : 'unverified', verdict_reason: v ? v.reason : '', better_fix: v ? v.better_fix || '' : '' })
  })
}
const order = { blocker: 0, major: 1, minor: 2 }
out.sort((a, b) => order[a.severity] - order[b.severity])
log(`Findings: ${out.length} (${out.filter((f) => f.verdict === 'confirmed').length} confirmed, ${out.filter((f) => f.verdict === 'plausible').length} plausible, ${out.filter((f) => f.verdict === 'refuted').length} refuted, ${out.filter((f) => f.verdict === 'unverified').length} unverified)`)
return { findings: out, coverage: results.filter(Boolean).map((r) => ({ dimension: r.dimension, checked: r.checked, not_checked: r.not_checked, error: r.error || '' })) }

# Lessons — read at the start of every Distill session

Patterns learned (from research, reviews, and corrections). Each has a rule to prevent repeats.

1. **SEC `fy`/`fp` describe the filing, not the fact.** A 10-K repeats prior years as comparatives with the new
   filing's `fy`. Rule: identify a value's period only by its `start`/`end` dates and the filing's anchor date.
2. **JS numbers are not verbatim.** `JSON.parse` turns `0.10` into `0.1` and loses digits past 2^53;
   `Intl.NumberFormat` rounds. Rule: keep every SEC value as its source text; format with string operations only.
3. **`new Date("YYYY-MM-DD")` is UTC midnight** and shows the previous day in US time zones. Rule: format date
   strings directly; never round-trip them through `Date` for display.
4. **Any free text from an AI can smuggle a number** ("doubled", "four hundred billion"). Rule: the AI returns
   only structured choices; Distill writes all display text. Interpretation (opt-in) refers to numbers only by
   placeholders.
5. **Chart axes are calculated numbers.** Rule: no charts with numeric axes in a verbatim-only product.
6. **The 1,000 "recent" filings can cover only months for heavy filers** (banks file thousands of 424B2s).
   Rule: never make period logic depend on the submissions list; derive anchors from the facts themselves.
7. **Never point a test runner at `/`.** `vitest --root /` tried to crawl the whole disk and had to be killed.
   Rule: debug scripts go inside the project (e.g. `test/tmp/`, deleted after) and run with the project root.
8. **Don't assume SDK wire details — capture them.** Anthropic SDK 1.x sends API keys as `Authorization: Bearer`,
   not `x-api-key`. Rule: provider tests assert on a captured request, and expectations come from what the SDK
   actually sends, checked once by printing it.
9. **Spreading a defaults object copies it shallowly.** `{ ...EMPTY }` shared one `keys` object between settings
   stores, so a key saved in one appeared in another. Rule: defaults come from a factory (`empty()`), and nested
   objects loaded from disk are copied.
10. **Locators must target what is on screen.** Hidden tabs stay mounted (to keep their state), so `.first()`
    found a hidden table. Rule: e2e locators use `:visible`, and assertions describe intended behaviour (Done
    returns to the tab you came from) rather than a guess.
11. **The packaged app's fuses block Playwright's Electron mode** (it needs the Node inspector). Rule: test the
    packaged app over `--remote-debugging-port` with `chromium.connectOverCDP`.
12. **Playwright runs test files without typechecking.** A `window.distill` type error passed the e2e run and then
    broke `npm run build:mac`. Rule: run `npm run typecheck` after editing anything under `e2e/`.
13. **A mock that answers instantly hides races.** The "share one download" test failed only because the fake
    reply finished before the second request reached the network step. Rule: fakes for network calls take a
    moment (`setTimeout`), like the real thing.
14. **Prove a security test can fail.** The navigation-block test was run once against the old rule: the window
    really did navigate to `file:///etc/hosts`. Rule: for every fix that closes a hole, run its test once
    against the unfixed code.
15. **Reviewer doubts get checked against the official docs, not search results.** Search results said xAI is
    `api.x.ai`; xAI's own docs (docs.x.ai now redirects to docs.grok.com) say `api.grok.com`. Rule: settle API
    facts from the provider's current docs page, quoting the line.
16. **Free text can arrive through any field.** Item names and form types typed by the AI were shown on screen.
    Rule: only values Distill recognises (known IDs, known form types, identifier-shaped names) are displayed;
    anything else is counted, never echoed.
17. **GitHub's hosted Mac runners can be unavailable for hours.** Both the Apple-chip and the Intel Mac jobs were
    cancelled after 15 minutes ("not acquired by Runner … even after multiple attempts"). Rule: keep the local
    release path working: build on a Mac from the tagged commit (clean tree, HEAD == tag), test the packaged app,
    `gh release upload`, then publish. Never let an older release finish last, or it becomes "latest".
18. **A check that guards a background job must be tested first.** `git rev-parse --short HEAD v1.0.1` fails
    (`--short` accepts one revision), which silently stopped a background build. Rule: run guard commands in the
    foreground, then start the long job.
19. **Changing the Pages custom domain through the API commits to the branch** ("Delete CNAME" / "Create
    CNAME"). Rule: pull before the next push.
20. **A DMG window is sized to its background, and Finder counts the title bar in that height.** Window
    width/height settings were ignored and the bottom ~28 points were hidden, cutting the Read Me in half.
    Rule: own background image, everything drawn above the bottom 30 points, layout checked by asking Finder
    for the window size and item positions (this terminal can't take screenshots).
21. **A new signing key asks for the Mac password the first time codesign uses it** ("codesign wants to access
    key"), and the build waits on that box. Rule: right after installing a certificate, sign a throwaway file
    while the person is at the Mac so they can click **Always Allow** once; re-sign with a short time limit to
    prove no box appears. macOS has no `timeout` command: use `perl -e 'alarm N; exec @ARGV' cmd …`.
22. **Apple sign-ins are the person's job; everything around them is ours.** The certificate request was made
    here (`openssl req`, key never leaves the Mac), the exact Apple page opened, and Downloads watched for the
    certificate. Passwords go into a Terminal window the person types into (`notarytool store-credentials`),
    never into chat.
23. **`tool | grep -q` under `set -o pipefail` can fail even when the text is there.** grep stops at the first match,
    the tool gets a broken pipe, and pipefail reports the pipeline as failed. The release check rejected a correctly
    notarized arm64 app (safely: it stopped before uploading). Rule: save the tool's output in a variable, then
    `grep -q … <<<"$out"`. And prove every check both ways (passes the good build, rejects a bad one).
24. **In this Chromium, `window.scrollTo()` returns a Promise.** `useEffect(() => window.scrollTo(0, 0), …)` handed
    React that Promise as the effect's cleanup; React called it ("destroy_ is not a function") and the whole window
    went blank on the first page change. Rule: effect bodies are always blocks (`() => { … }`), and every E2E test
    records page errors and fails on any.
25. **A sizing rule only counts if a test measures it.** "No sideways scrolling" looked true on screen, but the
    measurement found All reported data at 1309 px in a 945 px window (one unbroken XBRL tag) and Live prices 4 px
    over. Rule: check `scrollWidth <= clientWidth` on every page and tab at 960 / 1200 / 1480, and prove each new
    check fails on the old bug before trusting it.
26. **On a Mac, electron-updater says "downloaded" before macOS has prepared the update.** Squirrel then unzips it
    and can still fail (here: a full disk), after which "Restart now" did nothing. Rule: any updater error resets
    the status, even after "ready". Prove updates with real signed builds and a local feed, and use a separate
    data folder: the relaunched copy shares Distill's one-at-a-time lock with any Distill already open.
27. **A `position: fixed` element always has `offsetParent === null`.** A test helper that used `offsetParent` to
    mean "visible" said the open Ask panel was hidden. Rule: check visibility with `getClientRects().length`.
28. **A scroll box silently stops at its end.** "Scroll the new question to the top" did nothing useful while the
    answer was still loading, because there wasn't enough content below the question. Rule: give the newest turn
    `min-height: 100%` of the box, scroll to the element's offset minus the box's padding, and have the E2E test
    measure where the question ends up.

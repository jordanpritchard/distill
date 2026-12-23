# Distill — build checklist

Approved plan: `~/.claude/plans/warm-pondering-lamport-of-9f2fcec7-9c7b-4748-9d47-d95c2f961443.md`
Rule zero: no number Distill shows may be computed, rounded, scaled or written by an AI.

## 1. Scaffold
- [x] electron-vite react-ts starter, Electron 45, deps installed
- [x] LICENSE (MIT, The Distill Contributors), .gitignore, git init (placeholder author)
- [x] tasks/todo.md + tasks/lessons.md

## 2. SEC layer
- [x] client.ts — serial queue, ≤5 req/s, declared User-Agent, gzip, 403/429 → 10-min pause, 5xx backoff
- [x] cache.ts — disk cache with TTLs (tickers 24h, filings 1h, facts 12h, older pages 30d), stale-if-offline
- [x] tickers.ts — search by name / ticker / CIK
- [x] submissions.ts — filings list, older pages on demand
- [x] Tests: limiter never exceeds 5/s; TTL; cool-down; live AAPL fetch

## 3. Data layer
- [x] facts.ts — lossless parse (values kept as exact source text)
- [x] periods.ts — anchor dates, own-value rule, annual / quarterly / Q4 / YTD / dei
- [x] metrics.ts — key rows with ordered tag lists; flags (mapping, also-reported, later-filing, not reported, Q4, unusual length)
- [x] links.ts — primary doc URL, index fallback
- [x] format.ts — string-only formatter
- [x] forms.ts — plain-English form + 8-K item glossary
- [x] Fixtures AAPL / MSFT / JPM + tests (anchor = reportDate, edge values, flags)

## 4. UI
- [x] Security hardening (sandbox, CSP, navigation deny, openExternal allowlist, single instance, IPC sender check)
- [x] First run (SEC name/email, optional API key)
- [x] Home search + recent tiles
- [x] Company: Overview / Ask / All reported data / Filings
- [x] Settings: API Key / SEC Access / Data & Cache / About
- [x] CSV export, Print / Save as PDF, Copy number
- [x] Playwright smoke + screenshots reviewed (2 rounds of layout fixes)

## 5. AI
- [x] models.ts (hard-coded), 3 adapters, plan schema + zod + retry, execute, error mapping
- [x] Tests with mocked providers (request shapes, hostile plans)
- [x] 5b: opt-in interpretation with {{fN}} placeholders + ⚠ for raw digits

## 6. Docs & packaging
- [x] README (install, keys per provider, models, verbatim guarantee, flags, privacy, costs)
- [x] In-app guide (README, HTML disabled) + "Read Me.html" for the downloads
- [x] electron-builder config (DMG arm64+x64 ad-hoc, NSIS, fuses, README/LICENSE shipped)
- [x] GitHub Actions release workflow
- [x] App icon

## 7. Verify & ship
- [x] npm test (103/103), verify:verbatim (471/471), verify:links (108/108), e2e smoke (dev build)
- [x] Packaged DMG launches and passes the live flow; quarantined copy keeps a valid signature
- [x] Independent review subagent (14 findings + small items); all fixed, see Review
- [x] Re-verified after fixes: npm test 125/125, verify:verbatim 957/957 (6 companies), verify:links 214/214,
      e2e smoke (with navigation-block check, proven against the old rule), packaged x64 app, signatures, fuses
- [x] Review section below
- [x] Set REPO_URL (src/shared/project.ts): https://github.com/jordanpritchard/distill
- [x] Publish to GitHub, tag v1.0.0, watch CI

## 8. Website (distill-tool.com) — v1.0.1
- [x] docs/ download page (GitHub Pages, CNAME distill-tool.com), checked at desktop and phone sizes
- [x] Stable installer names (Distill-mac-arm64.dmg, Distill-mac-x64.dmg, Distill-Setup.exe) so the site's
      buttons always download the newest release
- [x] Domain added to the app's link allowlist; Website button in Settings → About; README + release notes
- [x] GitHub Pages on (main /docs, custom domain); DNS records added in Cloudflare (DNS only), verified with dig
- [x] HTTPS: certificate issued (distill-tool.com + www), enforced; http and www redirect to https://distill-tool.com
- [x] v1.0.1 released: Windows built by CI; GitHub's Mac runners (arm64 and Intel) were never assigned, so the
      Mac DMGs were built locally from the v1.0.1 tag, tested (packaged app, signatures, fuses) and uploaded
- [x] All three download buttons work; the downloaded x64 DMG is byte-identical to the tested local build
- [x] v1.0.2: installer disk named plain "Distill"; own DMG background with the Read Me fully visible
- [x] Decide on Apple Developer Program: yes (account exists); Windows signing later

## 9. Mac signing + notarization — v1.0.3
- [x] Signing key + certificate request made on this Mac (key never leaves it)
- [x] Developer ID Application certificate issued (user, developer.apple.com) and installed in the login keychain;
      test signature OK, "Always Allow" given, re-sign proved no prompt
- [x] Notarization credentials saved as keychain profile `distill-notary` (validated by Apple)
- [x] electron-builder: Developer ID signing, hardened runtime, notarize; entitlements = allow-jit only (Electron's
      own default for app/renderer/GPU)
- [x] Build without a certificate checked: unsigned (documented `-c.mac.identity=-` fallback verified, ad-hoc valid)
- [x] CI builds Windows only and no longer publishes; scripts/release-mac.sh builds, signs, notarizes, checks
      (codesign, hardened runtime, stapler, spctl on the app inside each DMG), runs the packaged test, uploads,
      waits for CI's files, publishes, checks the download links
- [x] README, website and release notes: Mac first launch is now one "Open" click
- [x] v1.0.3 released (2026-12-23 19:51Z, latest): both DMGs notarized + stapled; spctl "accepted, source=Notarized
      Developer ID" on both; syspolicy_check "ready for distribution" on a quarantined copy; packaged test passes on
      the signed x64 build; 3 download links 206; downloaded x64 DMG identical to the tested one
- [x] release-mac.sh fix: `tool | grep -q` under pipefail failed falsely on arm64 (nothing was published); checks now
      read saved output; fixed check passes on 1.0.3 and rejects the unsigned 1.0.2 DMG

## Review

**What was built.** Distill 1.0.0: an Electron app (Mac DMGs arm64 + x64, Windows installer via CI) that shows
SEC 10-K/10-Q numbers exactly as filed, each with a 📎 to its filing, plus every EDGAR filing for the company.
An AI (the user's key, one hard-coded model per provider) only chooses what to look up; it never writes a number.

**Proof.**
- Unit tests: 125/125 (limiter, pause, cache, timeouts, periods incl. 12/16-week quarters, flags, formatter,
  AI request shapes per provider, hostile plans, interpretation number check, CSV guard, settings safety).
- Live verbatim check: 957/957 displayed values equal the SEC source text (Apple, Microsoft, JPMorgan, Costco,
  Kroger, Alphabet), with a self-test that rejects an altered value or wrong filing. No revenue or net income
  cell is "Not reported" for any of the six.
- Live link check: 214/214 📎 links return HTTP 200 from sec.gov.
- E2E (dev build, live SEC) and packaged x64 app (CDP) pass; codesign valid (ad-hoc); fuses as configured.
- Lint: 0 errors, 0 warnings. Typecheck clean. `npm audit --omit=dev`: 0 vulnerabilities.

**Independent review — findings and fixes.**
1. 12/16-week quarters (Costco, Kroger) showed "Not reported" → quarter start detected per filing; odd lengths
   flagged. 2. AI-typed item names / form types could reach the screen → only recognised values are shown.
3. Interpretation number check missed other scripts and number words → `\p{N}` + number/proportion words.
4. Accented names broke the SEC header → ASCII name ("José" → "Jose"), other scripts refused with a clear message.
5. REPO_URL / links → set at publish. 6. Any `file://` navigation allowed (dropped file replaced the app) → all
navigation blocked; IPC accepted only from the main frame. 7. Several values for one period in one filing
(share classes) → "more than one number" flag, others listed verbatim. 8. No SEC/Gemini timeout → 3-minute
SEC limit covering the body; Gemini 120 s. 9. Interpretation failure lost the table → table kept, reason shown.
10. Provider errors (Azure 404, Gemini 429, OpenAI 403 country, xAI 403 credit) → mapped plainly; xAI URL checked
against xAI's docs (correct as is). 11. Bad replies were cached → parsed before saving; damaged saved copies
ignored. 12. Races (evicted company, duplicate downloads) → transparent reload, shared in-flight downloads.
13. README claims → reworded or made true (pause survives restarts; Refresh ≤ once per 10 min). 14. Settings
written in place → temp file + rename, saves serialised, damaged file kept aside.
Small: column cap stated in "What the AI chose"; foreign filers get a clear Ask message; settings buttons show
errors.

**Known limits (stated to the user).** Windows is verified only through CI. The arm64 Mac build can't run on
this Intel Mac. Model IDs come from each provider's docs but are untested live without keys. Not code-signed with
paid certificates, so first launch needs "Open Anyway" (Mac) / "Run anyway" (Windows).

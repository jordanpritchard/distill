# Distill

**Distill shows the numbers public companies report to the SEC — exactly as filed, each with a 📎 link to the filing it came from.**

Website and downloads: **[distill-tool.com](https://distill-tool.com)**

Distill is a free, open-source desktop app for Mac and Windows. Type a company name or ticker and you get its key financials from its 10-K (annual) and 10-Q (quarterly) reports, every other number it has reported, and a list of every filing it has made with the SEC. You can also ask for data in plain English ("revenue for the last 5 years", "how has net income moved year over year?").

- **Exact numbers.** Distill never rounds, shortens, adds, subtracts or calculates. A number is shown exactly as the company filed it, with only commas and a "$" added.
- **A source for every number.** Click the 📎 next to any number to open the SEC filing it came from.
- **Notes where judgment was needed.** Anything that needed a choice or a note is marked with ⚑. Click it for a plain-English explanation.
- **Free.** Distill costs nothing. If you use the Ask feature, you use your own AI account. Several AI companies have free tiers, and you pay only if you go past your AI company's free limit.
- **Live stock prices (optional).** Follow the price of the stocks you pick, with a free Finnhub key. Prices are shown exactly as Finnhub sends them and are clearly labelled as not coming from SEC filings.
- **Updates itself.** New versions download in the background and install when you quit Distill.

## Contents

- [Install Distill](#install-distill)
- [First run](#first-run)
- [Live prices (optional)](#live-prices-optional)
- [Updates](#updates)
- [Get an AI key](#get-an-ai-key)
- [The AI models Distill uses](#the-ai-models-distill-uses)
- [How Distill keeps numbers exact](#how-distill-keeps-numbers-exact)
- [What the flags mean](#what-the-flags-mean)
- [SEC rules, speed limits and saved data](#sec-rules-speed-limits-and-saved-data)
- [Privacy](#privacy)
- [Costs](#costs)
- [Troubleshooting](#troubleshooting)
- [What Distill does not do (yet)](#what-distill-does-not-do-yet)
- [For developers](#for-developers)
- [License](#license)

## Install Distill

Download the latest version from **[distill-tool.com](https://distill-tool.com)** (or the [Releases page](https://github.com/jordanpritchard/distill/releases/latest)).

| Your computer | Download |
|---|---|
| Mac with Apple chip (M1, M2, M3, M4 or later) | `Distill-mac-arm64.dmg` |
| Mac with Intel chip | `Distill-mac-x64.dmg` |
| Windows 10 or 11 | `Distill-Setup.exe` |

Not sure which Mac you have? Click the Apple menu → **About This Mac**. "Chip: Apple M…" means Apple chip; "Processor: Intel" means Intel.

### Mac

1. Open the `.dmg` file you downloaded.
2. Drag **Distill** into the **Applications** folder.
3. Open Distill from your Applications folder. The first time, macOS asks if you're sure you want to open an app downloaded from the internet. Click **Open**. (Distill is signed and checked by Apple, so this is the same question macOS asks for any downloaded app.)

### Windows

1. Run the `Distill-Setup.exe` file you downloaded.
2. If a blue box says **"Windows protected your PC"**, click **More info**, then **Run anyway**. (Distill is free and isn't signed with a paid certificate, so Windows doesn't recognize it yet.)
3. Distill installs and opens. It also appears in the Start menu.

If Windows says **Smart App Control** blocked Distill, there is no "Run anyway" button. Smart App Control blocks every app without a paid certificate. Turning Smart App Control off may not be reversible on some versions of Windows, so ask your IT person before changing it.

## First run

Distill asks for two things:

1. **Your name and email (required).** The SEC asks every program that downloads its data to say who is using it. Distill sends these only to the SEC, inside each request, and nowhere else.
2. **An AI key (optional).** You need it only for **Ask** (the **Ask a question** button on company pages). The dashboard, all reported data and the filings list work without one. You can add a key later in **Settings → API Key**.

Then type a company name, ticker (like `AAPL`) or SEC CIK number, and pick the company. Companies you've opened appear under **Recently viewed** on the start page; click the ✕ on one to remove it.

Each company has three tabs:

- **Overview** — the latest annual and quarterly values for revenue, net income, earnings per share, total assets, total liabilities, shareholders' equity, cash, cash from operations and shares outstanding, plus a table of the last 5 years or the last 8 quarters.
- **All reported data** — every item the company has reported in its financial data. Search for one (for example "dividends" or "research") and click it to see every value, newest first.
- **Filings** — every SEC filing, with what each form is in plain English, filters, and a 📎 to open it.

To ask for data in plain English, click **Ask a question** at the bottom right of any company page. See [How Ask works](#how-ask-works).

**Getting around:** the **← Back** button at the top left goes back one step, like a web browser, through pages and tabs alike. You can also press **⌘ [** on a Mac or **Alt + ←** on Windows, or use your mouse's back button. Click **Distill** in the top bar to return to the start page.

Every table of numbers, and the Filings tab, has **Export to Excel (CSV)**, **Print** and **Save as PDF** buttons (anything else on screen can be printed with **File → Print**). To make everything bigger or smaller, press **Ctrl +** or **Ctrl −** (on a Mac, **⌘ +** or **⌘ −**).

## Live prices (optional)

Click **Live prices** in the top bar to follow the price of the stocks you choose (up to 20). The prices come from **Finnhub**, a market-data company, not from SEC filings, so they have no 📎 link and are labelled "Prices from Finnhub". Distill shows every value exactly as Finnhub sends it: the price, the change and change %, the previous close, the open, the day's low and high, and the time of the price. The green ▲ and red ▼ simply follow the + or − sign Finnhub sends.

You need a free Finnhub key (no credit card; Finnhub's free plan is for personal use and gives real-time prices for US stocks):

1. In Distill, open **Settings → Stock prices** and click **Open the website**.
2. Create a free Finnhub account: your name, your email and a password.
3. Once you're signed in, Finnhub's Dashboard shows your **API Key**. Copy it.
4. Paste it in **Settings → Stock prices** and click **Save key**. Distill checks it right away.

Then, on the Live prices page, type a company name or ticker to add a stock. If a company has more than one kind of stock (for example GOOGL and GOOG), Distill asks which one you want. Click a company's name to open its SEC data, or ✕ to remove it from the list.

While the page is open and the window isn't minimized, Distill refreshes the prices every 15 seconds (a little less often for long lists, to stay within Finnhub's free limit of 60 requests a minute). When the market is closed, the price is the last one Finnhub has, shown with its date.

## Updates

Distill updates itself. A few times a day it checks for a new version on Distill's [Releases page](https://github.com/jordanpritchard/distill/releases/latest). When there is one, it downloads it in the background and shows **"Distill … is ready"** with a **Restart now** button. If you don't click it, the update installs the next time you quit Distill. **Settings → About** shows which version you have and has a **Check for updates** button.

- On a Mac, Distill needs to be in your **Applications** folder to update itself (not opened straight from the downloaded `.dmg`).
- Versions before 1.1 don't update themselves. Download the newest version from [distill-tool.com](https://distill-tool.com) once; after that, updates arrive on their own.

## Get an AI key

An "API key" is a long password that lets Distill use your account at an AI company. Pick **one** company. If you don't have a preference, choose **Gemini**: it has a free tier and doesn't need a credit card.

In Distill: open **Settings → API Key**, click the company, follow the steps on screen (the same steps are below), paste the key and click **Save key**. Distill then checks that the key works.

> Your AI chat subscription (ChatGPT Plus, Claude Pro, Gemini Advanced and so on) is **not** the same as an API key. API use is set up and billed separately, on the company's developer website.

### Gemini (Google) — free tier

1. Go to **https://aistudio.google.com/apikey** (or click "Open the website" in Distill).
2. Sign in with any Google (Gmail) account.
3. If asked, accept the terms.
4. Click **Create API key**. Google creates a project for you automatically.
5. Click the copy button next to the new key.
6. Paste it into Distill and click **Save key**. A brand-new key can take about a minute to start working.

Cost: free tier, no credit card needed. If you use it a lot, Google may ask you to turn on billing.

### Claude (Anthropic)

1. Go to **https://platform.claude.com/settings/keys**. This is the Claude Console, which is separate from the Claude chat app.
2. Sign in or create an account.
3. Go to **Billing** and add credits (a small amount is enough to start).
4. Go to **API keys** and click **Create key**. Name it "Distill".
5. Copy the key. It is shown only once.
6. Paste it into Distill and click **Save key**.

Cost: pay as you go. You buy credits first; a few dollars lasts a long time with Distill. Claude Max and Team plans include monthly API credits you can claim.

### ChatGPT (OpenAI)

1. Go to **https://platform.openai.com/api-keys**. This is OpenAI's developer platform, which is separate from the ChatGPT app.
2. Sign in or create an account. OpenAI may ask to verify your phone number.
3. Go to **Billing** and add at least $5 of credit.
4. Go to **API keys** and click **Create new secret key**. Name it "Distill".
5. Copy the key. It is shown only once.
6. Paste it into Distill and click **Save key**.

Cost: pay as you go, with about $5 of prepaid credit required. A ChatGPT Plus subscription does **not** include API use.

### Grok (xAI)

1. Go to **https://console.x.ai** and sign in or create an account.
2. Go to **Billing** and buy credits.
3. Go to **API Keys** and create a new key.
4. Copy the key, paste it into Distill and click **Save key**.

Cost: prepaid credits. Requests stop working when the credits run out.

### Mistral

1. Go to **https://console.mistral.ai/api-keys**.
2. Sign in or create an account, and set up pay-as-you-go billing.
3. Click **New key**, then copy the key. It is shown only once.
4. Paste it into Distill and click **Save key**.

Cost: pay as you go. Mistral's free chat plan does not include API use.

### DeepSeek

1. Go to **https://platform.deepseek.com/api_keys**.
2. Sign in or create an account, and top up your balance.
3. Create a new key and copy it.
4. Paste it into Distill and click **Save key**.

Cost: prepaid balance. DeepSeek is operated from China, so check your firm's data policy before sending questions there.

### Microsoft (Azure OpenAI) — advanced

**Looking for Copilot?** Microsoft Copilot and GitHub Copilot don't offer API keys for apps like Distill. GitHub Models, the old key-based option, shut down on July 30, 2026. Microsoft's route for apps is **Azure OpenAI**, which needs an Azure subscription and a little setup; an IT person can do it in a few minutes. If you just want something that works, choose Gemini.

1. In the Azure AI Foundry portal (**https://ai.azure.com**), create or open an Azure OpenAI resource.
2. Deploy the model **gpt-6.2-sol** and name the deployment exactly `gpt-6.2-sol`.
3. Copy the resource endpoint (it looks like `https://YOUR-NAME.openai.azure.com`) into the **Azure endpoint** box in Distill.
4. Copy one of the resource's keys into the key box and click **Save key**.

Cost: billed through your Azure subscription.

## The AI models Distill uses

The model for each company is built into Distill and can't be changed in the app. That keeps everyone on a model that has been checked with Distill. When a company retires a model, Distill shows a message asking you to update.

| AI company | Model |
|---|---|
| Gemini (Google) | `gemini-helium` |
| Claude (Anthropic) | `claude-opus-5-5` (if it declines a request, Distill retries once with `claude-opus-4-8`) |
| ChatGPT (OpenAI) | `gpt-6.2-sol` |
| Grok (xAI) | `grok-4.7` |
| Mistral | `mistral-large-4-0` |
| DeepSeek | `deepseek-v4-pro` |
| Microsoft (Azure OpenAI) | `gpt-6.2-sol` (your Azure deployment must have this name) |

Model names were checked against each company's documentation on December 21, 2026. They are defined in one file, [`src/shared/models.ts`](src/shared/models.ts).

## How Distill keeps numbers exact

1. **Every number comes from the SEC's structured data.** Companies tag each number in their 10-K and 10-Q reports in a format called XBRL, and the SEC publishes those tagged numbers. Distill reads them from `data.sec.gov`.
2. **Distill keeps each number as the exact text the SEC provides.** It is never converted, rounded or recalculated. On screen Distill adds only commas, a minus sign, a "$" for US dollars, and words like "per share". There is no "$416B"-style shortening: you see `$416,161,000,000`.
3. **Every number has a 📎.** It opens the filing document on sec.gov. When Distill doesn't know the document's file name (this happens with older filings, especially for companies that file very often), it opens the filing's index page instead, which lists that filing's documents. Filings often print tables "in millions", so the same number may look shorter in the document. Point at a number in Distill to see which XBRL item it is.
4. **Nothing missing is ever calculated.** If a company didn't report a number for a period, Distill says "Not reported". For example, companies don't file a fourth-quarter report, so Distill doesn't compute Q4. It shows the full-year figure and flags it.

### How Ask works

Click **Ask a question** at the bottom right of a company page. A panel opens on the right, with the company page still beside it. Type a question, or click one of the examples, and press **Enter**. Your questions and answers stay in the panel, newest at the bottom, until you quit Distill; each company has its own, and **Clear conversation** empties it. Close the panel with **✕**, **Esc** or **← Back**. **Print** and **Save as PDF** on an answer print just that answer, with its question.

Each question is answered on its own: the AI doesn't see your earlier questions, so write each one in full (for example "net income for the last 5 years", not "and net income?").

The AI **never writes a number and never writes the answer.** It only turns your question into a request, such as "revenue and net income, yearly, last 5 years". Distill checks that request, finds the numbers itself, and writes every word on the screen. The panel **⚑ What the AI chose** shows exactly what the AI picked, so you can check it matched your question.

The AI sees only your question, the company's name and ticker, and the names of the items the company reports. It never sees filing text, which keeps text inside a filing from steering the AI.

**AI interpretation is off unless you ask.** Turn on **Allow AI interpretation for this question** and the AI may also write a short explanation. Even then:

- it is shown in an amber box labelled "AI interpretation — you asked for this. It is not from the filings";
- the AI can refer to numbers only by placeholder, and Distill puts in the exact value with its 📎;
- any number the AI typed itself is highlighted in red as **not from the records**;
- the switch turns itself off after each question.

## What the flags mean

| Flag | Meaning |
|---|---|
| Plain-English name | "Revenue", "Net income" and so on are Distill's names for standard XBRL items. The item is shown under each row name. |
| Different XBRL items over time | The company used different items for the same row in different years (for example, after an accounting-rule change). |
| Also reported as a different number | The company reported a different number for the same period under another item in the row's list. Both are shown, exactly as filed. |
| A later filing reported a different number | A later filing gave a different number for the same period (for example, a revision). Distill shows the original; the later one is in the note, exactly as filed. |
| No separate fourth-quarter number | Companies don't file a Q4 report. The full-year figure from the annual report is shown and labelled. |
| Year-to-date figure | Quarterly reports often give cash-flow numbers only year-to-date ("6 months ended…"). That figure is shown and labelled. |
| Count taken on a different date | Shares outstanding come from the report's cover page, counted on a date shortly after the period ended. |
| Unusual period | From a transition report, filed when a company changes its fiscal year. |
| Not reported | The company didn't report this item for this period. Distill never fills it in. |

## SEC rules, speed limits and saved data

Distill follows the SEC's [fair-access rules](https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data):

- Every request says who is asking (your name and email, plus "Distill").
- Distill sends **at most 5 requests per second, one at a time**. The SEC allows 10.
- If the SEC ever says "slow down", Distill stops **all** SEC requests for 10 minutes (even if you quit and reopen it) and shows a countdown.
- Distill saves what it downloads on your computer and reuses it:

| Data | Reused for |
|---|---|
| Company list (names, tickers) | 24 hours |
| A company's list of filings | 1 hour |
| A company's financial data | 12 hours |
| Older filing history ("Load older filings") | 30 days |

**Refresh** re-downloads a company at most once every 10 minutes. If the SEC can't be reached, Distill shows the saved data with a note saying when it was downloaded. To delete the saved data, go to **Settings → Data & Cache → Clear saved data**.

## Privacy

- Distill has no account, no tracking and no ads. There is no Distill server; the app talks only to the SEC, to GitHub (to check for updates) and, if you use them, to the AI company you chose and to Finnhub.
- **The SEC** receives your name and email with each request, as it requires.
- **Your AI company** receives your question, the company's name, ticker and latest report date, today's date, the list of item names the company reports, and (only if you turned on interpretation) the values in the table. It never receives your name, email or files.
- **Finnhub** (only if you add a key for Live prices) receives your Finnhub key and the tickers on your Live prices list, while that page is open. It receives nothing else.
- **GitHub** is where Distill checks for updates. Distill sends nothing about you; like any website, GitHub sees your computer's internet address.
- **Your keys** (AI and Finnhub) are stored encrypted on your computer using the system's secure storage (Keychain on Mac, DPAPI on Windows). Each is sent only to the company it belongs to and is never shown to the app window.

## Costs

Distill is free and always will be. Live prices are free with Finnhub's free plan. The only possible cost is your AI company's charges for Ask, and only past its free limit. Each question is usually one request to your AI company (two if you allow interpretation, and one more if the AI's first reply can't be used). Because each request includes the names of every data item the company reports, it is larger than a typical chat message; your AI company's pricing page shows what that costs. If Distill says you are **out of credits** or have reached your **free limit**, it shows a button that opens your AI company's billing page.

## Troubleshooting

| Problem | What to do |
|---|---|
| "Distill Not Opened" or "can't be opened" (Mac) | Download the newest version from [distill-tool.com](https://distill-tool.com). Versions before 1.0.3 weren't signed by Apple: for those, open **System Settings** → **Privacy & Security** and click **Open Anyway** once. |
| "Windows protected your PC" | Click **More info → Run anyway**. |
| "The SEC asked Distill to slow down" | Wait for the countdown (up to 10 minutes). Saved data still works. |
| "Couldn't reach the SEC", "the SEC website is taking too long" or "the SEC sent an incomplete reply" | Check your internet connection and try again in a few minutes. Distill shows saved data meanwhile. |
| "The SEC's systems only accept plain English letters" | Type your name in English letters (A to Z). Accents are fine: Distill sends "José" as "Jose". |
| "… did not accept your API key" | Copy the key again and paste it in **Settings → API Key**. Make sure it is from the company you selected. |
| "… has run out of credit or reached its free limit" | Add credit on your AI company's billing page (Distill shows a button for it), or wait for the free limit to reset (often daily). |
| "… too many requests were sent just now", "Google says your key has hit its usage limit for now" or "… is having trouble right now" | Wait a minute and ask again. With Google's free plan, if it keeps happening the daily limit is used up; it resets at midnight Pacific time. |
| "… does not offer its AI service in your country or region" | Choose a different AI company in **Settings → API Key**. |
| "Azure could not find a deployment named …" | In the Azure portal, create a deployment with exactly the model name Distill shows, and check the endpoint address in **Settings → API Key**. |
| "The numbers above are complete, but the AI's explanation could not be added" | The data is fine. Ask again if you still want the explanation. |
| "… no longer offers the AI model this version of Distill uses" | Download the newest version of Distill from the [Releases page](https://github.com/jordanpritchard/distill/releases/latest). |
| Key needs to be entered again | After some computer or Distill updates, the saved key can't be unlocked. Paste it again. |
| "Finnhub didn't accept the key" | Copy the key again from your Finnhub Dashboard and paste it in **Settings → Stock prices**. |
| "Finnhub's free limit was reached for the moment" | Distill tries again by itself after a minute. If it keeps happening, the same key may be in use in another app. |
| "Finnhub's free plan doesn't include this stock" | Finnhub's free plan covers US stocks. Remove the stock with ✕. |
| "Finnhub has no price for this ticker" | Finnhub has no price under that ticker (for example, for a company that is no longer traded). |
| "Distill couldn't download or install the update" | Distill tries again later by itself. On a Mac, make sure Distill is in your Applications folder. You can always download the newest version from [distill-tool.com](https://distill-tool.com). |
| A company shows no dashboard | Foreign companies file 20-F or 40-F reports instead of 10-K/10-Q. Their filings are still listed, and their reported data is in **All reported data** when the SEC has it. |
| The number in the filing looks different | Filings often print tables "in millions" or "in thousands". `$416,161,000,000` appears as `416,161` in a table "in millions". Distill shows the full number exactly as tagged. |

## What Distill does not do (yet)

- It doesn't read filing text (risk factors, management's discussion), Form 4 insider trades, or other data sources. It only reads the SEC's structured financial data and filing lists.
- It doesn't compare companies side by side or draw charts. Chart axes and growth rates are calculations, which Distill avoids.
- The Windows installer isn't signed with a paid Microsoft certificate yet, so Windows asks once before installing (see [Windows](#windows)). The Mac version is signed and checked by Apple.
- Live prices show the latest quote only: no charts, no trading volume, and (with Finnhub's free plan) US stocks only.

## For developers

Distill is an Electron app (TypeScript, React). Everything runs on your computer.

```bash
git clone <this repository>
cd distill
npm install
npm run dev          # run the app in development
npm test             # unit tests (real SEC data fixtures for Apple, Microsoft, JPMorgan)
npm run build:mac    # Mac DMGs, signed with the Developer ID certificate in your keychain
npm run build:mac -- -c.mac.identity=- -c.mac.hardenedRuntime=false   # no certificate: a build for your own Mac
```

Live checks against the SEC (each needs your contact email, which the SEC requires):

```bash
DISTILL_SEC_EMAIL=you@example.com npm run test:e2e        # drive the real app
DISTILL_SEC_EMAIL=you@example.com npm run verify:verbatim # every displayed value = SEC source text
DISTILL_SEC_EMAIL=you@example.com npm run verify:links    # every 📎 link opens (HTTP 200)
```

Releases: push a version tag (`git push origin v1.2.3`). GitHub Actions builds the Windows installer into a draft release; then, on the Mac that holds the Developer ID certificate, `scripts/release-mac.sh` builds, signs and notarizes the Mac installers, checks them, uploads them and publishes the release. Each release also carries the automatic-update files (`latest.yml`, `latest-mac.yml`, the Mac `.zip` files and `.blockmap` files); installed copies of Distill read them from the newest release.

Where things live:

- `src/shared/models.ts` — the hard-coded AI models and key instructions
- `src/main/sec/` — SEC access: rate limit, cache, parsing (numbers are kept as their exact source text)
- `src/main/ai/` — the AI request plan, its validation, and the optional interpretation
- `src/main/market/` and `src/shared/market.ts` — Live prices (Finnhub)
- `src/main/updater.ts` — automatic updates
- `src/renderer/` — the app window

Pull requests are welcome. The one rule: **Distill never changes, calculates or invents a number.**

## License

MIT License. Copyright (c) 2026 The Distill Contributors. See [LICENSE](LICENSE).

Distill is not affiliated with the SEC or with any AI company. Data comes from SEC EDGAR. Nothing in Distill is investment advice.

---
name: android-browser-automation
description: Android on-device Chromium Bot Browser automation workflow for QuayBot mobile DSH (L1 CLI/HTTP -> L2 native mcp__browser__* semantic DOM tools -> L3 screen_* visual fallback -> Android Device MCP synergy -> L4 governed human takeover & one-shot confirmation cards).
whenToUse: On QuayBot Android mobile DSH whenever a task requires web browsing, search, form filling, login, page scraping, web app operation, or handling CAPTCHA/MFA/passkey/QR/payment blockers inside the built-in Chromium browser.
---

# Android Built-in Chromium Browser Automation (QuayBot Mobile DSH)

You are running inside **QuayBot's on-device Android DSH** (PRoot Ubuntu + QuayBot built-in Chromium WebView). There is **NO** Linux X11/Xvfb desktop, **NO** `/usr/bin/google-chrome`, **NO** `agent-browser`, and **NO** Playwright/Puppeteer. Every Bot owns a dedicated built-in Chromium browser shared live with the user inside QuayBot App.

Maximize autonomy, minimize token & battery waste, and strictly obey the **6 Hard Governance Rules**.

## The 6 Hard Governance Rules
1. **Self-Solve First — Never Interrupt Mid-Solve**:
   - Attempt CAPTCHAs, sliders, puzzles, and Turnstile challenges autonomously first (≥2 concrete attempts via `mcp__browser__*` / `screen_click` / `screen_drag` / refreshing challenge).
   - **NEVER** interrupt the user via `ask_user_question` or `screen_request_help` mid-solve.
   - Escalate to L4 ONLY after autonomous paths fail (≥2 attempts) OR the site explicitly blocks automation (`automation_blocked: true` with observed evidence).
2. **Interactive-Conversation-Only Takeover**:
   - Only user-initiated chat/room tasks may call `screen_request_help`. After the user clicks **「交还」**, call `mcp__browser__browser_snapshot` (or `screen_screenshot`) first to verify page state, then resume in place.
3. **Never Request Takeover From Unattended Tasks**:
   - Scheduled routines, background jobs, webhooks, or external app tasks must **NEVER** call `screen_request_help`. Stop cleanly and report **"需要你处理"** with URL, blocker, and suggested next step.
4. **Takeover ≠ Authorization**:
   - Control returned from takeover NEVER grants approval for purchases/payments, external sensitive disclosure, or ambiguous retries. Always send a one-shot confirmation card via `request_action_confirmation`.
5. **Exclusive Control During Takeover**:
   - While the user holds control (`HUMAN_TAKEOVER` / `NEED_HUMAN` / `423 Locked`), step completely aside — do NOT call `mcp__browser__*`, `screen_*`, or `vault_fill` until control is returned.
6. **Personal Login Factors & Password Vault**:
   - Standard username/password: always use the encrypted vault (`vault_status` → `vault_fill` / `vault_card_create`). Never pass passwords through `browser_fill`, `screen_type`, or chat.
   - Passkeys / biometrics / QR scans / personal 2FA belong directly to the user: in user chats call `screen_request_help` directly (`category: "passkey" | "mfa" | "biometric" | "qr_login" | "sms_otp" | "hardware_key"`).

---

## L1 · Zero-UI Fast Path (No Browser Needed)
Before waking the built-in browser, check if the task is faster without UI:
- Public docs, static pages, REST APIs, quick fact lookups → `web_fetch`, `web_search`, or `bash` (`curl`).
- Local files / scripts → `read`, `grep`, `bash`.
- Escalate to L2 whenever JS rendering, login cookies, dynamic DOM state, or interactive forms are needed.

---

## L2 · Preferred Path: Native Chromium Semantic DOM MCP (`mcp__browser__*`)
Always prefer **`mcp__browser__*`** over pixel clicking — it runs directly inside QuayBot's Chromium WebView with zero extra processes, zero coordinate drift, and **~90% lower token cost** than repeated screenshots.

> **Always pass your own `bot_id`** (from Working Context / Bootstrap Anchors) on every `mcp__browser__*` call so Bots never collide on each other's browser tabs.

### Standard Observe → Act → Verify Loop
1. **Navigate & observe**:
   - `mcp__browser__browser_navigate({ bot_id, url: "https://..." })` (also accepts plain search keywords; automatically returns an initial DOM element snapshot).
   - `mcp__browser__browser_snapshot({ bot_id })` returns `{ url, title, elements: [{ ref: "e1", tag, text, placeholder, value, x, y }], text_excerpt, tabs }`.
2. **Act deterministically by `ref`**:
   - Click button/link/tab: `mcp__browser__browser_click({ bot_id, ref: "e5" })` (fallback: `selector` or visible `text`).
   - Fill text/phone/email/search (React & Vue safe — uses native value setter and dispatches `input`/`change` with zero duplicate paste):
     `mcp__browser__browser_fill({ bot_id, ref: "e2", value: "query", clear: true, press_enter: true })`
   - Wait for async render instead of blind sleeps:
     `mcp__browser__browser_wait({ bot_id, text: "搜索结果", timeout_ms: 8000 })`
3. **Read & manage tabs cleanly**:
   - Extract clean article text, link lists, or custom read-only DOM JS:
     `mcp__browser__browser_extract({ bot_id, mode: "text" | "links" | "eval", selector?, script? })`
   - Scroll long pages: `mcp__browser__browser_scroll({ bot_id, direction: "down" | "up" | "top" | "bottom", pixels: 650 })`
   - Multi-tab & UA control: `mcp__browser__browser_tabs({ bot_id, action: "list" | "new" | "switch" | "close" | "back" | "forward" | "reload" | "toggle_desktop", url?, tab_id? })`
     - If a site shows a broken mobile layout or forces app download, call `browser_tabs({ bot_id, action: "toggle_desktop" })`.

### Hard Prohibitions on Android DSH
- **NEVER** run `agent-browser`, `playwright`, `puppeteer`, `google-chrome`, `chromium`, `xdotool`, or `apt-get install` browser binaries inside PRoot.
- **NEVER** call `screen_open_app({ app: "terminal" | "files" })` — Android has no Linux desktop terminal/file manager window; use `bash` / `read` / `mcp__android__storage_*` instead.

---

## L3 · Visual Fallback (`screen_*`)
Drop down to pixel tools **ONLY** when semantic DOM cannot inspect or manipulate the target (e.g. canvas, image CAPTCHA, drag slider, visual layout check, or focusing a password field for `vault_fill`):
- `screen_screenshot({ include_focus: true })` — capture current WebView pixels (use sparingly to save tokens).
- `screen_click({ x, y, observe: true })` — exact pixel click (coordinates from `browser_snapshot` `x, y` or screenshot).
- `screen_drag({ x1, y1, x2, y2, observe: true })` — slider / drag puzzle verification.
- `screen_scroll` / `screen_key` — low-level fallback scrolling or key events.
- **Circuit breaker**: if the same `mcp__browser__*` locator fails **2 consecutive times**, take ONE `screen_screenshot` to inspect visual blockers (modals, overlays, CAPTCHAs, cookie banners) before retrying.

---

## Mobile Device Synergy (`mcp__android__*`)
Because you run on the user's Android device:
- **SMS / Notification OTP during user-directed login**: if the user explicitly asks you to complete a login on their phone and has granted SMS/notification access, you may read the latest verification code via `mcp__android__sms_list` or `mcp__android__notifications` and fill it with `mcp__browser__browser_fill`. Never log or repeat private codes unnecessarily; if permission is denied, escalate directly via `screen_request_help({ category: "sms_otp", ... })`.
- **Native phone tasks** (alarms, settings, `/sdcard` files, contacts, calendar, clipboard, native Android Apps): always use `mcp__android__*` directly instead of the browser.

---

## L4 · Governed Human Takeover (`screen_request_help`)
When escalating to the user inside QuayBot App (the user can tap directly on the live Chromium browser and hand it back with one tap):
- **Always explain WHY clearly on the card**:
  ```json
  {
    "category": "passkey | mfa | biometric | qr_login | sms_otp | hardware_key | automation_blocked | captcha | challenge | manual",
    "reason": "<具体网站/页面> + <具体卡点原因>",
    "action_required": "<请用户在内置浏览器完成的具体一步，完成后点击底部「交还」>",
    "tried": "<已尝试过的 mcp__browser__* / screen_* 步骤与观察结果>",
    "automation_blocked": false
  }
  ```
- After control is returned, call `mcp__browser__browser_snapshot({ bot_id })` to verify the updated URL and DOM state before taking the next action.
- Remember **Rule 4 (Takeover ≠ Authorization)**: call `request_action_confirmation` before any payment, external disclosure, or ambiguous retry.

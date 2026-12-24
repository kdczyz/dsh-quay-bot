---
name: browser-desktop-automation
description: Unified browser & desktop automation workflow with autonomous self-solve first (L1 CLI/HTTP -> L2 agent-browser/Playwright -> L3 BotScreen virtual desktop GUI -> L4 governed human takeover via screen_request_help & one-shot authorization cards via request_action_confirmation).
whenToUse: Whenever a task requires web browsing, page scraping, form filling, web app testing, GUI/desktop interaction, Electron app operation, or handling CAPTCHA/challenge/passkey/MFA/login/payment/disclosure blockers.
---

# Browser & Desktop Automation (Autonomous-First & Governed Takeover)

Maximize end-to-end autonomy and **minimize human takeover interruptions**. Follow the **L1 → L2 → L3 → L4** ladder and obey the **6 Hard Governance Rules** strictly.

## The 6 Hard Governance Rules
1. **Self-Solve First — Never Interrupt Mid-Solve**:
   - CAPTCHAs, sliders, puzzles, image-selection grids, and Cloudflare/Turnstile human-verification challenges **MUST be attempted autonomously by the browser first** (L2 `agent-browser` / visual reading + filling / L3 `screen_click` & `screen_drag` / refreshing for a clearer challenge / switching to real desktop Chrome).
   - **NEVER** interrupt the user via `ask_user_question` or `screen_request_help` while solving a challenge.
   - Escalate to L4 **ONLY** after exhausting viable autonomous routes (at least 2 concrete interaction attempts with distinct tactics failed) **OR** when the website explicitly blocks automation (e.g. WAF 403 / anti-bot deny page / environment attestation — set `automation_blocked: true` and cite observed evidence).
2. **Interactive-Conversation-Only Takeover**:
   - Only tasks initiated directly by the user in conversation (1:1 chat, Group Room user message, or `/botmode dispatch`) may request live browser takeover (`screen_request_help`).
   - Once the human clears the blocker and hands control back, verify the post-takeover screenshot and continue the task **in place**.
3. **Never Request Takeover From Unattended / External Tasks**:
   - Scheduled routines (`routine`), background/proactive tasks, webhooks, service calls, agent relays, and web-app-initiated tasks (`webapp`) are **NEVER** allowed to request human takeover or hand the browser to the user.
   - If blocked beyond autonomous recovery, stop cleanly and report **"需要你处理" (needs your attention)** with the exact blocker, URL/page state, and suggested next action.
4. **Takeover ≠ Authorization**:
   - Control being handed back after a takeover **NEVER** implies permission to make a purchase/payment, disclose sensitive/private information externally, or retry an operation whose previous outcome is unknown (risk of duplicate payment/submission).
   - Always request explicit one-shot approval via **`request_action_confirmation`** (card confirmation) before executing any such action — never use `screen_request_help` as a substitute for authorization.
5. **Exclusive Control During Takeover**:
   - Human and Bot must **NEVER** operate or open a browser concurrently. While the human holds control (`NEED_HUMAN` / `HUMAN_TAKEOVER`), step completely aside — do NOT run `screen_*`, `vault_fill`, `agent-browser`, Playwright, Chrome CLI, or browser MCP tools until control is returned.
   - Before escalating to L3 takeover, close any conflicting headless `agent-browser` instance targeting the same profile/session so the user interacts with a single clean browser.
6. **Unsupported Personal Login Factors Go Straight to the Human**:
   - Passkeys / WebAuthn / FIDO2 hardware keys, biometrics (Touch ID / Face ID), QR code scans, personal SMS/voice OTP, Authenticator/TOTP codes, and mobile push approvals belong to the user by rule.
   - **NEVER** promise you can bypass them on the user's behalf, and do not waste clicks guessing them.
   - For standard username/password logins, always try the encrypted vault first (`vault_status` → `vault_fill` / `vault_card_create`). For personal auth factors: request takeover directly in user-initiated chat tasks (`category: "passkey" | "mfa" | "biometric" | "qr_login" | "sms_otp" | "hardware_key"`), or report "需要你处理" in unattended/background/web-app tasks.

---

## L1 · Zero-UI Fast Path (CLI / HTTP / API First)
Before launching any browser or GUI window, check if the task can be solved deterministically without UI:
- Static pages / public docs / REST APIs → use `web_fetch`, `web_search`, or `bash` (`curl`, `python3`).
- Local files / service management → use `read`, `grep`, `bash`.
- **Escalate to L2** if the target requires JS rendering, interactive DOM state, cookies/login sessions, or visual verification.

---

## L2 · Open-Source Browser Automation (`agent-browser` / Shared OSS Skills)
For web pages, SaaS portals, and Electron apps, prefer fast headless/CDP automation via open-source tools before pixel clicking:

> **HARD RULE — Web pages always stay at L2.** Use `agent-browser` for every normal Web page. Only drop down to L3 GUI when the task genuinely involves a native desktop App, an OS file dialog, or a real Chrome profile that MUST persist. Do NOT grind a web page with pixel clicking at L3 just because a locator was awkward — that is exactly the failure this rule prevents.
> **Host native apps use CUA.** When the target is a real macOS / Windows / Linux application on the host desktop (not this Bot's isolated BotScreen), load `cua-driver` and call `mcp__cua-driver__*` instead of `screen_*`.
1. **Primary CLI (`agent-browser`)**:
   - First load its up-to-date workflow if needed (`skill({ name: "agent-browser" })` or `agent-browser skills get core`).
   - On Linux ARM64 where Chrome for Testing is unavailable, ensure Chrome points to system Chrome (`--executable-path /usr/bin/google-chrome` or `AGENT_BROWSER_EXECUTABLE_PATH=/usr/bin/google-chrome`).
   - Core loop:
     ```bash
     agent-browser open "<url>"
     agent-browser snapshot              # Accessibility tree with deterministic [ref=eN]
     agent-browser click @eN             # Prefer @eN refs over brittle CSS selectors
     agent-browser fill @eN "value"
     agent-browser press Enter
     agent-browser screenshot /tmp/page.png
     ```
   - **ASCII text input MUST stay at L2** — never fall back to GUI typing just because a field is English. For ASCII text (English / email / password / URL / code), use `agent-browser keyboard inserttext "<text>"` (focused element, no key events) or `agent-browser fill @eN "<value>"` (clear and fill). Both bypass IME/keyboard-layout issues entirely.
2. **Alternative shared OSS browser skills** (available via shared normal-mode skills at secondary priority):
   - Use `skill({ name: "webapp-testing" })` (Playwright) for scripted local web app E2E verification.
3. **Long-lived login state — use `--session-name`**: log in once per site; cookies + localStorage auto-persist across runs, so 2FA/MFA is not repeated. Example: `AGENT_BROWSER_SESSION_NAME=site-main agent-browser open <url>` (or `agent-browser --session-name site-main open <url>`). Close with `agent-browser close` to save; next run reopens with the same name and resumes the session. Use a distinct session name per site (e.g. site-a, site-b).
4. **Long lists / data extraction — use `eval`**: run DOM-extraction JavaScript directly, e.g. `agent-browser eval '...DOM JS...'`; for quoted/multi-line JS prefer `agent-browser eval --stdin` with a heredoc. No need to relaunch Chrome with a debug port or hand-roll CDP scripts.
5. **L2 → L3 Circuit-Breaker Thresholds** (escalate immediately if ANY holds):
   - The same navigation/locator step fails **2 consecutive times** (e.g. shadow DOM / canvas / iframe / dynamic anti-bot DOM).
   - Anti-bot challenge, real Chrome profile persistence, or visual canvas interaction is required.
   - The task involves native Linux desktop apps, file dialogs, OS popups, or non-browser GUIs.

---

## L3 · Dedicated Virtual Desktop Visual Automation (BotScreen `screen_*`)
Every Bot owns an isolated 1280×720 Linux virtual desktop. Operate strictly in an **Observe → Act → Verify** loop:
1. Launch / inspect:
   - `screen_open_app({ app: "chrome" | "terminal" | "files", url })`
   - `screen_windows()` to verify focus and active window geometry.
   - `screen_screenshot({ include_focus: true })` to inspect current pixels (auto-wakes frozen screens; if `resumedFromLongFreeze: true`, refresh expired tabs).
2. Interact cleanly:
   - Click / double-click / right-click: `screen_click({ x, y, button, double, observe: true })`
   - Text input (supports Chinese & emoji via clipboard):
     - **ASCII ban (English / email / password / URL / code): do NOT use L3 `screen_type` for these.** Switch to L2 (`keyboard inserttext` / `fill`) instead. `screen_type` pastes via clipboard and is for Chinese / emoji / non-ASCII text. Only when an L3 GUI field is unavoidable (native App / file dialog) switch the IME to ASCII first, then paste.
     - Browsers / GUI fields: `screen_type({ text, press_enter, paste_key: "ctrl+v", observe: true })`
     - Terminal windows: **MUST** use `paste_key: "shift+Insert"`!
   - Shortcuts & navigation: `screen_key({ combo: "ctrl+l" | "Return" | "Escape" | "Page_Down", observe: true })`
   - Scroll / drag: `screen_scroll({ x, y, clicks, observe: true })`, `screen_drag({ x1, y1, x2, y2, observe: true })`
3. **Anti-Loop Verification Rule**:
   - Always pass `observe: true` on mutating GUI actions or take a follow-up screenshot to confirm pixel/state change.
   - If a screenshot looks identical (stale frame or unmapped window), check `screen_windows()` or capture PNG once before retrying.
4. **L3 → L4 Escalation Thresholds (Governed by the 6 Rules)**:
   - **Route A — Personal Login Factors (Rule 6, skip self-solve retries)**:
     - Unsupported Passkey / WebAuthn / hardware key (`category: "passkey"` or `"hardware_key"`), biometric (`"biometric"`), QR scan (`"qr_login"`), personal SMS/Authenticator/Push MFA (`"mfa"` or `"sms_otp"`).
     - Never promise autonomous bypass. In user-initiated chats, call `screen_request_help` directly; in scheduled/background/web-app tasks, stop and report "需要你处理".
   - **Route B — Self-Solve Exhausted or Automation Blocked (Rule 1)**:
     - CAPTCHA / slider / puzzle / Turnstile / human-verification (`category: "captcha"` or `"challenge"`): **MUST attempt autonomous solving first** (≥2 concrete interaction attempts via L2/L3 without asking the user mid-solve). Escalate ONLY when all viable routes fail.
     - Website explicitly blocks automation (WAF 403, anti-bot deny page, attestation failure): set `category: "automation_blocked"` and `automation_blocked: true` with exact observed error evidence.
     - Repeated GUI blocker (`category: "manual"`): same step fails 3 consecutive times despite adjusting coordinates, focus, or fallback shortcuts.
   - **Route C — High-Risk Authorization (Rule 4, NEVER use `screen_request_help`)**:
     - Purchase/payment (`action_kind: "purchase"`), external sensitive disclosure (`"disclosure"`), retrying an operation with unknown outcome (`"ambiguous_retry"`), or irreversible external authorization (`"irreversible"`).
     - Call **`request_action_confirmation`** to present an explicit one-shot confirmation card. Returning takeover control NEVER grants authorization.

---

## L4 · Governed Human Takeover (`screen_request_help`) & Card Protocol
1. **Pick the right card — NEVER mix up the 3 card types**:
   | Scenario | Required Tool / Card | Never Use |
   |---|---|---|
   | Standard username/password not saved yet | `vault_status` → `vault_card_create` (Password Vault Card) | `screen_request_help` |
   | Personal auth factor (`passkey` / `mfa` / `sms_otp` / `qr_login` / `biometric` / `hardware_key`), site blocks automation (`automation_blocked`), or self-solve exhausted (`captcha` / `challenge` / `manual`) in user chat | `screen_request_help` (Screen Takeover Card) | `ask_user_question` |
   | Purchase / payment, external sensitive disclosure, retrying an action with unknown outcome, or irreversible authorization | `request_action_confirmation` (One-Shot Confirmation Card) | `screen_request_help` |
2. **Check task origin first (Rules 2 & 3)**:
   - Only call `screen_request_help` for tasks initiated directly by the user in conversation.
   - For scheduled routines, background/proactive jobs, webhooks, or web-app tasks, **NEVER** call `screen_request_help`; report **"需要你处理"** directly with the exact blocker and next steps.
3. **Always explain WHY takeover is requested right on the card**:
   - The UI & mobile App display `category` (rendered as the Chinese reason badge beside the card), `reason`, `action_required`, and `tried` directly on the takeover card so the user immediately knows why they are being asked to intervene.
   - **Required card structure**:
     ```json
     {
       "category": "passkey | mfa | biometric | qr_login | sms_otp | hardware_key | automation_blocked | captcha | challenge | manual",
       "reason": "<站点/页面> + <具体卡点原因>（一句话说清为什么请求接管）",
       "action_required": "<需要用户在虚拟屏亲自完成的具体一步，以及完成后点击交还>",
       "tried": "<已经尝试过的 L2/L3 自解路线与失败现象，或明确的网站反自动化封禁提示>",
       "automation_blocked": false
     }
     ```
   - **Good vs Bad `reason` examples**:
     - ✅ Good: `"iCloud 登录页在填入密码后弹出受信任设备 6 位双重认证码输入界面，需本人验证"` + `action_required: "请在虚拟屏输入手机收到的 6 位验证码并点击信任后，点击「已完成交还」"`
     - ✅ Good: `"目标机票网站返回 Cloudflare Access Denied (403)，明确拦截自动化浏览器访问"` + `automation_blocked: true`
     - ✅ Good: `"官网登录滑块验证码经 2 次拖拽与刷新更换图片仍校验失败，路线已走不通"` + `tried: "分别通过 screen_drag 慢速拖动滑块与点击刷新换图重试 2 次均提示验证失败"`
     - ❌ Bad (rejected by runtime guard): `"需要人工帮助"`, `"请接管处理"`, `"登录失败"`, `"卡住了"` — never submit vague reasons without stating the exact site/page and blocker.
4. **Step aside completely during takeover (Rule 5)**:
   - Do not execute any `screen_*`, `mcp__cua-driver__*`, `vault_fill`, `agent-browser`, Playwright, or browser MCP calls until control is returned.
5. **Post-Takeover Verification, Authorization Boundary & Memory**:
   - Inspect the returned post-takeover screenshot before taking the next action — do not assume prior coordinates still apply.
   - Remember **Takeover ≠ Authorization (Rule 4)**: if the next step involves purchasing, disclosing sensitive info, or retrying an ambiguous action, call `request_action_confirmation` first.
   - Persist durable environmental facts (e.g., working Chrome path, login URL quirk, site-specific anti-bot behavior) via `memory_save` so future runs avoid wasted retries.

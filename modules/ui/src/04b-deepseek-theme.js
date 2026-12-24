const DS_THEME_CSS = `
      /* ================= Bot Mode: Cue-inspired Messenger Layout (light + dark) =================
         All colors go through --bm-* tokens. Light is the default; DSH dark theme
         (body[data-ds-dark-theme]) swaps the token set, so layout rules stay theme-agnostic. */
      .bm-page-split {
        /* ---- Light tokens (default) ---- */
        --bm-bg: #ffffff;
        --bm-rail-bg: #f4f4f6;
        --bm-tabbar-bg: #f7f7f9;
        --bm-surface: #f7f7f9;
        --bm-surface-2: #f3f3f6;
        --bm-surface-3: #e9e9ee;
        --bm-input-bg: #ffffff;
        --bm-composer-bg: #ffffff;
        --bm-menu-bg: #ffffff;
        --bm-card-bg: #f7f7f9;
        --bm-cta-bg: #f7f7f9;
        --bm-cta-hover: #efeff3;
        --bm-active: #e4e4ea;
        --bm-active-tile: #ffffff;
        --bm-active-tile-shadow: 0 1px 3px rgba(15, 23, 42, 0.08), inset 0 0 0 1px rgba(0, 0, 0, 0.06);
        --bm-border: rgba(0, 0, 0, 0.07);
        --bm-border-strong: rgba(0, 0, 0, 0.12);
        --bm-border-hover: rgba(0, 0, 0, 0.2);
        --bm-hover: rgba(0, 0, 0, 0.045);
        --bm-hover-strong: rgba(0, 0, 0, 0.07);
        --bm-text: #18181b;
        --bm-text-2: #3f3f46;
        --bm-text-3: #71717a;
        --bm-text-4: #a1a1aa;
        --bm-icon: #71717a;
        --bm-bubble-user: #e8edf8;
        --bm-bubble-user-text: #18181b;
        --bm-bubble-bot: #f2f2f5;
        --bm-bubble-bot-text: #1f1f23;
        --bm-bubble-ring: rgba(0, 0, 0, 0.035);
        --bm-code-bg: #f7f7f9;
        --bm-inline-code-bg: rgba(0, 0, 0, 0.055);
        --bm-link: #2563eb;
        --bm-primary-bg: #18181b;
        --bm-primary-fg: #ffffff;
        --bm-primary-hover: #000000;
        --bm-send-off-bg: #e7e7ec;
        --bm-send-off-fg: #a1a1aa;
        --bm-stop-bg: #e7e7ec;
        --bm-harness-bg: #ffffff;
        --bm-harness-hover: #ececf0;
        --bm-shadow-composer: 0 8px 28px rgba(15, 23, 42, 0.08);
        --bm-shadow-composer-focus: 0 14px 36px rgba(15, 23, 42, 0.12), 0 0 0 4px rgba(24, 24, 27, 0.05);
        --bm-shadow-menu: 0 12px 32px rgba(15, 23, 42, 0.14);
        --bm-shadow-screen: 0 4px 14px rgba(15, 23, 42, 0.12);
        --bm-accent: #2563eb;
        --bm-accent-bg: rgba(37, 99, 235, 0.1);
        --bm-accent-border: rgba(37, 99, 235, 0.25);
        --bm-ok: #15803d;
        --bm-ok-bg: rgba(22, 163, 74, 0.12);
        --bm-ok-dot: #22c55e;
        --bm-warn: #b45309;
        --bm-warn-bg: rgba(245, 158, 11, 0.15);
        --bm-warn-border: rgba(217, 119, 6, 0.4);
        --bm-danger: #dc2626;
        --bm-danger-bg: rgba(220, 38, 38, 0.08);
        --bm-danger-border: rgba(220, 38, 38, 0.25);
        --bm-muted-bg: rgba(0, 0, 0, 0.06);
        --bm-sky: #0284c7;
        --bm-sky-bg: rgba(14, 165, 233, 0.12);
        --bm-teal: #0d9488;
        --bm-teal-bg: rgba(20, 184, 166, 0.12);
        --bm-hero-bg: linear-gradient(125deg, #f8f9fc 0%, #ffffff 100%);
        --bm-avatar-card-bg: #f4f4f7;

        /* Map DSH design tokens onto the Bot palette so legacy rules follow the theme. */
        --dsw-alias-bg-base: var(--bm-bg);
        --dsw-alias-bg-layer-0: var(--bm-bg);
        --dsw-alias-bg-layer-1: var(--bm-surface);
        --dsw-alias-bg-layer-2: var(--bm-surface-2);
        --dsw-alias-bg-layer-3: var(--bm-surface-3);
        --dsw-alias-card-fill: var(--bm-bg);
        --dsw-alias-border-l1: var(--bm-border);
        --dsw-alias-border-l2: var(--bm-border);
        --dsw-alias-border-l3: var(--bm-border-strong);
        --dsw-alias-border-selected: var(--bm-border-hover);
        --dsw-alias-label-primary: var(--bm-text);
        --dsw-alias-label-secondary: var(--bm-text-2);
        --dsw-alias-label-tertiary: var(--bm-text-3);
        --dsw-alias-label-caption: var(--bm-text-4);
        --dsw-alias-interactive-bg-hover: var(--bm-hover);
        --dsw-alias-interactive-bg-hover-solid: var(--bm-surface-3);
        --dsw-alias-button-elevated-fill: var(--bm-surface-2);
        --dsw-alias-button-floating-hover: var(--bm-surface-3);
        --dsw-alias-button-ghost-active-fill: var(--bm-active);
        --dsw-alias-button-ghost-active-border: var(--bm-border-strong);
        --dsw-alias-button-primary-fill: var(--bm-primary-bg);
        --dsw-alias-button-primary-hover: var(--bm-primary-hover);
        --dsw-alias-label-primary-inverted: var(--bm-primary-fg);
        --dsw-specific-sidebar-fill: var(--bm-rail-bg);
        --dsw-specific-input-major: var(--bm-composer-bg);
        --dsw-specific-menu: var(--bm-menu-bg);
        --dsw-specific-bubble: var(--bm-bubble-user);
        --dsw-specific-selector: var(--bm-hover-strong);
        --dsw-alias-markdown-code-block: var(--bm-code-bg);

        background: var(--bm-bg);
        color: var(--bm-text);
        font-size: 13.5px;
        color-scheme: light;
      }

      /* ---- Dark tokens (DSH dark theme or detected host dark mode) ---- */
      body[data-ds-dark-theme]:not([data-ds-dark-theme='false']):not([data-ds-dark-theme='light']) .bm-page-split:not([data-bm-theme='light']),
      html[data-ds-dark-theme]:not([data-ds-dark-theme='false']):not([data-ds-dark-theme='light']) .bm-page-split:not([data-bm-theme='light']),
      body[data-theme='dark'] .bm-page-split:not([data-bm-theme='light']),
      html[data-theme='dark'] .bm-page-split:not([data-bm-theme='light']),
      body.dark .bm-page-split:not([data-bm-theme='light']),
      html.dark .bm-page-split:not([data-bm-theme='light']),
      .bm-page-split[data-bm-theme='dark'] {
        --bm-bg: #131314;
        --bm-rail-bg: #1c1c1e;
        --bm-tabbar-bg: #171719;
        --bm-surface: #1a1a1d;
        --bm-surface-2: #222225;
        --bm-surface-3: #2a2a2f;
        --bm-input-bg: #141416;
        --bm-composer-bg: #1c1c1f;
        --bm-menu-bg: #1f1f24;
        --bm-card-bg: #1a1a1d;
        --bm-cta-bg: #18181b;
        --bm-cta-hover: #202024;
        --bm-active: #2c2c30;
        --bm-active-tile: #2c2c30;
        --bm-active-tile-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.07);
        --bm-border: rgba(255, 255, 255, 0.075);
        --bm-border-strong: rgba(255, 255, 255, 0.13);
        --bm-border-hover: rgba(255, 255, 255, 0.2);
        --bm-hover: rgba(255, 255, 255, 0.065);
        --bm-hover-strong: rgba(255, 255, 255, 0.09);
        --bm-text: #f3f3f5;
        --bm-text-2: #c4c4cc;
        --bm-text-3: #8c8c96;
        --bm-text-4: #6e6e76;
        --bm-icon: #9a9aa4;
        --bm-bubble-user: #2b2d36;
        --bm-bubble-user-text: #f5f5f7;
        --bm-bubble-bot: #222225;
        --bm-bubble-bot-text: #ececef;
        --bm-bubble-ring: rgba(255, 255, 255, 0.045);
        --bm-code-bg: #161619;
        --bm-inline-code-bg: rgba(255, 255, 255, 0.08);
        --bm-link: #7cb4ff;
        --bm-primary-bg: #f3f3f5;
        --bm-primary-fg: #131314;
        --bm-primary-hover: #ffffff;
        --bm-send-off-bg: #2b2b30;
        --bm-send-off-fg: #6e6e77;
        --bm-stop-bg: #2f2f35;
        --bm-harness-bg: #26262b;
        --bm-harness-hover: #323238;
        --bm-shadow-composer: 0 10px 28px rgba(0, 0, 0, 0.32);
        --bm-shadow-composer-focus: 0 16px 40px rgba(0, 0, 0, 0.42), 0 0 0 4px rgba(255, 255, 255, 0.06);
        --bm-shadow-menu: 0 12px 32px rgba(0, 0, 0, 0.56);
        --bm-shadow-screen: 0 4px 16px rgba(0, 0, 0, 0.25);
        --bm-accent: #60a5fa;
        --bm-accent-bg: rgba(59, 130, 246, 0.16);
        --bm-accent-border: rgba(59, 130, 246, 0.3);
        --bm-ok: #4ade80;
        --bm-ok-bg: rgba(34, 197, 94, 0.16);
        --bm-ok-dot: #22c55e;
        --bm-warn: #fbbf24;
        --bm-warn-bg: rgba(245, 158, 11, 0.16);
        --bm-warn-border: rgba(245, 158, 11, 0.45);
        --bm-danger: #f87171;
        --bm-danger-bg: rgba(248, 113, 113, 0.12);
        --bm-danger-border: rgba(248, 113, 113, 0.28);
        --bm-muted-bg: rgba(255, 255, 255, 0.08);
        --bm-sky: #38bdf8;
        --bm-sky-bg: rgba(14, 165, 233, 0.16);
        --bm-teal: #2dd4bf;
        --bm-teal-bg: rgba(20, 184, 166, 0.16);
        --bm-hero-bg: linear-gradient(125deg, #1b1b20 0%, #17171a 100%);
        --bm-avatar-card-bg: #131315;
        color-scheme: dark;
      }

      /* Global button scale inside Bot Mode (matching reference proportions) ---------- */
      .bm-page-split .bm-btn {
        height: 32px; padding: 0 12px; font-size: 13px; line-height: 18px;
        border-radius: 8px; border: 1px solid var(--bm-border-strong);
        background: var(--bm-surface-2); color: var(--bm-text);
        display: inline-flex; align-items: center; justify-content: center; gap: 6px;
        transition: background 110ms ease, border-color 110ms ease, color 110ms ease;
      }
      .bm-page-split .bm-btn:hover:not(:disabled) { background: var(--bm-surface-3); border-color: var(--bm-border-hover); }
      .bm-page-split .bm-btn.primary { background: var(--bm-primary-bg); color: var(--bm-primary-fg); border-color: transparent; font-weight: 500; }
      .bm-page-split .bm-btn.primary:hover:not(:disabled) { background: var(--bm-primary-hover); color: var(--bm-primary-fg); }
      .bm-page-split .bm-btn.danger { color: var(--bm-danger); border-color: var(--bm-danger-border); }
      .bm-page-split .bm-btn.danger:hover:not(:disabled) { background: var(--bm-danger-bg); }
      .bm-page-split .bm-btn.small { height: 28px; padding: 0 10px; font-size: 12px; border-radius: 7px; }
      .bm-page-split .bm-btn.xs { height: 24px; padding: 0 8px; font-size: 11.5px; line-height: 16px; border-radius: 6px; }
      .bm-page-split .bm-input, .bm-page-split .bm-area { background: var(--bm-input-bg); border-color: var(--bm-border-strong); color: var(--bm-text); }

      /* Brand header (expanded sidebar) ----------------------------------------------- */
      .bm-ds-brand { display: flex; align-items: center; gap: 8px; min-height: 34px;
        padding: 2px 6px 4px; color: var(--bm-text); user-select: none; }
      .bm-ds-brand-name { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
      .bm-ds-brand-word { font-size: 16px; line-height: 20px; font-weight: 700; letter-spacing: -0.02em; }
      .bm-ds-brand-tag { font-size: 9.5px; line-height: 15px; font-weight: 700; letter-spacing: .07em;
        padding: 0 6px; border-radius: 5px; color: var(--bm-accent);
        background: var(--bm-accent-bg); border: 1px solid var(--bm-accent-border); }

      /* Left Navigation Rail & Expanded Sidebar --------------------------------------- */
      .bm-page-split > .bm-pane {
        width: 288px;
        background: var(--bm-rail-bg);
        border-right: 1px solid var(--bm-border);
        padding: calc(var(--dsh-frame-top-clearance, 0px) + 10px) 10px 12px;
        gap: 8px;
        transition: width 180ms ease, padding 180ms ease;
      }
      .bm-page-split > .bm-pane[data-collapsed='true'] {
        width: 80px;
        flex: 0 0 80px;
        padding: calc(var(--dsh-frame-top-clearance, 0px) + 12px) 10px 14px;
        gap: 12px;
        align-items: center;
      }
      .bm-pane .bm-pane-head { min-height: 34px; padding: 0 4px; }
      .bm-pane[data-collapsed='true'] .bm-pane-head-rail {
        width: 100%; min-height: 40px; padding: 0;
        display: flex; align-items: center; justify-content: center;
      }
      .bm-pane-rail { gap: 10px; padding: 2px 0; }
      .bm-pane[data-collapsed='true'] .bm-rail-plus-btn {
        width: 42px; height: 42px; border-radius: 12px; padding: 0;
        color: var(--bm-icon); background: transparent;
      }
      .bm-pane[data-collapsed='true'] .bm-rail-plus-btn:hover { background: var(--bm-hover-strong); color: var(--bm-text); }
      .bm-pane[data-collapsed='true'] .bm-rail-avatar-tile {
        width: 52px; height: 52px; border-radius: 16px; padding: 0;
        background: transparent; color: var(--bm-text);
        transition: background 120ms ease, transform 120ms ease;
      }
      .bm-pane[data-collapsed='true'] .bm-rail-avatar-tile:hover { background: var(--bm-hover); }
      .bm-pane[data-collapsed='true'] .bm-rail-avatar-tile[data-active='true'] {
        background: var(--bm-active-tile);
        box-shadow: var(--bm-active-tile-shadow);
      }
      .bm-pane[data-collapsed='true'] .bm-pane-rail-btn[data-active='true']::after { content: none; }
      .bm-rail-group-av { width: 44px; height: 44px; border-radius: 14px; font-size: 16px; font-weight: 600; }
      .bm-pane-rail-dot {
        right: 5px; bottom: 5px; width: 9px; height: 9px;
        background: var(--bm-ok-dot); border: 2px solid var(--bm-rail-bg);
      }
      .bm-pane-rail-sep { width: 32px; height: 1px; background: var(--bm-border-strong); margin: 4px 0; }
      .bm-pane[data-collapsed='true'] .bm-pane-rail-foot { border-top: 0; padding-top: 8px; gap: 8px; }
      .bm-pane[data-collapsed='true'] .bm-rail-tool-btn {
        width: 42px; height: 42px; border-radius: 12px; padding: 0;
        color: var(--bm-icon); background: transparent;
      }
      .bm-pane[data-collapsed='true'] .bm-rail-tool-btn:hover { background: var(--bm-hover-strong); color: var(--bm-text); }
      .bm-pane[data-collapsed='true'] .bm-rail-tool-btn[data-active='true'] { background: var(--bm-active); color: var(--bm-text); }
      .bm-pane[data-collapsed='true'] .bm-rail-harness-btn {
        width: 44px; height: 44px; border-radius: 999px; margin-top: 2px;
        background: transparent; border: 0; color: var(--bm-text-2); overflow: hidden;
      }
      .bm-pane[data-collapsed='true'] .bm-rail-harness-btn:hover { background: var(--bm-harness-hover); color: var(--bm-text); }
      .bm-pane-toolbar { min-height: 36px; padding: 0 2px; }
      .bm-pane-tool { color: var(--bm-icon); }
      .bm-pane-tool:hover, .bm-pane-tool[aria-pressed='true'] { background: var(--bm-hover-strong); color: var(--bm-text); }
      .bm-pane-hero { padding: 16px 8px 12px; }
      .bm-pane-hero-name { color: var(--bm-text); }
      .bm-pane .bm-frow { min-height: 60px; }
      .bm-pane-foot-user { color: var(--bm-text); }
      .bm-pane-foot-user:hover, .bm-pane-foot-user[data-active='true'] { background: var(--bm-hover-strong); }

      /* Expanded sidebar internals */
      .bm-new-bot-btn { height: 36px; border-radius: 10px; font-size: 13px; font-weight: 500;
        background: var(--bm-bg); border: 1px solid var(--bm-border-strong); color: var(--bm-text); box-shadow: none; }
      .bm-new-bot-btn:hover { background: var(--bm-surface-3); }
      .bm-pane .bm-search { border-radius: 9px; background: var(--bm-input-bg); border: 1px solid var(--bm-border);
        color: var(--bm-text); font-size: 13px; padding: 7px 10px; }
      .bm-pane .bm-search:hover { background: var(--bm-input-bg); }
      .bm-pane .bm-search:focus { background: var(--bm-input-bg); border-color: var(--bm-border-hover); }
      .bm-pane .bm-section { font-size: 12px; font-weight: 500; color: var(--bm-text-3); padding: 12px 8px 4px; }
      .bm-pane .bm-frow { min-height: 60px; padding: 8px 10px; border-radius: 12px; }
      .bm-pane .bm-frow:hover { background: var(--bm-hover); }
      .bm-pane .bm-frow[data-active='true'] { background: var(--bm-active); box-shadow: none; }
      .bm-pane .bm-frow-name { font-size: 14px; font-weight: 500; color: var(--bm-text); }
      .bm-pane .bm-frow-preview { font-size: 12.5px; color: var(--bm-text-3); }
      .bm-pane .bm-pane-foot { border-top: 1px solid var(--bm-border); padding-top: 8px; }
      .bm-pane-foot-btn { font-size: 12.5px; height: 32px; border-radius: 8px; color: var(--bm-text-2); }
      .bm-pane-foot-btn:hover, .bm-pane-foot-btn[data-active='true'] { background: var(--bm-hover-strong); color: var(--bm-text); }

      /* Compact Multi-tab Bar (only shown when >1 tabs / screen / settings / form) ---- */
      .bm-page-split .bm-detail-col { background: var(--bm-bg); }
      .bm-page-split .bm-tabbar {
        min-height: 40px; padding: 6px 12px 0;
        background: var(--bm-tabbar-bg); border-bottom: 1px solid var(--bm-border);
      }
      .bm-page-split .bm-tab {
        height: 32px; padding: 0 10px 0 12px; border-radius: 9px 9px 0 0;
        font-size: 12.5px; color: var(--bm-text-3); border: 1px solid transparent; border-bottom: 0;
      }
      .bm-page-split .bm-tab:hover { background: var(--bm-hover); }
      .bm-page-split .bm-tab[data-active='true'] { background: var(--bm-bg); color: var(--bm-text); border-color: var(--bm-border); }
      .bm-page-split .bm-tab-add {
        width: 28px; height: 28px; border-radius: 8px; font-size: 16px;
        border: 1px solid var(--bm-border); color: var(--bm-icon);
      }
      .bm-page-split .bm-tab-add:hover { background: var(--bm-hover-strong); color: var(--bm-text); }
      .bm-page-split .bm-tab-picker { background: var(--bm-menu-bg); border-color: var(--bm-border-strong); box-shadow: var(--bm-shadow-menu); }
      .bm-page-split .bm-tab-pick { font-size: 12.5px; color: var(--bm-text); }
      .bm-page-split .bm-tab-pick:hover { background: var(--bm-hover-strong); }

      /* Center Conversation Column ------------------------------------------------------ */
      .bm-chat-dm {
        background: var(--bm-bg);
        --dsh-chat-content-width: 720px;
        --dsh-composer-card-max-width: 720px;
      }
      .bm-chat .bm-chat-head,
      .bm-chat-dm .bm-chat-head {
        height: 48px; min-height: 48px; padding: 0 16px; gap: 9px;
        background: var(--bm-bg); border-bottom: 1px solid var(--bm-border);
        -webkit-app-region: drag;
      }
      .bm-chat .bm-chat-head button,
      .bm-chat-dm .bm-chat-head button,
      .bm-prof-head button { -webkit-app-region: no-drag; }
      .bm-chat .bm-msg-bot {
        background: var(--bm-bubble-bot); border: 0; border-radius: 16px; padding: 11px 15px;
        font-size: 13.5px; line-height: 1.62; color: var(--bm-bubble-bot-text);
        box-shadow: inset 0 0 0 0.5px var(--bm-bubble-ring);
      }
      .bm-chat .bm-msg-user {
        background: var(--bm-bubble-user); border: 0; border-radius: 16px; padding: 10px 15px;
        font-size: 13.5px; line-height: 1.6; color: var(--bm-bubble-user-text);
      }
      .bm-compose-wrap .bm-send-btn {
        width: 32px; height: 32px; border-radius: 50%;
        background: #4176e6; color: #fff;
      }
      .bm-compose-wrap .bm-send-btn:disabled { background: #4176e6; color: #fff; opacity: 0.4; transform: none; }
      .bm-compose-wrap .bm-compose-row { padding: 4px 8px 8px; }
      .bm-chat-dm .bm-chat-title {
        display: flex; flex-direction: row; align-items: center; gap: 8px; flex: 1; min-width: 0;
      }
      .bm-chat-dm .bm-chat-title .bm-name {
        font-size: 14px; line-height: 20px; font-weight: 600; color: var(--bm-text); letter-spacing: -0.01em;
      }
      .bm-chat-dm .bm-chat-status { font-size: 12px; color: var(--bm-accent); }
      .bm-head-pill-btn {
        appearance: none; height: 28px; padding: 0 11px; border-radius: 999px;
        border: 1px solid var(--bm-border-strong); background: var(--bm-hover);
        color: var(--bm-text); font: inherit; font-size: 12px; font-weight: 500; cursor: pointer;
        transition: background 110ms ease, border-color 110ms ease;
      }
      .bm-head-pill-btn:hover { background: var(--bm-hover-strong); border-color: var(--bm-border-hover); }
      .bm-head-card-btn {
        width: 30px; height: 30px; border-radius: 8px;
        border: 1px solid var(--bm-border-strong);
        background: transparent; color: var(--bm-icon);
      }
      .bm-head-card-btn:hover { background: var(--bm-hover-strong); color: var(--bm-text); border-color: var(--bm-border-hover); }
      .bm-head-card-btn[data-active='true'] { background: var(--bm-hover); color: var(--bm-text); border-color: var(--bm-border-hover); }

      /* Messages feed & bubbles */
      .bm-chat-dm .bm-log { padding: 16px 20px 24px; }
      .bm-chat-dm .bm-flow { width: 100%; max-width: 720px; margin: 0 auto; gap: 0; }
      .bm-chat-dm .bm-flow > * + * { margin-top: 6px; }
      .bm-chat-dm .bm-flow > .bm-msg + .bm-turn,
      .bm-chat-dm .bm-flow > .bm-turn + .bm-msg,
      .bm-chat-dm .bm-flow > .bm-turn + .bm-turn { margin-top: 12px; }
      .bm-time-sep {
        align-self: center;
        font-size: 11.5px; line-height: 16px; font-weight: 400;
        color: var(--bm-text-4);
        margin: 16px 0 10px !important;
        user-select: none;
      }
      .bm-chat-dm .bm-flow > .bm-time-sep:first-child { margin-top: 4px !important; }

      .bm-chat-dm .bm-msg-user {
        align-self: flex-end;
        max-width: min(80%, 520px);
        background: var(--bm-bubble-user);
        color: var(--bm-bubble-user-text);
        border: 0;
        border-radius: 16px;
        padding: 10px 15px;
        font-size: 13.5px;
        line-height: 1.6;
      }
      .bm-chat-dm .bm-turn { display: flex; flex-direction: column; gap: 6px; width: 100%; }
      .bm-bubble-row { display: flex; align-items: center; gap: 8px; max-width: 100%; }
      .bm-chat-dm .bm-assistant-bubble {
        background: var(--bm-bubble-bot);
        color: var(--bm-bubble-bot-text);
        border-radius: 16px;
        padding: 11px 15px;
        max-width: min(85%, 560px);
        font-size: 13.5px;
        line-height: 1.62;
        box-shadow: inset 0 0 0 0.5px var(--bm-bubble-ring);
      }
      .bm-chat-dm .bm-assistant-bubble:has(.bm-code, .bm-table-wrap, .bm-artifact, .bm-metrics-card, .bm-vault-card) {
        max-width: min(94%, 670px);
      }
      .bm-chat-dm .bm-md-p { margin: 0 0 8px; }
      .bm-chat-dm .bm-md-heading { font-size: 14.5px; font-weight: 600; margin: 12px 0 6px; }
      .bm-chat-dm .bm-code { border-radius: 10px; background: var(--bm-code-bg); border-color: var(--bm-border-strong); }
      .bm-chat-dm .bm-code pre { line-height: 19px; }
      .bm-chat-dm .bm-inline-code { background: var(--bm-inline-code-bg); border-color: var(--bm-border); font-size: 12px; }
      .bm-chat-dm .bm-md a { color: var(--bm-link); text-decoration: underline; text-underline-offset: 2px; }
      .bm-bubble-actions {
        opacity: 0; display: inline-flex; align-items: center; gap: 3px; flex: none;
        transition: opacity 120ms ease;
      }
      .bm-bubble-row:hover .bm-bubble-actions,
      .bm-bubble-actions:focus-within { opacity: 1; }
      .bm-bubble-act {
        appearance: none; border: 0; background: transparent;
        width: 26px; height: 26px; border-radius: 7px; padding: 0;
        color: var(--bm-text-3); cursor: pointer;
        display: inline-flex; align-items: center; justify-content: center;
      }
      .bm-bubble-act:hover { background: var(--bm-hover-strong); color: var(--bm-text); }

      .bm-chat-hero { padding: 64px 16px 32px; gap: 10px; }
      .bm-chat-hero-title { font-size: 20px; line-height: 26px; font-weight: 600; color: var(--bm-text); }
      .bm-chat-hero-sub { font-size: 13px; color: var(--bm-text-3); }

      /* Bottom Pill Composer ---------------------------------------------------------- */
      .bm-compose-seat {
        padding: 8px 20px 18px;
        background: linear-gradient(180deg, transparent 0%, var(--bm-bg) 28%);
      }
      .bm-queue-dock {
        max-width: 760px; margin: 0 auto 8px; padding: 8px 12px;
        border-radius: 16px; border: 1px solid var(--bm-border); background: var(--bm-surface);
      }
      .bm-queue-head { color: var(--bm-text-3); }
      .bm-queue-kind { color: var(--bm-text-3); }
      .bm-queue-text { color: var(--bm-text-2); }
      .bm-compose-seat .bm-compose,
      .bm-compose-wrap .bm-compose {
        max-width: 760px; margin: 0 auto;
        border-radius: 28px;
        background: var(--bm-composer-bg);
        border: 0;
        padding: 8px 0 0;
        gap: 12px;
        box-shadow: var(--bm-shadow-composer);
        transition: box-shadow 180ms ease;
      }
      .bm-compose-seat .bm-compose:hover,
      .bm-compose-wrap .bm-compose:hover { border-color: transparent; }
      .bm-compose-seat .bm-compose:focus-within,
      .bm-compose-wrap .bm-compose:focus-within {
        border-color: transparent;
        box-shadow: var(--bm-shadow-composer-focus);
        transform: none;
      }
      .bm-compose-seat .bm-compose-scroll,
      .bm-compose-wrap .bm-compose-scroll {
        flex: none; min-width: 0; min-height: 36px; padding: 4px 8px 0 14px;
        display: block;
      }
      .bm-compose-seat .bm-compose textarea,
      .bm-compose-wrap .bm-compose textarea {
        font-size: 15px; line-height: 24px; min-height: 36px; max-height: 168px;
        padding: 0; color: var(--bm-text);
      }
      .bm-compose-seat .bm-compose textarea::placeholder,
      .bm-compose-wrap .bm-compose textarea::placeholder { color: var(--bm-text-4); }
      .bm-compose-seat .bm-attach-btn,
      .bm-compose-seat .bm-send-btn,
      .bm-compose-seat .bm-stop-btn,
      .bm-compose-wrap .bm-send-btn,
      .bm-compose-wrap .bm-mention-btn {
        width: 32px; height: 32px; border-radius: 50%; margin: 0; flex: none;
      }
      .bm-compose-seat .bm-attach-btn,
      .bm-compose-wrap .bm-mention-btn { background: var(--bm-surface-2); color: var(--bm-text); }
      .bm-compose-seat .bm-attach-btn:hover:not(:disabled),
      .bm-compose-wrap .bm-mention-btn:hover { background: var(--bm-hover-strong); color: var(--bm-text); }
      .bm-compose-seat .bm-send-btn,
      .bm-compose-wrap .bm-send-btn { background: #4176e6; color: #fff; }
      .bm-compose-seat .bm-send-btn:hover:not(:disabled),
      .bm-compose-wrap .bm-send-btn:hover:not(:disabled) { background: #5b86ea; }
      .bm-compose-seat .bm-send-btn:disabled,
      .bm-compose-wrap .bm-send-btn:disabled {
        background: #4176e6; color: #fff; opacity: 0.4; transform: none;
      }
      .bm-compose[data-ready='true'] .bm-send-btn:not(:disabled) { box-shadow: none; }
      .bm-compose-seat .bm-send-btn svg { transform: none; }
      .bm-compose-seat .bm-stop-btn { background: var(--bm-stop-bg); color: var(--bm-text); font-size: 12px; }
      .bm-compose-seat .bm-compose-row,
      .bm-compose-wrap .bm-compose-row {
        box-sizing: border-box; width: 100%;
        padding: 4px 8px 8px; gap: 12px; min-height: 32px; align-items: center;
      }
      .bm-compose-seat .bm-compose-left,
      .bm-compose-wrap .bm-compose-left { gap: 12px; }
      .bm-compose-seat .bm-compose-right,
      .bm-compose-wrap .bm-compose-right { gap: 12px; }
      .bm-compose-seat .bm-perm-trigger,
      .bm-compose-seat .bm-model-trigger {
        height: 28px; font-size: 13px; line-height: 20px; color: var(--bm-text-3);
      }
      .bm-compose-seat .bm-perm-trigger {
        padding: 0 8px 0 10px; border-radius: 999px; background: var(--bm-surface-2); font-weight: 500;
      }
      .bm-compose-seat .bm-model-trigger { padding: 0 4px 0 8px; border-radius: 6px; font-weight: 400; }
      .bm-compose-seat .bm-perm-trigger:hover:not(:disabled),
      .bm-compose-seat .bm-model-trigger:hover:not(:disabled) { background: var(--bm-hover-strong); color: var(--bm-text); }
      .bm-pop-menu {
        background: var(--bm-menu-bg); border: 1px solid var(--bm-border-strong);
        box-shadow: var(--bm-shadow-menu);
      }

      /* Right Profile / Inspector Drawer ---------------------------------------------- */
      .bm-prof-rail {
        width: 328px;
        background: var(--bm-bg);
        border-left: 1px solid var(--bm-border);
        display: flex; flex-direction: column;
        overflow: hidden;
        animation: bm-rail-slide 200ms ease;
      }
      @keyframes bm-rail-slide { from { opacity: 0; transform: translateX(14px); } }
      @media (max-width: 1020px) { .bm-prof-rail { width: 280px; } }
      @media (max-width: 820px) { .bm-prof-rail { display: none; } }

      .bm-prof-head {
        height: 48px; min-height: 48px; padding: 0 12px 0 18px;
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        border-bottom: 1px solid var(--bm-border); flex: none;
        -webkit-app-region: drag;
      }
      .bm-prof-head-title { font-size: 14.5px; line-height: 20px; font-weight: 600; color: var(--bm-text); }
      .bm-prof-head-acts { display: flex; align-items: center; gap: 2px; }
      .bm-prof-hbtn {
        appearance: none; border: 0; background: transparent;
        width: 28px; height: 28px; border-radius: 7px; padding: 0;
        color: var(--bm-icon); cursor: pointer;
        display: inline-flex; align-items: center; justify-content: center;
        transition: background 110ms ease, color 110ms ease;
      }
      .bm-prof-hbtn:hover { background: var(--bm-hover-strong); color: var(--bm-text); }

      .bm-prof-body {
        flex: 1; min-height: 0; overflow-y: auto;
        padding: 18px 18px 28px;
        display: flex; flex-direction: column;
      }
      .bm-prof-hero { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 6px 0 18px; }
      .bm-prof-hero-name { margin-top: 10px; font-size: 15px; line-height: 21px; font-weight: 600; color: var(--bm-text); }
      .bm-prof-hero-role { margin-top: 2px; font-size: 12px; line-height: 17px; color: var(--bm-text-3); }

      /* Computer / Virtual Screen section */
      .bm-prof-comp { display: flex; flex-direction: column; }
      .bm-prof-comp-head { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
      .bm-prof-comp-title {
        font-size: 13px; line-height: 18px; font-weight: 500; color: var(--bm-text);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .bm-prof-badge { font-size: 11px; line-height: 16px; font-weight: 500; padding: 1px 7px; border-radius: 6px; white-space: nowrap; flex: none; }
      .bm-prof-badge[data-tone='info'] { background: var(--bm-accent-bg); color: var(--bm-accent); }
      .bm-prof-badge[data-tone='ok'] { background: var(--bm-ok-bg); color: var(--bm-ok); }
      .bm-prof-badge[data-tone='warn'] { background: var(--bm-warn-bg); color: var(--bm-warn); }
      .bm-prof-badge[data-tone='muted'] { background: var(--bm-muted-bg); color: var(--bm-text-3); }
      .bm-prof-comp-more { margin-left: auto; }

      /* The preview frame itself stays dark in both themes: it shows a real desktop. */
      .bm-prof-screen-card {
        aspect-ratio: 16 / 10;
        border-radius: 14px;
        border: 1px solid var(--bm-border-strong);
        background: radial-gradient(circle at 25% 25%, #1b6f8c 0%, #0f5068 52%, #0a3446 100%);
        cursor: pointer;
        position: relative;
        overflow: hidden;
        box-shadow: var(--bm-shadow-screen);
        transition: border-color 140ms ease, transform 140ms ease;
      }
      .bm-prof-screen-card:hover { border-color: var(--bm-border-hover); }
      .bm-prof-screen-card .bm-screen-img[data-stopped='true'] { opacity: 0.72; filter: none; }
      .bm-prof-screen-empty {
        display: flex; flex-direction: column; align-items: center; justify-content: center;
        gap: 6px; color: rgba(226, 242, 248, 0.78); font-size: 12px;
      }
      .bm-prof-screen-hover {
        position: absolute; right: 10px; bottom: 10px;
        padding: 4px 10px; border-radius: 999px;
        background: rgba(15, 18, 24, 0.78); backdrop-filter: blur(8px);
        border: 1px solid rgba(255, 255, 255, 0.16);
        color: #f3f3f5; font-size: 11.5px; font-weight: 500;
        opacity: 0; transform: translateY(2px);
        transition: opacity 130ms ease, transform 130ms ease;
        pointer-events: none;
      }
      .bm-prof-screen-card:hover .bm-prof-screen-hover { opacity: 1; transform: translateY(0); }

      .bm-prof-comp-cta {
        margin-top: 10px;
        width: 100%; height: 44px; padding: 0 14px;
        border-radius: 12px;
        border: 1px solid var(--bm-border-strong);
        background: var(--bm-cta-bg);
        color: var(--bm-text);
        font: inherit; font-size: 13px; font-weight: 500;
        display: flex; align-items: center; gap: 10px;
        cursor: pointer; text-align: left;
        transition: background 120ms ease, border-color 120ms ease;
      }
      .bm-prof-comp-cta:hover:not(:disabled) { background: var(--bm-cta-hover); border-color: var(--bm-border-hover); }
      .bm-prof-comp-cta:disabled { opacity: 0.5; cursor: not-allowed; }
      .bm-prof-comp-cta[data-tone='warn'] { border-color: var(--bm-warn-border); background: var(--bm-warn-bg); color: var(--bm-warn); }
      .bm-prof-comp-cta-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

      /* Terminal + start/stop action group */
      .bm-prof-comp-actions { display: flex; align-items: stretch; gap: 8px; margin-top: 10px; }
      .bm-prof-comp-actions .bm-prof-comp-cta { margin-top: 0; height: 44px; }
      .bm-prof-comp-toggle {
        flex: none; width: 44px; height: 44px; border-radius: 12px;
        border: 1px solid var(--bm-border-strong); background: var(--bm-cta-bg);
        color: var(--bm-text); cursor: pointer;
        display: flex; align-items: center; justify-content: center;
        transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
      }
      .bm-prof-comp-toggle:hover:not(:disabled) { background: var(--bm-cta-hover); border-color: var(--bm-border-hover); }
      .bm-prof-comp-toggle:disabled { opacity: 0.5; cursor: not-allowed; }
      .bm-prof-comp-toggle[data-running='true'] { color: #dc2626; border-color: color-mix(in srgb, #dc2626 40%, var(--bm-border-strong)); }
      body[data-ds-dark-theme] .bm-prof-comp-toggle[data-running='true'] { color: #ff7b72; }

      /* Assets & Configuration lists */
      .bm-prof-section { margin-top: 20px; display: flex; flex-direction: column; }
      .bm-prof-section-label { font-size: 12px; line-height: 16px; font-weight: 500; color: var(--bm-text-3); margin-bottom: 4px; padding: 0 2px; }
      .bm-prof-list { display: flex; flex-direction: column; }
      .bm-prof-item-wrap { border-bottom: 1px solid var(--bm-border); }
      .bm-prof-item-wrap:last-child { border-bottom: 0; }
      .bm-prof-row {
        appearance: none; border: 0; background: transparent;
        width: 100%; min-height: 46px; padding: 7px 4px; box-sizing: border-box;
        display: flex; align-items: center; gap: 11px;
        color: var(--bm-text); font: inherit; font-size: 13.5px; text-align: left;
        cursor: pointer; border-radius: 8px;
        transition: background 100ms ease;
      }
      .bm-prof-row:hover { background: var(--bm-hover); }
      .bm-prof-row-static { cursor: default; }
      .bm-prof-row-static:hover { background: transparent; }
      .bm-prof-row-main {
        appearance: none; border: 0; background: transparent;
        flex: 1; min-width: 0; display: flex; align-items: center; gap: 11px;
        padding: 4px 0; color: inherit; font: inherit; text-align: left; cursor: pointer;
      }
      .bm-prof-ricon { width: 24px; height: 24px; border-radius: 7px; flex: none; display: inline-flex; align-items: center; justify-content: center; }
      .bm-prof-ricon[data-tone='blue'] { background: var(--bm-accent-bg); color: var(--bm-accent); }
      .bm-prof-ricon[data-tone='sky'] { background: var(--bm-sky-bg); color: var(--bm-sky); }
      .bm-prof-ricon[data-tone='teal'] { background: var(--bm-teal-bg); color: var(--bm-teal); }
      .bm-prof-ricon[data-tone='amber'] { background: var(--bm-warn-bg); color: var(--bm-warn); }
      .bm-prof-ricon[data-tone='neutral'] { background: transparent; color: var(--bm-text-2); }
      .bm-prof-row-label {
        flex: 1; min-width: 0; font-size: 13.5px; line-height: 20px; font-weight: 400; color: var(--bm-text);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .bm-prof-row-val {
        font-size: 12.5px; line-height: 18px; color: var(--bm-text-3); flex: none;
        max-width: 145px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .bm-prof-count-pill { font-size: 11px; line-height: 16px; padding: 0 6px; border-radius: 999px; background: var(--bm-muted-bg); color: var(--bm-text-2); flex: none; }
      .bm-prof-chev { font-size: 16px; line-height: 1; color: var(--bm-text-4); flex: none; transition: transform 140ms ease; }
      .bm-prof-chev[data-open='true'] { transform: rotate(90deg); }
      .bm-prof-add-btn {
        appearance: none;
        height: 28px; padding: 0 12px; border-radius: 999px;
        border: 1px solid var(--bm-border-strong);
        background: transparent; color: var(--bm-text);
        font: inherit; font-size: 12px; line-height: 16px; font-weight: 500;
        cursor: pointer; white-space: nowrap; flex: none;
        transition: background 110ms ease, border-color 110ms ease;
      }
      .bm-prof-add-btn:hover { background: var(--bm-hover-strong); border-color: var(--bm-border-hover); }
      .bm-prof-drawer { padding: 4px 2px 12px; display: flex; flex-direction: column; gap: 8px; }
      .bm-prof-files-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .bm-prof-files-list { display: flex; flex-direction: column; gap: 6px; }

      /* Dropdown menus in Profile header & Computer section */
      .bm-prof-menu-wrap { position: relative; }
      .bm-prof-menu {
        position: absolute; top: calc(100% + 4px); right: 0; min-width: 158px; z-index: 70;
        padding: 4px; border-radius: 11px;
        background: var(--bm-menu-bg); border: 1px solid var(--bm-border-strong);
        box-shadow: var(--bm-shadow-menu);
        display: flex; flex-direction: column; gap: 2px;
      }
      .bm-prof-menu-item {
        appearance: none; border: 0; background: transparent;
        width: 100%; box-sizing: border-box;
        padding: 7px 10px; border-radius: 7px;
        color: var(--bm-text); font: inherit; font-size: 12.5px; line-height: 18px;
        text-align: left; cursor: pointer; white-space: nowrap;
      }
      .bm-prof-menu-item:hover:not(:disabled) { background: var(--bm-hover-strong); }
      .bm-prof-menu-item:disabled { opacity: 0.48; cursor: default; }
      .bm-prof-menu-item.danger { color: var(--bm-danger); }
      .bm-prof-menu-item.danger:hover:not(:disabled) { background: var(--bm-danger-bg); }

      /* Host mini card & Routine cards inside Profile drawers */
      .bm-prof-rail .bm-host-mini { background: var(--bm-card-bg); border: 1px solid var(--bm-border); border-radius: 10px; padding: 10px 11px; }
      .bm-prof-rail .bm-rcard { background: var(--bm-card-bg); border: 1px solid var(--bm-border); border-radius: 10px; padding: 9px 10px; gap: 4px; }
      .bm-prof-rail .bm-rc-form { background: var(--bm-card-bg); border: 1px solid var(--bm-border-strong); border-radius: 10px; }
      .bm-prof-rail .bm-routine { background: var(--bm-card-bg); border-color: var(--bm-border); }
      .bm-prof-rail .bm-act-chip { background: var(--bm-muted-bg); color: var(--bm-text-2); }
      .bm-prof-rail .bm-sys-bar { background: var(--bm-muted-bg); }
      .bm-prof-notice { margin-top: 8px; padding: 7px 10px; border-radius: 8px; font-size: 12px; line-height: 1.45;
        background: var(--bm-ok-bg); color: var(--bm-ok); }

      /* Empty state companion -------------------------------------------------------- */
      .bm-empty-companion { justify-content: flex-start; padding: clamp(28px, 6vh, 68px) 28px 40px; }
      .bm-empty-welcome { width: min(740px, 100%); margin: 0 auto; text-align: left; }
      .bm-empty-eyebrow { color: var(--bm-accent); font-size: 11px; line-height: 16px; font-weight: 600; letter-spacing: .1em; margin-bottom: 7px; }
      .bm-page-split .bm-empty-welcome .bm-empty-title { font-family: inherit; font-style: normal; font-weight: 650; font-size: clamp(22px, 2.4vw, 28px);
        letter-spacing: -.03em; line-height: 1.25; color: var(--bm-text); }
      .bm-page-split .bm-empty-sub { margin: 7px 0 0; font-size: 13px; line-height: 20px; color: var(--bm-text-3); }
      .bm-empty-hero { display: flex; align-items: center; gap: clamp(18px, 4vw, 36px); margin-top: 24px;
        padding: 22px 26px; border-radius: 16px; text-align: left; border: 1px solid var(--bm-border);
        background: var(--bm-hero-bg); }
      .bm-empty-avatar-card { flex: 0 0 180px; min-height: 168px; border-radius: 13px; display: flex; flex-direction: column;
        align-items: center; justify-content: center; background: var(--bm-avatar-card-bg); border: 1px solid var(--bm-border); }
      .bm-empty-avatar-card .bm-companion-stage { margin: 0; }
      .bm-empty-avatar-card .bm-companion-hint { font-size: 11px; line-height: 16px; color: var(--bm-text-3); }
      .bm-empty-hero-copy { min-width: 0; flex: 1; }
      .bm-empty-hero-copy h2 { margin: 0; font-size: 16px; line-height: 23px; font-weight: 600; color: var(--bm-text); }
      .bm-empty-hero-copy p { max-width: 400px; margin: 7px 0 16px; color: var(--bm-text-3); font-size: 13px; line-height: 20px; }
      .bm-empty-recent { margin-top: 22px; }
      .bm-empty-recent-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;
        color: var(--bm-text-2); font-size: 12px; font-weight: 500; }
      .bm-empty-recent-head span:last-child { color: var(--bm-text-4); font-size: 11px; font-weight: 400; }
      .bm-empty-bot-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
      .bm-empty-bot { appearance: none; min-width: 0; display: flex; align-items: center; gap: 10px; padding: 10px 12px;
        color: var(--bm-text); font: inherit; font-size: 13px; text-align: left; cursor: pointer;
        border: 1px solid var(--bm-border); border-radius: 11px; background: var(--bm-card-bg);
        transition: border-color 120ms ease, transform 120ms ease, background 120ms ease; }
      .bm-empty-bot:hover { border-color: var(--bm-border-hover); background: var(--bm-surface-3); transform: translateY(-1px); }
      .bm-empty-bot > span:nth-child(2) { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-empty-bot-arrow { color: var(--bm-text-4); font-size: 14px; }
      @media (max-width: 760px) {
        .bm-empty-hero { padding: 16px; gap: 14px; }
        .bm-empty-avatar-card { flex-basis: 130px; min-height: 150px; }
        .bm-empty-avatar-card .bm-companion-stage { transform: scale(.82); }
      }
      @media (max-width: 520px) {
        .bm-empty-companion { padding: 24px 16px; }
        .bm-empty-hero { flex-direction: column; align-items: stretch; }
        .bm-empty-avatar-card { min-height: 125px; flex-basis: auto; }
        .bm-empty-bot-list { grid-template-columns: 1fr; }
      }
    `

    const REMOTE_CSS = `
.bm-remote-backdrop { position: fixed; inset: 0; z-index: 100000; display: flex; align-items: center;
  justify-content: center; padding: 16px; background: rgba(6, 10, 16, 0.78); backdrop-filter: blur(5px); }
.bm-remote-dialog { width: min(620px, 94vw); max-height: 90vh; display: flex; flex-direction: column;
  background: var(--dsw-alias-card-fill, #17171c); border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); border-radius: 14px;
  overflow: hidden; box-shadow: 0 24px 64px rgba(0,0,0,0.5); }
.bm-remote-head { display: flex; align-items: flex-start; gap: 10px; padding: 14px 16px 10px; }
.bm-remote-title { font-size: 15px; font-weight: 650; color: var(--dsw-alias-label-primary, #e8e8ec); }
.bm-remote-sub { margin-top: 3px; font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary, #9b9ba4); }
.bm-remote-x { margin-left: auto; appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary, #9b9ba4);
  font-size: 20px; line-height: 1; cursor: pointer; padding: 2px 6px; border-radius: 8px; }
.bm-remote-x:hover { background: var(--dsw-alias-interactive-bg-hover, #26262f); color: var(--dsw-alias-label-primary, #e8e8ec); }
.bm-remote-body { padding: 0 16px 10px; display: flex; flex-direction: column; gap: 8px; overflow: auto; }
.bm-remote-meta { display: flex; flex-wrap: wrap; gap: 6px; }
.bm-remote-chip { font-size: 11px; padding: 2px 8px; border-radius: 999px; border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31);
  color: var(--dsw-alias-label-secondary, #9b9ba4); background: var(--dsw-alias-bg-layer-1, #1d1d24); }
.bm-remote-chip[data-ok='true'] { color: #16a34a; border-color: color-mix(in srgb, #16a34a 40%, transparent); }
.bm-remote-chip[data-ok='false'] { color: #d97706; }
.bm-remote-tabs { display: inline-flex; gap: 3px; padding: 3px; border-radius: 10px; background: var(--dsw-alias-bg-layer-1, #1d1d24);
  border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); align-self: flex-start; }
.bm-remote-tab { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary, #9b9ba4);
  font-size: 12.5px; padding: 5px 12px; border-radius: 8px; cursor: pointer; }
.bm-remote-tab[data-active='true'] { background: var(--dsw-alias-interactive-bg-hover, #26262f); color: var(--dsw-alias-label-primary, #e8e8ec); font-weight: 600; }
.bm-remote-pane { display: flex; flex-direction: column; gap: 10px; }
.bm-remote-qr-wrap { align-self: center; padding: 8px; border-radius: 14px; background: #fff; border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); }
.bm-remote-qr { width: 168px; height: 168px; display: block; image-rendering: pixelated; }
.bm-remote-link { font-size: 11.5px; line-height: 16px; word-break: break-all; padding: 8px 10px; border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1, #1d1d24); border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31);
  color: var(--dsw-alias-label-primary, #e8e8ec); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.bm-remote-hint { font-size: 11.5px; line-height: 16px; color: var(--dsw-alias-label-secondary, #9b9ba4); }
.bm-remote-input { width: 100%; min-height: 74px; resize: vertical; box-sizing: border-box; font: inherit; font-size: 12.5px;
  padding: 9px 10px; border-radius: 10px; border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31);
  background: var(--dsw-alias-bg-layer-1, #1d1d24); color: var(--dsw-alias-label-primary, #e8e8ec); }
.bm-remote-password-box { display: flex; flex-direction: column; gap: 7px; padding: 10px 12px; border-radius: 12px;
  border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); background: var(--dsw-alias-bg-layer-1, #1d1d24); }
.bm-remote-password-input { min-height: auto; height: 34px; }
.bm-remote-password-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.bm-remote-result { font-size: 12px; color: var(--dsw-alias-label-secondary, #9b9ba4); }
.bm-remote-error { font-size: 12px; color: #dc2626; line-height: 17px; white-space: pre-wrap; }
.bm-remote-busy { font-size: 12px; color: var(--dsw-alias-brand-primary, #4d6bfe); }
.bm-remote-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 16px 14px;
  border-top: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); background: var(--dsw-alias-bg-layer-1, #1d1d24); }
.bm-remote-btn { appearance: none; border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); background: var(--dsw-alias-card-fill, #17171c);
  color: var(--dsw-alias-label-primary, #e8e8ec); font-size: 12.5px; padding: 6px 12px; border-radius: 9px; cursor: pointer; }
.bm-remote-btn:hover { background: var(--dsw-alias-interactive-bg-hover, #26262f); }
.bm-remote-btn[data-primary='true'] { background: #4d6bfe; border-color: transparent; color: #fff; font-weight: 600; }
.bm-remote-btn[data-danger='true'] { color: #dc2626; }
.bm-remote-btn:disabled { opacity: 0.5; cursor: default; }
.bm-remote-toast { font-size: 11.5px; color: #16a34a; margin-left: auto; }
.bm-remote-empty { padding: 24px 8px; text-align: center; font-size: 12.5px; color: var(--dsw-alias-label-secondary, #9b9ba4); }
.bm-remote-setup { display: flex; flex-direction: column; gap: 12px; padding: 4px 0; }
.bm-remote-setup-title { font-size: 13.5px; font-weight: 600; color: var(--dsw-alias-label-primary, #e8e8ec); }
.bm-remote-setup-desc { font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary, #9b9ba4); }
.bm-remote-source-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.bm-remote-source-card { appearance: none; text-align: left; display: flex; flex-direction: column; gap: 4px; padding: 11px 12px;
  border-radius: 10px; border: 1px solid var(--dsw-alias-border-l2, #2a2a31); background: var(--dsw-alias-bg-layer-1, #1d1d24);
  cursor: pointer; color: var(--dsw-alias-label-primary, #e8e8ec); transition: border-color .15s, background .15s; }
.bm-remote-source-card:hover { background: var(--dsw-alias-interactive-bg-hover, #26262f); }
.bm-remote-source-card[data-selected='true'] { border-color: #4d6bfe; box-shadow: inset 0 0 0 1px #4d6bfe; }
.bm-remote-source-name { font-size: 13px; font-weight: 600; }
.bm-remote-source-sub { font-size: 11px; line-height: 15px; color: var(--dsw-alias-label-secondary, #9b9ba4); word-break: break-word; }
.bm-remote-setup-actions { display: flex; align-items: center; gap: 8px; margin-top: 2px; }
 .bm-remote-mode-wrap { display: flex; flex-direction: column; gap: 9px; }
 .bm-remote-mode-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
 .bm-remote-mode-card { appearance: none; text-align: left; display: flex; flex-direction: column; gap: 5px; padding: 12px 13px;
   border-radius: 11px; border: 1px solid var(--dsw-alias-border-l2, #2a2a31); background: var(--dsw-alias-bg-layer-1, #1d1d24);
   color: var(--dsw-alias-label-primary, #e8e8ec); cursor: pointer; transition: border-color .15s, background .15s; }
 .bm-remote-mode-card:hover { background: var(--dsw-alias-interactive-bg-hover, #26262f); }
 .bm-remote-mode-card[data-selected='true'] { border-color: #4d6bfe; box-shadow: inset 0 0 0 1px #4d6bfe; }
 .bm-remote-mode-card:disabled { opacity: 0.55; cursor: default; }
 .bm-remote-mode-head { display: flex; align-items: center; gap: 7px; }
 .bm-remote-mode-name { font-size: 13px; font-weight: 650; }
 .bm-remote-mode-badge { font-size: 10px; padding: 1px 7px; border-radius: 999px; background: #16a34a; color: #fff; }
 .bm-remote-mode-desc { font-size: 11px; line-height: 15px; color: var(--dsw-alias-label-secondary, #9b9ba4); }
 .bm-remote-e2e-box { display: flex; flex-direction: column; gap: 9px; padding: 11px 13px; border-radius: 12px;
   border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); background: var(--dsw-alias-bg-layer-1, #1d1d24); }
 .bm-remote-e2e-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
 .bm-remote-e2e-toggle { appearance: none; display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px;
   border-radius: 999px; border: 1px solid var(--dsw-alias-border-l2, #343440); background: transparent;
   color: var(--dsw-alias-label-primary, #e8e8ec); font-size: 11.5px; font-weight: 600; cursor: pointer; }
 .bm-remote-e2e-toggle[data-strict='true'] { border-color: #16a34a; background: rgba(22, 163, 74, 0.16); color: #22c55e; }
 .bm-remote-e2e-toggle:disabled { opacity: 0.55; cursor: default; }
 .bm-remote-e2e-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
 .bm-remote-head-right { display: flex; align-items: center; gap: 10px; }
 .bm-remote-switch-wrap { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; color: var(--dsw-alias-label-secondary, #9b9ba4); user-select: none; }
 .bm-remote-switch { position: relative; width: 38px; height: 22px; border-radius: 999px; border: 0; padding: 0; cursor: pointer;
   background: var(--dsw-alias-border-l2, #32323d); transition: background .18s ease; flex: 0 0 auto; }
 .bm-remote-switch[data-checked='true'] { background: #22c55e; }
 .bm-remote-switch:disabled { opacity: 0.5; cursor: default; }
 .bm-remote-switch-thumb { position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%;
   background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.35); transition: transform .18s ease; }
 .bm-remote-switch[data-checked='true'] .bm-remote-switch-thumb { transform: translateX(16px); }
 .bm-remote-tabs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; padding: 4px; border-radius: 12px;
   background: var(--dsw-alias-bg-layer-1, #191920); border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); }
 .bm-remote-tab { appearance: none; border: 0; border-radius: 9px; padding: 8px 12px; font-size: 13px; font-weight: 600;
   background: transparent; color: var(--dsw-alias-label-secondary, #9b9ba4); cursor: pointer; transition: background .15s, color .15s; }
 .bm-remote-tab[data-active='true'] { background: #4d6bfe; color: #fff; }
 .bm-remote-tab:disabled { opacity: 0.55; cursor: default; }
 .bm-remote-explain { font-size: 12px; line-height: 1.65; color: var(--dsw-alias-label-secondary, #a2a2ad);
   padding: 10px 12px; border-radius: 10px; background: var(--dsw-alias-bg-layer-1, #191920);
   border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); }
 .bm-remote-hub-bar { display: flex; align-items: center; justify-content: space-between; gap: 10px;
   padding: 10px 12px; border-radius: 10px; border: 1px solid rgba(34,197,94,.32);
   background: rgba(34,197,94,.08); }
 .bm-remote-hub-meta { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
 .bm-remote-hub-email { font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-label-primary, #e7e7ea); word-break: break-all; }
 .bm-remote-hub-sub { font-size: 11.5px; color: var(--dsw-alias-label-secondary, #9b9ba4); line-height: 1.45; }
 .bm-remote-auth-wrap { display: flex; flex-direction: column; gap: 8px; }
 .bm-remote-auth-foot { display: flex; justify-content: flex-end; font-size: 11.5px; }
 .bm-remote-auth-foot a { color: #60a5fa; text-decoration: none; }
 .bm-remote-auth-foot a:hover { text-decoration: underline; }
 .bm-remote-status-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; background: #6b7280; }
 .bm-remote-status-dot[data-state='online'] { background: #22c55e; box-shadow: 0 0 0 3px rgba(34,197,94,.18); }
 .bm-remote-status-dot[data-state='starting'] { background: #f59e0b; }
 .bm-remote-addr-row { display: flex; align-items: center; gap: 8px; width: 100%; }
 .bm-remote-addr-row .bm-remote-link { flex: 1; min-width: 0; }
 .bm-remote-pw-inline { display: flex; gap: 8px; align-items: center; }
 .bm-remote-pw-inline .bm-remote-input { flex: 1; min-width: 0; }
 .bm-remote-actions-bar { display: flex; align-items: center; justify-content: flex-end; gap: 8px; width: 100%; }
 .bm-remote-named-box { display: flex; flex-direction: column; gap: 8px; padding: 11px 12px; border-radius: 12px;
   border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); background: var(--dsw-alias-bg-layer-1, #1d1d24); }
 .bm-remote-named-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
 .bm-remote-named-input { width: 100%; flex: 0 0 auto; min-width: 0; min-height: 34px; height: 34px; resize: none; }
 .bm-remote-login-state { font-size: 11.5px; }
 .bm-remote-login-state[data-ok='true'] { color: #16a34a; }
 .bm-remote-login-state[data-ok='false'] { color: #d97706; }
 .bm-remote-cf-section { display: flex; flex-direction: column; gap: 8px; }
 .bm-remote-local-login { margin-top: 6px; padding-top: 10px; border-top: 0.5px dashed var(--dsw-alias-border-l2, #2a2a31); }
 .bm-remote-local-auth { padding-bottom: 10px; border-bottom: 1px solid var(--dsw-alias-border-l2, #2a2a31); }
 .bm-remote-login-url { font-size: 11.5px; line-height: 16px; word-break: break-all; padding: 8px 10px; border-radius: 10px;
   background: var(--dsw-alias-bg-layer-1, #1d1d24); border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31);
   color: var(--dsw-alias-label-primary, #e8e8ec); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; max-height: 90px; overflow: auto; }

.bm-remote-backdrop { background: rgba(7,10,18,.58); backdrop-filter: blur(14px); padding: 20px; }
.bm-remote-dialog { width: min(680px, 94vw); max-height: 90vh; border-radius: 20px;
  border: 1px solid var(--dsw-alias-border-l2, #2a2a31);
  box-shadow: 0 28px 80px rgba(0,0,0,.35), 0 4px 16px rgba(0,0,0,.15); }
.bm-remote-head { padding: 22px 24px 16px; align-items: center; }
.bm-remote-head-main { display: flex; align-items: center; gap: 12px; min-width: 0; }
.bm-remote-head-icon { width: 42px; height: 42px; border-radius: 13px; display: flex; align-items: center; justify-content: center;
  flex: none; color: #4d6bfe; background: color-mix(in srgb, #4d6bfe 14%, transparent);
  border: 1px solid color-mix(in srgb, #4d6bfe 22%, transparent); }
.bm-remote-title { font-size: 18px; font-weight: 700; letter-spacing: -.2px; display: flex; align-items: center; gap: 6px; }
.bm-remote-sub { margin-top: 4px; font-size: 12.5px; line-height: 18px; }
.bm-remote-head-right { margin-left: auto; gap: 12px; }
.bm-remote-x { width: 32px; height: 32px; padding: 0; display: inline-flex; align-items: center; justify-content: center;
  font-size: 20px; border-radius: 10px; }
.bm-remote-body { padding: 0 24px 18px; gap: 16px; }
.bm-remote-explain { padding: 12px 14px; border-radius: 12px; font-size: 12px; line-height: 1.7; }
.bm-remote-auth-wrap { gap: 12px; }
.bm-remote-auth-card { padding: 18px; border-radius: 16px; border: 1px solid var(--dsw-alias-border-l2, #2a2a31);
  background: var(--dsw-alias-bg-layer-1, #1d1d24); display: flex; flex-direction: column; gap: 14px; }
.bm-remote-card-title { font-size: 14px; font-weight: 650; color: var(--dsw-alias-label-primary, #e8e8ec); }
.bm-remote-card-desc { margin-top: 4px; font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-secondary, #9b9ba4); }
.bm-remote-field { display: flex; flex-direction: column; gap: 6px; }
.bm-remote-label { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary, #9b9ba4); }
.bm-remote-input { width: 100%; height: 42px; min-height: 42px; box-sizing: border-box; padding: 0 12px; resize: none;
  border-radius: 11px; border: 1px solid var(--dsw-alias-border-l2, #2a2a31);
  background: var(--dsw-alias-card-fill, #17171c); color: var(--dsw-alias-label-primary, #e8e8ec);
  font: inherit; font-size: 13px; outline: none; transition: border-color .15s, box-shadow .15s, background .15s; }
.bm-remote-input:focus { border-color: #4d6bfe; box-shadow: 0 0 0 3px rgba(77,107,254,.16); }
.bm-remote-input::placeholder { color: var(--dsw-alias-label-tertiary, #777b86); }
.bm-remote-btn { height: 36px; padding: 0 14px; border-radius: 10px; font-size: 12.5px; font-weight: 500;
  display: inline-flex; align-items: center; justify-content: center; transition: background .15s, border-color .15s, transform .05s; }
.bm-remote-btn:active:not(:disabled) { transform: translateY(1px); }
.bm-remote-primary-btn { width: 100%; height: 42px; background: #4d6bfe; color: #fff; border-color: transparent;
  font-weight: 650; box-shadow: 0 6px 18px rgba(77,107,254,.24); }
.bm-remote-primary-btn:hover:not(:disabled) { background: #4261f0; }
.bm-remote-auth-foot { display: flex; justify-content: flex-end; margin-top: -2px; }
.bm-remote-auth-foot a { font-size: 12px; }
.bm-remote-alert { padding: 10px 12px; border-radius: 12px; font-size: 12px; line-height: 1.6; }
.bm-remote-alert-error { background: rgba(239,68,68,.10); border: 1px solid rgba(239,68,68,.3);
  color: var(--dsw-alias-label-primary, #e8e8ec); }
.bm-remote-advanced { border-top: 1px solid var(--dsw-alias-border-l2, #2a2a31); padding-top: 12px; }
.bm-remote-advanced-toggle { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary, #9b9ba4);
  font: inherit; font-size: 12px; font-weight: 600; padding: 2px 0; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
.bm-remote-advanced-toggle:hover { color: var(--dsw-alias-label-primary, #e8e8ec); }
.bm-remote-advanced-body { margin-top: 10px; display: flex; flex-direction: column; gap: 8px; }
.bm-remote-advanced-row { display: flex; gap: 8px; align-items: center; }
.bm-remote-advanced-row .bm-remote-input { flex: 1; min-width: 0; }
.bm-remote-hub-bar { padding: 14px 16px; border-radius: 16px; border: 1px solid rgba(34,197,94,.28);
  background: color-mix(in srgb, #22c55e 8%, var(--dsw-alias-bg-layer-1, #1d1d24)); }
.bm-remote-hub-email { font-size: 13px; }
.bm-remote-hub-sub { font-size: 11.5px; }
.bm-remote-status-card { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-radius: 16px;
  border: 1px solid var(--dsw-alias-border-l2, #2a2a31); background: var(--dsw-alias-bg-layer-1, #1d1d24); }
.bm-remote-status-icon { width: 38px; height: 38px; border-radius: 12px; display: flex; align-items: center; justify-content: center;
  flex: none; color: #16a34a; background: color-mix(in srgb, #22c55e 14%, transparent); }
.bm-remote-status-copy { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.bm-remote-status-title { font-size: 13px; font-weight: 650; color: var(--dsw-alias-label-primary, #e8e8ec); }
.bm-remote-status-desc { font-size: 11.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary, #9b9ba4); }
.bm-remote-status-pill { margin-left: auto; padding: 5px 10px; border-radius: 999px; font-size: 11px; font-weight: 650;
  background: rgba(34,197,94,.12); color: #16a34a; white-space: nowrap; }
.bm-remote-status-pill[data-state='starting'] { background: rgba(245,158,11,.14); color: #d97706; }
.bm-remote-status-pill[data-state='off'] { background: rgba(107,114,128,.14); color: var(--dsw-alias-label-secondary, #9b9ba4); }
.bm-remote-host-card { margin-top: 14px; padding: 12px 14px !important; border-radius: 14px !important;
  border: 1px solid var(--dsw-alias-border-l2, #2a2a31) !important; background: var(--dsw-alias-bg-layer-1, #1d1d24) !important; }
.bm-remote-host-card .bm-remote-btn { height: 32px; padding: 0 12px; font-size: 11.5px; }
.bm-remote-foot { padding: 14px 24px 18px; background: transparent; border-top: 1px solid var(--dsw-alias-border-l2, #2a2a31); }
.bm-remote-actions-bar { gap: 10px; }
.bm-remote-busy { padding: 10px 12px; border-radius: 10px; background: rgba(77,107,254,.08); }
.bm-remote-error { padding: 10px 12px; border-radius: 10px; background: rgba(220,38,38,.08);
  border: 1px solid rgba(220,38,38,.18); }
.bm-remote-toast { padding: 4px 10px; border-radius: 999px; background: rgba(22,163,74,.10); }
@media (max-width: 560px) {
  .bm-remote-dialog { width: 100%; max-height: 94vh; border-radius: 18px; }
  .bm-remote-head { padding: 18px 18px 12px; }
  .bm-remote-body { padding: 0 18px 14px; }
  .bm-remote-foot { padding: 12px 18px 16px; }
  .bm-remote-head-icon { width: 38px; height: 38px; }
}

.bm-remote-auth-tabs { display: flex; gap: 4px; padding: 4px; border-radius: 12px; background: var(--dsw-alias-bg-layer-1, #1d1d24);
  border: 1px solid var(--dsw-alias-border-l2, #2a2a31); }
.bm-remote-auth-tab { flex: 1; height: 34px; border: 0; border-radius: 9px; background: transparent;
  color: var(--dsw-alias-label-secondary, #9b9ba4); font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer;
  transition: background .15s, color .15s, box-shadow .15s; }
.bm-remote-auth-tab:hover:not(:disabled) { color: var(--dsw-alias-label-primary, #e8e8ec); }
.bm-remote-auth-tab[data-active='true'] { background: var(--dsw-alias-card-fill, #17171c);
  color: var(--dsw-alias-label-primary, #e8e8ec); box-shadow: 0 1px 4px rgba(0,0,0,.10), inset 0 0 0 1px var(--dsw-alias-border-l2, #2a2a31); }
.bm-remote-auth-tab:disabled { opacity: .55; cursor: default; }
.bm-remote-code-row { display: flex; align-items: center; gap: 8px; }
.bm-remote-code-row .bm-remote-input { flex: 1; min-width: 0; }
.bm-remote-code-btn { height: 42px; flex: none; padding: 0 14px; white-space: nowrap; }
.bm-remote-link-btn { appearance: none; border: 0; background: transparent; color: #4d6bfe; font: inherit; font-size: 12px;
  font-weight: 500; padding: 0; cursor: pointer; }
.bm-remote-link-btn:hover:not(:disabled) { text-decoration: underline; }
.bm-remote-link-btn:disabled { opacity: .5; cursor: default; }
.bm-remote-auth-foot { justify-content: space-between; align-items: center; gap: 10px; margin-top: 0; }
.bm-remote-divider { display: flex; align-items: center; gap: 10px; color: var(--dsw-alias-label-tertiary, #777b86);
  font-size: 11.5px; margin: 2px 0; }
.bm-remote-divider::before, .bm-remote-divider::after { content: ''; flex: 1; height: 1px;
  background: var(--dsw-alias-border-l2, #2a2a31); }
.bm-remote-github-btn { width: 100%; height: 42px; gap: 8px; border-radius: 10px; font-size: 13px; font-weight: 600;
  color: var(--dsw-alias-label-primary, #e8e8ec);
  background: var(--dsw-alias-bg-layer-1, #1d1d24);
  border: 1px solid var(--dsw-alias-border-l2, #2a2a31); }
.bm-remote-github-btn:hover:not(:disabled) {
  border-color: var(--dsw-alias-label-secondary, #9b9ba4);
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #e8e8ec) 6%, var(--dsw-alias-bg-layer-1, #1d1d24)); }
.bm-remote-github-wait { display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 10px 12px; border-radius: 10px; font-size: 12px;
  color: var(--dsw-alias-label-primary, #e8e8ec);
  background: rgba(77,107,254,.08); border: 1px solid rgba(77,107,254,.24); }
.bm-remote-github-wait-actions { display: inline-flex; align-items: center; gap: 10px; flex: none; }
    `

    const CSS = `
      .bm-switch { display: inline-flex; align-items: center; gap: 2px; padding: 2px; box-sizing: border-box;
        height: 38px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md);
        background: var(--dsw-alias-bg-layer-1); flex: none; }
      .bm-switch button { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary);
        font: inherit; font-size: 12px; line-height: 16px; padding: 0 8px; height: 30px; border-radius: 6px; cursor: pointer;
        white-space: nowrap; }
      .bm-switch button[data-active='true'] { background: var(--dsw-alias-button-ghost-active-fill); color: var(--dsw-alias-label-primary);
        box-shadow: inset 0 0 0 0.5px var(--dsw-alias-button-ghost-active-border); }
      .bm-switch button:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-switch button[data-active='true']:hover { background: var(--dsw-alias-button-ghost-active-hover); }
      .bm-rail { appearance: none; width: 36px; height: 36px; padding: 0; display: inline-flex; align-items: center;
        justify-content: center; border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md);
        background: var(--dsw-alias-button-elevated-fill); color: var(--dsw-alias-label-primary); cursor: pointer; }
      .bm-rail:hover { background: var(--dsw-alias-button-floating-hover); }
      .bm-page { box-sizing: border-box; height: 100%; overflow: auto; padding: 40px 32px 64px;
        background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; }
      .bm-inner { max-width: 880px; margin: 0 auto; display: flex; flex-direction: column; gap: 22px; }
      .bm-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
      .bm-eyebrow { font-size: 12px; line-height: 16px; letter-spacing: 0.04em; text-transform: uppercase;
        color: var(--dsw-alias-label-tertiary); margin-bottom: 6px; }
      .bm-title { margin: 0; font-size: 26px; line-height: 34px; font-weight: 600; }
      .bm-sub { margin: 6px 0 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); max-width: 560px; }
      .bm-btn { appearance: none; font: inherit; font-size: 13px; line-height: 18px; height: 34px; padding: 0 14px;
        border-radius: var(--dsw-radius-md); border: 0.5px solid var(--dsw-alias-border-l3); cursor: pointer;
        background: var(--dsw-alias-button-elevated-fill); color: var(--dsw-alias-label-primary); }
      .bm-btn:hover { background: var(--dsw-alias-button-floating-hover); }
      .bm-btn.primary { background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-inverted); border-color: transparent; }
      .bm-btn.primary:hover { background: var(--dsw-alias-button-primary-hover); color: var(--dsw-alias-label-primary-inverted); }
      .bm-btn.danger { color: var(--dsw-alias-label-error); }
      .bm-btn:disabled { opacity: 0.55; cursor: default; }
      .bm-btn.small { height: 28px; padding: 0 10px; font-size: 12px; }
      .bm-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
      .bm-card { display: flex; flex-direction: column; gap: 10px; padding: 14px; box-sizing: border-box;
        border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg);
        background: var(--dsw-alias-card-fill); }
      .bm-card-top { display: flex; align-items: center; gap: 10px; }
      .bm-avatar { width: 36px; height: 36px; border-radius: 12px; display: inline-flex; align-items: center;
        justify-content: center; color: #fff; font-weight: 600; font-size: 15px; flex: none; }
      .bm-name { font-size: 14px; line-height: 20px; font-weight: 600; }
      .bm-role { font-size: 12px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
      .bm-chip { margin-left: auto; font-size: 11px; line-height: 16px; padding: 1px 8px; border-radius: 999px;
        color: var(--dsw-alias-label-secondary); border: 0.5px solid var(--dsw-alias-border-l3); white-space: nowrap; }
      .bm-form-hint { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
      .bm-audit-verdict { margin-left: auto; font-size: 11px; line-height: 16px; padding: 1px 8px;
        border-radius: 999px; border: 0.5px solid var(--dsw-alias-border-l3);
        color: var(--dsw-alias-label-secondary); }
      .bm-audit-verdict[data-verdict='ready'] { color: var(--dsw-alias-state-success, #1a7f37);
        border-color: currentColor; }
      .bm-audit-verdict[data-verdict='thin'] { color: var(--dsw-alias-state-warning, #9a6700);
        border-color: currentColor; }
      .bm-audit-verdict[data-verdict='vague'] { color: var(--dsw-alias-state-error, #cf222e);
        border-color: currentColor; }
      .bm-audit-parts { display: flex; flex-wrap: wrap; gap: 4px; margin: 4px 0 8px; }
      .bm-audit-issues { margin: 0; padding-left: 18px; font-size: 12px; line-height: 18px;
        color: var(--dsw-alias-label-secondary); }
      .bm-audit-issues li[data-level='error'] { color: var(--dsw-alias-state-error, #cf222e); }
      .bm-audit-issues li[data-level='warning'] { color: var(--dsw-alias-state-warning, #9a6700); }
      .bm-advanced { border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md);
        padding: 8px 10px; display: flex; flex-direction: column; gap: 8px; }
      .bm-advanced > summary { cursor: pointer; font-size: 12px; line-height: 18px; font-weight: 600;
        color: var(--dsw-alias-label-secondary); }
      .bm-advanced[open] > summary { margin-bottom: 2px; }
      .bm-dir { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-desc { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary);
        display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; min-height: 18px; }
      .bm-card-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: auto; }
      .bm-empty { border: 0.5px dashed var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-lg);
        padding: 28px 20px; text-align: center; background: var(--dsw-alias-bg-layer-1); }
      .bm-empty h2 { margin: 0 0 6px; font-size: 16px; line-height: 24px; }
      .bm-empty p { margin: 0 auto 14px; font-size: 13px; line-height: 20px; max-width: 480px;
        color: var(--dsw-alias-label-secondary); }
      .bm-form { border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg);
        background: var(--dsw-alias-card-fill); padding: 18px; display: flex; flex-direction: column; gap: 14px; }
      .bm-form h2 { margin: 0; font-size: 16px; line-height: 24px; }
      .bm-label { display: flex; flex-direction: column; gap: 6px; font-size: 12px; line-height: 16px;
        color: var(--dsw-alias-label-secondary); }
      .bm-input, .bm-area { font: inherit; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-primary);
        background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l3);
        border-radius: var(--dsw-radius-md); padding: 8px 10px; box-sizing: border-box; width: 100%; }
      .bm-input:focus, .bm-area:focus { outline: none; border-color: var(--dsw-alias-border-selected); }
      .bm-area { resize: vertical; min-height: 84px; }
      .bm-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
      .bm-swatches { display: flex; gap: 8px; flex-wrap: wrap; }
      .bm-swatch { width: 24px; height: 24px; border-radius: 8px; border: 2px solid transparent; cursor: pointer; padding: 0; }
      .bm-swatch[data-active='true'] { border-color: var(--dsw-alias-label-primary); }
      .bm-form-actions { display: flex; justify-content: flex-end; gap: 8px; }
      .bm-model-box { display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: var(--dsw-radius-md);
        border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); }
      .bm-model-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
      .bm-model-title { font-size: 12px; line-height: 16px; color: var(--dsw-alias-label-secondary); }
      .bm-seg { display: inline-flex; gap: 2px; padding: 2px; border-radius: 7px; background: var(--dsw-alias-bg-layer-2);
        border: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-seg button { appearance: none; border: 0; background: transparent; font: inherit; font-size: 11px; line-height: 16px;
        padding: 2px 9px; border-radius: 5px; color: var(--dsw-alias-label-secondary); cursor: pointer; }
      .bm-seg button[data-active='true'] { background: var(--dsw-alias-button-ghost-active-fill); color: var(--dsw-alias-label-primary); }
      .bm-model-head .bm-btn { margin-left: auto; }
      .bm-model-hint { font-size: 11px; line-height: 17px; color: var(--dsw-alias-label-tertiary); }
      .bm-model-now { font-size: 11px; line-height: 17px; color: var(--dsw-alias-label-secondary); }
      .bm-model-empty { font-size: 12px; line-height: 20px; color: var(--dsw-alias-label-tertiary); }
      .bm-model-caps { display: flex; gap: 6px; flex-wrap: wrap; }
      .bm-cap { font-size: 10.5px; line-height: 16px; padding: 1px 7px; border-radius: 999px;
        border: 0.5px solid var(--dsw-alias-border-l3); color: var(--dsw-alias-label-tertiary); white-space: nowrap; }
      .bm-cap[data-state='yes'] { color: var(--dsw-alias-label-success, #2f9e6e); border-color: color-mix(in srgb, #2f9e6e 45%, transparent); }
      .bm-cap[data-state='no'] { color: var(--dsw-alias-label-tertiary); }
      .bm-model-pill { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        font-size: 10.5px; line-height: 16px; padding: 1px 8px; border-radius: 999px;
        color: var(--dsw-alias-label-tertiary); border: 0.5px solid var(--dsw-alias-border-l3); }
      .bm-error { font-size: 12px; line-height: 18px; padding: 8px 10px; border-radius: var(--dsw-radius-md);
        color: var(--dsw-alias-label-error); background: var(--dsw-alias-bg-layer-1);
        border: 0.5px solid var(--dsw-alias-border-l3); }
      .bm-ok { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .bm-brief { border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg);
        background: var(--dsw-alias-bg-layer-1); padding: 16px; display: flex; flex-direction: column; gap: 10px; }
      .bm-brief h2 { margin: 0; font-size: 14px; line-height: 20px; }
      .bm-brief p { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .bm-picks { display: flex; flex-wrap: wrap; gap: 8px; }
      .bm-pick { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; line-height: 16px;
        padding: 4px 10px; border-radius: 999px; border: 0.5px solid var(--dsw-alias-border-l3);
        color: var(--dsw-alias-label-secondary); cursor: pointer; user-select: none; }
      .bm-pick[data-on='true'] { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-selected);
        background: var(--dsw-alias-button-ghost-active-fill); }


      .bm-section { display: flex; align-items: center; justify-content: space-between; gap: 6px;
        padding: 10px 6px 4px; font-size: 10px; line-height: 14px; letter-spacing: 0.04em;
        text-transform: uppercase; color: var(--dsw-alias-label-tertiary); }
      .bm-section-add { appearance: none; border: 0; background: transparent; font: inherit; font-size: 10px;
        color: var(--dsw-alias-label-tertiary); cursor: pointer; padding: 0 4px; }
      .bm-section-add:hover { color: var(--dsw-alias-label-primary); }
      .bm-frow { appearance: none; border: 0; background: transparent; font: inherit; width: 100%; box-sizing: border-box;
        display: flex; align-items: center; gap: 11px; padding: 8px 8px; border-radius: var(--dsw-radius-md);
        color: var(--dsw-alias-label-primary); cursor: pointer; text-align: left; }
      .bm-frow:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-frow[data-active='true'] { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-frow-text { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1; }
      .bm-frow-top { display: flex; align-items: baseline; gap: 6px; min-width: 0; }
      .bm-frow-name { font-size: 14px; line-height: 18px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-frow-time { margin-left: auto; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
      .bm-frow-preview { font-size: 12.5px; line-height: 17px; color: var(--dsw-alias-label-tertiary);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-unread { width: 6px; height: 6px; border-radius: 50%; flex: none; background: var(--dsw-alias-brand-primary); }
      .bm-frow[data-unread='true'] .bm-frow-name { font-weight: 650; }
      .bm-frow-pin { flex: none; color: var(--dsw-alias-label-tertiary); display: inline-flex; }
      .bm-frow-pin svg { width: 12px; height: 12px; }
      .bm-ctx { position: fixed; z-index: 240; min-width: 196px; padding: 6px; box-sizing: border-box;
        background: var(--bm-menu-bg, #fff); color: var(--dsw-alias-label-primary);
        border: 0.5px solid var(--dsw-alias-border-l2, #e5e5ea); border-radius: 12px;
        box-shadow: 0 10px 32px rgba(15, 23, 42, 0.14); }
      .bm-ctx-item { appearance: none; border: 0; background: transparent; font: inherit; width: 100%;
        display: flex; align-items: center; gap: 10px; height: 36px; padding: 0 10px; border-radius: 8px;
        color: inherit; cursor: pointer; text-align: left; }
      .bm-ctx-item:hover, .bm-ctx-item[data-open='true'] { background: var(--dsw-alias-interactive-bg-hover, #f2f2f5); }
      .bm-ctx-item svg { width: 16px; height: 16px; flex: none; color: var(--dsw-alias-label-secondary); }
      .bm-ctx-item span { flex: 1; min-width: 0; font-size: 13px; line-height: 18px; }
      .bm-ctx-item[data-danger='true'] { color: #e5484d; }
      .bm-ctx-item[data-danger='true'] svg { color: #e5484d; }
      .bm-ctx-sep { height: 0.5px; margin: 4px 8px; background: var(--dsw-alias-border-l2, #e5e5ea); }
      .bm-ctx-fly { position: absolute; top: 0; left: calc(100% + 4px); min-width: 148px; }
      .bm-ctx-fly[data-side='left'] { left: auto; right: calc(100% + 4px); }
      .bm-ctx-wrap { position: relative; }
      .bm-ctx-note { padding: 4px 10px 2px; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
      .bm-ctx-name { display: block; width: calc(100% - 12px); margin: 4px 6px 2px; box-sizing: border-box;
        height: 30px; padding: 0 8px; border-radius: 7px; border: 0.5px solid var(--dsw-alias-border-l2);
        background: var(--dsw-alias-bg-base, #fff); color: inherit; font: inherit; font-size: 12px; }
      .bm-msg-name { font-size: 10px; line-height: 14px; font-weight: 600; color: var(--dsw-alias-label-tertiary); margin-bottom: 3px; }
      .bm-page-split { display: flex; height: 100%; padding: 0; overflow: hidden; }
      /* 中/右两栏顶到窗口最上方（不再整体下移），窗口顶部留白只在左栏内部消化，
         并让左栏从最顶部就铺满侧栏底色，消除顶部与左侧分区块的色差。 */
      .bm-page-split > .bm-pane { padding-top: calc(var(--dsh-frame-top-clearance, 0px) + 10px); }
      .bm-pane { width: 296px; flex: none; box-sizing: border-box; display: flex; flex-direction: column;
        border-right: 0.5px solid var(--dsw-alias-border-l2); padding: 12px 8px; gap: 6px; overflow: hidden; }
      .bm-pane-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 6px 6px; }
      .bm-pane-title { font-size: 13px; line-height: 18px; font-weight: 600; }
      .bm-search { font: inherit; font-size: 12px; line-height: 18px; box-sizing: border-box; width: 100%;
        padding: 6px 9px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1);
        border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); }
      .bm-search:focus { outline: none; border-color: var(--dsw-alias-border-selected); }
      .bm-groups { flex: 1; overflow: auto; display: flex; flex-direction: column; gap: 1px; }
      .bm-group { display: flex; flex-direction: column; }
      .bm-grow { appearance: none; border: 0; background: transparent; font: inherit; width: 100%; box-sizing: border-box;
        display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 6px; border-radius: var(--dsw-radius-md);
        color: var(--dsw-alias-label-primary); cursor: pointer; text-align: left; }
      .bm-grow:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-grow[data-active='true'] { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-avatar-sm { width: 22px; height: 22px; border-radius: 7px; font-size: 10px; }
      .bm-group-avatar { position: relative; display: inline-block; flex: none; vertical-align: middle; }
      .bm-group-avatar-item { position: absolute; display: block; line-height: 0; overflow: hidden; box-sizing: border-box;
        background: transparent; }
      .bm-group-avatar-item-av { border-radius: inherit !important; }
      .bm-avatar-lg { width: 40px; height: 40px; border-radius: 13px; font-size: 16px; }
      .bm-grow-text { display: flex; flex-direction: column; min-width: 0; flex: 1; }
      .bm-grow-name { font-size: 12px; line-height: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-grow-role { font-size: 11px; line-height: 14px; color: var(--dsw-alias-label-tertiary);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-grow-count { margin-left: auto; font-size: 10px; line-height: 16px; min-width: 18px; text-align: center;
        border-radius: 999px; color: var(--dsw-alias-label-tertiary); background: var(--dsw-alias-bg-layer-1); }
      .bm-gsessions { display: flex; flex-direction: column; gap: 1px; padding: 1px 0 4px 28px; }
      .bm-srow { appearance: none; border: 0; background: transparent; font: inherit; display: flex; align-items: center;
        gap: 7px; height: 28px; padding: 0 6px; width: 100%; border-radius: var(--dsw-radius-md); cursor: pointer;
        color: var(--dsw-alias-label-secondary); text-align: left; }
      .bm-srow:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-srow[data-primary='true'] { color: var(--dsw-alias-label-primary); }
      .bm-srow-dot { width: 5px; height: 5px; border-radius: 50%; flex: none; background: var(--dsw-alias-label-tertiary); opacity: 0.5; }
      .bm-srow-dot[data-running='true'] { background: var(--dsw-alias-brand-primary); opacity: 1; }
      .bm-srow-title { font-size: 12px; line-height: 16px; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-srow-time { font-size: 10px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
      .bm-srow-wrap { position: relative; }
      .bm-srow-wrap[data-active='true'] .bm-srow { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-srow-tag { font-size: 9px; line-height: 14px; padding: 0 4px; border-radius: 999px;
        color: var(--dsw-alias-label-tertiary); background: var(--dsw-alias-bg-layer-1); flex: none; }
      .bm-srow-ops { display: none; position: absolute; right: 4px; top: 0; height: 28px; align-items: center; gap: 2px;
        padding-left: 12px; background: linear-gradient(90deg, transparent, var(--dsw-alias-bg-layer-0) 30%); }
      .bm-srow-wrap:hover .bm-srow-ops, .bm-srow-wrap[data-active='true'] .bm-srow-ops { display: flex; }
      .bm-srow-op { appearance: none; border: 0; background: transparent; font: inherit; font-size: 10px; line-height: 16px;
        padding: 0 5px; height: 18px; border-radius: var(--dsw-radius-sm); cursor: pointer;
        color: var(--dsw-alias-label-tertiary); }
      .bm-srow-op:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-srow-op.danger:hover { color: var(--dsw-alias-danger, #e5484d); }
      .bm-srow-confirm { display: flex; align-items: center; gap: 4px; padding: 2px 4px; font-size: 10px;
        color: var(--dsw-alias-label-secondary); flex-wrap: wrap; }
      .bm-block-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .bm-chat-hint { font-size: 11px; margin: 2px 0 6px; }
      .bm-archives { margin-top: 10px; }
      .bm-archives h4 { margin: 0 0 4px; font-size: 11px; color: var(--dsw-alias-label-tertiary); font-weight: 500; }
      .bm-archive-row { cursor: default; opacity: 0.8; }
      .bm-pane-foot { border-top: 0.5px solid var(--dsw-alias-border-l2); padding-top: 8px; display: flex; }
      .bm-pane-empty { padding: 12px 8px; }
      /* Bot sidebar collapse: a wider rail keeps every Bot one click away. */
      .bm-pane { transition: width 180ms var(--ds-ease-in-out, ease), padding 180ms var(--ds-ease-in-out, ease); }
      .bm-pane[data-collapsed='true'] { width: 80px; padding: 12px 8px; gap: 10px; align-items: center; }
      .bm-pane[data-collapsed='true'] .bm-pane-head { justify-content: center; width: 100%; padding: 2px 0; }
      .bm-pane-actions { display: flex; align-items: center; gap: 4px; flex: none; }
      .bm-pane-collapse { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-tertiary);
        width: 24px; height: 24px; padding: 0; display: inline-flex; align-items: center; justify-content: center;
        border-radius: var(--dsw-radius-sm, 6px); cursor: pointer; flex: none; }
      .bm-pane-collapse:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-pane-rail { flex: 1; min-height: 0; width: 100%; display: flex; flex-direction: column; align-items: center;
        gap: 4px; overflow-y: auto; overflow-x: hidden; padding: 2px 0; scrollbar-width: none; }
      .bm-pane-rail::-webkit-scrollbar { width: 0; }
      .bm-pane-rail-btn { appearance: none; border: 0; background: transparent; padding: 3px; width: 48px; height: 48px;
        display: inline-flex; align-items: center; justify-content: center; border-radius: 12px; cursor: pointer;
        color: var(--dsw-alias-label-secondary); position: relative; flex: none; }
      .bm-pane-rail-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-pane-rail-btn[data-active='true'] { background: var(--dsw-alias-button-ghost-active-fill); }
      .bm-pane-rail-btn[data-active='true']::after { content: ''; position: absolute; left: -3px; top: 10px; bottom: 10px;
        width: 2px; border-radius: 2px; background: var(--dsw-alias-brand-primary); }
      .bm-pane-rail-dot { position: absolute; right: 3px; bottom: 3px; width: 7px; height: 7px; border-radius: 50%;
        background: var(--dsw-alias-brand-primary); border: 1.5px solid var(--dsw-alias-bg-base); }
      .bm-pane-rail-sep { width: 24px; height: 1px; background: var(--dsw-alias-border-l2); margin: 2px 0; flex: none; }
      .bm-pane-rail-foot { width: 100%; display: flex; flex-direction: column; align-items: center; gap: 2px;
        border-top: 0.5px solid var(--dsw-alias-border-l2); padding-top: 6px; flex: none; }
      .bm-pane-rail-empty { font-size: 11px; color: var(--dsw-alias-label-tertiary); padding: 4px 0; }
      .bm-pane-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 8px;
        min-height: 32px; padding: 0 2px; flex: none; }
      .bm-pane-toolbar-end { display: flex; align-items: center; gap: 2px; margin-left: auto; }
      .bm-pane-tool { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary);
        width: 32px; height: 32px; padding: 0; display: inline-flex; align-items: center; justify-content: center;
        border-radius: 8px; cursor: pointer; flex: none; }
      .bm-pane-tool:hover, .bm-pane-tool[aria-pressed='true'] { background: var(--dsw-alias-interactive-bg-hover);
        color: var(--dsw-alias-label-primary); }
      .bm-pane-hero { appearance: none; border: 0; background: transparent; font: inherit; width: 100%;
        display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 10px 8px 12px;
        cursor: pointer; color: var(--dsw-alias-label-primary); flex: none; }
      .bm-pane-hero .bm-avatar, .bm-pane-hero .bm-avatar-lg, .bm-pane-hero .bm-avatar-xl,
      .bm-pane-hero [class*='bm-avatar'] { border-radius: 50% !important; }
      .bm-pane-hero-name { font-size: 14px; line-height: 20px; font-weight: 600; max-width: 100%;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-pane .bm-frow .bm-avatar, .bm-pane .bm-frow .bm-avatar-live, .bm-pane .bm-frow .bm-group-avatar,
      .bm-pane .bm-frow [class*='bm-avatar'] { border-radius: 50% !important; }
      .bm-pane-foot-user { appearance: none; border: 0; background: transparent; font: inherit;
        display: inline-flex; align-items: center; gap: 10px; min-width: 0; flex: 1; height: 42px;
        padding: 0 6px; border-radius: 10px; cursor: pointer; color: var(--dsw-alias-label-primary); text-align: left; }
      .bm-pane-foot-user:hover, .bm-pane-foot-user[data-active='true'] { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-pane-foot-user .bm-avatar, .bm-pane-foot-user .bm-avatar-live, .bm-pane-foot-user [class*='bm-avatar'] { border-radius: 50% !important; }
      .bm-pane-foot-user-name { font-size: 14px; line-height: 20px; font-weight: 500;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-pane-foot-grid { margin-left: auto; }
      /* Standalone page: no shell chrome. The narrow-screen drawer keeps its own
         overlay so it can never strand an inert page behind a hidden column. */
      html[data-bm-page='standalone'] [data-shell-leading] { display: none !important; }
      html[data-bm-page='standalone'] [data-slot='root'] > div:not([data-sidebar-drawer]) > [class*='sidebarCol'],
      html[data-bm-page='standalone'] [data-slot='root'] > div:not([data-sidebar-drawer]) > [class*='handle'][data-side='sidebar'] { display: none !important; }
      html[data-bm-page='standalone'] [data-slot='root'] > div:not([data-sidebar-drawer]):has(> [class*='sidebarCol']) {
        grid-template-columns: 0 minmax(0px, 1fr) minmax(0px, 0px) !important; }
      /* The drawer band exists only for the opener this page hides. */
      html[data-bm-page='standalone'] [data-slot='root'] > div[data-sidebar-drawer] [data-global-panel] { padding-top: 0 !important; }
      .bm-detail-col { flex: 1; min-width: 0; overflow: auto; padding: 28px 32px 48px; }
      .bm-detail { max-width: 720px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
      .bm-dhead { display: flex; align-items: center; gap: 12px; }
      .bm-dhead-text { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
      .bm-name-lg { font-size: 18px; line-height: 24px; }
      .bm-dactions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      .bm-confirm { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
      .bm-block { display: flex; flex-direction: column; gap: 6px; border-top: 0.5px solid var(--dsw-alias-border-l2); padding-top: 14px; }
      .bm-block h3 { margin: 0; font-size: 12px; line-height: 16px; font-weight: 600; color: var(--dsw-alias-label-tertiary);
        text-transform: uppercase; letter-spacing: 0.03em; }
      .bm-block p { margin: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }
      .bm-slist { display: flex; flex-direction: column; gap: 2px; }
      .bm-muted { color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
      .bm-detail-empty { max-width: 520px; margin: 48px auto; }

      .bm-chat { flex: 1; min-width: 0; display: flex; flex-direction: column; height: 100%; }
      .bm-chat-head { display: flex; align-items: center; gap: 10px; padding: 10px 16px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l2); flex: none; }
      .bm-chat-title { display: flex; flex-direction: column; min-width: 0; }
      .bm-chat-title .bm-name { font-size: 13px; line-height: 18px; }
      .bm-chat-title .bm-role { font-size: 11px; line-height: 15px; }
      .bm-chat-status { margin-left: auto; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
      .bm-chat-status[data-running='true'] { color: var(--dsw-alias-brand-primary); }
      .bm-log { flex: 1; overflow: auto; padding: 16px 18px; display: flex; flex-direction: column; gap: 10px; }
      .bm-msg { max-width: 78%; font-size: 13px; line-height: 20px; white-space: pre-wrap; word-break: break-word;
        padding: 8px 11px; border-radius: var(--dsw-radius-md); }
      .bm-msg-user { align-self: flex-end; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
        border: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-msg-bot { align-self: flex-start; background: var(--dsw-alias-card-fill); color: var(--dsw-alias-label-primary);
        border: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-msg-live { opacity: 0.85; }
      .bm-toolrow { align-self: flex-start; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary);
        padding: 2px 6px; border-radius: 6px; background: var(--dsw-alias-bg-layer-1); }
      .bm-toolrow[data-error='true'] { color: var(--dsw-alias-label-error); }
      .bm-live-dot { display: inline-block; width: 6px; height: 6px; border-radius: 50%; margin-right: 6px;
        background: var(--dsw-alias-brand-primary); animation: bm-pulse 1.2s ease-in-out infinite; }
      @keyframes bm-pulse { 0%,100% { opacity: 0.25 } 50% { opacity: 1 } }
      .bm-log { gap: 18px; padding: 18px 22px 28px; }
      .bm-msg { max-width: 74%; font-size: 13.5px; line-height: 21px; white-space: pre-wrap; word-break: break-word;
        padding: 9px 12px; border-radius: 10px; }
      .bm-msg-user { align-self: flex-end; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
        border: 0.5px solid var(--dsw-alias-border-l2); border-bottom-right-radius: 4px; }
      .bm-turn { display: flex; flex-direction: column; gap: 6px; max-width: 880px; width: 100%; align-self: flex-start; }
      .bm-turn-who { display: flex; align-items: center; gap: 7px; }
      .bm-turn-name { font-size: 11.5px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
      .bm-avatar-xs { width: 18px; height: 18px; font-size: 9px; border-radius: 5px; }
      .bm-turn-body { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
      .bm-assistant-text { font-size: 13.5px; line-height: 22px; color: var(--dsw-alias-label-primary); word-break: break-word; }
      .bm-md { min-width: 0; }
      .bm-md-p { margin: 0 0 9px; white-space: pre-wrap; }
      .bm-md > :last-child { margin-bottom: 0; }
      .bm-md-heading { margin: 14px 0 6px; font-size: 14px; line-height: 20px; font-weight: 600; }
      .bm-md-list { margin: 0 0 9px; padding-left: 20px; }
      .bm-md-list li { margin: 2px 0; }
      .bm-md-quote { margin: 0 0 9px; padding: 2px 0 2px 10px; border-left: 2px solid var(--dsw-alias-border-l2);
        color: var(--dsw-alias-label-secondary); white-space: pre-wrap; }
      .bm-md a { color: var(--dsw-alias-brand-primary); text-decoration: none; }
      .bm-md a:hover { text-decoration: underline; }
      .bm-inline-code { font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace); font-size: 12px;
        padding: 1px 5px; border-radius: 5px; background: var(--dsw-alias-bg-layer-1);
        border: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-code { margin: 8px 0; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 8px; overflow: hidden;
        background: var(--dsw-alias-bg-layer-1); }
      .bm-code-head { display: flex; align-items: center; justify-content: space-between; padding: 4px 10px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-tertiary); font-size: 10.5px; }
      .bm-code-lang { text-transform: lowercase; letter-spacing: 0.02em; }
      .bm-code-copy { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-tertiary);
        font: inherit; cursor: pointer; padding: 1px 4px; border-radius: 4px; }
      .bm-code-copy:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); }
      .bm-code pre { margin: 0; padding: 10px 12px; overflow: auto; max-height: 420px; }
      .bm-code code { font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
        font-size: 12px; line-height: 18px; white-space: pre; color: var(--dsw-alias-label-primary); }
      .bm-cursor { display: inline-block; width: 7px; height: 15px; margin-left: 2px; vertical-align: -2px;
        border-radius: 1px; background: var(--dsw-alias-label-secondary); animation: bm-blink 1s step-end infinite; }
      @keyframes bm-blink { 0%,100% { opacity: 1 } 50% { opacity: 0 } }
      .bm-reason { border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 8px; overflow: hidden;
        background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 55%, transparent); max-width: 880px; }
      .bm-reason-head { display: flex; align-items: center; gap: 7px; width: 100%; padding: 5px 9px; border: 0;
        background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11.5px;
        line-height: 17px; cursor: pointer; text-align: left; }
      .bm-reason-icon { display: inline-flex; color: var(--dsw-alias-label-tertiary); flex: none; }
      .bm-reason-icon[data-running='true'] { color: var(--dsw-alias-brand-primary); animation: bm-pulse 1.2s ease-in-out infinite; }
      .bm-reason-title { flex: none; color: var(--dsw-alias-label-secondary); }
      .bm-reason-summary { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        color: var(--dsw-alias-label-tertiary); }
      .bm-reason-summary[data-shimmer='true'] { background: linear-gradient(90deg,
        var(--dsw-alias-label-tertiary) 0%, var(--dsw-alias-label-primary) 40%, var(--dsw-alias-label-tertiary) 80%);
        background-size: 220% 100%; -webkit-background-clip: text; background-clip: text; color: transparent;
        animation: bm-shimmer 1.8s linear infinite; }
      @keyframes bm-shimmer { from { background-position: 120% 0 } to { background-position: -120% 0 } }
      .bm-reason-body { border-top: 0.5px solid var(--dsw-alias-border-l1); padding: 9px 12px;
        color: var(--dsw-alias-label-secondary); font-size: 12.5px; line-height: 20px; max-height: 320px; overflow: auto; }
      .bm-reason-body .bm-md-p { white-space: pre-wrap; }
      .bm-tool { border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 8px; overflow: hidden;
        background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 45%, transparent); max-width: 880px; }
      .bm-tool-head { display: flex; align-items: center; gap: 8px; width: 100%; padding: 5px 9px; border: 0;
        background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11.5px;
        line-height: 17px; text-align: left; cursor: default; }
      .bm-tool-head[aria-expanded] { cursor: pointer; }
      .bm-tool-icon { display: inline-flex; color: var(--dsw-alias-label-tertiary); flex: none; }
      .bm-tool-name { flex: none; font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
        font-size: 11px; color: var(--dsw-alias-label-primary); }
      .bm-tool-summary { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        color: var(--dsw-alias-label-tertiary); font-family: var(--dsw-font-mono, ui-monospace, monospace);
        font-size: 10.5px; }
      .bm-tool-state { flex: none; font-size: 10px; color: var(--dsw-alias-label-tertiary); }
      .bm-tool[data-state='error'] { border-color: color-mix(in srgb, var(--dsw-alias-label-error) 35%, transparent); }
      .bm-tool[data-state='error'] .bm-tool-state { color: var(--dsw-alias-label-error); }
      .bm-tool[data-state='running'] .bm-tool-icon { color: var(--dsw-alias-brand-primary); }
      .bm-tool-chevron { flex: none; display: inline-block; transform: rotate(0deg); transition: transform .14s ease;
        opacity: 0.55; font-size: 13px; line-height: 1; }
      .bm-tool-chevron[data-open='true'] { transform: rotate(90deg); }
      .bm-tool-body { border-top: 0.5px solid var(--dsw-alias-border-l1); padding: 8px 10px;
        display: flex; flex-direction: column; gap: 8px; background: var(--dsw-alias-bg-layer-1); }
      .bm-tool-label { font-size: 9.5px; line-height: 14px; letter-spacing: 0.04em; text-transform: uppercase;
        color: var(--dsw-alias-label-tertiary); margin-bottom: 3px; }
      .bm-tool-body pre { margin: 0; font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
        font-size: 11px; line-height: 17px; white-space: pre-wrap; word-break: break-word; max-height: 300px;
        overflow: auto; color: var(--dsw-alias-label-secondary); }
      .bm-tool-empty { font-size: 11px; color: var(--dsw-alias-label-tertiary); }
      .bm-spin { display: inline-block; width: 11px; height: 11px; border-radius: 50%; flex: none;
        border: 1.5px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent);
        border-top-color: var(--dsw-alias-brand-primary); animation: bm-spin .7s linear infinite; }
      @keyframes bm-spin { to { transform: rotate(360deg) } }
      .bm-tail { display: flex; align-items: center; gap: 8px; font-size: 12px; line-height: 18px;
        color: var(--dsw-alias-label-tertiary); padding: 2px 1px; }
      .bm-tail-text { animation: bm-pulse 1.6s ease-in-out infinite; }
      .bm-turn-error { max-width: 880px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-error);
        border: 0.5px solid color-mix(in srgb, var(--dsw-alias-label-error) 35%, transparent);
        background: color-mix(in srgb, var(--dsw-alias-label-error) 8%, transparent);
        border-radius: 8px; padding: 8px 10px; white-space: pre-wrap; }
      .bm-turn-notice { font-size: 11.5px; color: var(--dsw-alias-label-tertiary); }
      /* ---- Composer: official DSH card-style input (rounded, elevated) ---- */
      .bm-compose { flex: none; padding: 8px 12px 12px; display: flex; flex-direction: column; gap: 12px;
        background: var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-1));
        border-radius: var(--dsw-radius-panel, 16px);
        box-shadow: var(--dsw-elevation-soft, 0 1px 3px rgba(0,0,0,0.06));
        border: 0.5px solid var(--dsw-alias-border-l2); position: relative; margin: 0 12px 12px; }
      .bm-compose-row { display: flex; gap: 12px; align-items: center; justify-content: space-between; width: 100%; }
      .bm-compose-left { display: flex; align-items: center; gap: 12px; }
      .bm-compose-right { display: flex; align-items: center; gap: 12px; margin-left: auto; }
      .bm-compose textarea { width: 100%; flex: 1 1 auto; resize: none; min-height: 24px; max-height: 168px;
        font: inherit; font-size: 15px;
        line-height: 24px; padding: 0; margin: 0; box-sizing: border-box; color: var(--dsw-alias-label-primary);
        background: transparent; border: none; outline: none; display: block;
        caret-color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
        overflow-y: auto; transition: height 180ms cubic-bezier(.2,.8,.2,1); }
      .bm-compose textarea::placeholder { color: var(--dsw-alias-label-caption); transition: opacity 180ms ease; }
      .bm-compose textarea:focus { outline: none; border: none; }
      .bm-compose textarea:focus::placeholder { opacity: 0.62; }
      .bm-compose-scroll { display: block; width: 100%; min-width: 0; }
      /* Clicking anywhere in the text row focuses the draft, like the official card. */
      .bm-compose-scroll, .bm-compose-card { cursor: text; }
      .bm-compose-card { display: flex; flex-direction: column; gap: 12px; }
      .bm-compose-row, .bm-compose-row * { cursor: default; }
      .bm-attach-btn { flex: none; width: 28px; height: 28px; padding: 0; border: none;
        border-radius: 999px; background: var(--dsw-specific-selector, var(--dsw-alias-bg-layer-2));
        color: var(--dsw-alias-label-primary); display: grid; place-items: center; cursor: pointer;
        font-size: 18px; line-height: 1;
        transition: transform 160ms cubic-bezier(.2,.8,.2,1), background-color 160ms ease, color 160ms ease; }
      .bm-attach-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-solid, var(--dsw-alias-bg-layer-3)); transform: scale(1.06); }
      .bm-attach-btn:active:not(:disabled) { transform: scale(0.94); }
      .bm-attach-btn:disabled { opacity: 0.5; cursor: default; }
      .bm-send-btn { flex: none; width: 34px; height: 34px; padding: 0; border: none;
        border-radius: 999px; background: var(--dsw-alias-button-info-fill, #3964FE);
        color: var(--dsw-alias-label-on-color, #fff); display: grid; place-items: center; cursor: pointer;
        transition: transform 180ms cubic-bezier(.2,.9,.2,1), background-color 160ms ease, box-shadow 180ms ease, opacity 160ms ease; }
      .bm-send-btn:hover:not(:disabled) { background: var(--dsw-alias-button-info-hover, #5178FF); transform: scale(1.06); }
      .bm-send-btn:active:not(:disabled) { transform: scale(0.92); }
      .bm-send-btn:disabled { opacity: 0.4; cursor: default; transform: none; }
      .bm-send-btn svg { width: 16px; height: 16px; transition: transform 180ms cubic-bezier(.2,.9,.2,1); }
      .bm-compose[data-ready='true'] .bm-send-btn:not(:disabled) svg { transform: none; }
      .bm-stop-btn { flex: none; width: 34px; height: 34px; padding: 0; border: none;
        border-radius: 999px; background: var(--dsw-alias-button-elevated-fill, var(--dsw-alias-bg-layer-2));
        color: var(--dsw-alias-label-primary); display: grid; place-items: center; cursor: pointer;
        font-size: 16px; line-height: 1;
        transition: transform 160ms cubic-bezier(.2,.8,.2,1), background-color 160ms ease; }
      .bm-stop-btn:active { transform: scale(0.92); }
      .bm-stop-btn:hover { background: var(--dsw-alias-button-floating-hover, var(--dsw-alias-bg-layer-3)); }
      .bm-mention-btn { flex: none; width: 28px; height: 28px; padding: 0; border: none;
        border-radius: 999px; background: var(--dsw-specific-selector, var(--dsw-alias-bg-layer-2));
        color: var(--dsw-alias-label-primary); display: grid; place-items: center; cursor: pointer;
        font-weight: 700; font-size: 14px; line-height: 1; }
      .bm-mention-btn:hover { background: var(--dsw-alias-interactive-bg-hover-solid, var(--dsw-alias-bg-layer-3)); }
      .bm-attach-list { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
      .bm-compose-seat .bm-attach-list,
      .bm-compose-wrap .bm-attach-list { padding: 2px 14px 0; box-sizing: border-box; }
      .bm-attach-item { display: flex; align-items: center; gap: 7px; max-width: 240px; padding: 4px 6px 4px 4px;
        border-radius: 9px; background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-attach-thumb { appearance: none; border: 0; padding: 0; width: 34px; height: 34px; flex: none;
        border-radius: 6px; overflow: hidden; background: var(--dsw-alias-bg-layer-2); cursor: zoom-in; }
      .bm-attach-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .bm-attach-file { flex: none; width: 34px; height: 34px; border-radius: 6px; display: grid; place-items: center;
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 16px; line-height: 1; }
      .bm-attach-meta { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
      .bm-attach-name { font-size: 11px; line-height: 15px; color: var(--dsw-alias-label-secondary);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 132px; }
      .bm-attach-size { font-size: 10px; line-height: 13px; color: var(--dsw-alias-label-tertiary);
        font-variant-numeric: tabular-nums; }
      .bm-attach-remove { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-tertiary);
        font: inherit; font-size: 14px; line-height: 16px; cursor: pointer; padding: 0 2px; flex: none; }
      .bm-attach-remove:hover { color: var(--dsw-alias-label-error); }
      .bm-attach-tools { display: inline-flex; align-items: center; gap: 8px; }
      .bm-attach-count { font-size: 10.5px; line-height: 14px; color: var(--dsw-alias-label-tertiary);
        font-variant-numeric: tabular-nums; }
      .bm-compose[data-drag='true'] { outline: 1px dashed var(--dsw-alias-border-selected); outline-offset: 3px;
        border-radius: var(--dsw-radius-lg); animation: bm-compose-drag 1.1s ease-in-out infinite; }
      @keyframes bm-compose-drag {
        0%, 100% { box-shadow: 0 8px 24px rgba(15, 23, 42, 0.08); }
        50% { box-shadow: 0 10px 28px rgba(37, 99, 235, 0.16); }
      }
      .bm-drop-hint { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
        font-size: 12px; color: var(--dsw-alias-brand-primary); pointer-events: none;
        background: color-mix(in srgb, var(--dsw-alias-bg-base) 72%, transparent); border-radius: inherit;
        animation: bm-drop-hint-in 180ms ease; }
      @keyframes bm-drop-hint-in { from { opacity: 0; } to { opacity: 1; } }
      .bm-tool-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
      .bm-tool-chip { display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px;
        font-size: 10.5px; line-height: 16px; color: var(--dsw-alias-label-secondary);
        border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 999px;
        background: var(--dsw-alias-bg-layer-1); }
      .bm-msg-badge { margin-left: 6px; font-size: 10.5px; opacity: 0.7; }

      .bm-chat-empty { margin: auto; text-align: center; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
      .bm-chat-error { margin: 0 16px 8px; }
      .bm-chat-tabs { display: inline-flex; gap: 2px; padding: 2px; border-radius: var(--dsw-radius-md);
        background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-chat-tabs button { appearance: none; border: 0; background: transparent; font: inherit; font-size: 11px;
        line-height: 16px; padding: 2px 8px; border-radius: 5px; color: var(--dsw-alias-label-secondary); cursor: pointer; }
      .bm-chat-tabs button[data-active='true'] { background: var(--dsw-alias-button-ghost-active-fill); color: var(--dsw-alias-label-primary); }
      .bm-foot { border-top: 0.5px solid var(--dsw-alias-border-l2); padding-top: 14px; display: flex;
        align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
      .bm-foot span { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); max-width: 620px; }
      .bm-approvals { display: flex; flex-direction: column; gap: 6px; padding: 10px 16px 0; }
      .bm-approval { display: flex; gap: 10px; align-items: center; padding: 8px 10px; border-radius: var(--dsw-radius-md);
        border: 0.5px solid var(--dsw-alias-border-selected); background: var(--dsw-alias-bg-layer-1); }
      .bm-approval-text { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; font-size: 12px; }
      .bm-approval-name { font-weight: 600; }
      .bm-approval-tool { font-family: var(--dsw-alias-font-mono, monospace); font-size: 11px;
        padding: 0 5px; border-radius: 4px; background: var(--dsw-alias-bg-layer-2); }
      .bm-approval-reason { color: var(--dsw-alias-label-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 380px; }
      .bm-approval-actions { display: flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
      /* In-conversation human-interaction cards (approval / question / screen help) */
      .bm-interaction-cards { display: flex; flex-direction: column; gap: 8px; margin: 8px 0 4px; }
      .bm-interaction-item { border: 0.5px solid var(--dsw-alias-border-selected);
        border-radius: 10px; padding: 9px 11px; background: var(--dsw-alias-bg-layer-1);
        box-shadow: 0 2px 12px rgba(0,0,0,.1); }
      .bm-interaction-kind { font-size: 10px; line-height: 14px; font-weight: 600; letter-spacing: .04em;
        text-transform: uppercase; color: var(--dsw-alias-brand-primary); margin-bottom: 6px; }
      .bm-inline-approval { border: 0; background: transparent; padding: 0; box-shadow: none; }
      .bm-interaction-item .bm-qcard, .bm-interaction-item .bm-help-card { border: 0; padding: 0; box-shadow: none; }
      /* Password-vault card embedded in assistant text */
      .bm-vault-adjacent .bm-md { display: contents; }
      .bm-vault-card { border: 0.5px solid var(--dsw-alias-border-selected); border-radius: 10px;
        padding: 11px 13px; margin: 8px 0; background: var(--dsw-alias-bg-layer-1);
        box-shadow: 0 2px 14px rgba(0,0,0,.12); max-width: 440px; }
      .bm-vault-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
      .bm-vault-icon { font-size: 16px; line-height: 1; }
      .bm-vault-title { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); }
      .bm-vault-badge { margin-left: auto; font-size: 10px; line-height: 15px; padding: 1px 7px;
        border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-tertiary); }
      .bm-vault-body { display: flex; flex-direction: column; gap: 8px; }
      .bm-vault-desc { font-size: 11.5px; line-height: 17px; color: var(--dsw-alias-label-secondary); }
      .bm-vault-origin { display: flex; flex-direction: column; gap: 3px; }
      .bm-vault-origin code { font-family: var(--dsw-alias-font-mono, monospace); font-size: 11px;
        padding: 5px 7px; border-radius: 5px; background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-label-primary); word-break: break-all; }
      .bm-vault-field { display: flex; flex-direction: column; gap: 3px; }
      .bm-vault-label { font-size: 10.5px; line-height: 14px; font-weight: 600;
        color: var(--dsw-alias-label-secondary); }
      .bm-vault-hint { font-size: 10px; line-height: 14px; color: var(--dsw-alias-label-tertiary); }
      .bm-vault-actions { display: flex; justify-content: flex-end; gap: 6px; margin-top: 2px; }
      .bm-vault-note { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .bm-vault-saved { font-size: 12px; line-height: 18px; color: #16a34a; font-weight: 600; }
      .bm-vault-card[data-state='saved'] { border-color: color-mix(in srgb, #16a34a 50%, transparent); }
      .bm-bot-group { display: flex; flex-direction: column; gap: 1px; padding-bottom: 4px; }
      .bm-group-title { font-size: 10px; line-height: 14px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase;
        color: var(--dsw-alias-label-tertiary); padding: 6px 8px 2px; }
      .bm-block-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .bm-routine-list { display: flex; flex-direction: column; gap: 6px; }
      .bm-routine { display: flex; gap: 8px; align-items: flex-start; padding: 8px 10px; border-radius: var(--dsw-radius-md);
        border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); }
      .bm-routine-text { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; }
      .bm-routine-name { font-size: 12px; line-height: 16px; font-weight: 600;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-routine-meta { font-size: 10px; line-height: 14px; color: var(--dsw-alias-label-tertiary); }
      .bm-routine-prompt { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary);
        overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
      .bm-routine-actions { display: flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
      .bm-routine-form { display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: var(--dsw-radius-md);
        border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); }
      .bm-room-alert { flex: none; display: flex; align-items: center; gap: 8px; margin: 10px 16px 0; padding: 8px 10px;
        border-radius: var(--dsw-radius-md); border: 0.5px solid var(--dsw-alias-border-selected);
        background: var(--dsw-alias-bg-layer-1); font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .bm-room-alert span { flex: 1; }
      .bm-needs-you { font-size: 10px; line-height: 16px; padding: 1px 7px; border-radius: 999px;
        background: var(--dsw-alias-label-error); color: #fff; }
      .bm-status-pill { font-size: 10.5px; line-height: 16px; padding: 1px 8px; border-radius: 999px;
        border: 0.5px solid var(--dsw-alias-border-l3); color: var(--dsw-alias-label-secondary); white-space: nowrap; }
      .bm-status-pill[data-kind='completed'] { color: #16a34a; border-color: color-mix(in srgb, #16a34a 50%, transparent); background: color-mix(in srgb, #16a34a 10%, transparent); font-weight: 600; }
      .bm-status-pill[data-kind='settled'] { color: #2f9e6e; border-color: color-mix(in srgb, #2f9e6e 45%, transparent); }
      .bm-status-pill[data-kind='stalled'], .bm-status-pill[data-kind='capped'] { color: #d97706; border-color: color-mix(in srgb, #d97706 45%, transparent); }
      .bm-status-pill[data-kind='waiting_user'] { color: #ea580c; border-color: color-mix(in srgb, #ea580c 45%, transparent); }
      .bm-status-pill[data-kind='running'] { color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-border-selected); }
      .bm-taskboard { flex: none; display: flex; flex-direction: column; gap: 6px; padding: 8px 16px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); }
      .bm-taskboard-title { font-size: 10.5px; line-height: 14px; font-weight: 600; color: var(--dsw-alias-label-tertiary);
        letter-spacing: 0.03em; text-transform: uppercase; }
      .bm-taskboard-list { display: flex; flex-wrap: wrap; gap: 6px; }
      .bm-task-chip { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; line-height: 16px;
        padding: 2px 8px; border-radius: 6px; border: 0.5px solid var(--dsw-alias-border-l3); background: var(--dsw-alias-card-fill); }
      .bm-task-chip[data-status='in_progress'] { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, transparent); }
      .bm-task-chip[data-status='completed'] { opacity: 0.72; border-color: color-mix(in srgb, #2f9e6e 40%, transparent); }
      .bm-task-paths { font-family: var(--dsw-font-mono, ui-monospace, monospace); font-size: 10px; color: var(--dsw-alias-label-tertiary); }
      .bm-msg-completion { align-self: stretch; max-width: 880px; border-radius: 10px; padding: 12px 14px;
        border: 1px solid color-mix(in srgb, #16a34a 45%, transparent);
        background: color-mix(in srgb, #16a34a 8%, var(--dsw-alias-card-fill)); display: flex; flex-direction: column; gap: 6px; }
      .bm-msg-completion-head { font-size: 12px; font-weight: 600; color: #16a34a; display: flex; align-items: center; gap: 6px; }
      .bm-msg-deliverables { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
      .bm-msg-system { align-self: stretch; max-width: 880px; border-radius: 8px; padding: 8px 12px; font-size: 12px; line-height: 18px;
        border: 0.5px solid color-mix(in srgb, #d97706 45%, transparent);
        background: color-mix(in srgb, #d97706 8%, var(--dsw-alias-bg-layer-1)); color: var(--dsw-alias-label-secondary); }
      .bm-ephemeral-zone { flex: none; display: flex; flex-direction: column; gap: 8px; padding: 10px 16px;
        border-top: 0.5px solid var(--dsw-alias-border-l2); background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 75%, transparent);
        max-height: 260px; overflow: auto; }
      .bm-ephemeral-title { font-size: 10.5px; line-height: 14px; font-weight: 600; letter-spacing: 0.03em;
        text-transform: uppercase; color: var(--dsw-alias-label-tertiary); display: flex; align-items: center; gap: 6px; }
      .bm-ephemeral-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 8px; }
      .bm-ephemeral-card { border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 9px; padding: 9px 11px;
        background: var(--dsw-alias-card-fill); display: flex; flex-direction: column; gap: 6px; min-width: 0; }
      .bm-ephemeral-card[data-state='waiting_approval'], .bm-ephemeral-card[data-state='waiting_question'] {
        border-color: color-mix(in srgb, #d97706 55%, transparent); }
      .bm-ephemeral-card[data-state='paused_error'] { border-color: color-mix(in srgb, var(--dsw-alias-label-error) 55%, transparent); }
      .bm-ephemeral-head { display: flex; align-items: center; gap: 7px; font-size: 12px; }
      .bm-ephemeral-badge { margin-left: auto; font-size: 10px; line-height: 15px; padding: 1px 6px; border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); white-space: nowrap; }
      .bm-qcard { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: var(--dsw-radius-md);
        border: 0.5px solid var(--dsw-alias-border-selected); background: var(--dsw-alias-bg-layer-1); }
      .bm-qitem { display: flex; flex-direction: column; gap: 5px; }
      .bm-qtitle { font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-label-primary); }
      /* Rich Media Output Styles (Tables, Callouts, Details, Diff, Mermaid, Math, Artifacts, Cards) */
      .bm-table-wrap { overflow-x: auto; margin: 8px 0; border-radius: 8px; border: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-table { width: 100%; border-collapse: collapse; font-size: 12.5px; line-height: 18px; }
      .bm-table th, .bm-table td { padding: 7px 10px; border-bottom: 0.5px solid var(--dsw-alias-border-l2); text-align: left; }
      .bm-table th { background: var(--dsw-alias-bg-layer-1); font-weight: 600; color: var(--dsw-alias-label-primary); }
      .bm-table tr:last-child td { border-bottom: 0; }
      .bm-table tr:hover td { background: color-mix(in srgb, var(--dsw-alias-interactive-bg-hover) 55%, transparent); }
      .bm-callout { margin: 8px 0; padding: 9px 12px; border-radius: 8px; border-left: 3px solid var(--dsw-alias-brand-primary);
        background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, var(--dsw-alias-bg-layer-1)); display: flex; flex-direction: column; gap: 4px; }
      .bm-callout[data-tone='tip'] { border-left-color: #16a34a; background: color-mix(in srgb, #16a34a 8%, var(--dsw-alias-bg-layer-1)); }
      .bm-callout[data-tone='important'] { border-left-color: #7c3aed; background: color-mix(in srgb, #7c3aed 8%, var(--dsw-alias-bg-layer-1)); }
      .bm-callout[data-tone='warning'] { border-left-color: #d97706; background: color-mix(in srgb, #d97706 9%, var(--dsw-alias-bg-layer-1)); }
      .bm-callout[data-tone='caution'] { border-left-color: #dc2626; background: color-mix(in srgb, #dc2626 9%, var(--dsw-alias-bg-layer-1)); }
      .bm-callout-head { font-size: 11px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--dsw-alias-label-primary); }
      .bm-details { margin: 8px 0; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); overflow: hidden; }
      .bm-details > summary { padding: 7px 11px; cursor: pointer; font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-label-secondary); user-select: none; }
      .bm-details > summary:hover { color: var(--dsw-alias-label-primary); }
      .bm-details-body { padding: 8px 12px 10px; border-top: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-diff-line { display: block; padding: 0 6px; margin: 0 -6px; }
      .bm-diff-line[data-diff='add'] { background: color-mix(in srgb, #16a34a 18%, transparent); color: #15803d; }
      .bm-diff-line[data-diff='del'] { background: color-mix(in srgb, #dc2626 18%, transparent); color: #b91c1c; }
      .bm-diff-line[data-diff='hunk'] { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent); color: var(--dsw-alias-brand-primary); }
      .bm-math-block { margin: 8px 0; padding: 10px 14px; border-radius: 8px; background: var(--dsw-alias-bg-layer-1);
        border: 0.5px solid var(--dsw-alias-border-l2); font-family: Georgia, Cambria, 'Times New Roman', serif;
        font-size: 14px; text-align: center; overflow-x: auto; color: var(--dsw-alias-label-primary); }
      .bm-math-inline { font-family: Georgia, Cambria, 'Times New Roman', serif; font-style: italic;
        padding: 0 4px; border-radius: 4px; background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 80%, transparent); }
      .bm-artifact { margin: 10px 0; border: 0.5px solid var(--dsw-alias-border-selected); border-radius: 10px;
        overflow: hidden; background: var(--dsw-alias-card-fill); }
      .bm-artifact-head { display: flex; align-items: center; gap: 8px; padding: 8px 12px;
        background: var(--dsw-alias-bg-layer-1); border-bottom: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-artifact-type { font-size: 10px; font-weight: 700; text-transform: uppercase; padding: 1px 6px; border-radius: 5px;
        background: color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent); color: var(--dsw-alias-brand-primary); }
      .bm-artifact-title { font-size: 12.5px; font-weight: 600; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-artifact-body { padding: 10px 12px; max-height: 420px; overflow: auto; }
      .bm-artifact-iframe { width: 100%; height: 280px; border: 0; border-radius: 6px; background: #fff; }
      .bm-mermaid-viz { padding: 12px; overflow-x: auto; display: flex; flex-direction: column; gap: 8px; }
      .bm-mermaid-edge { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; }
      .bm-mermaid-node { padding: 4px 10px; border-radius: 7px; border: 0.5px solid var(--dsw-alias-border-selected);
        background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-card-fill)); font-weight: 500; }
      .bm-mermaid-arrow { font-size: 11px; color: var(--dsw-alias-label-tertiary); display: inline-flex; align-items: center; gap: 4px; }
      .bm-metrics-card, .bm-struct-card, .bm-file-card { margin: 8px 0; padding: 11px 13px; border-radius: 10px;
        border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); display: flex; flex-direction: column; gap: 8px; }
      .bm-metrics-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; }
      .bm-metric-tile { padding: 8px 10px; border-radius: 8px; border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-card-fill); }
      .bm-metric-label { font-size: 11px; color: var(--dsw-alias-label-tertiary); }
      .bm-metric-val { font-size: 18px; font-weight: 700; line-height: 24px; color: var(--dsw-alias-label-primary); margin-top: 2px; }
      .bm-metric-delta { font-size: 11px; color: var(--dsw-alias-label-secondary); }
      .bm-metric-tile[data-tone='ok'] .bm-metric-delta { color: #16a34a; }
      .bm-metric-tile[data-tone='warn'] .bm-metric-delta { color: #d97706; }
      .bm-metric-tile[data-tone='err'] .bm-metric-delta { color: var(--dsw-alias-label-error); }
      .bm-file-row { display: flex; align-items: center; gap: 10px; }
      .bm-file-icon { width: 32px; height: 32px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center;
        background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); color: var(--dsw-alias-brand-primary); font-weight: 700; font-size: 11px; flex: none; }
      .bm-inline-img { max-width: 100%; max-height: 320px; border-radius: 8px; border: 0.5px solid var(--dsw-alias-border-l2); margin: 4px 0; display: block; }
      .bm-inline-media-link { display: inline-block; max-width: 100%; line-height: 0; margin: 4px 0; border-radius: 8px;
        text-decoration: none; }
      .bm-inline-media-link .bm-inline-img { margin: 0; }
      .bm-inline-media-link:hover .bm-inline-img { border-color: var(--dsw-alias-border-selected); }
      .bm-inline-video { max-width: 100%; max-height: 320px; border-radius: 8px; border: 0.5px solid var(--dsw-alias-border-l2); margin: 4px 0; display: block; }
      .bm-inline-audio { display: block; margin: 4px 0; max-width: 100%; }
      .bm-inline-file { display: inline-flex; align-items: center; gap: 8px; margin: 4px 0; padding: 6px 10px; max-width: 100%;
        border-radius: 8px; border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-card-fill);
        color: var(--dsw-alias-label-primary); font-size: 12.5px; text-decoration: none; }
      .bm-inline-file:hover { border-color: var(--dsw-alias-border-selected); }
      .bm-inline-file-badge { flex: none; padding: 1px 6px; border-radius: 5px; font-size: 10px; font-weight: 700; line-height: 16px;
        background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); color: var(--dsw-alias-brand-primary); }
      .bm-inline-file-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-inline-link { color: var(--dsw-alias-brand-primary); text-decoration: underline; text-underline-offset: 2px; word-break: break-all; }
      .bm-inline-link-file { color: var(--dsw-alias-label-primary); }
      .bm-inline-code-link { text-decoration: none; cursor: pointer;
        border-bottom: 1px dashed color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, transparent); }
      .bm-inline-code-link:hover { color: var(--dsw-alias-brand-primary); }
      .bm-msg-streaming { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, var(--dsw-alias-border-l2)); }
      /* Colored @mention pill cards & upward @ Bot picker */
      .bm-mention-pill { --bm-mc: var(--dsw-alias-brand-primary); display: inline-flex; align-items: center; gap: 4px;
        padding: 0 7px; margin: 0 2px; border-radius: 6px; font-size: 0.92em; line-height: 1.55; font-weight: 600;
        vertical-align: baseline; white-space: nowrap;
        color: var(--bm-mc);
        border: 1px solid color-mix(in srgb, var(--bm-mc) 48%, transparent);
        background: color-mix(in srgb, var(--bm-mc) 13%, var(--dsw-alias-card-fill));
        box-shadow: 0 1px 2px color-mix(in srgb, var(--bm-mc) 12%, transparent); }
      .bm-mention-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--bm-mc); flex: none; }
      .bm-mention-rm { appearance: none; border: 0; background: transparent; color: inherit; opacity: 0.7;
        font: inherit; font-size: 13px; line-height: 1; padding: 0 0 0 2px; cursor: pointer; }
      .bm-mention-rm:hover { opacity: 1; }
      .bm-compose-wrap { position: relative; flex: none; }
      .bm-compose-mentions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 0 12px; }
      .bm-mention-pop { position: absolute; bottom: calc(100% + 6px); left: 12px; width: min(340px, calc(100% - 24px));
        max-height: 260px; overflow: auto; z-index: 45; border-radius: 11px; padding: 5px;
        border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-card-fill);
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.22); display: flex; flex-direction: column; gap: 2px; }
      .bm-mention-pop-head { display: flex; align-items: center; justify-content: space-between; gap: 8px;
        padding: 4px 8px 5px; font-size: 10.5px; color: var(--dsw-alias-label-tertiary);
        border-bottom: 0.5px solid var(--dsw-alias-border-l2); margin-bottom: 2px; }
      .bm-mention-opt { appearance: none; border: 0; background: transparent; font: inherit; width: 100%;
        display: flex; align-items: center; gap: 9px; padding: 7px 8px; border-radius: 8px; cursor: pointer;
        text-align: left; color: var(--dsw-alias-label-primary); }
      .bm-mention-opt:hover, .bm-mention-opt[data-active='true'] { background: var(--dsw-alias-button-ghost-active-fill); }
      .bm-mention-opt-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
      .bm-mention-opt-name { font-size: 12.5px; font-weight: 600; line-height: 17px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-mention-opt-role { font-size: 11px; line-height: 15px; color: var(--dsw-alias-label-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-mention-opt-tag { font-size: 10px; line-height: 14px; padding: 1px 6px; border-radius: 5px; flex: none; font-weight: 600;
        color: var(--bm-mc, var(--dsw-alias-brand-primary));
        border: 1px solid color-mix(in srgb, var(--bm-mc, var(--dsw-alias-brand-primary)) 40%, transparent);
        background: color-mix(in srgb, var(--bm-mc, var(--dsw-alias-brand-primary)) 11%, transparent); }
      /* Modular Settings Center (inspired by grouped mobile/desktop card navigation) */
      .bm-settings { display: flex; height: 100%; min-height: 0; overflow: hidden; }
      .bm-set-nav { width: 310px; flex: none; overflow: auto; padding: 18px 16px 32px;
        border-right: 0.5px solid var(--dsw-alias-border-l2); display: flex; flex-direction: column; gap: 14px; }
      /* Flex-column children default to flex-shrink:1; combined with the cards'
         overflow:hidden that squashes rows (labels clipped) instead of scrolling. */
      .bm-set-nav > * { flex: 0 0 auto; min-height: 0; }
      .bm-set-hero { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 8px 4px 4px; }
      .bm-set-hero-top { display: flex; align-items: center; justify-content: space-between; width: 100%; }
      .bm-set-scope { margin-top: 2px; font-size: 11px; font-weight: 600; letter-spacing: 0.02em;
        color: var(--dsw-alias-brand-primary, var(--bm-mc, #e04a4a));
        padding: 3px 9px; border-radius: 999px;
        background: color-mix(in srgb, var(--dsw-alias-brand-primary, var(--bm-mc, #e04a4a)) 12%, transparent); }
      .bm-set-scope-hint { margin: 0; text-align: center; font-size: 11px; line-height: 1.5;
        color: var(--dsw-alias-label-tertiary); }
      .bm-set-botpills { display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; }
      .bm-set-group-label { font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-tertiary);
        padding: 4px 6px 0; letter-spacing: 0.03em; }
      .bm-set-card { border-radius: 14px; border: 0.5px solid var(--dsw-alias-border-l2);
        background: var(--dsw-alias-card-fill); overflow: hidden; display: flex; flex-direction: column; }
      .bm-set-card > * { flex: 0 0 auto; }
      .bm-set-row { appearance: none; border: 0; background: transparent; font: inherit; width: 100%; box-sizing: border-box;
        display: flex; align-items: center; gap: 11px; padding: 11px 14px; color: var(--dsw-alias-label-primary);
        cursor: pointer; text-align: left; border-bottom: 0.5px solid var(--dsw-alias-border-l1, var(--dsw-alias-border-l2)); }
      .bm-set-row:last-child { border-bottom: 0; }
      .bm-set-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-set-row[data-active='true'] { background: var(--dsw-alias-button-ghost-active-fill); }
      .bm-set-icon { width: 20px; height: 20px; display: inline-flex; align-items: center; justify-content: center;
        color: var(--dsw-alias-label-secondary); flex: none; }
      .bm-set-row-label { font-size: 13px; font-weight: 500; flex: 1; min-width: 0; }
      .bm-set-row-val { font-size: 12px; color: var(--dsw-alias-label-tertiary); max-width: 130px;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-set-chev { font-size: 14px; color: var(--dsw-alias-label-tertiary); opacity: 0.7; }
      .bm-set-body { flex: 1; min-width: 0; overflow: auto; padding: 24px 28px 48px; }
      .bm-set-panel { max-width: 780px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
      /* Password vault: site groups -> accounts */
      .bm-vault-add { border-radius: 12px; border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); padding: 14px 16px; }
      .bm-vault-group { border-radius: 12px; border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-card-fill); overflow: hidden; margin-top: 10px; }
      .bm-vault-group-head { appearance: none; border: 0; background: transparent; width: 100%; box-sizing: border-box;
        display: flex; align-items: center; gap: 10px; padding: 12px 14px; cursor: pointer; font: inherit;
        color: var(--dsw-alias-label-primary); text-align: left; }
      .bm-vault-group-head:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-vault-caret { font-size: 15px; color: var(--dsw-alias-label-tertiary); width: 12px; flex: none; }
      .bm-vault-site { font-size: 13px; font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-vault-kind, .bm-vault-count { font-size: 11px; color: var(--dsw-alias-label-tertiary); flex: none;
        padding: 2px 8px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); }
      .bm-vault-count { margin-left: auto; }
      .bm-vault-accounts { border-top: 0.5px solid var(--dsw-alias-border-l1, var(--dsw-alias-border-l2)); padding: 6px 14px 10px; }
      .bm-vault-account { padding: 10px 0; border-bottom: 0.5px solid var(--dsw-alias-border-l1, var(--dsw-alias-border-l2)); }
      .bm-vault-account:last-child { border-bottom: 0; }
      .bm-vault-account-row { display: flex; flex-direction: column; gap: 2px; }
      .bm-vault-audit .bm-table { font-size: 11px; }
      /* Memory map visualisation */
      .bm-mgraph { border-radius: 12px; border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-card-fill); padding: 14px 16px; }
      .bm-mgraph-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
      .bm-mgraph-head h2 { margin: 0 0 4px; font-size: 14px; }
      .bm-mgraph-stage { margin-top: 12px; border-radius: 10px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; }
      .bm-mgraph-node { cursor: pointer; }
      .bm-mgraph-label { font-size: 10.5px; font-weight: 600; fill: var(--dsw-alias-label-secondary); pointer-events: none; }
      .bm-mgraph-detail { margin-top: 12px; padding: 10px 12px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2);
        display: flex; gap: 10px; align-items: flex-start; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-primary); }
      .bm-sys-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
      .bm-sys-card { border-radius: 12px; border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2);
        padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; }
      .bm-sys-card-label { font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-tertiary); text-transform: uppercase; letter-spacing: 0.02em; }
      .bm-sys-card-val { font-size: 20px; font-weight: 650; color: var(--dsw-alias-label-primary); line-height: 1.2; }
      .bm-sys-card-sub { font-size: 11.5px; color: var(--dsw-alias-label-secondary); line-height: 1.35; }
      .bm-sys-bar { height: 6px; border-radius: 99px; background: var(--dsw-alias-border-l2); overflow: hidden; margin-top: 2px; }
      .bm-sys-bar-fill { height: 100%; border-radius: 99px; background: #4d6bfe; transition: width 0.25s ease; }
      .bm-sys-bar-fill[data-warn='true'] { background: #f59e0b; }
      .bm-sys-bar-fill[data-crit='true'] { background: #ef4444; }
      .bm-host-mini { margin-top: 8px; border-radius: 10px; border: 0.5px solid var(--dsw-alias-border-l2);
        background: var(--dsw-alias-bg-layer-2); padding: 9px 10px; display: flex; flex-direction: column; gap: 7px; }
      .bm-host-mini-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; }
      .bm-host-mini-title { font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-secondary);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .bm-host-mini-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 10.5px; color: var(--dsw-alias-label-tertiary); }
      .bm-host-mini-rows { display: flex; flex-direction: column; gap: 5px; }
      .bm-host-mini-row { display: flex; flex-direction: column; gap: 2px; }
      .bm-host-mini-row-top { display: flex; align-items: center; justify-content: space-between; font-size: 10.5px; color: var(--dsw-alias-label-secondary); }
      .bm-host-mini-row-top strong { font-weight: 600; color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums; }
      .bm-host-mini .bm-sys-bar { height: 4px; margin-top: 0; }
      .bm-toggle-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 12px;
        border-radius: 9px; border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); cursor: pointer; }
      .bm-toggle-row span { font-size: 12.5px; line-height: 18px; color: var(--dsw-alias-label-primary); }
      .bm-pane-foot { border-top: 0.5px solid var(--dsw-alias-border-l2); padding-top: 8px; display: flex; gap: 6px; align-items: center; }
      .bm-room-activity { flex: none; display: flex; flex-wrap: wrap; gap: 6px; padding: 6px 16px;
        border-top: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); }
      .bm-act-chip { font-size: 11px; line-height: 16px; padding: 1px 8px; border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-tertiary); }
      .bm-mem-panel { max-width: 820px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
      .bm-mem-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
      .bm-mem-grid { display: flex; flex-direction: column; gap: 10px; }
      .bm-mem-card { border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg);
        background: var(--dsw-alias-card-fill); padding: 14px; display: flex; flex-direction: column; gap: 10px; }
      .bm-mem-card[data-active='true'] { border-color: var(--dsw-alias-border-selected); }
      .bm-mem-card-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .bm-mem-badge { font-size: 10.5px; line-height: 16px; padding: 1px 7px; border-radius: 999px;
        border: 0.5px solid var(--dsw-alias-border-l3); color: var(--dsw-alias-label-tertiary); }
      .bm-mem-badge[data-state='ok'] { color: #2f9e6e; border-color: color-mix(in srgb, #2f9e6e 45%, transparent); }
      .bm-mem-badge[data-state='warn'] { color: #d97706; border-color: color-mix(in srgb, #d97706 45%, transparent); }
      .bm-mem-badge[data-state='err'] { color: var(--dsw-alias-label-error); }
      .bm-mem-checks { display: flex; flex-wrap: wrap; gap: 14px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
      .bm-mem-checks label { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
      .bm-mem-cfg { display: flex; flex-direction: column; gap: 10px; padding-top: 10px;
        border-top: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-mem-results { display: flex; flex-direction: column; gap: 6px; font-size: 12px; line-height: 18px;
        padding: 10px; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1);
        border: 0.5px solid var(--dsw-alias-border-l2); white-space: pre-wrap; }
      /* Memory Hub — compact layout: one-line status + collapsible advanced area. */
      .bm-mem-status-hint { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .bm-mem-status-hint[data-state='ok'] { color: #2f9e6e; }
      .bm-mem-status-hint[data-state='warn'] { color: #b06a00; }
      .bm-mem-status-hint[data-state='err'] { color: var(--dsw-alias-label-error); }
      .bm-mem-main { gap: 12px; }
      .bm-mem-disclosure { appearance: none; border: 0; border-top: 0.5px solid var(--dsw-alias-border-l2);
        background: transparent; color: var(--dsw-alias-label-primary); font: inherit;
        display: flex; align-items: center; gap: 8px; width: 100%; padding: 12px 2px 2px; cursor: pointer; text-align: left; }
      .bm-mem-disclosure:hover { color: var(--dsw-alias-brand-primary); }
      .bm-mem-disclosure .bm-routine-meta { margin-left: auto; font-size: 11px; }
      .bm-mem-caret { display: inline-block; width: 12px; color: var(--dsw-alias-label-tertiary); font-size: 15px; }
      .bm-mem-advanced { display: flex; flex-direction: column; gap: 16px; padding-top: 12px; }
      .bm-mem-advanced-block { display: flex; flex-direction: column; gap: 8px; }
      .bm-mem-advanced-block h3 { margin: 0; font-size: 12px; line-height: 16px; font-weight: 600;
        color: var(--dsw-alias-label-tertiary); }
      .bm-mem-catalog { display: flex; flex-direction: column; gap: 8px; }
      @media (max-width: 560px) {
        .bm-mem-panel .bm-row { grid-template-columns: 1fr; }
        .bm-mem-card-top { gap: 6px; }
        .bm-mem-disclosure .bm-routine-meta { display: none; }
      }
      /* Token usage — stacked daily area chart */
      .bm-usage-chart { display: flex; flex-direction: column; gap: 10px;
        border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg);
        background: var(--dsw-alias-card-fill); padding: 16px; }
      .bm-usage-chart-title { font-size: 13px; line-height: 18px; font-weight: 600; color: var(--dsw-alias-label-primary); }
      .bm-usage-axis { font-size: 10px; fill: var(--dsw-alias-label-tertiary); }
      .bm-usage-legend { display: flex; flex-wrap: wrap; gap: 12px; }
      .bm-usage-legend-item { display: inline-flex; align-items: center; gap: 6px;
        font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); }
      .bm-usage-legend-item i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
      .bm-usage-legend-item em { font-style: normal; color: var(--dsw-alias-label-tertiary); font-size: 10px; }
      .bm-usage-chart-stage { position: relative; }
      .bm-usage-tooltip { position: absolute; top: 6px; transform: translateX(-50%);
        min-width: 220px; max-width: 300px; z-index: 5; pointer-events: none;
        background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l2);
        border-radius: var(--dsw-radius-md); padding: 10px 12px;
        box-shadow: 0 6px 20px rgba(0,0,0,0.12); display: flex; flex-direction: column; gap: 6px; }
      .bm-usage-tip-head { display: flex; justify-content: space-between; gap: 12px;
        font-size: 12px; color: var(--dsw-alias-label-primary); padding-bottom: 6px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-usage-tip-head span { color: var(--dsw-alias-label-secondary); }
      .bm-usage-tip-row { display: flex; align-items: center; gap: 6px; font-size: 11px; }
      .bm-usage-tip-row i { width: 8px; height: 8px; border-radius: 2px; flex: none; }
      .bm-usage-tip-name { color: var(--dsw-alias-label-primary); font-weight: 500; white-space: nowrap; }
      .bm-usage-tip-model { color: var(--dsw-alias-label-tertiary); font-size: 10px;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-usage-tip-row strong { margin-left: auto; font-variant-numeric: tabular-nums;
        color: var(--dsw-alias-label-primary); white-space: nowrap; }
      .bm-foot-toggle:not([data-wide='true']) span { display: none; }
      .bm-foot-toggle { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary);
        font: inherit; font-size: 12px; line-height: 16px; display: inline-flex; align-items: center; gap: 6px;
        padding: 5px 8px; border-radius: var(--dsw-radius-md); cursor: pointer; width: 100%; text-align: left; }
      .bm-foot-toggle:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-foot-toggle[data-active='true'] { color: var(--dsw-alias-brand-primary); }

      .bm-remote-trigger, .bm-bot-trigger {
        width: auto !important; min-width: 0; flex: 0 0 auto !important; height: 32px;
        padding: 0 12px !important; border-radius: 999px !important;
        border: 1px solid var(--dsw-alias-border-l2, #2a2a31) !important;
        background: var(--dsw-alias-bg-layer-1, #1d1d24) !important;
        color: var(--dsw-alias-label-secondary, #9b9ba4) !important;
        font-size: 12px !important; font-weight: 600 !important; line-height: 1 !important;
        display: inline-flex !important; align-items: center; justify-content: center; gap: 6px;
        box-shadow: 0 1px 2px rgba(0,0,0,.04);
        transition: background .15s, color .15s, border-color .15s, transform .05s;
      }
      .bm-remote-trigger {
        color: #4d6bfe !important;
        background: color-mix(in srgb, #4d6bfe 8%, var(--dsw-alias-bg-layer-1, #1d1d24)) !important;
        border-color: color-mix(in srgb, #4d6bfe 22%, var(--dsw-alias-border-l2, #2a2a31)) !important;
      }
      .bm-remote-trigger:hover, .bm-bot-trigger:hover {
        color: #4d6bfe !important;
        background: color-mix(in srgb, #4d6bfe 12%, var(--dsw-alias-bg-layer-1, #1d1d24)) !important;
        border-color: color-mix(in srgb, #4d6bfe 32%, var(--dsw-alias-border-l2, #2a2a31)) !important;
      }
      .bm-bot-trigger[data-active='true'] {
        color: #4d6bfe !important;
        background: color-mix(in srgb, #4d6bfe 10%, var(--dsw-alias-bg-layer-1, #1d1d24)) !important;
        border-color: color-mix(in srgb, #4d6bfe 24%, var(--dsw-alias-border-l2, #2a2a31)) !important;
      }
      .bm-remote-trigger:active, .bm-bot-trigger:active { transform: translateY(1px); }
      .bm-remote-trigger span, .bm-bot-trigger span { font-weight: 600; letter-spacing: .1px; }
      .bm-remote-trigger svg, .bm-bot-trigger svg { flex: none; }

      /* ---- 3-column workspace + Right Rail (Profile & Virtual Screen) ---- */
      .bm-workspace { flex: 1; min-height: 0; display: flex; overflow: hidden; }
      .bm-right-rail { width: 296px; flex: none; border-left: 0.5px solid var(--dsw-alias-border-l2);
        background: var(--dsw-alias-bg-layer-0, var(--dsw-alias-card-fill)); display: flex; flex-direction: column; overflow-y: auto; }
      @media (max-width: 1020px) { .bm-right-rail { width: 256px; } }
      @media (max-width: 820px) { .bm-right-rail { display: none; } }
      .bm-rail-tabs { display: flex; align-items: center; gap: 14px; padding: 0 14px; height: 40px; flex: none;
        border-bottom: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-rail-tab { appearance: none; border: 0; background: transparent; font: inherit; font-size: 12.5px; font-weight: 500;
        color: var(--dsw-alias-label-tertiary); padding: 10px 2px; cursor: pointer; position: relative; }
      .bm-rail-tab[data-active='true'] { color: var(--dsw-alias-label-primary); font-weight: 600; }
      .bm-rail-tab[data-active='true']::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 2px;
        border-radius: 2px; background: var(--dsw-alias-brand-primary, #1677ff); }
      .bm-rail-body { padding: 12px; display: flex; flex-direction: column; gap: 14px; flex: 1; min-height: 0; }
      .bm-screen-card { position: relative; aspect-ratio: 16 / 9; border-radius: 10px; overflow: hidden;
        background: #07090c; border: 1px solid var(--dsw-alias-border-l2); display: flex; align-items: center; justify-content: center; }
      .bm-screen-card[data-state='AGENT_ACTIVE'] { border-color: color-mix(in srgb, #2f9e6e 48%, transparent); }
      .bm-screen-card[data-state='FROZEN'] { border-color: color-mix(in srgb, #3b82f6 42%, transparent); }
      .bm-screen-card[data-state='NEED_HUMAN'], .bm-screen-card[data-state='HUMAN_TAKEOVER'] {
        border-color: #f59e0b; box-shadow: 0 0 0 2px color-mix(in srgb, #f59e0b 24%, transparent); }
      .bm-screen-img { width: 100%; height: 100%; object-fit: cover; display: block; cursor: default; }
      .bm-screen-img[data-frozen='true'], .bm-screen-img[data-stopped='true'] { opacity: 0.42; filter: grayscale(35%); }
      .bm-screen-placeholder { display: flex; flex-direction: column; align-items: center; justify-content: center;
        color: rgba(255,255,255,0.32); padding-bottom: 24px; }
      .bm-screen-overlay-badge { position: absolute; top: 8px; right: 8px; font-size: 10px; line-height: 14px;
        padding: 2px 7px; border-radius: 999px; background: rgba(15, 23, 42, 0.78); color: #e2e8f0;
        border: 0.5px solid rgba(255,255,255,0.16); backdrop-filter: blur(4px); }
      .bm-screen-footer { position: absolute; left: 0; right: 0; bottom: 0; display: flex; align-items: center; gap: 8px;
        padding: 20px 10px 9px; background: linear-gradient(transparent, rgba(0, 0, 0, 0.86) 45%); color: #f8fafc; }
      .bm-screen-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; background: #64748b; }
      .bm-screen-dot[data-state='AGENT_ACTIVE'] { background: #22c55e; box-shadow: 0 0 6px #22c55e; }
      .bm-screen-dot[data-state='FROZEN'] { background: #60a5fa; }
      .bm-screen-dot[data-state='NEED_HUMAN'], .bm-screen-dot[data-state='HUMAN_TAKEOVER'] {
        background: #f59e0b; box-shadow: 0 0 6px #f59e0b; animation: bm-pulse 1.2s ease-in-out infinite; }
      .bm-screen-ftext { flex: 1; min-width: 0; display: flex; flex-direction: column; }
      .bm-screen-ftitle { font-size: 12px; line-height: 15px; font-weight: 600; color: #f8fafc; }
      .bm-screen-fsub { font-size: 10.5px; line-height: 14px; color: rgba(226, 232, 240, 0.72);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-screen-cta { appearance: none; border: 0.5px solid rgba(255,255,255,0.22); background: rgba(255,255,255,0.12);
        color: #fff; font: inherit; font-size: 11px; font-weight: 500; padding: 4px 10px; border-radius: 6px;
        cursor: pointer; white-space: nowrap; backdrop-filter: blur(4px); }
      .bm-screen-cta:hover:not(:disabled) { background: rgba(255,255,255,0.22); }
      .bm-screen-cta:disabled { opacity: 0.45; cursor: not-allowed; }
      .bm-screen-cta[data-tone='warn'] { background: #d97706; border-color: #f59e0b; }
      .bm-screen-toolbar { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; margin-top: 7px; }
      .bm-screen-toolbar .bm-btn.xs { font-size: 10.5px; padding: 2px 7px; line-height: 16px; }
      .bm-screen-meta { font-size: 10.5px; color: var(--dsw-alias-label-tertiary); margin-left: auto;
        font-family: var(--dsw-font-mono, monospace); }

      .bm-rail-bothead { display: flex; align-items: center; gap: 8px; padding: 8px 0;
        border-bottom: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-rail-botmeta { flex: 1; min-width: 0; display: flex; flex-direction: column; }
      .bm-rail-botname { font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-label-primary);
        display: flex; align-items: center; gap: 5px; }
      .bm-rail-botrole { font-size: 11px; color: var(--dsw-alias-label-tertiary); font-weight: 400;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-rail-sub { font-size: 10.5px; color: var(--dsw-alias-label-tertiary); }
      .bm-rail-plus { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary);
        font-size: 18px; line-height: 20px; width: 26px; height: 26px; border-radius: 6px; cursor: pointer;
        display: inline-flex; align-items: center; justify-content: center; }
      .bm-rail-plus:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-rail-empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
        text-align: center; padding: 24px 12px; gap: 8px; }
      .bm-rail-empty-title { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); margin-top: 4px; }
      .bm-rail-empty-desc { font-size: 11.5px; line-height: 17px; color: var(--dsw-alias-label-tertiary); max-width: 220px; }

      /* ---- Rail routine cards: stacked, never a squeezed text column ---- */
      .bm-right-rail .bm-routine-list { flex: 0 0 auto; min-width: 0; min-height: 0; padding-right: 2px; }
      .bm-rcard { display: flex; flex-direction: column; gap: 3px; padding: 8px 10px; border-radius: var(--dsw-radius-md);
        border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); min-width: 0; }
      .bm-rcard[data-off='true'] { opacity: 0.74; }
      .bm-rcard-head { display: flex; align-items: center; gap: 6px; min-width: 0; }
      .bm-rcard-name { flex: 1 1 auto; min-width: 0; font-size: 12px; line-height: 16px; font-weight: 600;
        color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-rcard-badge { flex: none; font-size: 9.5px; line-height: 14px; padding: 0 6px; border-radius: 999px;
        border: 0.5px solid var(--dsw-alias-border-l3); color: var(--dsw-alias-label-tertiary); white-space: nowrap; }
      .bm-rcard-badge[data-state='active'] { color: #16a34a;
        border-color: color-mix(in srgb, #16a34a 45%, transparent); background: color-mix(in srgb, #16a34a 10%, transparent); }
      .bm-rcard-badge[data-state='paused'] { color: #d97706;
        border-color: color-mix(in srgb, #d97706 45%, transparent); background: color-mix(in srgb, #d97706 10%, transparent); }
      .bm-rcard-when { font-size: 11px; line-height: 16px; font-weight: 500; color: var(--dsw-alias-label-secondary);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-rcard-extra { color: var(--dsw-alias-label-tertiary); font-weight: 400; }
      .bm-rcard-prompt { font-size: 11px; line-height: 15px; color: var(--dsw-alias-label-tertiary);
        display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; }
      .bm-rcard-acts { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 3px; }
      .bm-rcard-acts .bm-btn { flex: none; }

      /* ---- Routine composer (name / instruction / schedule / run count) ---- */
      .bm-rc-form { display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: var(--dsw-radius-md);
        border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); min-width: 0; }
      .bm-rc-form .bm-label { gap: 3px; font-size: 10.5px; line-height: 15px; color: var(--dsw-alias-label-tertiary); }
      .bm-rc-form .bm-input { font-size: 12px; line-height: 18px; padding: 5px 8px; }
      .bm-rc-row { display: flex; gap: 6px; flex-wrap: wrap; }
      .bm-rc-row > .bm-label { flex: 1 1 96px; min-width: 0; }
      .bm-rc-seg { display: flex; flex-wrap: wrap; gap: 2px; padding: 2px; }
      .bm-rc-seg button { flex: 1 1 auto; max-width: 120px; }
      .bm-rc-wds { display: flex; gap: 3px; flex-wrap: wrap; }
      .bm-rc-wd { appearance: none; border: 0.5px solid var(--dsw-alias-border-l2); background: transparent;
        font: inherit; font-size: 10.5px; line-height: 15px; padding: 2px 0; width: 26px; border-radius: 5px;
        color: var(--dsw-alias-label-secondary); cursor: pointer; }
      .bm-rc-wd[data-active='true'] { background: var(--dsw-alias-button-ghost-active-fill);
        border-color: var(--dsw-alias-border-selected); color: var(--dsw-alias-label-primary); }
      .bm-rc-preview { font-size: 10.5px; line-height: 15px; color: var(--dsw-alias-label-tertiary); }
      .bm-rc-preview[data-tone='bad'] { color: var(--dsw-alias-label-error); }
      .bm-rc-actions { display: flex; justify-content: flex-end; gap: 6px; }
      .bm-rc-actions .bm-btn { flex: none; }

      /* ---- Human Takeover Card & Modal ---- */
      .bm-help-card { display: flex; gap: 12px; align-items: flex-start; padding: 10px 12px; border-radius: 10px;
        border: 1px solid color-mix(in srgb, #f59e0b 65%, transparent);
        background: color-mix(in srgb, #f59e0b 8%, var(--dsw-alias-card-fill)); }
      .bm-help-thumb { width: 124px; aspect-ratio: 16 / 9; border-radius: 6px; object-fit: cover; flex: none;
        background: #090c10; border: 0.5px solid var(--dsw-alias-border-l2); cursor: pointer; }
      .bm-help-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
      .bm-help-head { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; font-size: 12px; }
      .bm-help-badge { font-size: 10.5px; font-weight: 600; padding: 2px 7px; border-radius: 999px;
        background: color-mix(in srgb, #f59e0b 20%, transparent); color: #b45309; }
      .bm-help-details { display: flex; flex-direction: column; gap: 4px; }
      .bm-help-row { display: flex; align-items: baseline; gap: 6px; font-size: 12.5px; line-height: 18px; }
      .bm-help-row-label { flex: none; font-size: 11px; font-weight: 600; color: #b45309;
        background: color-mix(in srgb, #f59e0b 12%, transparent); padding: 0 5px; border-radius: 4px; }
      .bm-help-row-muted { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
      .bm-help-reason { font-size: 12.5px; line-height: 18px; color: var(--dsw-alias-label-primary); white-space: pre-line; }
      .bm-help-controls { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .bm-help-note { flex: 1; min-width: 180px; font: inherit; font-size: 11.5px; padding: 4px 8px; border-radius: 6px;
        border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }

      .bm-modal-backdrop { position: fixed; inset: 0; z-index: 9999; background: rgba(6, 10, 16, 0.78);
        display: flex; align-items: center; justify-content: center; padding: 16px; backdrop-filter: blur(5px); }
      .bm-modal { width: min(1240px, 95vw); max-height: 94vh; background: var(--dsw-alias-card-fill);
        border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 12px; overflow: hidden;
        display: flex; flex-direction: column; box-shadow: 0 24px 64px rgba(0,0,0,0.52); }
      .bm-modal-head { display: flex; align-items: center; gap: 10px; padding: 10px 14px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); }
      .bm-modal-stage { position: relative; background: #05070a; display: flex; align-items: center; justify-content: center;
        overflow: auto; max-height: 74vh; }
      .bm-modal-canvas { display: block; margin: auto;
        cursor: default; touch-action: none; user-select: none; outline: none;
        /* 尺寸由 applySurfaceSize() 按容器宽度×设备像素比写死成 px，
           绝不能再让浏览器对 canvas 做缩小合成——Android Chrome 会拿低质量栅格缓存
           去合成静止区块，看起来就是“局部糊，点一下/拖一下才变清晰”。 */ }
      .bm-screen-hud { position: absolute; top: 8px; right: 8px; display: flex; gap: 6px;
        pointer-events: none; z-index: 2; }
      .bm-screen-hud-chip { display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px;
        border-radius: 6px; background: rgba(2, 6, 23, 0.72); color: #e2e8f0;
        font-size: 11px; font-variant-numeric: tabular-nums; line-height: 1.4;
        border: 0.5px solid rgba(148, 163, 184, 0.28); backdrop-filter: blur(4px); }
      .bm-screen-hud-chip strong { color: #38bdf8; font-weight: 600; }
      .bm-screen-hud-chip[data-warn='1'] strong { color: #f59e0b; }
      .bm-modal-bar { display: flex; align-items: center; gap: 6px; padding: 8px 14px; flex-wrap: wrap;
        border-top: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); }
      .bm-modal-foot { display: flex; align-items: center; gap: 8px; padding: 10px 14px; flex-wrap: wrap;
        border-top: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-bot-screen-dot { width: 6px; height: 6px; border-radius: 50%; flex: none; margin-left: 2px; }
      .bm-bot-screen-dot[data-state='AGENT_ACTIVE'] { background: #22c55e; }
      .bm-bot-screen-dot[data-state='FROZEN'] { background: #60a5fa; }
      .bm-bot-screen-dot[data-state='NEED_HUMAN'], .bm-bot-screen-dot[data-state='HUMAN_TAKEOVER'] {
        background: #f59e0b; animation: bm-pulse 1.1s ease-in-out infinite; }
      .bm-avatar-rendered { background: transparent !important; overflow: visible; padding: 0; }
      .bm-avatar-rendered svg { width: 100%; height: 100%; display: block; overflow: visible; }
      .bm-avatar-live { display: inline-flex; align-items: center; justify-content: center; flex: none;
        overflow: visible; cursor: pointer; }
      .bm-avatar-box { border: 0.5px solid var(--dsw-alias-border-l3); border-radius: 10px; padding: 12px;
        background: var(--dsw-alias-bg-layer-1); display: flex; flex-direction: column; gap: 10px; }
      .bm-avatar-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .bm-avatar-stage-wrap { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
      .bm-avatar-stage { width: 132px; height: 132px; border-radius: 14px; flex: none;
        border: 0.5px solid var(--dsw-alias-border-l3); background: var(--dsw-alias-bg-base);
        display: flex; align-items: center; justify-content: center; cursor: grab; user-select: none; position: relative; }
      .bm-avatar-stage:active { cursor: grabbing; }
      .bm-avatar-stage-side { display: flex; flex-direction: column; gap: 8px; flex: 1; min-width: 180px; }
      .bm-avatar-stage-btns { display: flex; gap: 6px; flex-wrap: wrap; }
      .bm-avatar-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(58px, 1fr)); gap: 6px;
        max-height: 196px; overflow-y: auto; padding: 2px; }
      .bm-avatar-item { appearance: none; border: 1px solid var(--dsw-alias-border-l3); border-radius: 10px;
        background: var(--dsw-alias-bg-base); padding: 4px 2px; display: flex; flex-direction: column;
        align-items: center; gap: 2px; cursor: pointer; color: var(--dsw-alias-label-secondary); font-size: 10px; }
      .bm-avatar-item:hover { border-color: var(--dsw-alias-border-selected); }
      .bm-avatar-item[data-active='true'] { border-color: var(--dsw-alias-border-selected);
        background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); font-weight: 600; }
      .bm-avatar-item-thumb { width: 38px; height: 38px; display: flex; align-items: center; justify-content: center; }
      .bm-avatar-item-thumb svg { width: 38px; height: 38px; display: block; }
      .bm-avatar-item-name { width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; }
      .bm-avatar-color-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .bm-avatar-color-picker { width: 26px; height: 26px; padding: 0; border: 1px solid var(--dsw-alias-border-l2);
        border-radius: 50%; background: transparent; cursor: pointer; overflow: hidden; }
      .bm-avatar-toggles { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; }
      .bm-avatar-toggle { display: inline-flex; align-items: center; gap: 5px; font-size: 12px;
        color: var(--dsw-alias-label-secondary); cursor: pointer; user-select: none; }
      .bm-avatar-depth { display: inline-flex; align-items: center; gap: 8px; font-size: 12px;
        color: var(--dsw-alias-label-secondary); }
      .bm-avatar-depth input[type='range'] { width: 110px; }
      .bm-avatar-json-box { border-top: 0.5px solid var(--dsw-alias-border-l3); padding-top: 8px;
        display: flex; flex-direction: column; gap: 6px; }

      /* DM transcript: the DSH chat flow — one 748px column, flat process rows,
         no per-turn avatar or card chrome, and a single blue running line. */
      .bm-chat-dm .bm-log { padding: 16px 20px 24px; gap: 0; }
      .bm-chat-dm .bm-flow { width: 100%; max-width: 748px; margin: 0 auto; display: flex;
        flex-direction: column; min-width: 0; }
      .bm-chat-dm .bm-flow > * + * { margin-top: 4px; }
      .bm-chat-dm .bm-flow > .bm-msg + .bm-turn,
      .bm-chat-dm .bm-flow > .bm-turn + .bm-msg,
      .bm-chat-dm .bm-flow > .bm-turn + .bm-turn { margin-top: 12px; }
      .bm-chat-dm .bm-msg { max-width: min(82%, 560px); align-self: flex-end; font-size: var(--dsh-content-font-size, 14px);
        line-height: calc(23px + var(--dsh-content-font-delta, 0px)); padding: 10px 16px; border: 0;
        border-radius: 20px; border-bottom-right-radius: 20px; background: var(--dsw-specific-bubble);
        color: var(--dsw-alias-label-primary); white-space: pre-wrap; word-break: break-word; }
      .bm-chat-dm .bm-msg-badge { margin-left: 8px; font-size: 11px; color: var(--dsw-alias-label-tertiary); }
      .bm-chat-dm .bm-turn { display: flex; flex-direction: column; gap: 4px; max-width: none; width: 100%; }
      .bm-chat-dm .bm-assistant-text { font-size: var(--dsh-content-font-size, 14px);
        line-height: calc(24px + var(--dsh-content-font-delta, 0px)); color: var(--dsw-alias-label-primary); }
      .bm-chat-dm .bm-assistant-text + .bm-assistant-text { margin-top: 8px; }
      .bm-chat-dm .bm-row + .bm-assistant-text,
      .bm-chat-dm .bm-assistant-text + .bm-row { margin-top: 8px; }
      .bm-chat-dm .bm-md-p { white-space: pre-wrap; }

      .bm-chat-dm .bm-row { display: flex; flex-direction: column; min-width: 0; }
      .bm-chat-dm .bm-row-head { display: flex; align-items: center; gap: 6px; width: 100%; min-width: 0;
        padding: 0; border: 0; background: none; font: inherit; font-size: var(--dsh-content-font-size-secondary, 13px);
        line-height: calc(24px + var(--dsh-content-font-delta, 0px)); color: var(--dsw-alias-label-tertiary);
        text-align: left; cursor: pointer; transition: color .1s ease; }
      .bm-chat-dm .bm-row-head:hover { color: var(--dsw-alias-label-secondary); }
      .bm-chat-dm .bm-row-icon { flex: none; width: calc(16px + var(--dsh-content-font-delta, 0px));
        height: calc(16px + var(--dsh-content-font-delta, 0px)); display: inline-flex;
        align-items: center; justify-content: center; color: inherit; }
      .bm-chat-dm .bm-row-icon svg { width: 14px; height: 14px; }
      .bm-chat-dm .bm-row-icon .bm-spin { width: 12px; height: 12px; }
      .bm-chat-dm .bm-row-title { flex: none; }
      .bm-chat-dm .bm-row-sep { flex: none; width: 2px; height: 2px; margin: 0 8px; border-radius: 1px;
        background: var(--dsw-alias-label-caption); }
      .bm-chat-dm .bm-row-summary { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis;
        white-space: nowrap; font-size: var(--dsh-content-font-size-secondary, 13px);
        line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px)); }
      .bm-chat-dm .bm-row-summary[data-path='true'] { text-decoration: underline dotted;
        text-decoration-color: var(--dsw-alias-label-caption); text-underline-offset: 3px; }
      .bm-chat-dm .bm-row-summary[data-streaming='true'] { mask-image: linear-gradient(to right, #000 calc(100% - 48px), transparent); }
      .bm-chat-dm .bm-row-summary[data-streaming='true'] {
        background-image: linear-gradient(90deg, var(--dsw-alias-label-tertiary) 0%,
          var(--dsw-alias-label-primary) 40%, var(--dsw-alias-label-tertiary) 80%);
        background-size: 220% 100%; -webkit-background-clip: text; background-clip: text;
        color: transparent; -webkit-text-fill-color: transparent;
        animation: bm-shimmer 1.8s linear infinite; }
      .bm-chat-dm .bm-row-chevron { flex: none; margin-left: 6px; font-size: 14px; line-height: 1; opacity: 0;
        transition: opacity .12s ease, transform .12s ease; }
      .bm-chat-dm .bm-row-head:hover .bm-row-chevron,
      .bm-chat-dm .bm-row-chevron[data-open='true'] { opacity: .6; }
      .bm-chat-dm .bm-row-chevron[data-open='true'] { transform: rotate(90deg); }
      .bm-chat-dm .bm-row[data-state='error'] .bm-row-head { color: var(--dsw-alias-state-error-primary); }
      .bm-chat-dm .bm-row[data-running='true'] .bm-row-icon { color: var(--dsw-alias-label-secondary);
        animation: bm-pulse 1.4s ease-in-out infinite; }
      .bm-chat-dm .bm-think-body { padding: 2px 0 4px calc(22px + var(--dsh-content-font-delta, 0px));
        color: var(--dsw-alias-label-secondary); font-size: var(--dsh-content-font-size-secondary, 13px);
        line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px)); min-width: 0; }
      .bm-chat-dm .bm-think-body .bm-md-p { white-space: pre-wrap; }
      .bm-chat-dm .bm-tool-body { margin: 4px 0 6px 4px; padding: 10px 12px;
        border: 0.5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-lg);
        background: var(--dsw-alias-markdown-code-block); color: var(--dsw-alias-label-primary);
        max-height: 280px; overflow: auto; display: flex; flex-direction: column; gap: 8px; }
      .bm-chat-dm .bm-tool-label { font-size: 10px; line-height: 14px; letter-spacing: .04em;
        text-transform: uppercase; color: var(--dsw-alias-label-tertiary); margin-bottom: 4px; }
      .bm-chat-dm .bm-tool-block pre { margin: 0; font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace);
        font-size: 12px; line-height: 18px; white-space: pre-wrap; word-break: break-word; }
      .bm-chat-dm .bm-tool-empty { font-size: 11px; color: var(--dsw-alias-label-tertiary); }
      .bm-trace { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
      .bm-trace-toggle { appearance: none; border: 0; background: none; padding: 0; margin: 0; width: fit-content; max-width: 100%;
        font: inherit; font-size: var(--dsh-content-font-size-secondary, 13px);
        line-height: calc(22px + var(--dsh-content-font-delta-secondary, 0px));
        color: var(--dsw-alias-label-tertiary); text-align: left; cursor: pointer; }
      .bm-trace-toggle:hover { color: var(--dsw-alias-label-secondary); }
      .bm-trace-run { font-size: var(--dsh-content-font-size-secondary, 13px);
        line-height: calc(22px + var(--dsh-content-font-delta-secondary, 0px));
        color: var(--dsw-alias-label-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-trace-list { display: flex; flex-direction: column; gap: 2px; margin-top: 4px; }
      .bm-chat-dm .bm-run { display: flex; align-items: center; gap: 6px;
        height: calc(28px + var(--dsh-content-font-delta, 0px)); margin-top: 4px;
        color: var(--dsw-alias-label-deep-diving);
        font-size: calc(var(--dsh-content-font-size, 14px) - 2px);
        line-height: calc(22px + var(--dsh-content-font-delta, 0px)); }
      .bm-chat-dm .bm-run-icon { flex: none; display: inline-flex; width: 14px; height: 14px; }
      .bm-chat-dm .bm-run-text { font-variant-numeric: tabular-nums; min-width: 0; }
      .bm-chat-dm .bm-run-dots { letter-spacing: 2px; animation: bm-pulse 1.6s ease-in-out infinite; }
      .bm-chat-dm .bm-feed-note { font-size: 11.5px; line-height: 17px; color: var(--dsw-alias-label-tertiary); }
      .bm-chat-dm .bm-chat-empty { margin: 40px auto; }
      .bm-chat-dm .bm-turn-error { max-width: none; }
      .bm-chat-dm .bm-turn-notice { font-size: 11.5px; color: var(--dsw-alias-label-tertiary); }

      /* ---- DSH Full Visual Parity Overrides (Sidebar, Header, Chat Flow, Composer, Pickers, Right Rail) ---- */
      .bm-page-split { background: var(--dsw-alias-bg-base); }
      .bm-pane { width: 288px; background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
        border-right: 0.5px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2));
        padding: 10px 8px 8px; gap: 6px; }
      .bm-pane-head { padding: 2px 6px 4px; min-height: 30px; }
      .bm-pane-title { font-size: 14px; line-height: 20px; font-weight: 600; color: var(--dsw-alias-label-primary);
        display: inline-flex; align-items: center; gap: 7px; }
      .bm-new-bot-btn { appearance: none; width: 100%; height: 36px; padding: 0 12px; box-sizing: border-box;
        display: inline-flex; align-items: center; justify-content: center; gap: 6px;
        border-radius: var(--dsw-radius-lg, 10px); border: 0.5px solid var(--dsw-alias-border-l2);
        background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary);
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03); font: inherit; font-size: 13px; font-weight: 500;
        cursor: pointer; transition: background-color 120ms ease, border-color 120ms ease; flex: none; }
      .bm-new-bot-btn:hover { background: var(--dsw-alias-interactive-bg-hover-solid, var(--dsw-alias-bg-layer-2)); }
      .bm-new-bot-btn svg { width: 15px; height: 15px; color: var(--dsw-alias-label-secondary); flex: none; }
      .bm-pane .bm-search { background: transparent; border: 0.5px solid transparent; padding: 6px 10px;
        font-size: 13px; border-radius: var(--dsw-radius-md, 8px);
        transition: background-color 120ms ease, border-color 120ms ease; }
      .bm-pane .bm-search:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-pane .bm-search:focus { background: var(--dsw-alias-bg-base, #fff); border-color: var(--dsw-alias-border-l3, var(--dsw-alias-border-l2)); }
      .bm-pane .bm-section { font-size: 12px; line-height: 16px; font-weight: 400; text-transform: none;
        letter-spacing: 0; color: var(--dsw-alias-label-tertiary); padding: 10px 8px 4px; }
      .bm-pane .bm-section-add { font-size: 12px; border-radius: var(--dsw-radius-sm, 6px); padding: 2px 6px; }
      .bm-pane .bm-section-add:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-pane .bm-frow { padding: 8px 10px; border-radius: var(--dsw-radius-md, 8px); gap: 11px;
        transition: background-color 100ms ease; }
      .bm-pane .bm-frow[data-active='true'] { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-pane .bm-frow-name { font-size: 14px; line-height: 18px; font-weight: 500; }
      .bm-pane .bm-frow-preview { font-size: 12.5px; line-height: 17px; color: var(--dsw-alias-label-tertiary); }
      .bm-pane .bm-pane-foot { border-top: 0.5px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2));
        padding: 6px 2px 0; display: flex; gap: 4px; align-items: center; }
      .bm-pane-foot-btn { appearance: none; border: 0; background: transparent; font: inherit;
        font-size: 13px; line-height: 18px; height: 32px; padding: 0 10px; border-radius: var(--dsw-radius-md, 8px);
        color: var(--dsw-alias-label-secondary); display: inline-flex; align-items: center; justify-content: center;
        gap: 6px; cursor: pointer; flex: 1; white-space: nowrap; transition: background-color 100ms ease, color 100ms ease; }
      .bm-pane-foot-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-pane-foot-btn[data-active='true'] { background: var(--dsw-alias-interactive-bg-hover);
        color: var(--dsw-alias-label-primary); font-weight: 500; }
      .bm-pane-collapse { width: 28px; height: 28px; border-radius: var(--dsw-radius-sm, 6px);
        color: var(--dsw-alias-label-secondary); }

      /* Center conversation column: DSH ConversationRoot parity */
      .bm-chat-dm { background: var(--dsw-alias-bg-base);
        --dsh-chat-content-width: var(--dsh-chat-user-width, clamp(680px, 64%, 920px));
        --dsh-composer-card-max-width: calc(var(--dsh-chat-content-width) + 32px); }
      .bm-chat-dm .bm-chat-head { min-height: 48px; padding: 8px 20px; gap: 10px; box-sizing: border-box;
        border-bottom: 0.5px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2));
        background: var(--dsw-alias-bg-base); }
      .bm-chat-dm .bm-chat-title { flex-direction: row; align-items: baseline; gap: 8px; flex: 1; min-width: 0; }
      .bm-chat-dm .bm-chat-title .bm-name { font-size: 14px; line-height: 20px; font-weight: 500;
        color: var(--dsw-alias-label-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .bm-chat-dm .bm-chat-title .bm-role { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .bm-chat-dm .bm-chat-status { margin-left: 0; font-size: 12px; display: inline-flex; align-items: center; gap: 5px; }
      .bm-chat-dm .bm-chat-tabs { background: transparent; border: 0; padding: 0; gap: 4px; }
      .bm-chat-dm .bm-chat-tabs button { font-size: 13px; line-height: 20px; padding: 4px 10px;
        border-radius: var(--dsw-radius-sm, 6px); color: var(--dsw-alias-label-tertiary); font-weight: 400; }
      .bm-chat-dm .bm-chat-tabs button:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-secondary); }
      .bm-chat-dm .bm-chat-tabs button[data-active='true'] { background: var(--dsw-alias-interactive-bg-hover);
        color: var(--dsw-alias-label-primary); font-weight: 500; }
      .bm-icon-btn { appearance: none; border: 0; background: transparent; width: 28px; height: 28px; padding: 0;
        border-radius: var(--dsw-radius-sm, 6px); color: var(--dsw-alias-label-secondary);
        display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex: none;
        transition: background-color 100ms ease, color 100ms ease; }
      .bm-icon-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-icon-btn[data-active='true'] { color: var(--dsw-alias-label-primary); }

      /* Messages feed + DSH empty Hero */
      .bm-chat-dm .bm-log { padding: 20px 24px 28px; scrollbar-gutter: stable; }
      .bm-chat-dm .bm-flow { width: 100%; max-width: var(--dsh-chat-content-width, 748px); margin: 0 auto; }
      .bm-chat-hero { margin: auto; padding: 56px 16px 32px; display: flex; flex-direction: column;
        align-items: center; text-align: center; gap: 10px; max-width: 480px; }
      .bm-chat-hero-title { margin: 0; font-size: 22px; line-height: 30px; font-weight: 600;
        color: var(--dsw-alias-label-primary); display: inline-flex; align-items: center; gap: 10px; }
      .bm-chat-hero-sub { margin: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-tertiary); }

      /* Sticky DSH Composer Seat & Card (InputBar.module.css parity) */
      .bm-compose-seat { flex: none; padding: 4px 16px 14px; position: relative; z-index: 10;
        background: linear-gradient(180deg, color-mix(in srgb, var(--dsw-alias-bg-base) 0%, transparent) 0px, var(--dsw-alias-bg-base) 20px); }
      .bm-queue-dock { width: 100%; max-width: var(--dsh-composer-card-max-width, 780px); margin: 0 auto 8px;
        box-sizing: border-box; padding: 8px 12px; border-radius: 14px;
        border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-base)); }
      .bm-queue-head { font-size: 12px; line-height: 16px; color: var(--dsw-alias-label-tertiary); margin-bottom: 4px; }
      .bm-queue-item { display: flex; align-items: baseline; gap: 8px; min-width: 0; padding: 2px 0; }
      .bm-queue-kind { flex: none; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
      .bm-queue-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        font-size: 13px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .bm-compose-seat .bm-compose,
      .bm-compose-wrap .bm-compose { width: 100%; max-width: var(--dsh-composer-card-max-width, 780px);
        margin: 0 auto; box-sizing: border-box; padding: 8px 0 0; gap: 12px; overflow: visible;
        border-radius: var(--dsw-radius-panel, 28px);
        background: var(--dsw-specific-input-major, var(--dsw-alias-bg-base));
        box-shadow: var(--dsw-elevation-soft, 0 4px 16px rgba(0, 0, 0, 0.04));
        border: 0; }
      .bm-compose-wrap { padding: 4px 16px 14px; }
      .bm-compose-wrap .bm-compose-mentions { max-width: var(--dsh-composer-card-max-width, 780px); margin: 0 auto 6px; padding: 0 4px; }
      .bm-compose-seat .bm-compose-scroll,
      .bm-compose-wrap .bm-compose-scroll { display: block; width: 100%; min-width: 0; min-height: 36px;
        padding: 4px 8px 0 14px; box-sizing: border-box; }
      .bm-compose-seat .bm-compose textarea,
      .bm-compose-wrap .bm-compose textarea { width: 100%; min-height: 36px; max-height: 168px;
        padding: 0; font-size: var(--dsh-content-font-size, 15px); line-height: calc(24px + var(--dsh-content-font-delta, 0px)); }
      .bm-compose-seat .bm-compose-row,
      .bm-compose-wrap .bm-compose-row { padding: 4px 8px 8px; gap: 12px; align-items: center; }
      .bm-compose-seat .bm-compose-left,
      .bm-compose-wrap .bm-compose-left { gap: 12px; min-width: 0; }
      .bm-compose-seat .bm-compose-right,
      .bm-compose-wrap .bm-compose-right { gap: 12px; min-width: 0; margin-left: auto; }
      .bm-compose-seat .bm-attach-btn,
      .bm-compose-wrap .bm-attach-btn,
      .bm-compose-seat .bm-send-btn,
      .bm-compose-wrap .bm-send-btn,
      .bm-compose-seat .bm-stop-btn,
      .bm-compose-wrap .bm-stop-btn { width: 32px; height: 32px; }
      .bm-compose-seat .bm-attach-btn,
      .bm-compose-wrap .bm-mention-btn {
        background: var(--dsw-specific-selector, #f5f6f7); color: var(--dsw-alias-label-primary); }
      .bm-compose-seat .bm-send-btn,
      .bm-compose-wrap .bm-send-btn {
        background: var(--dsw-alias-button-info-fill, #4176e6); color: var(--dsw-alias-label-on-color, #fff); }
      .bm-compose-seat .bm-send-btn:hover:not(:disabled),
      .bm-compose-wrap .bm-send-btn:hover:not(:disabled) {
        background: var(--dsw-alias-button-info-hover, #5b86ea); }
      .bm-compose-seat .bm-send-btn:disabled,
      .bm-compose-wrap .bm-send-btn:disabled { opacity: 0.4; background: var(--dsw-alias-button-info-fill, #4176e6); color: #fff; }
      .bm-compose-seat .bm-perm-trigger {
        height: 28px; padding: 0 8px 0 10px; border-radius: 999px;
        background: var(--dsw-specific-selector, #f5f6f7); color: var(--dsw-alias-label-secondary); }
      .bm-attach-btn svg { width: 16px; height: 16px; }

      /* Composer Permission & Model Pickers (PermissionSelect + ModelSelect parity) */
      .bm-picker-anchor { position: relative; min-width: 0; display: inline-flex; align-items: center; }
      .bm-perm-trigger, .bm-model-trigger { appearance: none; border: 0; background: transparent; outline: none;
        border-radius: var(--dsw-radius-sm, 6px); height: 28px; min-width: 0; cursor: pointer;
        color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13px; line-height: 20px;
        display: inline-flex; align-items: center; gap: 4px; padding: 0 5px 0 8px;
        transition: background-color 100ms ease, color 100ms ease; }
      .bm-perm-trigger { max-width: 210px; font-weight: 500; }
      .bm-model-trigger { max-width: 340px; font-weight: 400; }
      .bm-perm-trigger:hover:not(:disabled), .bm-model-trigger:hover:not(:disabled),
      .bm-perm-trigger[aria-expanded='true'], .bm-model-trigger[aria-expanded='true'] {
        background: var(--dsw-alias-interactive-bg-hover); }
      .bm-perm-trigger:disabled, .bm-model-trigger:disabled { color: var(--dsw-alias-label-dimmed, var(--dsw-alias-label-tertiary)); cursor: default; opacity: 0.65; }
      .bm-perm-icon { flex: none; display: inline-flex; align-items: center; justify-content: center; }
      .bm-perm-icon svg { width: 14px; height: 14px; }
      .bm-picker-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
      .bm-picker-effort { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0;
        color: var(--dsw-alias-label-caption, var(--dsw-alias-label-tertiary)); flex-shrink: 1000; }
      .bm-picker-chev { flex: none; display: inline-flex; color: var(--dsw-alias-label-caption, var(--dsw-alias-label-tertiary));
        transition: transform 120ms ease; }
      .bm-picker-chev[data-open='true'] { transform: rotate(180deg); }

      .bm-pop-menu { position: absolute; bottom: calc(100% + 8px); z-index: 120; box-sizing: border-box;
        background: var(--dsw-specific-menu, var(--dsw-alias-bg-base));
        backdrop-filter: var(--dsw-menu-backdrop-filter, blur(16px));
        border: 0.5px solid var(--dsw-alias-border-l2);
        border-radius: var(--dsw-radius-lg, 12px);
        box-shadow: var(--dsw-elevation-prominent, 0 12px 32px rgba(0, 0, 0, 0.14));
        color: var(--dsw-alias-label-primary); padding: 4px; display: flex; flex-direction: column; overflow: hidden; }
      .bm-perm-menu { left: 0; width: min(296px, calc(100vw - 32px)); }
      .bm-model-menu { right: 0; width: min(356px, calc(100vw - 32px)); max-height: min(400px, 64vh); }
      .bm-pop-opt { appearance: none; border: 0; background: transparent; font: inherit; width: 100%; box-sizing: border-box;
        border-radius: var(--dsw-radius-md, 8px); min-height: 34px; padding: 6px 8px; text-align: left;
        color: var(--dsw-alias-label-primary); cursor: pointer; display: flex; align-items: center; gap: 8px; }
      .bm-pop-opt:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-pop-opt:disabled { opacity: 0.55; cursor: default; }
      .bm-pop-opt-icon { flex: none; display: inline-flex; color: var(--dsw-alias-label-secondary); }
      .bm-pop-opt-icon svg { width: 15px; height: 15px; }
      .bm-pop-opt-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
      .bm-pop-opt-title { font-size: 13px; line-height: 18px; font-weight: 400; color: var(--dsw-alias-label-primary);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-pop-opt[data-selected='true'] .bm-pop-opt-title { font-weight: 500; }
      .bm-pop-opt-desc { font-size: 11px; line-height: 15px; color: var(--dsw-alias-label-tertiary);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-pop-opt-check { flex: 0 0 14px; display: inline-flex; align-items: center; justify-content: center;
        color: var(--dsw-alias-label-primary); }
      .bm-pop-opt-check svg { width: 14px; height: 14px; }

      .bm-model-search-row { flex: none; display: flex; align-items: center; gap: 4px; padding: 2px 2px 4px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l1, var(--dsw-alias-border-l2)); margin-bottom: 3px; }
      .bm-model-search { flex: 1; min-width: 0; appearance: none; border: 0; outline: none; background: transparent;
        font: inherit; font-size: 12.5px; line-height: 18px; padding: 5px 8px; color: var(--dsw-alias-label-primary); }
      .bm-model-search::placeholder { color: var(--dsw-alias-label-caption, var(--dsw-alias-label-tertiary)); }
      .bm-model-list { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 1px; padding: 2px 0; }
      .bm-model-group-label { font-size: 11px; line-height: 16px; font-weight: 500; color: var(--dsw-alias-label-tertiary);
        padding: 6px 8px 2px; }
      .bm-model-sep { height: 0.5px; background: var(--dsw-alias-border-l1, var(--dsw-alias-border-l2)); margin: 4px 6px; flex: none; }
      .bm-model-effort-bar { flex: none; border-top: 0.5px solid var(--dsw-alias-border-l1, var(--dsw-alias-border-l2));
        padding: 6px 8px 4px; margin-top: 3px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .bm-model-effort-label { font-size: 11.5px; color: var(--dsw-alias-label-tertiary); flex: none; }
      .bm-model-effort-pills { display: flex; align-items: center; gap: 3px; flex-wrap: wrap; margin-left: auto; }
      .bm-effort-pill { appearance: none; border: 0; background: transparent; font: inherit; font-size: 11.5px;
        line-height: 18px; padding: 2px 7px; border-radius: var(--dsw-radius-sm, 6px); cursor: pointer;
        color: var(--dsw-alias-label-secondary); }
      .bm-effort-pill:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-effort-pill[data-active='true'] { background: var(--dsw-alias-interactive-bg-hover);
        color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); font-weight: 500; }
      .bm-pop-status { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); padding: 8px; text-align: center; }

      /* Right Rail DSH parity */
      .bm-right-rail { background: var(--dsw-alias-bg-base);
        border-left: 0.5px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2)); }
      .bm-rail-tabs { height: 48px; border-bottom: 0.5px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2)); }
      .bm-rail-tab[data-active='true'] { color: var(--dsw-alias-state-business-primary, var(--dsw-alias-label-primary)); }
      .bm-rail-tab[data-active='true']::after { background: var(--dsw-alias-state-business-primary, #3964FE); }

      /* 浏览器式多标签（Hermes 风格） */
      .bm-tabbar { display: flex; align-items: center; padding: 6px 8px 0; flex: 0 0 auto; position: relative;
        border-bottom: 0.5px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2, #2a2a31));
        background: var(--dsw-alias-bg-base, #131317); }
      .bm-tabbar-strip { display: flex; align-items: flex-end; gap: 4px; overflow-x: auto; flex: 1 1 auto; scrollbar-width: thin; }
      .bm-tab { display: flex; align-items: center; gap: 6px; height: 32px; padding: 0 8px 0 10px; border-radius: 8px 8px 0 0;
        border: 0.5px solid transparent; border-bottom: none; color: var(--dsw-alias-label-secondary); cursor: pointer;
        font-size: 12.5px; max-width: 220px; user-select: none; }
      .bm-tab:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-tab[data-active='true'] { background: var(--dsw-alias-bg-raised, var(--dsw-alias-bg-base));
        color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l2, #2a2a31); }
      .bm-tab-ic { width: 10px; height: 10px; border-radius: 3px; background: var(--dsw-alias-state-business-primary, #3964FE); flex: 0 0 auto; }
      .bm-tab-ic[data-kind='screen'] { background: #22c55e; }
      .bm-tab-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-tab-close { border: none; background: transparent; color: inherit; opacity: .55; cursor: pointer; font-size: 14px;
        line-height: 1; padding: 0 2px; border-radius: 4px; }
      .bm-tab-close:hover { opacity: 1; background: rgba(127,127,127,.22); }
      .bm-tabbar-tail { position: relative; display: flex; align-items: center; padding: 0 4px; }
      .bm-tab-add { width: 28px; height: 28px; border-radius: 7px; border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31);
        background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 17px; line-height: 1; }
      .bm-tab-add:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-tab-picker { position: absolute; top: 34px; right: 0; z-index: 50; min-width: 180px; max-height: 320px; overflow: auto;
        background: var(--dsw-alias-card-fill, #17171c); border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31);
        border-radius: 10px; padding: 6px; box-shadow: 0 12px 32px rgba(0,0,0,.45); display: flex; flex-direction: column; gap: 2px; }
      .bm-tab-pick { text-align: left; border: none; background: transparent; color: var(--dsw-alias-label-primary);
        padding: 8px 10px; border-radius: 7px; cursor: pointer; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .bm-tab-pick:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-screen-tab-inline .bm-modal-head { border-radius: 0; }
      .bm-screen-tab-inline .bm-modal-stage { max-height: none; flex: 1 1 auto; min-height: 0; }

      /* 分栏拖拽调整大小（参考 DSH 三栏） */
      .bm-col-resizer { flex: 0 0 6px; align-self: stretch; cursor: col-resize; position: relative; z-index: 5;
        background: transparent; -webkit-app-region: no-drag; }
      .bm-col-resizer::after { content: ''; position: absolute; top: 0; bottom: 0; left: 2px; width: 2px;
        background: transparent; transition: background .12s ease; }
      .bm-col-resizer:hover::after, .bm-col-resizer:active::after { background: var(--dsw-alias-state-business-primary, #3964FE); }

      /* 顶部可拖拽移动窗口：只在“非交互区”生效，标签/按钮/输入永远可点击。
         不要再给整条 tabbar / 右栏 tab 设 drag —— 它们会吞掉点击、只触发拖窗。 */
      .bm-ds-brand, .bm-pane-head { -webkit-app-region: drag; }
      .bm-pane { position: relative; }
      .bm-pane::before { content: ''; position: absolute; top: 0; left: 0; right: 0;
        height: var(--dsh-frame-top-clearance, 0px); -webkit-app-region: drag; }
      .bm-tab, .bm-tab-close, .bm-tab-add, .bm-tab-picker, .bm-tab-pick,
      .bm-pane-head button, .bm-pane-head input, .bm-pane-collapse, .bm-pane-tool, .bm-pane-toolbar button, .bm-pane-hero,
      .bm-rail-tab, .bm-rail-tabs button { -webkit-app-region: no-drag; }

      /* 空状态：随机形象 + 艺术标题 */
      .bm-empty-companion-host { flex: 1; min-height: 0; display: flex; }
      .bm-empty-companion { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
        gap: 8px; padding: 28px 24px; text-align: center; overflow: auto; }
      .bm-empty-title { font-family: "Snell Roundhand","Segoe Script","Brush Script MT","Kaiti SC","STKaiti","KaiTi","楷体",cursive,serif;
        font-style: italic; font-weight: 700; font-size: clamp(24px, 3vw, 38px); letter-spacing: .05em; line-height: 1.25;
        color: #111418; }
      body[data-ds-dark-theme] .bm-empty-title { color: #9aa3b2; }
      .bm-empty-sub { font-size: 13px; color: var(--dsw-alias-label-tertiary); }
      .bm-companion-stage { margin: 6px 0 0; cursor: pointer; user-select: none; outline: none;
        display: flex; align-items: center; justify-content: center;
        animation: bm-bot-float 4.2s ease-in-out infinite; will-change: transform; }
      .bm-companion-avatar { display: inline-flex; }
      .bm-companion-actions { display: flex; gap: 8px; justify-content: center; margin-top: 4px; }
      .bm-companion-stage:focus-visible { filter: drop-shadow(0 0 10px rgba(122,162,255,.7)); }
      .bm-companion-stage[data-pop='true'] { animation: bm-bot-pop .44s cubic-bezier(.34,1.56,.64,1); }
      .bm-companion-hint { font-size: 12px; color: var(--dsw-alias-label-tertiary); }
      .bm-companion-bots { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-top: 8px; max-width: 460px; }
      .bm-companion-bot { appearance: none; border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31);
        background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.08)); color: var(--dsw-alias-label-primary);
        font-size: 12.5px; padding: 7px 14px; border-radius: 999px; cursor: pointer;
        transition: transform .12s ease, background .12s ease; }
      .bm-companion-bot:hover { background: var(--dsw-alias-interactive-bg-hover); transform: translateY(-1px); }
      @keyframes bm-bot-float { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-10px) } }
      @keyframes bm-bot-pop { 0% { transform: scale(1) } 40% { transform: scale(1.14) rotate(-3deg) } 70% { transform: scale(.97) rotate(2deg) } 100% { transform: scale(1) } }
      @media (prefers-reduced-motion: reduce) {
        .bm-companion-stage, .bm-compose[data-drag='true'], .bm-drop-hint { animation: none; }
        .bm-compose, .bm-compose textarea, .bm-send-btn, .bm-attach-btn, .bm-stop-btn, .bm-send-btn svg { transition: none; }
      }
      /* Bot model picker — full-width searchable card grid */
      .bm-model-page { display: flex; flex-direction: column; gap: 16px; min-height: 100%; box-sizing: border-box; }
      .bm-model-top { display: flex; flex-direction: column; gap: 12px;
        border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg);
        background: var(--dsw-alias-card-fill); padding: 20px 22px; }
      .bm-model-headline h2 { margin: 0 0 4px; font-size: 18px; line-height: 26px; }
      .bm-model-mode { align-self: flex-start; }
      .bm-model-mode button { font-size: 12px; padding: 6px 16px; }
      .bm-model-toolbar { display: flex; gap: 10px; align-items: center; }
      .bm-model-search { position: relative; flex: 1; display: flex; align-items: center; }
      .bm-model-search-icon { position: absolute; left: 12px; font-size: 17px; color: var(--dsw-alias-label-tertiary); pointer-events: none; }
      .bm-model-search .bm-input { padding-left: 34px; padding-right: 32px; font-size: 14px; height: 40px; }
      .bm-model-search-clear { position: absolute; right: 8px; appearance: none; border: 0; background: transparent;
        color: var(--dsw-alias-label-tertiary); font-size: 18px; line-height: 1; cursor: pointer; padding: 4px 8px; }
      .bm-model-search-clear:hover { color: var(--dsw-alias-label-primary); }
      .bm-model-provider-select { width: 220px; flex: none; height: 40px; }
      .bm-model-meta { display: flex; align-items: center; justify-content: space-between; gap: 12px;
        font-size: 12px; color: var(--dsw-alias-label-tertiary); }
      .bm-model-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
        gap: 14px; align-content: start; flex: 1; }
      .bm-model-card { appearance: none; text-align: left; cursor: pointer; box-sizing: border-box;
        display: flex; flex-direction: column; gap: 8px; min-height: 148px; padding: 18px;
        border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg);
        background: var(--dsw-alias-card-fill); color: var(--dsw-alias-label-primary);
        transition: border-color .12s ease, transform .12s ease, box-shadow .12s ease; }
      .bm-model-card:hover { border-color: var(--dsw-alias-border-selected); transform: translateY(-2px);
        box-shadow: 0 6px 18px rgba(0,0,0,0.08); }
      .bm-model-card[data-active='true'] { border-color: var(--dsw-alias-brand-primary);
        box-shadow: inset 0 0 0 0.5px var(--dsw-alias-brand-primary); }
      .bm-model-card-top { display: flex; align-items: center; gap: 8px; }
      .bm-model-card-name { font-size: 15px; line-height: 22px; font-weight: 600; }
      .bm-model-card-badge { font-size: 10px; line-height: 16px; padding: 1px 7px; border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); }
      .bm-model-card-check { margin-left: auto; width: 20px; height: 20px; border-radius: 50%;
        background: var(--dsw-alias-brand-primary); color: #fff; font-size: 12px;
        display: inline-flex; align-items: center; justify-content: center; }
      .bm-model-card-id { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary);
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
      .bm-model-card-desc { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary);
        display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
      .bm-model-card-tags { display: flex; gap: 6px; flex-wrap: wrap; margin-top: auto; }
      .bm-model-tag { font-size: 10px; line-height: 16px; padding: 1px 7px; border-radius: 5px;
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); }
      .bm-model-effort { margin-top: 6px; padding-top: 10px; border-top: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-model-empty { grid-column: 1 / -1; text-align: center; padding: 48px 20px; }
      .bm-model-savebar { position: sticky; bottom: 0; display: flex; align-items: center; justify-content: space-between; gap: 12px;
        padding: 14px 22px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg);
        background: var(--dsw-alias-card-fill); }
      .bm-model-selection { font-size: 13px; color: var(--dsw-alias-label-secondary); }
      @media (max-width: 680px) {
        .bm-model-toolbar { flex-direction: column; align-items: stretch; }
        .bm-model-provider-select { width: 100%; }
        .bm-model-grid { grid-template-columns: 1fr; }
      }
      ${REMOTE_CSS}
    `


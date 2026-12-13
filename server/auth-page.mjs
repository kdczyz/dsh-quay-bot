/**
 * 自托管中继 · 账号门户页（/auth）
 *
 * 客户端「公网访问 → 持久连接」用 iframe 内嵌这一页（?embed=1&theme=&parentOrigin=&deviceKey=&deviceLabel=）。
 * 登录或注册成功后，页面把设备凭据交给父窗口：
 *   postMessage({ type: 'dsh-hub-auth-success', email, hostId, slug, agentSecret, gatewayUrl, publicUrl })
 * 父窗口（DSH 插件）据此写入 ~/.dsh-remote/state/hub-account.json 并拉起反向 Agent。
 *
 * 独立打开（不带 embed）时展示设备凭据与多设备管理，便于手机/另一台电脑登录。
 */

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]))
}

export function renderAuthPage({ embed = false, theme = 'dark', parentOrigin = '', deviceLabel = '', publicOrigin = '', allowRegister = true } = {}) {
  const cfg = {
    embed: Boolean(embed),
    theme: theme === 'light' ? 'light' : 'dark',
    parentOrigin: String(parentOrigin || ''),
    deviceLabel: String(deviceLabel || ''),
    publicOrigin: String(publicOrigin || ''),
    allowRegister: Boolean(allowRegister),
  }
  return `<!doctype html>
<html lang="zh-CN" data-theme="${cfg.theme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>DSH 中继账号 · 登录 / 注册</title>
<style>
  :root[data-theme="dark"] {
    --bg:#0b101b; --card:#131b2b; --card2:#0f1624; --border:#24314a; --text:#f1f5f9;
    --muted:#94a3b8; --accent:#3b82f6; --ok:#22c55e; --err:#ef4444; --warn:#f59e0b;
  }
  :root[data-theme="light"] {
    --bg:#f6f8fc; --card:#ffffff; --card2:#f2f5fa; --border:#dbe3ef; --text:#0f172a;
    --muted:#5b6a83; --accent:#2563eb; --ok:#15803d; --err:#dc2626; --warn:#b45309;
  }
  * { box-sizing: border-box; }
  html, body { margin:0; background:var(--bg); color:var(--text);
    font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"PingFang SC","Microsoft YaHei",sans-serif; }
  body { padding:14px; }
  .wrap { max-width:560px; margin:0 auto; }
  .card { background:var(--card); border:1px solid var(--border); border-radius:14px; padding:16px; }
  h1 { margin:0 0 6px; font-size:16px; }
  p.sub { margin:0 0 14px; font-size:12.5px; color:var(--muted); line-height:1.6; }
  .tabs { display:flex; gap:6px; margin-bottom:12px; }
  .tab { flex:1; height:34px; border-radius:9px; border:1px solid var(--border); background:var(--card2);
    color:var(--text); font-size:13px; font-weight:600; cursor:pointer; }
  .tab[data-active="true"] { background:var(--accent); border-color:var(--accent); color:#fff; }
  label { display:block; font-size:12px; color:var(--muted); margin:10px 0 6px; }
  input { width:100%; height:38px; padding:0 11px; border-radius:9px; border:1px solid var(--border);
    background:var(--card2); color:var(--text); font-size:13.5px; outline:none; }
  input:focus { border-color:var(--accent); }
  button.primary { width:100%; height:38px; margin-top:14px; border-radius:9px; border:1px solid var(--accent);
    background:var(--accent); color:#fff; font-size:13.5px; font-weight:700; cursor:pointer; }
  button.primary:disabled { opacity:.6; cursor:default; }
  button.ghost { height:30px; padding:0 10px; border-radius:8px; border:1px solid var(--border);
    background:var(--card2); color:var(--text); font-size:12px; font-weight:600; cursor:pointer; }
  .err { margin-top:10px; font-size:12.5px; color:var(--err); display:none; }
  .ok { margin-top:10px; font-size:12.5px; color:var(--ok); display:none; }
  .row { display:flex; align-items:center; justify-content:space-between; gap:8px; }
  .dev { border:1px solid var(--border); background:var(--card2); border-radius:10px; padding:10px 12px; margin-top:8px; }
  .dev h3 { margin:0 0 4px; font-size:13px; }
  .dev .meta { font-size:11.5px; color:var(--muted); word-break:break-all; line-height:1.6; }
  code { background:rgba(127,127,127,.16); padding:1px 5px; border-radius:5px; font-size:11.5px; }
  .hidden { display:none !important; }
  .foot { margin-top:12px; font-size:11.5px; color:var(--muted); text-align:center; }
  a { color:var(--accent); }
</style>
</head>
<body>
<div class="wrap">
  <div class="card" id="auth-card">
    <h1>DSH 中继账号</h1>
    <p class="sub">登录后为这台机器绑定固定隧道地址。账号凭据只在本机与中继之间使用，业务流量全程 E2EE 密文。</p>

    <div id="form-view">
      <div class="tabs">
        <button class="tab" id="tab-login" data-active="true" type="button">登录</button>
        <button class="tab" id="tab-register" data-active="false" type="button" ${cfg.allowRegister ? '' : 'disabled'}>注册</button>
      </div>
      <form id="auth-form" autocomplete="on">
        <label for="email">邮箱</label>
        <input id="email" type="email" placeholder="you@example.com" autocomplete="username" required>
        <label for="password">密码</label>
        <input id="password" type="password" placeholder="至少 8 位" autocomplete="current-password" required>
        <button class="primary" id="submit" type="submit">登录并授权本机</button>
      </form>
      <div class="err" id="err"></div>
      <div class="ok" id="ok"></div>
    </div>

    <div id="done-view" class="hidden">
      <div class="row">
        <div>
          <h1 style="margin-bottom:2px">已授权</h1>
          <div class="meta" id="done-email" style="font-size:12px;color:var(--muted)"></div>
        </div>
        <button class="ghost" id="logout" type="button">退出登录</button>
      </div>
      <div id="device-list"></div>
      <button class="ghost" id="new-device" type="button" style="margin-top:10px">＋ 为另一台机器签发节点</button>
      <div class="foot" id="standalone-hint"></div>
    </div>
  </div>
  <div class="foot" id="origin-hint"></div>
</div>
<script>
(function () {
  var CFG = ${JSON.stringify(cfg)};
  var TOKEN_KEY = 'dsh-relay-token';
  var state = { mode: 'login', token: '', account: null, devices: [] };
  var $ = function (id) { return document.getElementById(id); };
  var elErr = $('err'), elOk = $('ok'), elSubmit = $('submit');

  function post(msg) {
    if (!CFG.embed || !window.parent || window.parent === window) return;
    try { window.parent.postMessage(msg, CFG.parentOrigin || '*'); } catch (_e) {}
  }
  function reportHeight() {
    if (!CFG.embed) return;
    var h = Math.ceil(document.documentElement.scrollHeight || document.body.scrollHeight || 0);
    post({ type: 'dsh-hub-auth-resize', height: h });
  }
  function showError(msg) {
    elErr.textContent = msg || '';
    elErr.style.display = msg ? 'block' : 'none';
  }
  function showOk(msg) {
    elOk.textContent = msg || '';
    elOk.style.display = msg ? 'block' : 'none';
  }
  function api(path, options) {
    var opts = options || {};
    var headers = opts.body ? { 'content-type': 'application/json' } : {};
    if (state.token) headers.authorization = 'Bearer ' + state.token;
    return fetch(path, {
      method: opts.method || (opts.body ? 'POST' : 'GET'),
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store',
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        if (!res.ok || body.ok === false) {
          var err = new Error(body.error || ('HTTP ' + res.status));
          err.payload = body;
          throw err;
        }
        return body;
      });
    });
  }

  function setMode(mode) {
    state.mode = mode;
    $('tab-login').dataset.active = mode === 'login' ? 'true' : 'false';
    $('tab-register').dataset.active = mode === 'register' ? 'true' : 'false';
    elSubmit.textContent = mode === 'login' ? '登录并授权本机' : '注册并授权本机';
    $('password').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
    showError('');
  }

  function publicUrlOf(device) {
    var origin = CFG.publicOrigin || location.origin;
    return String(origin).replace(/\\/+$/, '') + '/' + device.hostId;
  }

  function renderDevices(primaryCredential) {
    var box = $('device-list');
    box.innerHTML = '';
    (state.devices || []).forEach(function (device) {
      var div = document.createElement('div');
      div.className = 'dev';
      var title = device.label || device.slug || device.hostId;
      div.innerHTML = '<h3>' + title + (device.online ? ' · 在线' : '') + '</h3>' +
        '<div class="meta">节点：<code>' + device.hostId + '</code><br>固定地址：<code>' + publicUrlOf(device) + '</code>' +
        (device.lastSeenAt ? '<br>最近上线：' + device.lastSeenAt : '') + '</div>';
      var bar = document.createElement('div');
      bar.className = 'row';
      bar.style.marginTop = '8px';
      var useBtn = document.createElement('button');
      useBtn.className = 'ghost';
      useBtn.type = 'button';
      useBtn.textContent = '用这台机器连接';
      useBtn.addEventListener('click', function () { authorize(device.hostId); });
      var rotBtn = document.createElement('button');
      rotBtn.className = 'ghost';
      rotBtn.type = 'button';
      rotBtn.textContent = '重置密钥';
      rotBtn.addEventListener('click', function () {
        api('/api/devices/' + encodeURIComponent(device.hostId) + '/rotate', { method: 'POST', body: {} })
          .then(function () { return refreshMe(); })
          .catch(function (e) { showError(e.message); });
      });
      bar.appendChild(useBtn);
      bar.appendChild(rotBtn);
      div.appendChild(bar);
      box.appendChild(div);
    });
    if (!state.devices.length) {
      var empty = document.createElement('div');
      empty.className = 'meta';
      empty.style.marginTop = '10px';
      empty.textContent = '还没有节点，点下面按钮签发一个。';
      box.appendChild(empty);
    }
    if (primaryCredential) {
      showOk('已为本机授权节点 ' + primaryCredential.hostId + '，插件会自动建立连接。');
    }
    reportHeight();
  }

  function authorize(hostId) {
    return api('/api/devices/' + encodeURIComponent(hostId) + '/credential')
      .then(function (body) {
        var device = body.device;
        var payload = {
          type: 'dsh-hub-auth-success',
          email: state.account.email,
          hostId: device.hostId,
          slug: device.slug,
          agentSecret: device.secret,
          gatewayUrl: CFG.publicOrigin || location.origin,
          publicUrl: publicUrlOf(device),
        };
        if (CFG.embed) post(payload);
        showOk('已授权节点 ' + device.hostId + (CFG.embed ? '，正在返回插件…' : ''));
        return device;
      })
      .catch(function (e) { showError(e.message); throw e; });
  }

  function refreshMe() {
    return api('/api/auth/me').then(function (body) {
      state.account = body.account;
      state.devices = body.account.devices || [];
      $('form-view').classList.add('hidden');
      $('done-view').classList.remove('hidden');
      $('done-email').textContent = state.account.email;
      $('standalone-hint').innerHTML = CFG.embed
        ? '未自动返回？<a href="' + (CFG.publicOrigin || location.origin) + '/auth" target="_blank" rel="noreferrer">在新窗口打开</a>'
        : '把固定地址发给手机/另一台电脑，数据全程 E2EE 密文。';
      renderDevices(null);
      return body;
    });
  }

  function afterAuth(body) {
    state.token = body.token;
    try { localStorage.setItem(TOKEN_KEY, body.token); } catch (_e) {}
    state.account = body.account;
    state.devices = body.account.devices || [];
    $('form-view').classList.add('hidden');
    $('done-view').classList.remove('hidden');
    $('done-email').textContent = body.account.email;
    renderDevices(null);
    reportHeight();
    var hostId = (body.device && body.device.hostId) || (state.devices[0] && state.devices[0].hostId);
    if (hostId) return authorize(hostId);
  }

  $('tab-login').addEventListener('click', function () { setMode('login'); });
  $('tab-register').addEventListener('click', function () { if (CFG.allowRegister) setMode('register'); });

  $('auth-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    showError(''); showOk('');
    var email = $('email').value.trim();
    var password = $('password').value;
    if (!email || !password) { showError('请填写邮箱与密码'); return; }
    elSubmit.disabled = true;
    elSubmit.textContent = '处理中…';
    var path = state.mode === 'login' ? '/api/auth/login' : '/api/auth/register';
    var payload = { email: email, password: password };
    if (state.mode === 'register' && CFG.deviceLabel) payload.label = CFG.deviceLabel;
    api(path, { body: payload })
      .then(afterAuth)
      .catch(function (e) { showError(e.message); })
      .then(function () {
        elSubmit.disabled = false;
        setMode(state.mode);
      });
  });

  $('logout').addEventListener('click', function () {
    api('/api/auth/logout', { method: 'POST', body: {} }).catch(function () {});
    state.token = '';
    state.account = null;
    state.devices = [];
    try { localStorage.removeItem(TOKEN_KEY); } catch (_e) {}
    $('done-view').classList.add('hidden');
    $('form-view').classList.remove('hidden');
    reportHeight();
  });

  $('new-device').addEventListener('click', function () {
    api('/api/devices', { body: { label: CFG.deviceLabel || null } })
      .then(function () { return refreshMe(); })
      .catch(function (e) { showError(e.message); });
  });

  try { state.token = localStorage.getItem(TOKEN_KEY) || ''; } catch (_e) {}
  setMode('login');
  reportHeight();
  if (CFG.embed) {
    window.addEventListener('resize', reportHeight);
    setTimeout(reportHeight, 120);
    setTimeout(reportHeight, 620);
  }
  $('origin-hint').textContent = CFG.publicOrigin || location.origin;
  if (state.token) {
    refreshMe().catch(function () { state.token = ''; try { localStorage.removeItem(TOKEN_KEY); } catch (_e) {} });
  }
})();
</script>
</body>
</html>`
}

export function renderAuthError(message, status = 400) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>登录页不可用</title></head>
<body style="font-family:-apple-system,sans-serif;padding:24px;background:#0b101b;color:#f1f5f9">
<h1 style="font-size:15px">登录页加载失败（HTTP ${esc(status)}）</h1>
<p style="font-size:13px;color:#94a3b8">${esc(message)}</p>
</body></html>`
}

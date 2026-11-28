// Self-contained dashboard page. (No backticks / template placeholders inside.)
export const html = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Next Fetch Inspector</title>
<style>
  :root{--bg:#fff;--fg:#1d1d1f;--mut:#6b7280;--line:#e5e7eb;--sel:#eef2ff;--hover:#f9fafb;--code:#f6f8fa;
    --ok:#15803d;--warn:#b45309;--err:#b91c1c;--redir:#0e7490;--acc:#4f46e5;--warnbg:#fffbeb}
  @media (prefers-color-scheme:dark){:root{--bg:#0f1115;--fg:#e5e7eb;--mut:#9ca3af;--line:#262a33;--sel:#1e2240;
    --hover:#161a21;--code:#161a21;--ok:#4ade80;--warn:#fbbf24;--err:#f87171;--redir:#67e8f9;--acc:#818cf8;--warnbg:#2a2210}}
  *{box-sizing:border-box}
  body{margin:0;font:13px/1.45 ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--fg);height:100vh;display:flex;flex-direction:column}
  header{display:flex;gap:8px;align-items:center;padding:8px 12px;border-bottom:1px solid var(--line);flex-wrap:wrap}
  header h1{font-size:14px;margin:0 8px 0 0;font-weight:600}
  input,select,button{font:inherit;color:inherit;background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:4px 8px}
  button{cursor:pointer}button:hover{background:var(--hover)}
  #q{flex:1;min-width:180px}
  .count{color:var(--mut);font-size:12px}
  main{flex:1;display:flex;min-height:0}
  #list{flex:1 1 55%;overflow:auto;border-right:1px solid var(--line)}
  #detail{flex:1 1 45%;overflow:auto;display:flex;flex-direction:column}
  table{width:100%;border-collapse:collapse;table-layout:fixed}
  th,td{text-align:left;padding:5px 8px;border-bottom:1px solid var(--line);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  th{position:sticky;top:0;background:var(--bg);font-weight:500;color:var(--mut);font-size:12px;z-index:1}
  tr.row{cursor:pointer}tr.row:hover{background:var(--hover)}tr.row.sel{background:var(--sel)}
  .m{font-weight:600;font-family:ui-monospace,Menlo,monospace;font-size:12px}
  .s2{color:var(--ok)}.s3{color:var(--redir)}.s4{color:var(--warn)}.s5,.serr{color:var(--err)}.pend{color:var(--mut)}
  .mut{color:var(--mut)}.mono{font-family:ui-monospace,Menlo,monospace;font-size:12px}
  .tabs{display:flex;gap:2px;border-bottom:1px solid var(--line);padding:0 8px;position:sticky;top:0;background:var(--bg)}
  .tab{border:0;border-bottom:2px solid transparent;border-radius:0;padding:8px 10px;color:var(--mut)}
  .tab.on{color:var(--fg);border-bottom-color:var(--acc)}
  .pane{padding:12px}
  .kv{display:grid;grid-template-columns:minmax(120px,max-content) 1fr;gap:3px 12px;margin:0 0 14px}
  .kv dt{color:var(--mut);font-family:ui-monospace,Menlo,monospace;font-size:12px}
  .kv dd{margin:0;font-family:ui-monospace,Menlo,monospace;font-size:12px;word-break:break-all}
  h3{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--mut);margin:14px 0 6px;display:flex;justify-content:space-between;align-items:center}
  pre{background:var(--code);border:1px solid var(--line);border-radius:6px;padding:10px;margin:0;overflow:auto;font:12px/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap;word-break:break-all}
  .warn{background:var(--warnbg);border:1px solid var(--warn);color:var(--warn);border-radius:6px;padding:6px 10px;margin:0 0 8px}
  .empty{padding:40px;text-align:center;color:var(--mut)}
  .copy{font-size:11px;padding:2px 8px;text-transform:none;letter-spacing:0}
  #pausedBar{display:none;background:var(--warnbg);color:var(--warn);border-bottom:1px solid var(--warn);padding:6px 12px;font-size:12px}
  .badge{font-size:11px;border:1px solid var(--line);border-radius:10px;padding:0 6px;color:var(--mut);margin-left:6px}
</style>
</head>
<body>
<header>
  <h1>Next Fetch Inspector</h1>
  <input id="q" placeholder="Filter by URL, method, status, file…  (e.g. POST, 500, api.github.com)">
  <select id="kind">
    <option value="">All</option><option value="err">Errors (4xx/5xx/failed)</option>
    <option value="2">2xx</option><option value="3">3xx</option><option value="4">4xx</option><option value="5">5xx</option>
  </select>
  <button id="pause">Pause</button>
  <button id="clear">Clear</button>
  <button id="secrets" title="Mask tokens, cookies and passwords on screen (e.g. while screen sharing)">Hide secrets</button>
  <button id="har" title="HAR with secrets masked — safe to attach to an issue. Drag it into Chrome DevTools › Network.">Export HAR</button>
  <button id="harRaw" title="HAR with real tokens and cookies — for your own use">Export HAR (with secrets)</button>
  <span class="count" id="count"></span>
</header>
<div id="locked" style="display:none;padding:60px 20px;max-width:620px;margin:0 auto;line-height:1.6">
  <h2 style="margin:0 0 8px">Open the link from your terminal</h2>
  <p>When <code>next dev</code> starts, it prints a private link that looks like
  <code>…/fetch-inspector#token=…</code>. Open that link to see your requests.</p>
  <p class="mut">The token stays in this browser tab only. A new tab needs the link again.</p>
</div>
<div id="pausedBar">⏸ Recording is paused — requests still run, but new ones are not captured. Click <b>Resume</b> to continue.</div>
<main>
  <div id="list"><table><colgroup><col style="width:44px"><col style="width:64px"><col style="width:64px"><col><col style="width:26%"><col style="width:84px"></colgroup>
    <thead><tr><th>#</th><th>Method</th><th>Status</th><th>URL</th><th>From</th><th>Time</th></tr></thead>
    <tbody id="rows"></tbody></table>
    <div class="empty" id="empty">No server-side fetches yet.<br>Load a page that calls fetch() on the server and it will show up here.</div>
  </div>
  <div id="detail"><div class="empty">Select a request</div></div>
</main>
<script>
(function(){
  var base = location.pathname;
  // Token: from the #token=… link (never sent to the server), kept in this tab only.
  var token = '';
  try {
    var m = location.hash.match(/[#&]token=([^&]+)/);
    if (m) { sessionStorage.setItem('nfi.token', decodeURIComponent(m[1])); history.replaceState(null, '', location.pathname + location.search); }
    token = sessionStorage.getItem('nfi.token') || '';
  } catch(_) {}
  var timer = null;
  function api(query, init){
    init = init || {};
    init.cache = 'no-store';
    init.headers = Object.assign({}, init.headers || {}, token ? { authorization: 'Bearer ' + token } : {});
    return fetch(base + query, init);
  }
  function showLocked(){
    if (timer) { clearInterval(timer); timer = null; }
    try { sessionStorage.removeItem('nfi.token'); } catch(_) {}
    document.querySelector('header').style.display = 'none';
    document.querySelector('main').style.display = 'none';
    $('pausedBar').style.display = 'none';
    $('locked').style.display = 'block';
  }
  function download(query){
    api(query).then(function(r){
      if (r.status === 401) { showLocked(); return; }
      var name = ((r.headers.get('content-disposition') || '').match(/filename="([^"]+)"/) || [])[1] || 'next-fetch.har';
      return r.blob().then(function(b){
        var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name;
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(function(){ URL.revokeObjectURL(a.href); }, 1000);
      });
    });
  }
  var entries = [], selected = null, tab = 'overview', paused = false, dataVersion = '';
  var hideSecrets = false;
  try { hideSecrets = localStorage.getItem('nfi.hideSecrets') === '1'; } catch(_) {}
  var $ = function(id){ return document.getElementById(id); };
  function el(tag, attrs, kids){
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs){ if (k === 'text') n.textContent = attrs[k]; else if (k === 'on') { for (var ev in attrs.on) n.addEventListener(ev, attrs.on[ev]); } else n.setAttribute(k, attrs[k]); }
    (kids || []).forEach(function(c){ if (c != null) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function statusClass(e){ if (e.error) return 'serr'; if (!e.response) return 'pend'; return 's' + String(e.response.status)[0]; }
  function statusText(e){ if (e.error) return 'failed'; if (!e.response) return '…'; return String(e.response.status); }
  function shortUrl(u){ try { var x = new URL(u); return x.host + x.pathname + x.search; } catch(_) { return u; } }
  function matches(e){
    var k = $('kind').value;
    if (k === 'err' && !(e.error || (e.response && e.response.status >= 400))) return false;
    if (k && k !== 'err' && !(e.response && String(e.response.status)[0] === k)) return false;
    var q = $('q').value.trim().toLowerCase();
    if (!q) return true;
    var hay = [e.request.method, e.request.url, statusText(e), e.source || ''].join(' ').toLowerCase();
    return q.split(/\s+/).every(function(t){ return hay.indexOf(t) !== -1; });
  }
  function renderList(){
    var rows = $('rows'); rows.textContent = '';
    var shown = entries.filter(matches).slice().reverse();
    shown.forEach(function(e){
      var tr = el('tr', { 'class': 'row' + (selected === e.id ? ' sel' : ''), on: { click: function(){ selected = e.id; renderList(); renderDetail(); } } }, [
        el('td', { 'class': 'mut', text: String(e.id) }),
        el('td', { 'class': 'm', text: e.request.method }),
        el('td', { 'class': 'm ' + statusClass(e), text: statusText(e) }),
        el('td', { title: e.request.url }, [shortUrl(e.request.url), (e.warnings && e.warnings.length) ? el('span', { 'class': 'badge', text: '⚠ ' + e.warnings.length }) : null]),
        el('td', { 'class': 'mut mono', title: e.source || '', text: e.source || '' }),
        el('td', { 'class': 'mut', text: e.servedFrom === 'next-cache' ? '⚡ cache' : (e.duration != null ? e.duration + 'ms' : '') })
      ]);
      rows.appendChild(tr);
    });
    $('empty').style.display = entries.length ? 'none' : '';
    $('count').textContent = shown.length + ' / ' + entries.length + ' requests';
  }
  function copyBtn(text, label){
    label = label || 'Copy';
    var b = el('button', { 'class': 'copy', text: label });
    b.addEventListener('click', function(){ navigator.clipboard.writeText(text).then(function(){ b.textContent = 'Copied ✓'; setTimeout(function(){ b.textContent = label; }, 1200); }); });
    return b;
  }
  function kv(obj){
    var dl = el('dl', { 'class': 'kv' });
    Object.keys(obj || {}).forEach(function(k){ dl.appendChild(el('dt', { text: k })); dl.appendChild(el('dd', { text: String(obj[k]) })); });
    if (!Object.keys(obj || {}).length) dl.appendChild(el('dd', { 'class': 'mut', text: '(none)' }));
    return dl;
  }
  function bodyText(b){
    if (!b) return null;
    if (b.kind === 'formdata') return b.fields.map(function(f){ return f.fileName !== undefined ? f.name + ' = <file ' + f.fileName + ', ' + f.size + ' bytes>' : f.name + ' = ' + f.value; }).join('\n');
    if (b.text === undefined) return '<' + b.kind + (b.size ? ', ' + b.size + ' bytes' : '') + '>';
    var t = b.text;
    if (b.kind === 'json' && !b.truncated) { try { t = JSON.stringify(JSON.parse(t), null, 2); } catch(_){} }
    return t + (b.truncated ? '\n… (truncated' + (b.note ? ': ' + b.note : '') + ')' : '');
  }
  function curlBlock(e){
    var wrap = el('div');
    var h = el('h3', null, ['cURL' + (e.redacted ? ' (secrets hidden)' : ''), el('span', null, [copyBtn(e.curl, 'Copy cURL'), ' ', e.redacted ? null : copyBtn(e.curlRedacted, 'Copy redacted')])]);
    wrap.appendChild(h); wrap.appendChild(el('pre', { text: e.curl }));
    return wrap;
  }
  function section(title, text, copy){
    return [el('h3', null, [title, copy ? copyBtn(copy) : null]), el('pre', { text: text })];
  }
  function renderDetail(){
    var box = $('detail'); box.textContent = '';
    var e = entries.find(function(x){ return x.id === selected; });
    if (!e) { box.appendChild(el('div', { 'class': 'empty', text: 'Select a request' })); return; }
    var tabs = el('div', { 'class': 'tabs' });
    [['overview','Overview'],['request','Request'],['response','Response'],['curl','cURL'],['fetch','fetch()']].forEach(function(t){
      tabs.appendChild(el('button', { 'class': 'tab' + (tab === t[0] ? ' on' : ''), text: t[1], on: { click: function(){ tab = t[0]; renderDetail(); } } }));
    });
    box.appendChild(tabs);
    var p = el('div', { 'class': 'pane' }); box.appendChild(p);
    (e.warnings || []).forEach(function(w){ p.appendChild(el('div', { 'class': 'warn', text: '⚠ ' + w })); });
    if (tab === 'overview') {
      var o = { 'URL': e.request.url, 'Method': e.request.method,
        'Status': e.error ? 'failed' : e.response ? e.response.status + ' ' + (e.response.statusText || '') : 'pending',
        'Duration': e.duration != null ? e.duration + ' ms' : '…', 'Started': new Date(e.startedAt).toLocaleTimeString(),
        'Called from': e.source || '(unknown)', 'Runtime': e.runtime };
      if (e.nextOptions) o['Next cache options'] = JSON.stringify(e.nextOptions);
      if (e.servedFrom) o['Served from'] = e.servedFrom === 'next-cache' ? 'Next.js cache (no network request)' : 'network';
      if (e.response && e.response.redirected) o['Final URL'] = e.response.url || '';
      if (e.error) { o['Error'] = e.error.name + ': ' + e.error.message; if (e.error.cause) o['Cause'] = e.error.cause; }
      p.appendChild(kv(o));
      p.appendChild(curlBlock(e));
    } else if (tab === 'request') {
      p.appendChild(el('h3', { text: 'Headers' })); p.appendChild(kv(e.request.headers));
      var rb = bodyText(e.request.body);
      if (rb != null) section('Body', rb, rb).forEach(function(n){ p.appendChild(n); });
    } else if (tab === 'response') {
      if (!e.response) { p.appendChild(el('div', { 'class': 'mut', text: e.error ? 'No response — the request failed.' : 'Waiting…' })); return; }
      p.appendChild(el('h3', { text: 'Headers' })); p.appendChild(kv(e.response.headers));
      var sb = bodyText(e.response.body);
      if (sb != null) section('Body', sb, sb).forEach(function(n){ p.appendChild(n); });
    } else if (tab === 'curl') {
      p.appendChild(curlBlock(e));
      p.appendChild(el('p', { 'class': 'mut', text: 'Copy cURL = exactly what was sent, tokens included, so the backend can reproduce it. Copy redacted = secrets masked, for public places.' }));
    } else if (tab === 'fetch') {
      section('fetch()', e.fetchSnippet, e.fetchSnippet).forEach(function(n){ p.appendChild(n); });
    }
  }
  function load(){
    $('secrets').textContent = hideSecrets ? 'Show secrets' : 'Hide secrets';
    api('?format=json&v=' + encodeURIComponent(dataVersion) + (hideSecrets ? '&redacted=1' : '')).then(function(r){
      if (r.status === 401) { showLocked(); throw new Error('locked'); }
      return r.json();
    }).then(function(d){
      if (d.unchanged) return;
      dataVersion = String(d.dataVersion);
      paused = d.paused; $('pause').textContent = paused ? 'Resume' : 'Pause';
      $('pausedBar').style.display = paused ? 'block' : 'none';
      if (!d.installed && !d.entries.length) { $('empty').textContent = 'Interceptor is not installed. Add next-fetch-inspector/register to instrumentation.ts (see README).'; }
      entries = d.entries; renderList(); renderDetail();
    }).catch(function(){});
  }
  function post(action){ return api('', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: action }) }).then(load); }
  $('q').addEventListener('input', renderList);
  $('kind').addEventListener('change', renderList);
  $('clear').addEventListener('click', function(){ selected = null; post('clear'); });
  $('pause').addEventListener('click', function(){ post(paused ? 'resume' : 'pause'); });
  $('har').addEventListener('click', function(){ download('?format=har'); });
  $('harRaw').addEventListener('click', function(){ download('?format=har&sensitive=1'); });
  $('secrets').addEventListener('click', function(){
    hideSecrets = !hideSecrets; dataVersion = '';
    try { localStorage.setItem('nfi.hideSecrets', hideSecrets ? '1' : '0'); } catch(_) {}
    load();
  });
  document.addEventListener('keydown', function(ev){
    if (ev.target.tagName === 'INPUT') return;
    var vis = entries.filter(matches).slice().reverse(); var i = vis.findIndex(function(x){ return x.id === selected; });
    if (ev.key === 'ArrowDown' || ev.key === 'j') { var n = vis[Math.min(vis.length - 1, i + 1)]; if (n) { selected = n.id; renderList(); renderDetail(); } ev.preventDefault(); }
    if (ev.key === 'ArrowUp' || ev.key === 'k') { var m = vis[Math.max(0, i - 1)]; if (m) { selected = m.id; renderList(); renderDetail(); } ev.preventDefault(); }
    if (ev.key === '/') { $('q').focus(); ev.preventDefault(); }
  });
  load(); timer = setInterval(load, 1000);
})();
</script>
</body>
</html>`

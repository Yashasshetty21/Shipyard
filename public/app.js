// Shipyard dashboard — vanilla JS, no build step.
const $ = (sel, el = document) => el.querySelector(sel);

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { 'content-type': 'application/json', 'x-shipyard': '1' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) { location.href = '/login'; throw new Error('Signed out'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

function toast(msg, bad = false) {
  const el = h('div', { class: `toast${bad ? ' bad' : ''}` }, msg);
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 4000);
}

/** Wrap an action so errors become toasts. */
const guard = (fn) => async (...args) => {
  try { await fn(...args); } catch (e) { toast(e.message, true); }
};

const ago = (t) => {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};
const dur = (ms) => {
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
};
const shortRepo = (r) => r.replace(/^https?:\/\/(www\.)?/, '').replace(/\.git$/, '');

const STATUS = {
  running: ['Running', 'ok'],
  sleeping: ['Sleeping', 'sleep'],
  crashed: ['Crashed', 'bad'],
  stopped: ['Stopped', ''],
  idle: ['Not deployed', ''],
};
function pill(app) {
  const [label, cls] = app.building ? ['Deploying', 'warn']
    : app.waking ? ['Waking up', 'warn']
    : STATUS[app.status] || [app.status, ''];
  return h('span', { class: `pill ${cls}` }, h('i'), label);
}

let info = { ai: { enabled: false, reason: '' } };
const infoReady = api('GET', '/api/info').then((r) => {
  info = r;
  if (r.auth) {
    $('#conn').after(h('button', {
      class: 'btn sm',
      onclick: async () => {
        await fetch('/logout', { method: 'POST', headers: { 'x-shipyard': '1' } });
        location.href = '/login';
      },
    }, 'Sign out'));
  }
}).catch(() => {});

// ---------------------------------------------------------------- log terminals

let streams = [];
function closeStreams() {
  streams.forEach((s) => s.close());
  streams = [];
}

function terminal(url, { empty = 'Waiting for output…', tall = false } = {}) {
  const el = h('div', { class: `term${tall ? ' tall' : ''}` }, h('div', { class: 'term-empty' }, empty));
  const es = new EventSource(url);
  streams.push(es);
  let opened = false;
  es.onopen = () => {
    if (opened) el.replaceChildren(); // reconnect replays history
    opened = true;
  };
  es.onmessage = (ev) => {
    const e = JSON.parse(ev.data);
    el.querySelector('.term-empty')?.remove();
    const stick = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    el.append(h('div', { class: `ln ${e.stream}` },
      h('span', { class: 'ts' }, new Date(e.t).toLocaleTimeString()), e.line));
    while (el.childElementCount > 3000) el.firstChild.remove();
    if (stick) el.scrollTop = el.scrollHeight;
  };
  return el;
}

// ---------------------------------------------------------------- routing

const view = $('#view');
let current = null; // { name, tab, app, sel }

async function route() {
  closeStreams();
  const m = location.hash.match(/^#\/app\/([a-z0-9-]+)(?:\/(\w+))?/);
  if (m) await showApp(m[1], m[2] || 'deploys');
  else await showList();
}
window.addEventListener('hashchange', route);

// live updates from the server
const events = new EventSource('/api/events');
events.onopen = () => $('#conn').classList.remove('off');
events.onerror = () => $('#conn').classList.add('off');
let pending;
events.onmessage = (ev) => {
  const { name } = JSON.parse(ev.data);
  clearTimeout(pending);
  pending = setTimeout(() => {
    if (!current) showList();
    else if (current.name === name) refreshApp().catch(() => route());
  }, 120);
};

// tick uptime counters
setInterval(() => {
  document.querySelectorAll('[data-since]').forEach((el) => {
    el.textContent = dur(Date.now() - Number(el.dataset.since));
  });
}, 1000);

// ---------------------------------------------------------------- list page

async function showList() {
  current = null;
  const apps = await api('GET', '/api/apps');
  const running = apps.filter((a) => a.status === 'running').length;
  const sleeping = apps.filter((a) => a.status === 'sleeping').length;
  view.replaceChildren(
    h('div', { class: 'page-head' },
      h('div', {},
        h('h1', {}, 'Apps'),
        h('p', { class: 'muted' }, `${apps.length} app${apps.length === 1 ? '' : 's'} · ${running} running`,
          sleeping ? ` · 💤 ${sleeping} sleeping (using no RAM)` : '')),
      h('button', { class: 'btn primary', onclick: newAppModal }, '+ New app')),
    apps.length ? h('div', { class: 'grid' }, apps.map(card)) : emptyState(),
  );
}

function card(a) {
  const d = a.deploys[0];
  return h('a', { class: 'card', href: `#/app/${a.name}` },
    h('div', { class: 'card-top' },
      h('div', { class: 'app-icon' }, a.name[0].toUpperCase()),
      h('div', { class: 'card-title' },
        h('strong', {}, a.name),
        h('span', { class: 'muted small' }, a.repo ? shortRepo(a.repo) : 'deploys via git push')),
      pill(a)),
    h('div', { class: 'card-meta' },
      d ? [h('code', {}, d.commit || '·······'), ' ', d.message || d.status, ` · ${ago(d.createdAt)}`]
        : 'No deploys yet'),
    ['running', 'sleeping'].includes(a.status)
      ? h('div', { class: 'card-url' }, '↗ ' + a.url.replace('http://', ''),
        a.status === 'sleeping' ? h('span', { class: 'muted' }, '  · wakes on visit') : null)
      : null,
  );
}

function emptyState() {
  return h('div', { class: 'empty' },
    h('div', { class: 'big' }, '⛵'),
    h('h2', {}, 'Ship your first app'),
    h('p', { class: 'muted' }, 'Point Shipyard at a Git repo, or git push to it. It builds, runs and gives your app a URL.'),
    h('div', { class: 'steps' },
      h('div', {}, h('b', {}, '1. Create'), 'name your app'),
      h('div', {}, h('b', {}, '2. Push'), 'Git URL or git push'),
      h('div', {}, h('b', {}, '3. Live'), info.public ? `name.${info.domain}` : 'name.localhost:8080')),
    h('button', { class: 'btn primary', onclick: newAppModal }, 'Create an app'));
}

function newAppModal() {
  const name = h('input', { class: 'input', placeholder: 'my-app', autofocus: true });
  const repo = h('input', { class: 'input mono', placeholder: 'https://github.com/you/repo  (optional)' });
  const branch = h('input', { class: 'input mono', placeholder: 'main  (optional — default branch)' });
  const overlay = h('div', { class: 'overlay', onclick: (e) => e.target === overlay && overlay.remove() });
  const submit = guard(async (e) => {
    e.preventDefault();
    const app = await api('POST', '/api/apps', { name: name.value, repo: repo.value, branch: branch.value });
    overlay.remove();
    if (app.repo) await api('POST', `/api/apps/${app.name}/deploy`);
    location.hash = `#/app/${app.name}`;
  });
  overlay.append(h('form', { class: 'modal', onsubmit: submit },
    h('h2', {}, 'New app'),
    h('p', { class: 'muted' }, 'Leave the repo empty to deploy with git push instead.'),
    h('label', { class: 'field' }, h('span', {}, `Name — becomes name.${info.public ? info.domain : 'localhost'}`), name),
    h('label', { class: 'field' }, h('span', {}, 'Git repository'), repo),
    h('label', { class: 'field' }, h('span', {}, 'Branch'), branch),
    h('div', { class: 'row', style: 'justify-content:flex-end' },
      h('button', { type: 'button', class: 'btn', onclick: () => overlay.remove() }, 'Cancel'),
      h('button', { class: 'btn primary' }, 'Create & deploy'))));
  document.body.append(overlay);
  name.focus();
}

// ---------------------------------------------------------------- app page

const TABS = [['deploys', 'Deployments'], ['logs', 'Runtime logs'], ['env', 'Environment'], ['settings', 'Settings']];

async function showApp(name, tab) {
  let app;
  try { app = await api('GET', `/api/apps/${name}`); }
  catch (e) { view.replaceChildren(h('a', { href: '#/', class: 'back' }, '← All apps'), h('p', {}, e.message)); return; }

  current = { name, tab, app, sel: current?.name === name ? current.sel : null };
  const body = h('div', { id: 'tab-body' });
  view.replaceChildren(
    h('a', { href: '#/', class: 'back' }, '← All apps'),
    h('div', { id: 'app-head' }),
    h('nav', { class: 'tabs' }, TABS.map(([id, label]) =>
      h('a', { href: `#/app/${name}/${id}`, class: id === tab ? 'on' : '' }, label))),
    body);
  fillHead(app);
  ({ deploys: tabDeploys, logs: tabLogs, env: tabEnv, settings: tabSettings }[tab] || tabDeploys)(app, body);
}

async function refreshApp() {
  const prevTop = current.app.deploys[0]?.id;
  const app = await api('GET', `/api/apps/${current.name}`);
  current.app = app;
  fillHead(app);
  if (current.tab === 'deploys') {
    // follow a newly started deploy automatically (e.g. from git push)
    if (app.deploys[0] && app.deploys[0].id !== prevTop) selectDeploy(app.deploys[0].id);
    else { fillDeployList(app); fillAi(); }
  }
}

const stat = (label, value) => h('div', { class: 'stat' }, h('span', {}, label), h('b', {}, value));

function fillHead(a) {
  const p = a.proc;
  const live = a.deploys.find((d) => d.id === a.currentDeploy);
  const act = (what, msg) => guard(async () => { await api('POST', `/api/apps/${a.name}/${what}`); toast(msg); });
  const reachable = a.status === 'running' || a.status === 'sleeping';
  const crashed = a.status === 'crashed' && !a.building && live;

  $('#app-head').replaceChildren(
    h('div', { class: 'app-head' },
      h('div', { class: 'app-icon lg' }, a.name[0].toUpperCase()),
      h('div', { class: 'grow' },
        h('div', { class: 'row' }, h('h1', {}, a.name), pill(a)),
        reachable
          ? h('div', {},
            h('a', { href: a.url, target: '_blank', class: 'link' }, `${a.url} ↗`),
            a.status === 'sleeping' ? h('span', { class: 'muted small' }, `  💤 asleep since ${ago(a.sleptAt)}, the next visit wakes it`) : null)
          : h('span', { class: 'muted' }, a.currentDeploy ? 'Not serving traffic' : 'Deploy to get a URL')),
      h('div', { class: 'actions' },
        h('button', { class: 'btn primary', disabled: a.building, onclick: guard(() => doDeploy(a)) },
          a.building ? 'Working…' : 'Deploy'),
        a.status === 'running' && h('button', { class: 'btn', disabled: a.building, onclick: act('restart', 'Restarting with zero downtime…') }, 'Restart'),
        reachable && h('button', { class: 'btn', onclick: act('stop', 'Stopped') }, 'Stop'),
        a.status === 'sleeping' && h('button', { class: 'btn', disabled: a.waking, onclick: act('restart', 'Waking up…') }, 'Wake'),
        !reachable && a.currentDeploy && h('button', { class: 'btn', disabled: a.building, onclick: act('restart', 'Starting…') }, 'Start'))),
    crashed && h('div', { class: 'banner bad' },
      h('span', {}, h('b', {}, 'This app keeps crashing. '),
        live.ai?.status === 'done' ? `AI says: ${live.ai.title}` : 'Shipyard stopped retrying.'),
      info.ai.enabled && h('button', {
        class: 'btn sm',
        onclick: guard(async () => {
          if (!live.ai || live.ai.status === 'error') await api('POST', `/api/apps/${a.name}/deploys/${live.id}/diagnose`);
          current.sel = live.id;
          location.hash = `#/app/${a.name}/deploys`;
        }),
      }, live.ai ? '🤖 See diagnosis' : '🤖 Ask AI why')),
    h('div', { class: 'stats' },
      stat('Uptime', p ? h('span', { 'data-since': p.startedAt }, dur(Date.now() - p.startedAt)) : '—'),
      stat('Runtime', live?.kind || '—'),
      stat('Port', p?.port ?? '—'),
      stat('Restarts', p?.restarts ?? 0),
      stat('Cold start', a.lastColdStartMs ? `${a.lastColdStartMs} ms` : '—')));
}

async function doDeploy(a) {
  if (!a.repo) {
    location.hash = `#/app/${a.name}/settings`;
    toast('No Git URL set. Add one here, or deploy with git push.', true);
    return;
  }
  const d = await api('POST', `/api/apps/${a.name}/deploy`);
  current.sel = d.id;
  if (current.tab !== 'deploys') location.hash = `#/app/${a.name}/deploys`;
}

// deployments tab
function tabDeploys(a, body) {
  if (!a.deploys.length) {
    body.replaceChildren(h('div', { class: 'empty' },
      h('div', { class: 'big' }, '🚀'),
      h('h2', {}, 'No deploys yet'),
      h('p', { class: 'muted' }, a.repo ? 'Click Deploy to build it.' : 'Add a Git URL in Settings, or push with git.'),
      !a.repo && gitPushHelp(a)));
    return;
  }
  body.replaceChildren(h('div', { class: 'split' },
    h('div', { class: 'deploy-list', id: 'deploy-list' }),
    h('div', { id: 'deploy-log' })));
  selectDeploy(current.sel && a.deploys.some((d) => d.id === current.sel) ? current.sel : a.deploys[0].id);
}

function fillDeployList(a) {
  const list = $('#deploy-list');
  if (!list) return route();
  list.replaceChildren(...a.deploys.map((d) => {
    const canRollback = d.status === 'superseded' && !d.pruned && !a.building;
    const took = d.finishedAt ? ` · ${dur(d.finishedAt - d.createdAt)}` : '';
    return h('div', { class: `deploy${d.id === current.sel ? ' sel' : ''}`, onclick: () => selectDeploy(d.id) },
      h('span', { class: `dot ${d.status}` }),
      h('div', { class: 'body' },
        h('div', { class: 'msg' }, h('code', {}, d.commit || '·······'), d.message || (d.status === 'failed' ? d.error : 'Cloning…')),
        h('div', { class: 'meta' }, `${d.id} · ${{ push: 'git push', 'ai-fix': '🤖 AI fix' }[d.source] || 'repo'}${d.branch ? ` (${d.branch})` : ''} · ${ago(d.createdAt)}${took}`)),
      d.ai && h('span', { class: 'ai-dot', title: d.ai.status === 'done' ? d.ai.title : `AI: ${d.ai.status}` }, '🤖'),
      ['live', 'failed', 'building', 'starting'].includes(d.status) && h('span', { class: `badge ${d.status}` }, d.status),
      canRollback && h('button', {
        class: 'btn sm',
        onclick: guard(async (e) => {
          e.stopPropagation();
          await api('POST', `/api/apps/${a.name}/rollback/${d.id}`);
          toast(`Rolling back to ${d.commit}…`);
        }),
      }, 'Rollback'));
  }));
}

function selectDeploy(id) {
  current.sel = id;
  closeStreams();
  fillDeployList(current.app);
  const d = current.app.deploys.find((x) => x.id === id);
  $('#deploy-log')?.replaceChildren(
    h('div', { id: 'ai-slot' }),
    h('div', { class: 'log-head' },
      h('span', {}, 'Build log · ', h('code', {}, id)),
      d?.error ? h('span', { style: 'color:var(--bad)' }, d.error.slice(0, 80)) : null),
    terminal(`/api/apps/${current.name}/logs?deploy=${id}`));
  fillAi();
}

/** (Re)render the AI doctor card for the selected deploy, without touching the log stream. */
function fillAi() {
  const slot = $('#ai-slot');
  const d = current?.app.deploys.find((x) => x.id === current.sel);
  if (!slot || !d) return;
  slot.replaceChildren(aiPanel(current.app, d) || '');
}

function aiPanel(a, d) {
  const crashTarget = a.status === 'crashed' && d.id === a.currentDeploy;
  if (d.status !== 'failed' && !crashTarget && !d.ai) return null;
  const head = (extra) => h('div', { class: 'ai-head' }, h('span', { class: 'ai-badge' }, '🤖 AI deploy doctor'), extra);
  const diagnose = guard(async () => {
    await api('POST', `/api/apps/${a.name}/deploys/${d.id}/diagnose`);
  });

  if (!info.ai.enabled) {
    return h('div', { class: 'ai off' }, head(), h('p', { class: 'muted' }, `Off. ${info.ai.reason} It will then explain failures like this one and offer a one-click fix.`));
  }
  if (!d.ai || d.ai.status === 'error') {
    return h('div', { class: 'ai' }, head(),
      h('p', {}, d.ai?.error ? `Last attempt failed: ${d.ai.error}` : `Let AI read the ${crashTarget ? 'crash logs' : 'build log'} and your code, explain what went wrong, and suggest a fix.`),
      h('button', { class: 'btn primary', onclick: diagnose }, d.ai ? 'Try again' : 'Diagnose with AI'));
  }
  if (d.ai.status === 'running') {
    return h('div', { class: 'ai' }, head(),
      h('div', { class: 'ai-thinking' }, h('span', { class: 'spinner' }), `Reading the ${d.ai.mode === 'crash' ? 'crash logs' : 'build log'} and your code…`));
  }

  const r = d.ai;
  const fix = r.fix;
  const fixed = r.fixDeployId && a.deploys.find((x) => x.id === r.fixDeployId);
  return h('div', { class: 'ai' },
    head(h('span', { class: 'chips' },
      r.provider && h('span', { class: 'chip' }, `${r.provider === 'gemini' ? '✦ Gemini' : '✳ Claude'} · ${r.model}`),
      h('span', { class: 'chip' }, r.category),
      h('span', { class: `chip conf-${r.confidence}` }, `${r.confidence} confidence`))),
    h('h3', { class: 'ai-title' }, r.title),
    h('p', { class: 'ai-text' }, r.explanation),
    r.env_suggestions.length > 0 && h('div', { class: 'ai-env' },
      h('b', {}, 'Missing environment variables'),
      r.env_suggestions.map((e) => h('div', {}, h('code', {}, e.key), ' · ', e.reason)),
      h('a', { class: 'link-btn', href: `#/app/${a.name}/env` }, 'Add them in Environment →')),
    fix.available && h('div', { class: 'ai-fix' },
      h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('b', {}, 'Proposed fix: '), fix.summary,
          h('div', { class: 'muted small' }, fix.files.map((f) => f.path).join(', '))),
        fixed
          ? h('span', { class: `badge ${fixed.status === 'superseded' ? '' : fixed.status}` }, `fix ${fixed.status}`)
          : h('button', {
            class: 'btn primary',
            disabled: a.building,
            onclick: guard(async () => {
              const next = await api('POST', `/api/apps/${a.name}/deploys/${d.id}/fix`);
              toast('Applying the AI fix and redeploying…');
              selectDeploy(next.id);
            }),
          }, '✨ Fix it & redeploy')),
      h('details', {},
        h('summary', {}, 'View the changed files'),
        fix.files.map((f) => h('div', {}, h('code', { class: 'small' }, f.path), h('pre', { class: 'code' }, f.content)))),
      r.patch && h('details', {},
        h('summary', {}, 'Apply this fix to your own repo too'),
        h('p', { class: 'muted small' }, 'Otherwise your next push brings the bug back. Save this as fix.patch, then run git am fix.patch.'),
        codeBlock(r.patch))),
    !fix.available && h('p', { class: 'muted small' }, 'No automatic code fix for this one. Follow the explanation above.'),
    h('button', { class: 'btn sm', style: 'margin-top:10px', onclick: diagnose }, 'Re-run diagnosis'));
}

// logs tab
function tabLogs(a, body) {
  body.replaceChildren(
    h('div', { class: 'log-head' }, h('span', {}, 'Live stdout / stderr from the running app')),
    terminal(`/api/apps/${a.name}/logs`, { empty: 'No output yet.', tall: true }));
}

// environment tab
function tabEnv(a, body) {
  const rows = h('div');
  const add = (k = '', v = '') => rows.append(h('div', { class: 'env-row' },
    h('input', { class: 'input mono', placeholder: 'KEY', value: k }),
    h('input', { class: 'input mono', placeholder: 'value', value: v }),
    h('button', { type: 'button', class: 'btn icon', title: 'Remove', onclick: (e) => e.currentTarget.parentElement.remove() }, '✕')));
  Object.entries(a.env).forEach(([k, v]) => add(k, v));
  if (!Object.keys(a.env).length) add();

  const collect = () => Object.fromEntries([...rows.children]
    .map((r) => [...r.querySelectorAll('input')].map((i) => i.value.trim()))
    .filter(([k]) => k));
  const save = (restart) => guard(async () => {
    await api('PATCH', `/api/apps/${a.name}`, { env: collect() });
    if (restart && current.app.currentDeploy) {
      await api('POST', `/api/apps/${a.name}/restart`);
      toast('Saved. Restarting with the new environment…');
    } else toast('Environment saved');
  });

  body.replaceChildren(h('div', { class: 'panel' },
    h('h3', {}, 'Environment variables'),
    h('p', { class: 'muted' }, 'Available during build and at runtime. PORT is set for you.'),
    rows,
    h('div', { class: 'row gap', style: 'margin-top:12px' },
      h('button', { class: 'btn', onclick: () => add() }, '+ Add variable'),
      h('span', { class: 'grow' }),
      h('button', { class: 'btn', onclick: save(false) }, 'Save'),
      h('button', { class: 'btn primary', onclick: save(true) }, 'Save & restart'))));
}

// settings tab
function codeBlock(text) {
  return h('pre', { class: 'code' }, text,
    h('button', {
      class: 'btn sm copy',
      onclick: (e) => { navigator.clipboard.writeText(text); e.currentTarget.textContent = 'Copied'; },
    }, 'Copy'));
}

function gitPushHelp(a) {
  return h('div', { style: 'text-align:left;max-width:640px;margin:20px auto 0' },
    h('p', { class: 'muted small' }, 'From your project folder:'),
    codeBlock(`git remote add shipyard "${a.pushUrl}"\ngit push shipyard main`));
}

function toggle(checked, onchange) {
  return h('label', { class: 'switch' },
    h('input', { type: 'checkbox', checked, onchange: (e) => onchange(e.target.checked) }), h('span'));
}

function sleepPanel(a) {
  const minutes = h('input', { class: 'input mono', type: 'number', min: '0.1', step: '0.1', value: a.sleep.idleMinutes, style: 'width:110px' });
  const save = (patch) => guard(async () => {
    await api('PATCH', `/api/apps/${a.name}`, { sleep: { ...a.sleep, ...patch } });
    toast('Scale-to-zero settings saved');
  })();
  return h('div', { class: 'panel' },
    h('div', { class: 'row' },
      h('div', { class: 'grow' }, h('h3', {}, '💤 Scale to zero')),
      toggle(a.sleep.enabled, (on) => save({ enabled: on }))),
    h('p', { class: 'muted' }, 'When nobody visits for a while, Shipyard stops the app so it uses no RAM. The next request wakes it, usually in about a second, and that request still gets answered.'),
    h('div', { class: 'row gap' },
      h('span', {}, 'Sleep after'), minutes, h('span', {}, 'minutes without traffic'),
      h('button', { class: 'btn', onclick: () => save({ idleMinutes: Number(minutes.value) }) }, 'Save')),
    h('p', { class: 'muted small', style: 'margin:12px 0 0' },
      `Woken ${a.wakes} time${a.wakes === 1 ? '' : 's'}`,
      a.lastColdStartMs ? ` · last cold start ${a.lastColdStartMs} ms` : ''));
}

function aiSettingsPanel(a) {
  return h('div', { class: 'panel' },
    h('div', { class: 'row' },
      h('div', { class: 'grow' }, h('h3', {}, '🤖 Self-healing')),
      info.ai.enabled && toggle(a.aiAutoFix, guard(async (on) => {
        await api('PATCH', `/api/apps/${a.name}`, { aiAutoFix: on });
        toast(on ? 'Auto-fix on' : 'Auto-fix off');
      }))),
    info.ai.enabled
      ? h('div', {},
        h('p', { class: 'muted' }, `Failed deploys and crashes are diagnosed automatically by ${info.ai.provider === 'gemini' ? 'Google Gemini' : 'Claude'} (${info.ai.model}). With auto-fix on, Shipyard also applies the AI's patch and redeploys without asking (once per failure, never in a loop).`),
        info.ai.provider === 'gemini' && h('p', { class: 'muted small' }, 'Note: on Gemini\'s free tier, Google may use what you send (logs and source files) to improve its products. Use a paid key or Claude for private code.'))
      : h('p', { class: 'muted' }, `AI is off. ${info.ai.reason}`));
}

function tabSettings(a, body) {
  const repo = h('input', { class: 'input mono', value: a.repo, placeholder: 'https://github.com/you/repo' });
  const branch = h('input', { class: 'input mono', value: a.branch, placeholder: 'default branch' });
  body.replaceChildren(
    h('div', { class: 'panel' },
      h('h3', {}, 'Source'),
      h('p', { class: 'muted' }, 'What the Deploy button builds. Public repos and local folders work; private repos need git credentials on this machine.'),
      h('label', { class: 'field' }, h('span', {}, 'Git repository'), repo),
      h('label', { class: 'field' }, h('span', {}, 'Branch'), branch),
      h('button', {
        class: 'btn primary',
        onclick: guard(async () => {
          await api('PATCH', `/api/apps/${a.name}`, { repo: repo.value, branch: branch.value });
          toast('Saved');
        }),
      }, 'Save')),
    sleepPanel(a),
    aiSettingsPanel(a),
    h('div', { class: 'panel' },
      h('h3', {}, 'Deploy with git push'),
      h('p', { class: 'muted' }, 'Every app has its own git remote. Pushing to it builds and deploys, and the build log streams back into your terminal.'),
      codeBlock(`git remote add shipyard "${a.pushUrl}"\ngit push shipyard main`)),
    h('div', { class: 'panel danger' },
      h('h3', {}, 'Delete app'),
      h('p', { class: 'muted' }, 'Stops the app and removes its builds, logs and git remote.'),
      h('button', {
        class: 'btn danger',
        onclick: guard(async () => {
          if (prompt(`Type "${a.name}" to delete it`) !== a.name) return;
          await api('DELETE', `/api/apps/${a.name}`);
          toast(`Deleted ${a.name}`);
          location.hash = '#/';
        }),
      }, `Delete ${a.name}`)));
}

infoReady.then(route);

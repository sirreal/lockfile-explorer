'use strict';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const esc = value => String(value).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const number = n => n.toLocaleString('en-US');
const count = (n, singular, plural = singular + 's') => number(n) + ' ' + (n === 1 ? singular : plural);

const icons = {
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 1 1 4 2.3C12 12.1 12 13 12 13.5m0 3h.01"/>',
  folder: '<path d="M3 17V6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v1M2 18l2.6-7h17L19 19a1.5 1.5 0 0 1-1.5 1H4a2 2 0 0 1-2-2Z"/>',
  upload: '<path d="M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v1"/>',
  search: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
  filter: '<path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2.2"/><circle cx="15" cy="17" r="2.2"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  x: '<path d="m6 6 12 12M6 18 18 6"/>',
  package: '<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5"/>',
  graph: '<circle cx="5" cy="12" r="3"/><circle cx="19" cy="5" r="3"/><circle cx="19" cy="19" r="3"/><path d="m8 11 8-5m-8 7 8 5"/>',
  path: '<circle cx="5" cy="6" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M8 6h9a3 3 0 0 1 0 6H7a3 3 0 0 0 0 6h9"/>',
  bars: '<path d="M4 5h16M4 12h11M4 19h6" stroke-width="3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4m0-4h.01"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5"/>',
};
const icon = (name, size = 17) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
for (const item of $$('[data-icon]')) item.innerHTML = icon(item.dataset.icon);

function preview() {
  const cards = [
    ['demo-app', 0, 202, 136, 'root'],
    ['express', 193, 72, 125, 'direct'],
    ['morgan', 193, 202, 125, 'direct'],
    ['chalk', 193, 332, 125, 'direct'],
    ['accepts', 389, 23, 142, 'child'],
    ['debug', 389, 112, 142, 'common'],
    ['on-finished', 389, 201, 142, 'common'],
    ['ansi-styles', 389, 290, 142, 'child'],
    ['supports-color', 389, 379, 142, 'child'],
  ];
  const connections = [[0,1],[0,2],[0,3],[1,4],[1,5],[1,6],[2,5],[2,6],[3,7],[3,8]];
  $('#preview').innerHTML = `<svg viewBox="-15 0 568 454" aria-hidden="true">${connections.map(([a,b]) => {
    const [,x1,y1,w] = cards[a], [,x2,y2] = cards[b];
    const x = x1+w, mid = (x+x2)/2;
    return `<path d="M${x} ${y1+24} C${mid} ${y1+24}, ${mid} ${y2+24}, ${x2} ${y2+24}" class="${cards[b][4]}"/>`;
  }).join('')}</svg>` + cards.map(([name,x,y,w,style]) =>
    `<button class="preview-node ${style}" data-demo="${name}" aria-label="Explore ${name} in the example" style="left:${(x+15)/568*100}%;top:${y/454*100}%;width:${w/568*100}%">${icon(style === 'root' ? 'folder' : 'package')}${name}</button>`).join('');
}
preview();

let graph, packages, selected, tab, mode, historyList, cursor, matches, shown, impact, routes;
let loadId = 0;
const kinds = { prod: 'Production', dev: 'Dev', regular: 'Regular', optional: 'Optional', peer: 'Peer', 'optional-peer': 'Optional peer' };
const sortNames = { impact: 'Removal impact', parents: 'Required by', name: 'Name', children: 'Dependencies' };
const byName = (a,b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version, 'en', {numeric:true}) || a.id.localeCompare(b.id);
const parents = id => graph.incoming.get(id) || [];
const groupFor = node => graph.copies.get(node.actualName || node.name) || [];
const locationOf = node => node.location || node.id || 'Project root';
const versionLabel = node => node.copy ? `${node.version} · copy ${node.copy}` : node.version;
const nodeRef = node => `data-node="${node.index}" title="${esc(locationOf(node))}"`;
const badge = (text,style = '') => `<span class="badge ${style}">${esc(text)}</span>`;
const tag = kind => badge(kinds[kind], kind);
const tagList = edges => [...new Set(edges.map(edge => edge.kind))].map(kind =>
  kind === 'regular' ? badge('Direct', 'direct') : tag(kind)).join('');
const empty = text => `<p class="empty">${esc(text)}</p>`;
const option = (key, label) => `<option value="${esc(key)}">${esc(label)}</option>`;

function load(lock, demo = false, start) {
  const parsed = analyze(parseLockfile(lock));
  graph = parsed;
  packages = [...graph.nodes.values()];
  packages.forEach((node, index) => { node.index = index; });
  lastMode = undefined;
  historyList = [];
  cursor = -1;
  $('#welcome').hidden = true;
  $('#error').hidden = true;
  $('#explorer').hidden = $('#open').hidden = $('#project').hidden = false;
  document.title = graph.name + ' · Lockfile Explorer';
  $('#project').innerHTML = `<button data-node="${graph.nodes.get('').index}" title="Show the project root">${icon('folder')}<strong>${esc(graph.name)}</strong></button>
    ${demo ? badge('Example','example') : ''}<span class="format">${graph.manager} · lockfile v${esc(graph.version)}</span>`;
  $('#total').textContent = number(packages.length - 1);
  const issues = graph.warnings.map(esc);
  if (graph.inferred.length) {
    issues.push(`<button data-action="inferred">${count(graph.inferred.length, 'inferred match', 'inferred matches')}${icon('right',14)}</button>`);
  }
  if (graph.missing.length) {
    const required = graph.missing.filter(e => !e.kind.startsWith('optional')).length;
    issues.push(`<button data-action="missing">${count(graph.missing.length, 'unresolved declaration')}${required ? ' (' + number(required) + ' required)' : ' (all optional)'}${icon('right',14)}</button>`);
  }
  $('#notice').hidden = !issues.length;
  $('#notice').innerHTML = icon('info') + issues.join(' ');
  $('#workspace').innerHTML = option('', 'All projects') + graph.roots.map(id => graph.nodes.get(id)).sort(byName)
    .map(node => option(node.index, node.name + (node.id ? '' : ' (root)'))).join('');
  $('#workspace').parentElement.hidden = graph.roots.length < 2;
  const types = new Set(packages.flatMap(node => node.edges.map(edge => edge.kind)));
  if (types.has('optional-peer')) types.add('peer').add('optional');
  $('#kind').innerHTML = option('', 'All types') + Object.keys(kinds)
    .filter(key => key !== 'optional-peer' && types.has(key))
    .map(key => option(key, key === 'dev' ? 'Development' : kinds[key])).join('');
  $('#kind').value = $('#search').value = '';
  setFilters(false);
  setMode(graph.direct.size ? 'direct' : 'all');
  select(start !== undefined && graph.nodes.has(start) ? start : matches[0]?.id || '', true);
  $('#status').textContent = `Opened ${graph.name} with ${count(packages.length-1, 'package')}.`;
  window.scrollTo(0,0);
}

function showError(message) {
  $('#error').textContent = message;
  $('#error').hidden = false;
  window.scrollTo(0,0);
}

async function readFile(files) {
  const id = ++loadId;
  if (files.length !== 1) return showError('Choose one lockfile at a time.');
  const file = files[0];
  $('#status').textContent = 'Reading file…';
  try {
    const text = await file.text();
    if (id !== loadId) return;
    load(text);
  } catch (error) {
    $('#status').textContent = '';
    showError(error instanceof SyntaxError ? 'Invalid JSON. Choose a complete package-lock.json file.' : error.message);
  }
}

function setFilters(open) {
  $('#filters').hidden = !open;
  $('.filters').setAttribute('aria-expanded', String(open));
  if (!open) $('#workspace').value = $('#kind').value = '';
}

function setMode(value) {
  mode = value;
  for (const btn of $$('[data-mode]')) btn.setAttribute('aria-pressed', String(btn.dataset.mode === mode));
  const sorts = mode === 'direct' ? ['impact','name','parents','children'] :
    mode === 'multiple' ? ['name','parents','children'] : ['parents','name','children'];
  $('#sort').innerHTML = sorts.map(key => option(key,sortNames[key])).join('');
  filterList();
}

function valueOf(node) {
  switch ($('#sort').value) {
    case 'parents': return parents(node.id).length;
    case 'children': return node.edges.length;
    case 'impact': return graph.impact.get(node.id);
    default: return 0;
  }
}

function filterList() {
  const query = $('#search').value.trim().toLowerCase();
  const kind = $('#kind').value;
  const source = $('#workspace').value;
  const sorted = $('#sort').value;
  matches = packages.filter(node => {
    if (node.id === '' || (mode === 'direct' && !graph.direct.has(node.id)) ||
      (mode === 'multiple' && !graph.multiple.has(node.id))) return false;
    if (query && ![node.name, node.actualName, node.name + '@' + node.version, locationOf(node), ...(node.selectors || []), ...(node.aliases || [])]
      .some(str => str?.toLowerCase().includes(query))) return false;
    if (!kind && !source) return true;
    const incoming = mode === 'direct' ? graph.direct.get(node.id) : parents(node.id);
    return incoming.some(e => (!source || e.from === packages[source].id) &&
      (!kind || e.kind === kind || (e.kind === 'optional-peer' && ['peer','optional'].includes(kind))));
  }).sort((a,b) => valueOf(b) - valueOf(a) || byName(a,b));
  $('#matches').textContent = count(matches.length, 'result');
  $('#sort').style.width = (sortNames[sorted].length * .52 + .8) + 'em';
  $('#list').innerHTML = matches.length ? '' : empty(packages.length === 1 ? 'No packages in this lockfile.' : 'No matching packages.');
  $('#list').scrollTop = 0;
  shown = 0;
  appendRows();
}

function appendRows() {
  const sort = $('#sort').value;
  const max = matches.length && valueOf(matches[0]);
  const batch = matches.slice(shown, shown+80);
  shown += batch.length;
  $('#more')?.remove();
  $('#list').insertAdjacentHTML('beforeend', batch.map(node => {
    const value = valueOf(node);
    const labels = graph.projects.has(node.id) ? badge('Workspace') : graph.direct.has(node.id) ?
      (mode === 'direct' ? tagList(graph.direct.get(node.id)) : badge('Direct','direct')) :
      (!graph.isReachable(node.id) ? badge('No path') : '');
    return `<button class="result" ${nodeRef(node)} aria-current="${node === selected}">
      <span class="row"><strong>${esc(node.name)}</strong>${sort !== 'name' ? `<b title="${sortNames[sort]}">${number(value)}</b>` : ''}</span>
      <span class="meta"><span class="version">${esc(versionLabel(node))}</span>${labels}</span>
      ${sort === 'impact' ? `<span class="bar"><span style="width:${max ? value/max*100 : 0}%"></span></span>` : ''}
    </button>`;
  }).join('') + (shown < matches.length ? `<button id="more" class="plain" data-action="more">Show more ${icon('down',14)}</button>` : ''));
}

function select(id, record = true) {
  if (record && historyList[cursor] !== id) {
    historyList.splice(++cursor, Infinity, id);
  }
  selected = graph.nodes.get(id);
  routes = graph.paths(id);
  impact = graph.direct.has(id) && !graph.projects.has(id) ? graph.removal(id) : null;
  for (const row of $$('.result')) row.setAttribute('aria-current', String(row.dataset.node === String(selected.index)));
  const copies = groupFor(selected);
  const label = id === '' ? badge('Project') : graph.projects.has(id) ? badge('Workspace') :
    impact ? tagList(graph.direct.get(id)) : badge(graph.isReachable(id) ? 'Transitive' : 'No path');
  $('#selection').innerHTML = `<div class="row">
    <div class="travel">
      <button class="icon" data-action="back" aria-label="Go back" ${cursor === 0 ? 'disabled' : ''}>${icon('left')}</button>
      <button class="icon" data-action="forward" aria-label="Go forward" ${cursor === historyList.length-1 ? 'disabled' : ''}>${icon('right')}</button>
    </div>
    <div class="identity">
      <h2 title="${esc(selected.name)}">${esc(selected.name)}</h2>
      <span class="version" title="${esc(locationOf(selected))}">${esc(versionLabel(selected))}</span>
      ${label}
    </div>
    ${copies.length > 1 ? `<button class="plain copies" data-action="copies">${icon('layers',15)}${count(copies.length,'copy','copies')}</button>` : ''}
    <button class="icon" data-action="details" aria-label="Package information">${icon('info',19)}</button>
  </div>`;
  $('#status').textContent = selected.name + ' ' + selected.version;
  renderTab('graph');
}

function renderTab(value) {
  tab = value;
  const tabs = [['graph','Connections','graph'], ['paths','Paths','path']];
  if (impact) tabs.push(['impact','Removal impact','bars']);
  $('#tabs').innerHTML = tabs.map(([key,label,symbol]) =>
    `<button data-tab="${key}" aria-pressed="${tab === key}">${icon(symbol,16)}${label}</button>`).join('');
  if (selected.peers?.length) {
    $('#tabs').insertAdjacentHTML('beforeend', `<button data-action="peers">Peers (${number(selected.peers.length)})</button>`);
  }
  $('#view').scrollTop = 0;
  $('#view').className = tab;
  observer.disconnect();
  if (tab === 'graph') renderGraph();
  if (tab === 'paths') renderPaths();
  if (tab === 'impact') renderImpact();
}

const narrow = matchMedia('(max-width: 700px)');
narrow.addEventListener('change', () => {
  if (tab === 'graph') renderGraph();
});

function connectionGroup(side) {
  const before = side === 'before';
  const edges = before ? parents(selected.id) : selected.edges;
  const name = before ? 'Required by' : 'Dependencies';
  const limit = narrow.matches ? 2 : 5;
  const cards = edges.slice(0,limit).map(edge => {
    const node = graph.nodes.get(before ? edge.from : edge.to);
    if (!node) return `<div class="node missing"><strong>${esc(edge.name)}</strong><small>Unresolved · ${kinds[edge.kind]}</small></div>`;
    const type = node.id === '' ? 'Project' : graph.projects.has(node.id) ? 'Workspace' : versionLabel(node);
    const info = [type, ['prod','regular'].includes(edge.kind) ? '' : kinds[edge.kind], edge.inferred ? 'Inferred' : ''];
    return `<button class="node" ${nodeRef(node)}>
      ${icon(graph.projects.has(node.id) ? 'folder' : 'package',18)}
      <span><strong>${esc(node.name)}</strong><small>${esc(info.filter(Boolean).join(' · '))}</small></span>
    </button>`;
  }).join('');
  return `<div class="branch ${side}">
    <button class="column-title" data-action="${side}" ${edges.length ? '' : 'disabled'}>${name} <span class="count">${number(edges.length)}</span>${edges.length ? icon('right',14) : ''}</button>
    <div class="stack">${cards || empty(before ? 'No dependents' : 'No dependencies')}
      ${edges.length > limit ? `<button class="plain expand" data-action="${side}">View all ${number(edges.length)} ${icon('right',14)}</button>` : ''}
    </div>
  </div>`;
}

function bar() {
  const n = impact.lost.length, m = impact.kept.length;
  return `<div class="split"><span style="width:${n/(n+m)*100}%"></span></div>`;
}

function renderGraph() {
  const n = impact?.lost.length, m = impact?.kept.length;
  const summary = impact ? `<div class="summary-data">
      <div><span><i class="dot purple"></i><b>${number(n)}</b> would leave</span><span><i class="dot green"></i><b>${number(m)}</b> would stay</span></div>
      ${bar()}
    </div><button class="secondary small" data-tab="impact">View impact ${icon('arrow',15)}</button>` :
    `<span>${graph.projects.has(selected.id) ? count(selected.edges.length,'declaration') :
      routes.length ? count(routes.length,'direct declaration') + (routes.length === 1 ? ' leads' : ' lead') + ' here' : 'No path from a project or workspace'}</span>
    ${graph.projects.has(selected.id) ? `<button class="secondary small" data-action="after">All dependencies ${icon('arrow',15)}</button>` :
      `<button class="secondary small" data-tab="paths">View paths ${icon('arrow',15)}</button>`}`;
  $('#view').innerHTML = `<div class="diagram">
      <svg class="lines" aria-hidden="true"></svg>
      ${connectionGroup('before')}
      <button class="focus-node" data-action="details" title="${esc(locationOf(selected))}">
        ${icon(graph.projects.has(selected.id) ? 'folder' : 'package',26)}
        <strong>${esc(selected.name).replaceAll('/', '/<wbr>')}</strong><span>${esc(versionLabel(selected))}</span>
      </button>
      ${connectionGroup('after')}
    </div><div class="summary">${summary}</div>`;
  observer.disconnect();
  observer.observe($('.diagram'));
  observer.observe($('.focus-node'));
}

function draw() {
  if (tab !== 'graph') return;
  const svg = $('.lines');
  const frame = svg.getBoundingClientRect();
  const focus = $('.focus-node').getBoundingClientRect();
  const vertical = narrow.matches;
  const anchor = (rect, end) => vertical ?
    [rect.x-frame.x+rect.width/2, (end ? rect.bottom : rect.top)-frame.y] :
    [(end ? rect.right : rect.left)-frame.x, rect.y-frame.y+rect.height/2];
  svg.innerHTML = $$('.diagram .node').map(card => {
    const before = card.closest('.before');
    const box = card.getBoundingClientRect();
    const [x,y] = anchor(before ? box : focus, true);
    const [u,v] = anchor(before ? focus : box, false);
    const mid = vertical ? (y+v)/2 : (x+u)/2;
    const curve = vertical ? `${x} ${mid},${u} ${mid}` : `${mid} ${y},${mid} ${v}`;
    return `<g class="${before ? 'in' : 'out'}"><path d="M${x} ${y} C${curve},${u} ${v}"/>
      <circle cx="${x}" cy="${y}" r="2.8"/><path class="tip" d="M${u} ${v} ${vertical ? 'l-4 -7h8z' : 'l-7 -4v8z'}"/></g>`;
  }).join('');
}
const observer = new ResizeObserver(draw);

function chip(node) {
  return `<button class="chip" ${nodeRef(node)}>${esc(node.name)} <span class="version">${esc(versionLabel(node))}</span></button>`;
}

function renderPaths() {
  $('#view').innerHTML = `<div class="page">
    <h3>Paths to ${esc(selected.name)}</h3>
    <p>One shortest path from each direct declaration. Select any package to explore it.</p>
    <div id="paths"></div>
  </div>`;
  if (!routes.length) {
    $('#paths').innerHTML = empty(graph.projects.has(selected.id) ? 'This is a project root.' : 'No project or workspace leads to this install.');
    return;
  }
  let end = 0;
  function more() {
    const slice = routes.slice(end,end+40);
    end += slice.length;
    $('#more-paths')?.remove();
    $('#paths').insertAdjacentHTML('beforeend',slice.map(path => {
      const first = path[0];
      return `<div class="route"><div>${tagList([first])} ${path.some(edge => edge.inferred) ? badge('Inferred match','optional') : ''} <span>${esc(first.name)}@${esc(first.range)}</span></div>
        <div>${chip(graph.nodes.get(first.from))}${path.map(edge => icon('arrow',14)+chip(graph.nodes.get(edge.to))).join('')}</div>
      </div>`;
    }).join(''));
    if (end < routes.length) {
      $('#paths').insertAdjacentHTML('beforeend',`<button class="plain" id="more-paths">More paths (${number(routes.length-end)} left) ${icon('down')}</button>`);
      $('#more-paths').onclick = more;
    }
  }
  more();
}

function packageRow(node, note = '') {
  return `<button class="package-row" ${nodeRef(node)}>${icon('package',18)}
    <span><strong>${esc(node.name)}</strong> <span class="version">${esc(versionLabel(node))}</span>
    <small>${esc(note || locationOf(node))}</small></span>${icon('right')}</button>`;
}

function renderImpact() {
  const times = graph.direct.get(selected.id).length;
  $('#view').innerHTML = `<div class="page">
    <h3>If you remove ${esc(selected.name)}</h3>
    <p>${times === 1 ? 'Remove its direct declaration' : 'Remove all '+number(times)+' direct declarations for this package'} and keep every other dependency fixed. Check the code before removing it.</p>
    ${bar()}
    <div class="outcomes">
      <button data-outcome="lost"><i class="dot purple"></i>Would leave <b>${number(impact.lost.length)}</b></button>
      <button data-outcome="kept"><i class="dot green"></i>Would stay <b>${number(impact.kept.length)}</b></button>
    </div>
    <p id="why"></p><div id="outcomes"></div>
  </div>`;
  showOutcome(impact.lost.length ? 'lost' : 'kept');
}

function showOutcome(key) {
  for (const btn of $$('[data-outcome]')) btn.setAttribute('aria-pressed', String(btn.dataset.outcome === key));
  $('#why').textContent = key === 'lost' ? 'Only this direct dependency leads to these packages.' :
    'Another path or a workspace keeps these packages. Select one to trace its paths.';
  const rows = impact[key];
  $('#outcomes').innerHTML = rows.length ? '' : empty(key === 'lost' ? 'Every package still has a path.' : 'No other paths remain.');
  let end = 0;
  function more() {
    const batch = rows.slice(end,end+80);
    end += batch.length;
    $('#more-outcomes')?.remove();
    $('#outcomes').insertAdjacentHTML('beforeend',batch.map(node => packageRow(node)).join(''));
    if (end < rows.length) {
      $('#outcomes').insertAdjacentHTML('beforeend',`<button class="plain" id="more-outcomes">Show more (${number(rows.length-end)} left) ${icon('down')}</button>`);
      $('#more-outcomes').onclick = more;
    }
  }
  more();
}

function dialog(title, content) {
  $('#dialog-title').textContent = title;
  $('#dialog-content').innerHTML = content;
  $('#dialog').showModal();
  $('#dialog-content').scrollTop = 0;
}

function showEdges(action) {
  const before = action === 'before';
  const report = action === 'missing' || action === 'inferred';
  const edges = report ? graph[action] : before ? parents(selected.id) : selected.edges;
  const title = action === 'inferred' ? 'Inferred matches' : action === 'missing' ? 'Unresolved declarations' :
    (before ? 'Required by' : 'Dependencies of') + ' ' + selected.name;
  const localLinks = action === 'missing' && edges.some(edge => edge.link);
  const note = action === 'inferred' ?
    '<p>These requests have no exact match. Only one resolution has the requested name. Counts include that resolution even when the version differs from the range. Select a package to see what it requests.</p>' :
    localLinks ? '<p>Local links resolve only when the lockfile lists the target project. Counts exclude all unresolved declarations.</p>' :
    action === 'missing' ? '<p>These declarations have no unique match in the lockfile. Optional dependencies may be absent. Counts exclude unresolved edges.</p>' : '';
  dialog(`${title} (${number(edges.length)})`, note + (edges.length > 10 ?
    `<label class="search"><i>${icon('search')}</i><input type="search" id="find-edge" placeholder="Filter by name or version" aria-label="Filter connections"></label>` : '') + '<div id="edge-list"></div>');
  function show() {
    const query = $('#find-edge')?.value.toLowerCase();
    const source = edges.filter(edge => {
      const node = graph.nodes.get(report || before ? edge.from : edge.to);
      return !query || [node?.name,node?.version,edge.name,edge.range,edge.link].some(s => s?.toLowerCase().includes(query));
    });
    $('#edge-list').innerHTML = source.length ? '' : empty('No connections found.');
    let end = 0;
    function more() {
      const batch = source.slice(end,end+80);
      end += batch.length;
      $('#more-edges')?.remove();
      $('#edge-list').insertAdjacentHTML('beforeend',batch.map(edge => {
        const node = graph.nodes.get(report || before ? edge.from : edge.to);
        const inferred = edge.inferred ? ' · Inferred ' + graph.nodes.get(edge.to).version : '';
        const link = edge.link && edge.link !== edge.range ? ' · ' + edge.link : '';
        const info = `${kinds[edge.kind]} · ${edge.name}@${edge.range}${link}${inferred}`;
        return node ? packageRow(node,info) : `<p class="absent">${esc(info)} · Unresolved</p>`;
      }).join(''));
      if (end < source.length) {
        $('#edge-list').insertAdjacentHTML('beforeend',`<button class="plain" id="more-edges">Show more (${number(source.length-end)} left) ${icon('down')}</button>`);
        $('#more-edges').onclick = more;
      }
    }
    more();
  }
  if ($('#find-edge')) $('#find-edge').oninput = show;
  show();
}

const guide = `<div class="guide">
  <h3>Open a lockfile</h3>
  <p>Drop a <code>package-lock.json</code>, <code>yarn.lock</code> or <code>pnpm-lock.yaml</code> anywhere or choose a file. It stays in this tab. The example uses a shortened graph.</p>
  <h3>pnpm lockfiles</h3>
  <p>Each project in the lockfile is a root. The same version can have several copies with different peers or patches. Select the copies button to compare their full resolutions. Counts include each snapshot once.</p>
  <h3>Yarn lockfiles</h3>
  <p>Each resolution counts once, even if several requests select it. Yarn combines production and development dependencies. Peer ranges appear separately because their providers depend on the parent. Yarn Classic lacks project declarations, so the explorer estimates direct dependencies.</p>
  <h3>Find a dependency</h3>
  <p><b>Direct</b> lists packages declared by the project or a workspace. Its bars compare removal counts. <b>All</b> includes indirect dependencies. <b>Multi-version</b> shows installs of packages with more than one version. Press <kbd>/</kbd> to search all packages.</p>
  <h3>Follow a path</h3>
  <p>Arrows run from a package to what it requires. Select a neighbor to move through the graph. Select a column heading for the full list and requested versions. <b>Paths</b> traces a package back to project and workspace declarations.</p>
  <h3>Estimate removal impact</h3>
  <p>Removing all direct declarations for the selected package can leave other packages with no path from any project or workspace. The count includes the selected package if it also loses its last path. npm counts each install path once.</p>
  <p>Filters change the list only. Counts include resolved development, peer and optional dependencies. Every workspace stays. The calculation stops at workspace boundaries and keeps the rest of the graph fixed.</p>
  <p>A lockfile cannot show whether code uses a dependency or predict a new install. Check imports, scripts and configuration before removing a package.</p>
</div>`;

const actions = {
  open: () => $('#file').click(),
  demo: () => { ++loadId; load(exampleLock(), true); },
  guide: () => dialog('How it works', guide),
  close: () => $('#dialog').close(),
  filters: () => { setFilters($('#filters').hidden); filterList(); },
  more: appendRows,
  back: () => select(historyList[--cursor],false),
  forward: () => select(historyList[++cursor],false),
  before: () => showEdges('before'),
  after: () => showEdges('after'),
  missing: () => showEdges('missing'),
  inferred: () => showEdges('inferred'),
  peers: () => dialog('Peer requirements', (graph.manager === 'pnpm' ?
    '<p>The snapshot has no provider for these peers. Counts include only peers listed under Dependencies.</p>' :
    '<p>These ranges do not identify a provider for each parent. They do not affect removal counts.</p>') +
    selected.peers.map(peer => `<p class="absent">${tag(peer.kind)} ${esc(peer.name)} <code>${esc(peer.range)}</code></p>`).join('')),
  copies: () => dialog(graph.manager === 'npm' ? 'Installed copies' : 'Resolutions',groupFor(selected).map(node => packageRow(node)).join('')),
  details: () => {
    const declared = graph.direct.get(selected.id) || [];
    dialog(selected.name,`<div class="guide">
      ${selected.actualName ? `<h3>Package name</h3><p>${esc(selected.actualName)}</p>` : ''}
      ${selected.aliases?.length ? `<h3>Requested as</h3><p>${esc(selected.aliases.join(', '))}</p>` : ''}
      ${selected.version ? `<h3>Version</h3><p>${esc(selected.version)}</p>` : ''}
      <h3>${graph.manager === 'npm' ? 'Location' : 'Resolution'}</h3><p><code>${esc(locationOf(selected))}</code></p>
      ${selected.selectors?.length ? `<h3>Requests</h3><p>${selected.selectors.map(key => `<code>${esc(key)}</code>`).join('<br>')}</p>` : ''}
      ${selected.deprecated ? `<h3>Deprecated</h3><p>${esc(selected.deprecated)}</p>` : ''}
      ${declared.length ? `<h3>Declared by</h3>${declared.map(edge => packageRow(graph.nodes.get(edge.from),kinds[edge.kind]+' · '+edge.name+'@'+edge.range)).join('')}` : ''}
    </div>`);
  },
};

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const data = button.dataset;
  if (data.demo !== undefined) {
    ++loadId;
    load(exampleLock(),true,data.demo === 'demo-app' ? '' : 'node_modules/' + data.demo);
  } else if (data.node !== undefined) {
    $('#dialog').close();
    select(packages[data.node].id);
    if (matchMedia('(max-width: 900px)').matches) $('#inspector').scrollIntoView({block:'start'});
  } else if (data.action) actions[data.action]();
  else if (data.mode) setMode(data.mode);
  else if (data.tab) renderTab(data.tab);
  else if (data.outcome) showOutcome(data.outcome);
});

$('#dialog').addEventListener('click', event => {
  if (event.target === $('#dialog')) {
    const rect = event.target.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) event.target.close();
  }
});

let lastMode;
$('#search').oninput = () => {
  if ($('#search').value && !lastMode) {
    lastMode = mode;
    setMode('all');
  } else if (!$('#search').value && lastMode) {
    setMode(lastMode);
    lastMode = undefined;
  } else filterList();
};
$('#kind').onchange = $('#workspace').onchange = $('#sort').onchange = filterList;
document.addEventListener('keydown', event => {
  if (!graph || $('#dialog').open || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key === '/' && document.activeElement !== $('#search')) {
    event.preventDefault();
    $('#search').focus();
    $('#search').select();
  }
  if (event.key === 'Enter' && document.activeElement === $('#search') && matches.length) {
    $('#list .result').click();
    $('#search').blur();
  }
});

$('#file').addEventListener('change', event => {
  if (event.target.files.length) readFile([...event.target.files]);
  event.target.value = '';
});
let dragDepth = 0;
window.addEventListener('dragenter', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  ++dragDepth;
  $('#overlay').hidden = false;
});
window.addEventListener('dragover', event => {
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0,dragDepth-1);
  if (!dragDepth) $('#overlay').hidden = true;
});
window.addEventListener('drop', event => {
  event.preventDefault();
  dragDepth = 0;
  $('#overlay').hidden = true;
  $('#dialog').close();
  if (event.dataTransfer.files.length) readFile([...event.dataTransfer.files]);
});

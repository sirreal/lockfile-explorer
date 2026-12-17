'use strict';

(function () {
  const read = typeof module === 'undefined' ? globalThis.readYarnLock : require('./yarn-reader.js');

  function descriptor(key) {
    const at = key.indexOf('@', 1);
    if (at < 1 || at === key.length - 1) throw new Error('Invalid package reference in yarn.lock.');
    return { name: key.slice(0, at), range: key.slice(at + 1) };
  }

  function optional(meta, name) {
    return String(meta?.[name]?.optional) === 'true';
  }

  function parseYarnLock(source) {
    const { version, entries } = read(source);
    const classic = version === 1;
    const nodes = new Map();
    const roots = [''];
    const warnings = [];
    const targets = new Map();
    const byName = new Map();
    const records = new Map();

    for (const entry of entries) {
      const key = classic ? entry.selectors[0] : entry.resolution;
      const { name, range } = descriptor(key);
      const workspace = !classic && range.startsWith('workspace:');
      const id = workspace && range === 'workspace:.' ? '' : key;
      if (!nodes.has(id)) {
        const location = classic ? entry.selectors.join(', ') :
          key.split(/::|%3A%3A__archiveUrl=/i, 1)[0];
        const node = { id, location, name, version: entry.version, edges: [], selectors: [] };
        if (classic && range.startsWith('npm:') && range.indexOf('@', 5) > 0) {
          node.actualName = descriptor(range.slice(4)).name;
        }
        if (workspace && id) roots.push(id);
        nodes.set(id, node);
        records.set(id, entry);
      }
      const node = nodes.get(id);
      for (const selector of entry.selectors) {
        const alias = descriptor(selector).name;
        targets.set(selector, id);
        node.selectors.push(selector);
        if (!byName.has(alias)) byName.set(alias, new Set());
        byName.get(alias).add(id);
      }
    }

    const requested = new Set();
    function resolve(name, range, kind) {
      const exact = name + '@' + range;
      const normalized = range.startsWith('npm:') ? name + '@' + range.slice(4) : name + '@npm:' + range;
      const key = !classic && !targets.has(exact) ? normalized : exact;
      if (targets.has(key)) {
        requested.add(key);
        return { name, range, kind, to: targets.get(key) };
      }
      // A manifest override can replace the requested range in the lockfile.
      const matches = byName.get(name);
      if (!classic && matches?.size === 1) {
        const [to] = matches;
        return { name, range, kind, to, inferred: true };
      }
      return { name, range, kind, to: null };
    }

    for (const [id, entry] of records) {
      const node = nodes.get(id);
      const deps = { ...entry.devDependencies, ...entry.dependencies, ...entry.optionalDependencies };
      for (const [name, range] of Object.entries(deps)) {
        const isOptional = Object.hasOwn(entry.optionalDependencies || {}, name) || optional(entry.dependenciesMeta, name);
        const dev = entry.devDependencies && Object.hasOwn(entry.devDependencies, name) &&
          !Object.hasOwn(entry.dependencies || {}, name);
        node.edges.push(resolve(name, range, isOptional ? 'optional' : dev ? 'dev' : 'regular'));
      }
      // Peer providers depend on the requesting parent.
      node.peers = Object.entries(entry.peerDependencies || {}).map(([name, range]) => ({
        name, range, kind: optional(entry.peerDependenciesMeta, name) ? 'optional-peer' : 'peer',
      }));
    }

    if (!nodes.has('')) {
      const root = { id: '', name: 'Yarn project', version: '', edges: [] };
      if (roots.length === 1) {
        warnings.push('No workspace declarations. Direct dependencies are inferred from requests with no parent.');
        for (const node of nodes.values()) {
          const key = node.selectors.find(selector => !requested.has(selector));
          if (key) root.edges.push({ ...descriptor(key), kind: 'regular', to: node.id });
        }
      }
      nodes.set('', root);
    }
    return { manager: 'Yarn', name: nodes.get('').name, version, nodes, roots, warnings };
  }

  globalThis.parseYarnLock = parseYarnLock;
  if (typeof module !== 'undefined') module.exports = parseYarnLock;
})();

'use strict';

(function () {
  const read = typeof module === 'undefined' ? globalThis.readLockMappings : require('./lockfile-mappings.js');

  function mapping(value, section) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('Invalid ' + section + ' in pnpm-lock.yaml.');
    }
    return value;
  }

  function text(value, field) {
    if (!value || typeof value !== 'string') throw new Error('Invalid ' + field + ' in pnpm-lock.yaml.');
    return value;
  }

  function linkPath(from, path) {
    const parts = from ? from.split('/') : [];
    for (const part of path.split('/')) {
      if (!part || part === '.') continue;
      if (part === '..' && parts.length && parts.at(-1) !== '..') parts.pop();
      else parts.push(part);
    }
    return parts.join('/');
  }

  function parsePnpmLock(source) {
    const lock = read(source, 'pnpm-lock.yaml');
    const version = text(lock.lockfileVersion, 'lockfile version');
    if (!/^(5|6|9)(\.\d+)?$/.test(version)) {
      throw new Error('Choose a pnpm-lock.yaml with lockfile version 5, 6 or 9.');
    }
    const major = Number.parseInt(version, 10);
    const packages = mapping(lock.packages ?? {}, 'packages');
    const snapshots = major === 9 ? mapping(lock.snapshots ?? {}, 'snapshots') : packages;
    if (major === 9 && Object.keys(packages).length && !lock.snapshots) {
      throw new Error('Missing snapshots in pnpm-lock.yaml.');
    }

    // Before v9, a single project could declare dependencies at the top level.
    const importers = major < 9 && !lock.importers ? { '.': lock } : mapping(lock.importers, 'importers');
    const nodes = new Map();
    const projects = new Map([['', {}]]);
    const name = 'pnpm project';
    for (const [path, entry] of Object.entries(importers)) {
      projects.set(path === '.' ? '' : path, mapping(entry, 'project'));
    }
    for (const id of projects.keys()) {
      nodes.set(id, { id, name: id || name, version: '', edges: [] });
    }

    // In v9 only the metadata key omits peer and patch suffixes.
    const metadata = new Map();
    const copies = new Map();
    const separator = major === 5 ? '/' : '@';
    for (const [id, entry] of Object.entries(snapshots)) {
      mapping(entry, 'snapshot');
      if (nodes.has(id)) throw new Error('Duplicate project or snapshot in pnpm-lock.yaml.');
      const base = major === 9 ? id.split('(', 1)[0] : id;
      const meta = mapping(packages[base] ?? {}, 'package');
      const key = base.replace(/^\//, '');
      const start = key.startsWith('@') ? key.indexOf('/') + 1 : 1;
      const split = key.indexOf(separator, start);
      if (split < 1 && !(meta.name && meta.version)) throw new Error('Invalid package key in pnpm-lock.yaml.');
      const packageName = text(meta.name ?? key.slice(0, split), 'package name');
      const suffix = major === 5 ? '_' : '(';
      const resolved = text(meta.version ?? key.slice(split + 1).split(suffix, 1)[0], 'package version');
      const node = { id, name: packageName, version: resolved, edges: [] };
      if (typeof meta.deprecated === 'string') node.deprecated = meta.deprecated;
      nodes.set(id, node);
      metadata.set(id, meta);
      const label = packageName + '@' + resolved;
      if (!copies.has(label)) copies.set(label, []);
      copies.get(label).push(node);
    }
    for (const group of copies.values()) {
      if (group.length > 1) group.forEach((node, i) => { node.copy = i + 1; });
    }

    function resolve(from, name, ref) {
      if (ref.startsWith('link:')) {
        if (ref.length === 5 || ref[5] === '/') return null;
        const id = linkPath(projects.has(from) ? from : '', ref.slice(5));
        return projects.has(id) ? id : null;
      }
      const key = (major === 9 ? '' : '/') + name + separator + ref;
      if (Object.hasOwn(snapshots, key)) return key;
      // Aliases use the complete target key in place of a version.
      return Object.hasOwn(snapshots, ref) ? ref : null;
    }

    for (const node of nodes.values()) {
      const project = projects.get(node.id);
      const entry = project || snapshots[node.id];
      const meta = metadata.get(node.id);
      const peers = mapping(meta?.peerDependencies ?? {}, 'peer dependencies');
      const peerKind = name => meta?.peerDependenciesMeta?.[name]?.optional === 'true' ? 'optional-peer' : 'peer';
      const edges = new Map();
      function add(declarations, kind) {
        if (declarations === undefined) return;
        for (const [name, request] of Object.entries(mapping(declarations, 'dependencies'))) {
          const ref = text(typeof request === 'string' ? request : request.version, 'dependency version');
          const peer = Object.hasOwn(peers, name);
          const range = text(peer ? peers[name] : request.specifier ?? entry.specifiers?.[name] ?? ref, 'dependency range');
          const to = resolve(node.id, name, ref);
          const edge = { name, range, kind: peer ? peerKind(name) : kind, to };
          if (ref.startsWith('link:')) edge.link = ref;
          edges.set(name, edge);
        }
      }
      if (project) add(entry.devDependencies, 'dev');
      add(entry.dependencies, 'prod');
      add(entry.optionalDependencies, 'optional');
      node.edges = [...edges.values()];
      for (const { to, name } of node.edges) {
        const target = nodes.get(to);
        if (!target || target.name === name) continue;
        target.aliases ??= [];
        if (!target.aliases.includes(name)) target.aliases.push(name);
      }
      node.peers = Object.entries(peers).filter(([name]) => !edges.has(name))
        .map(([name, range]) => ({ name, range: text(range, 'peer range'), kind: peerKind(name) }));
    }
    return { manager: 'pnpm', name, version, nodes, roots: [...projects.keys()], warnings: [] };
  }

  globalThis.parsePnpmLock = parsePnpmLock;
  if (typeof module !== 'undefined') module.exports = parsePnpmLock;
})();

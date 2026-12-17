'use strict';

(function () {
  function record(value, section) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('Invalid ' + section + ' in package-lock.json.');
    }
    return value;
  }

  function text(value) {
    return typeof value === 'string' ? value : '';
  }

  function installPath(parent, name) {
    return (parent ? parent + '/' : '') + 'node_modules/' + name;
  }

  function legacyPackages(lock) {
    const root = {
      name: lock.name, version: lock.version,
      dependencies: Object.create(null),
      devDependencies: Object.create(null),
      optionalDependencies: Object.create(null)
    };
    const packages = new Map([['', root]]);
    const queue = [['', lock]];
    for (const [parent, entry] of queue) {
      const children = entry.dependencies === undefined ? {} : record(entry.dependencies, 'dependencies');
      for (const [name, child] of Object.entries(children)) {
        record(child, 'dependency');
        const id = installPath(parent, name);
        const group = child.optional ? 'optionalDependencies' : child.dev ? 'devDependencies' : 'dependencies';
        const declarations = parent ? packages.get(parent).dependencies : root[group];
        if (!Object.hasOwn(declarations, name)) declarations[name] = text(child.version);
        const requires = child.requires === undefined ? {} : record(child.requires, 'requires');
        const alias = text(child.version).match(/^npm:(.+)@([^@]+)$/);
        const pkg = { ...child, dependencies: Object.assign(Object.create(null), requires) };
        if (alias) [pkg.name, pkg.version] = alias.slice(1);
        packages.set(id, pkg);
        queue.push([id, child]);
      }
    }
    return packages;
  }

  function matchesWorkspace(path, pattern) {
    const glob = pattern.replace(/^!?(?:\.\/)?/, '').replace(/\/$/, '');
    const tokens = glob.match(/\*\*\/|\*\*|\{[^{}]*\}|./g) || [];
    let ends = new Set([0]);
    for (const token of tokens) {
      const next = new Set();
      for (let pos of ends) {
        if (token === '*' || token === '**' || token === '**/') {
          next.add(pos);
          while (pos < path.length) {
            if (token === '*' && path[pos] === '/') break;
            pos++;
            if (token !== '**/' || path[pos - 1] === '/') next.add(pos);
          }
        } else if (token.startsWith('{') && token.endsWith('}')) {
          for (const part of token.slice(1, -1).split(',')) {
            if (path.startsWith(part, pos)) next.add(pos + part.length);
          }
        } else if (token === '?' ? pos < path.length && path[pos] !== '/' : token === path[pos]) {
          next.add(pos + 1);
        }
      }
      if (!next.size) return false;
      ends = next;
    }
    return ends.has(path.length);
  }

  function declarations(pkg, isRoot) {
    const edges = new Map();
    function add(values, kind) {
      if (values === undefined) return;
      for (const [name, range] of Object.entries(record(values, 'dependencies'))) {
        if (!name || typeof range !== 'string') throw new Error('Invalid dependency in package-lock.json.');
        const optionalPeer = kind === 'peer' && pkg.peerDependenciesMeta?.[name]?.optional === true;
        edges.set(name, { name, range, kind: optionalPeer ? 'optional-peer' : kind });
      }
    }
    add(pkg.peerDependencies, 'peer');
    if (isRoot) add(pkg.devDependencies, 'dev');
    add(pkg.dependencies, 'prod');
    add(pkg.optionalDependencies, 'optional');
    return [...edges.values()];
  }

  function parseLockfile(lock) {
    if (typeof lock === 'string') {
      const source = lock.replace(/^\uFEFF/, '');
      if (!/^\s*[\[{]/.test(source)) {
        if (/^lockfileVersion:/m.test(source)) {
          const parsePnpm = typeof module === 'undefined' ? globalThis.parsePnpmLock : require('./pnpm.js');
          return parsePnpm(source);
        }
        const parseYarn = typeof module === 'undefined' ? globalThis.parseYarnLock : require('./yarn.js');
        return parseYarn(source);
      }
      lock = JSON.parse(source);
    }
    record(lock, 'lockfile');
    const version = lock.lockfileVersion;
    if (![1, 2, 3].includes(version)) {
      throw new Error('Choose a package-lock.json with lockfileVersion 1, 2 or 3.');
    }
    const warnings = [];
    const packages = version === 1 ? legacyPackages(lock) : new Map(Object.entries(record(lock.packages, 'packages')));
    if (version === 1) {
      warnings.push('Lockfile v1 omits direct declarations. Inferred direct dependencies include all top-level entries, even hoisted packages.');
    }
    if (!packages.size) packages.set('', {});
    if (!packages.has('')) throw new Error('Missing project entry in package-lock.json. Open the lockfile from the project root.');
    const project = record(packages.get(''), 'project');
    if (project.link === true) throw new Error('Invalid project entry in package-lock.json.');
    const name = text(project.name) || text(lock.name) || 'Project';
    const patterns = project.workspaces?.packages ?? project.workspaces ?? [];
    if (!Array.isArray(patterns) || !patterns.every(p => typeof p === 'string')) {
      throw new Error('Invalid workspaces in package-lock.json.');
    }
    if (patterns.some(pattern => /\[|[+*@!?]\(|\{[^}]*\{/.test(pattern))) {
      warnings.push('Some workspace patterns are unsupported. Check which workspaces appear before comparing removal counts.');
    }
    const nodes = new Map();
    const links = new Map();
    const roots = new Set(['']);
    for (const [id, pkg] of packages) {
      record(pkg, 'package entry');
      if (pkg.link === true) {
        links.set(id, text(pkg.resolved).replace(/^(?:file:)?(?:\.\/)?/, '').replace(/\/$/, ''));
        continue;
      }
      const installed = id.match(/(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)$/)?.[1];
      const packageName = installed || (id ? text(pkg.name) || id.split('/').at(-1) : name);
      if (id && !installed && !id.split('/').includes('node_modules')) {
        for (const pattern of patterns) {
          if (!matchesWorkspace(id, pattern)) continue;
          if (pattern.startsWith('!')) roots.delete(id);
          else roots.add(id);
        }
      }
      const node = { id, name: packageName, version: text(pkg.version), edges: declarations(pkg, roots.has(id)) };
      if (text(pkg.name) && pkg.name !== packageName) node.actualName = pkg.name;
      if (text(pkg.deprecated)) node.deprecated = pkg.deprecated;
      nodes.set(id, node);
    }

    function resolve(from, name) {
      while (true) {
        let id = installPath(from, name);
        if (links.has(id)) {
          const seen = new Set();
          while (links.has(id) && !seen.has(id)) {
            seen.add(id);
            id = links.get(id);
          }
          return nodes.has(id) && id ? id : null;
        }
        if (nodes.has(id)) return id;
        if (!from) return null;
        from = from.substring(0, from.lastIndexOf('/'));
      }
    }

    for (const [id, node] of nodes) {
      for (const edge of node.edges) edge.to = resolve(id, edge.name);
    }
    return { manager: 'npm', name, version, nodes, roots: [...roots], warnings };
  }

  globalThis.parseLockfile = parseLockfile;
  if (typeof module !== 'undefined') module.exports = parseLockfile;
})();

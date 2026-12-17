'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const parse = require('../site/parser.js');

const modern = packages => parse({ lockfileVersion: 3, packages });
const edges = (graph, id = '') => Object.fromEntries(graph.nodes.get(id).edges.map(edge => [edge.name, edge]));

test('resolves the nearest copy, scoped names, hoisted packages, aliases and cycles', () => {
  const graph = parse({
    lockfileVersion: 2,
    dependencies: { stale: { version: '1' } },
    packages: {
      '': { name: 'app', dependencies: { '@org/parent': '^1', alias: 'npm:lib@1' } },
      'node_modules/alias': { name: 'lib', version: '1.0.0', deprecated: 'Use v2' },
      'node_modules/a': { version: '1' },
      'node_modules/@org/parent': { dependencies: { a: '2' }, devDependencies: { test: '1' } },
      'node_modules/@org/parent/node_modules/a': { version: '2', dependencies: { alias: '1', '@org/parent': '1' } }
    }
  });
  assert.equal(graph.version, 2);
  assert.equal(graph.name, 'app');
  assert.deepEqual(graph.roots, ['']);
  assert.equal(graph.nodes.size, 5);
  const parent = graph.nodes.get(edges(graph)['@org/parent'].to);
  assert.equal(parent.name, '@org/parent');
  assert.equal(parent.edges.length, 1);
  const child = graph.nodes.get(edges(graph, parent.id).a.to);
  assert.equal(child.version, '2');
  assert.equal(edges(graph, child.id)['@org/parent'].to, parent.id);
  const alias = graph.nodes.get(edges(graph, child.id).alias.to);
  assert.equal(alias.name, 'alias');
  assert.equal(alias.actualName, 'lib');
  assert.equal(alias.deprecated, 'Use v2');
});

test('workspace paths are roots, local file links are dependencies, and links resolve to physical targets', () => {
  const graph = modern({
    '': { workspaces: ['packages/*', '!packages/vendor'], dependencies: { local: 'file:packages/vendor' } },
    'node_modules/local': { link: true, resolved: 'packages/vendor' },
    'node_modules/@org/ui': { link: true, resolved: 'packages/ui' },
    'node_modules/helper': { version: '1' },
    'packages/ui': { name: '@org/ui', devDependencies: { helper: '2' } },
    'packages/ui/node_modules/helper': { version: '2' },
    'packages/vendor': { name: 'local', dependencies: { '@org/ui': '*', helper: '1' }, devDependencies: { ignored: '*' } }
  });
  assert.deepEqual(graph.roots, ['', 'packages/ui']);
  assert.equal(graph.nodes.size, 5);
  assert.equal(edges(graph).local.to, 'packages/vendor');
  const vendor = edges(graph, 'packages/vendor');
  assert.equal(vendor['@org/ui'].to, 'packages/ui');
  assert.equal(vendor.helper.to, 'node_modules/helper');
  assert.equal(vendor.ignored, undefined);
  assert.deepEqual(edges(graph, 'packages/ui').helper, {
    to: 'packages/ui/node_modules/helper', name: 'helper', kind: 'dev', range: '2'
  });
});

test('optional declarations take precedence and missing peers remain visible', () => {
  const graph = modern({
    '': {
      peerDependencies: { missing: '1', plugin: '*', shared: '3' },
      peerDependenciesMeta: { plugin: { optional: true } },
      devDependencies: { shared: '3', test: '5' },
      dependencies: { shared: '^3', maybe: '2' },
      optionalDependencies: { maybe: '^2' }
    }
  });
  const declarations = edges(graph);
  assert.equal(graph.nodes.get('').edges.length, 5);
  assert.deepEqual(declarations.missing, { name: 'missing', kind: 'peer', to: null, range: '1' });
  assert.equal(declarations.plugin.kind, 'optional-peer');
  assert.equal(declarations.shared.kind, 'prod');
  assert.equal(declarations.test.kind, 'dev');
  assert.equal(declarations.maybe.kind, 'optional');
  assert.equal(declarations.maybe.range, '^2');
});

test('legacy nesting does not confuse hoisted dependencies with nested copies', () => {
  const graph = parse({
    name: 'legacy', lockfileVersion: 1,
    dependencies: {
      a: {
        version: '1', requires: { b: '^1', c: '2' },
        dependencies: { b: { version: '1', requires: { a: '*' } } }
      },
      b: { version: '2' },
      c: { version: '2', dev: true }
    }
  });
  assert.match(graph.warnings.join(' '), /inferred/i);
  assert.equal(graph.name, 'legacy');
  assert.equal(edges(graph).c.kind, 'dev');
  assert.equal(edges(graph).b.to, 'node_modules/b');
  assert.equal(edges(graph, 'node_modules/a').c.to, 'node_modules/c');
  assert.equal(edges(graph, 'node_modules/a').b.to, 'node_modules/a/node_modules/b');
  assert.equal(edges(graph, 'node_modules/a/node_modules/b').a.to, 'node_modules/a');
});

test('handles empty projects, unusual names and broken or cyclic links', () => {
  assert.equal(modern({}).nodes.size, 1);
  const graph = modern({
    '': { dependencies: { constructor: '1', ['__proto__']: '1', loop: '*', absent: '*' } },
    'node_modules/constructor': {},
    'node_modules/__proto__': {},
    'node_modules/loop': { link: true, resolved: 'node_modules/loop' },
    'node_modules/absent': { link: true, resolved: 'missing' }
  });
  assert.equal(edges(graph).constructor.to, 'node_modules/constructor');
  assert.equal(edges(graph).__proto__.to, 'node_modules/__proto__');
  assert.equal(edges(graph).loop.to, null);
  assert.equal(edges(graph).absent.to, null);
});

test('rejects unrelated JSON and malformed lockfile sections', () => {
  const invalid = [
    null, [], { name: 'app', dependencies: {} }, { lockfileVersion: 5 }, { lockfileVersion: 3 },
    { lockfileVersion: 3, packages: [] },
    { lockfileVersion: 3, packages: { '': { link: true } } },
    { lockfileVersion: 3, packages: { 'node_modules/pkg': {} } },
    { lockfileVersion: 2, packages: { '': {}, 'node_modules/pkg': null } },
    { lockfileVersion: 1, dependencies: { pkg: '2' } },
    { lockfileVersion: 3, packages: { '': { dependencies: ['pkg'] } } }
  ];
  for (const value of invalid) assert.throws(() => parse(value), /lockfile|package-lock|package|dependencies/i);
});

test('workspace patterns support nested paths, literal alternatives and exclusions', () => {
  const graph = modern({
    '': { workspaces: { packages: ['./{apps,libs}/**/client-?/', '!apps/tmp/**'] } },
    'apps/client-a': {},
    'apps/tmp/client-b': {},
    'libs/one/two/client-c': {},
    'libs/one/two/client-d/node_modules/client-e': {},
    'libs/client-ff': {}
  });
  assert.deepEqual(graph.roots, ['', 'apps/client-a', 'libs/one/two/client-c']);
});

test('legacy alias metadata includes the installed version and the registry name', () => {
  const graph = parse({ lockfileVersion: 1, dependencies: {
    alias: { version: 'npm:@scope/lib@1.2.3' }, ['__proto__']: { version: '1' }
  } });
  const alias = graph.nodes.get('node_modules/alias');
  assert.equal(alias.name, 'alias');
  assert.equal(alias.actualName, '@scope/lib');
  assert.equal(alias.version, '1.2.3');
  assert.equal(edges(graph).__proto__.to, 'node_modules/__proto__');
});

test('warns when a workspace glob needs unsupported syntax', () => {
  const graph = modern({ '': { workspaces: ['apps/[ab]'] }, 'apps/a': {} });
  assert.match(graph.warnings.join(' '), /workspace patterns/);
});

'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const parse = require('../site/parser.js');
const analyze = require('../site/analysis.js');

const workspace = `lockfileVersion: '9.0'

settings:
  autoInstallPeers: true

importers:
  .:
    devDependencies:
      builder:
        specifier: npm:@tools/build@^2
        version: '@tools/build@2.1.0(host@3.0.0)'
      app:
        specifier: workspace:*
        version: link:apps/client
  apps/client:
    dependencies:
      '@tools/build':
        specifier: ^2
        version: 2.1.0(host@4.0.0)
      shared:
        specifier: workspace:*
        version: link:../../libs/shared
      external:
        specifier: link:../../../local
        version: link:../../../local
  libs/shared: {}

packages:
  '@tools/build@2.1.0':
    resolution: {integrity: sha512-example}
    peerDependencies:
      host: ^3 || ^4
      theme: '*'
    peerDependenciesMeta:
      theme:
        optional: true
  host@3.0.0:
    deprecated: |-
      Please update.
      This version isn't supported.
  host@4.0.0: {}
  helper@1.0.0: {}

ignoredOptionalDependencies:
  - '@tools/binary'
snapshots:
  '@tools/build@2.1.0(host@3.0.0)':
    dependencies:
      host: 3.0.0
      helper: 1.0.0(patch_hash=abc)
    transitivePeerDependencies:
      - unused
  '@tools/build@2.1.0(host@4.0.0)':
    dependencies:
      host: 4.0.0
      shared: link:libs/shared
    optionalDependencies:
      helper: 1.0.0(patch_hash=abc)
  host@3.0.0: {}
  host@4.0.0: {}
  helper@1.0.0(patch_hash=abc): {}
`;
const first = '@tools/build@2.1.0(host@3.0.0)';
const second = '@tools/build@2.1.0(host@4.0.0)';
const helper = 'helper@1.0.0(patch_hash=abc)';

test('pnpm counts each snapshot once and follows exact peer and patch references', () => {
  const graph = analyze(parse('\uFEFF# Generated file\r\n' + workspace.replaceAll('\n', '\r\n')));
  assert.equal(graph.manager, 'pnpm');
  assert.equal(graph.version, '9.0');
  assert.equal(graph.nodes.size, 8);
  assert.deepEqual(graph.roots, ['', 'apps/client', 'libs/shared']);
  assert.deepEqual(graph.nodes.get(first).aliases, ['builder']);
  assert.equal(graph.nodes.get(first).name, '@tools/build');
  assert.equal(graph.nodes.get(first).version, '2.1.0');
  assert.equal(graph.nodes.get(first).copy, 1);
  assert.equal(graph.nodes.get(second).copy, 2);
  assert.equal(graph.nodes.get(helper).copy, undefined);
  assert.equal(graph.nodes.get(helper).version, '1.0.0');
  assert.equal(graph.nodes.get('host@3.0.0').deprecated, "Please update.\nThis version isn't supported.");
  assert.deepEqual(graph.multiple, new Set(['host@3.0.0', 'host@4.0.0']));
  assert.deepEqual(graph.direct.get(first), [{ from: '', name: 'builder', range: 'npm:@tools/build@^2', to: first, kind: 'dev' }]);
  assert.deepEqual(graph.nodes.get(first).edges[0], { name: 'host', kind: 'peer', range: '^3 || ^4', to: 'host@3.0.0' });
  assert.deepEqual(graph.nodes.get(second).peers, [{ name: 'theme', kind: 'optional-peer', range: '*' }]);
  assert.equal(graph.nodes.get(second).edges.at(-1).kind, 'optional');
  assert.deepEqual(graph.paths(helper).map(path => path.map(e => e.to)), [[first, helper], [second, helper]]);
  assert.equal(graph.impact.get(first), 2);
  assert.equal(graph.impact.get(second), 2);
  assert.deepEqual(graph.removal(first).lost.map(n => n.id), [first, 'host@3.0.0']);
  assert.deepEqual(graph.removal(first).kept.map(n => n.id), [helper]);
});

test('project links are relative to the project, snapshot links to the lockfile', () => {
  const graph = analyze(parse(workspace));
  assert.equal(graph.nodes.get('').edges[1].to, 'apps/client');
  assert.deepEqual(graph.incoming.get('libs/shared').map(e => e.from), ['apps/client', second]);
  assert.equal(graph.impact.get('apps/client'), 0);
  assert.deepEqual(graph.nodes.get('libs/shared').aliases, ['shared']);
  assert.deepEqual(graph.missing, [{
    from: 'apps/client', name: 'external', kind: 'prod', range: 'link:../../../local',
    to: null, link: 'link:../../../local',
  }]);
  assert.equal(graph.inferred.length, 0);
});

test('pnpm respects nested peer contexts, optional peer providers and missing exact targets', () => {
  const key = 'plugin@2.0.0(adapter@1.0.0(host@3.0.0))';
  const graph = analyze(parse(`lockfileVersion: 9
importers:
  .:
    dependencies:
      plugin:
        specifier: ^2
        version: 2.0.0(adapter@1.0.0(host@3.0.0))
      adapter:
        specifier: 1.0.0
        version: 1.0.0
packages:
  plugin@2.0.0:
    peerDependencies:
      adapter: ^1
    peerDependenciesMeta:
      adapter:
        optional: true
  adapter@1.0.0: {}
  host@3.0.0: {}
snapshots:
  ? ${key}
  :
    dependencies:
      adapter: 1.0.0(host@3.0.0)
  adapter@1.0.0(host@3.0.0):
    dependencies:
      host: 3.0.0
  ? host@3.0.0
  : {}
`));
  assert.equal(graph.impact.get(key), 3);
  assert.deepEqual(graph.nodes.get(key).edges, [{
    name: 'adapter', range: '^1', kind: 'optional-peer', to: 'adapter@1.0.0(host@3.0.0)',
  }]);
  assert.deepEqual(graph.missing.map(e => e.name), ['adapter']);
});

test('pnpm v6 resolves single-project packages, aliases and optional dependencies', () => {
  const graph = analyze(parse(`lockfileVersion: '6.0'
dependencies:
  alias:
    specifier: npm:@scope/lib@^1
    version: /@scope/lib@1.0.0(host@2.0.0)
packages:
  /@scope/lib@1.0.0(host@2.0.0):
    optionalDependencies:
      host: 2.0.0
  /host@2.0.0: {}
`));
  const [target] = graph.direct.keys();
  assert.equal(graph.nodes.get(target).name, '@scope/lib');
  assert.equal(graph.nodes.get(target).version, '1.0.0');
  assert.equal(graph.nodes.get(target).edges[0].kind, 'optional');
  assert.equal(graph.impact.get(target), 2);
});

test('pnpm v5 uses separate specifiers and slash-delimited dependencies', () => {
  const graph = analyze(parse(`lockfileVersion: 5.4
importers:
  .:
    specifiers:
      '@scope/tool': ^1
    devDependencies:
      '@scope/tool': 1.0.0_host@1.1.0
packages:
  /@scope/tool/1.0.0_host@1.1.0:
    dependencies:
      host: 1.1.0
  /host/1.1.0: {}
`));
  const [target] = graph.direct.keys();
  assert.equal(graph.nodes.get(target).name, '@scope/tool');
  assert.equal(graph.nodes.get(target).version, '1.0.0');
  assert.equal(graph.direct.get(target)[0].range, '^1');
  assert.equal(graph.impact.get(target), 2);
});

test('empty projects and prototype-like names are valid pnpm entries', () => {
  const empty = parse("lockfileVersion: '9.0'\nimporters:\n  .: {}\n");
  assert.deepEqual(empty.roots, ['']);
  assert.equal(empty.nodes.size, 1);
  const graph = analyze(parse(`lockfileVersion: 9.0
importers:
  .:
    dependencies:
      __proto__:
        specifier: '*'
        version: 1.0.0
snapshots:
  __proto__@1.0.0:
    dependencies:
      constructor: 2.0.0
  constructor@2.0.0: {}
`));
  assert.equal(graph.impact.get('__proto__@1.0.0'), 2);
});

test('compact pnpm mappings preserve quoted ranges, file references and workspace aliases', () => {
  const graph = analyze(parse(`lockfileVersion: '9.0'
importers:
  .:
    dependencies:
      local: {specifier: 'file:./my,lib', version: 'file:my,lib'}
      alias: {specifier: 'workspace:@scope/lib@*', version: link:packages/lib}
  packages/lib: {}
packages:
  'local@file:my,lib': {resolution: {directory: 'my,lib', type: directory}}
snapshots:
  'local@file:my,lib': {}
`));
  assert.equal(graph.missing.length, 0);
  assert.equal(graph.direct.get('local@file:my,lib')[0].range, 'file:./my,lib');
  assert.deepEqual(graph.nodes.get('packages/lib').aliases, ['alias']);
});

test('rejects broken or unsupported pnpm files with a pnpm-specific message', () => {
  for (const source of [
    'lockfileVersion: 12',
    'lockfileVersion: 9.0\npackages: {}',
    'lockfileVersion: 9.0\nimporters: false',
    'lockfileVersion: 9.0\nimporters:\n  .: {}\npackages:\n  lib@1: {}',
    workspace.replace('version: link:apps/client', 'version:'),
    workspace.replace('  libs/shared: {}', '  libs/shared: invalid'),
    workspace.replace('  libs/shared: {}', '  libs/shared: {dependencies: {broken}}'),
    workspace.replace('helper: 1.0.0(patch_hash=abc)', 'helper:'),
    workspace.replace('  apps/client:', '  .:'),
    workspace.replace('  host@3.0.0: {}', '  invalid: {}'),
    workspace.replace('  apps/client:', '<<<<<<< HEAD'),
  ]) assert.throws(() => parse(source), /pnpm-lock\.yaml/);
});

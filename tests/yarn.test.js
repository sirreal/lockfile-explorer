'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const parse = require('../site/parser.js');
const analyze = require('../site/analysis.js');

const modern = entries => analyze(parse('__metadata:\n  version: 10\n\n' + entries));

test('workspace requests and grouped selectors point at one resolution', () => {
  const g = modern(`
"app@workspace:.":
  version: 0.0.0-use.local
  resolution: "app@workspace:."
  dependencies:
    "@org/ui": "workspace:*"
    bundle: "npm:^2"
"@org/ui@workspace:*, @org/ui@workspace:packages/ui":
  version: 1.0.0
  resolution: "@org/ui@workspace:packages/ui"
  dependencies:
    lib: "npm:^3"
"bundle@npm:^2":
  version: 2.0.0
  resolution: "bundle@npm:2.0.0"
  dependencies:
    lib: "npm:^3.1"
    extra: "npm:1"
  dependenciesMeta:
    extra:
      optional: true
  peerDependencies:
    host: "*"
  peerDependenciesMeta:
    host:
      optional: true
"lib@npm:^3, lib@npm:^3.1":
  version: 3.1.0
  resolution: "lib@npm:3.1.0::__archiveUrl=https%3A%2F%2Fexample.org"
"extra@npm:1":
  version: 1.0.0
  resolution: "extra@npm:1.0.0"
`);
  const ui = '@org/ui@workspace:packages/ui';
  const bundle = 'bundle@npm:2.0.0';
  const lib = g.nodes.get(bundle).edges[0].to;
  assert.equal(g.manager, 'Yarn');
  assert.equal(g.name, 'app');
  assert.equal(g.version, 10);
  assert.deepEqual(g.roots, ['',ui]);
  assert.equal(g.nodes.size, 5);
  assert.equal(g.nodes.get(lib).location, 'lib@npm:3.1.0');
  assert.equal(g.nodes.get(bundle).edges[1].kind, 'optional');
  assert.deepEqual(g.nodes.get(bundle).peers, [{ name: 'host', range: '*', kind: 'optional-peer' }]);
  assert.equal(g.nodes.get('').edges[0].to, ui);
  assert.deepEqual(g.paths(lib).map(path => path[0].from).sort(), ['',ui]);
  assert.deepEqual(g.removal(bundle).kept.map(node => node.id), [lib]);
  assert.equal(g.impact.get(bundle), 2);
  assert.equal(g.missing.length + g.inferred.length, 0);
});

test('Yarn respects exact and aliased descriptors, marks unique guesses and leaves ambiguous requests unresolved', () => {
  const g = modern(`
"app@workspace:.":
  version: 1
  resolution: "app@workspace:."
  dependencies:
    alias: "npm:pkg@^1"
    pkg: "npm:^3"
    forced: "npm:2"
    missing: "*"
    local: "portal:./local"
    other: ^1
"alias@npm:pkg@^1, pkg@npm:^1":
  version: 1.2.3
  resolution: "pkg@npm:1.2.3"
"pkg@npm:^2":
  version: 2.0.0
  resolution: "pkg@npm:2.0.0"
"forced@npm:4":
  version: 4
  resolution: "forced@npm:4"
"local@portal:./local":
  version: 0.0.0-use.local
  resolution: "local@portal:./local::locator=app"
"other@npm:^1":
  version: 1.0.2
  resolution: "other@npm:1.0.2"
`);
  assert.equal(g.multiple.size, 2);
  assert.deepEqual(g.missing.map(edge => edge.name), ['pkg','missing']);
  assert.deepEqual(g.inferred.map(edge => edge.to), ['forced@npm:4']);
  assert.deepEqual(g.nodes.get('').edges.map(e => e.to), [
    'pkg@npm:1.2.3', null, 'forced@npm:4', null, 'local@portal:./local::locator=app', 'other@npm:1.0.2',
  ]);
  assert.equal(g.roots.length, 1);
});

test('a patched resolution and its source remain distinct', () => {
  const g = modern(`
"app@workspace:.":
  version: 1
  resolution: "app@workspace:."
  dependencies:
    a: "patch:a@npm%3A1#./fix.patch"
"a@patch:a@npm%3A1#./fix.patch":
  version: 1.0.0
  resolution: "a@patch:a@npm%3A1.0.0#./fix.patch::hash=123"
"a@npm:1":
  version: 1.0.0
  resolution: "a@npm:1.0.0"
`);
  assert.equal(g.copies.get('a').length, 2);
  assert.equal(g.multiple.size, 0);
  assert.match(g.nodes.get('').edges[0].to, /^a@patch:/);
  assert.equal(g.isReachable('a@npm:1.0.0'), false);
});

test('Yarn Classic infers direct requests and counts grouped entries once', () => {
  const g = analyze(parse(`# yarn lockfile v1

a@^1:
  version "1.0.0"
  dependencies:
    common "^2"

"@org/b@~2":
  version "2.0.1"
  optionalDependencies:
    common "~2.1"

common@^2, common@~2.1:
  version "2.1.4"
`));
  assert.match(g.warnings.join(' '), /inferred/);
  assert.equal(g.direct.size, 2);
  assert.equal(g.nodes.size, 4);
  assert.deepEqual([...g.impact.values()], [1,1]);
  assert.equal(g.paths('common@^2').length, 2);
  assert.equal(g.nodes.get('@org/b@~2').edges[0].kind, 'optional');
  assert.equal(g.nodes.get('common@^2').version, '2.1.4');
});

test('text input preserves npm parsing and rejects unrelated files', () => {
  const npm = { lockfileVersion: 3, packages: { '': { name: 'test' } } };
  assert.deepEqual(parse('\uFEFF\n' + JSON.stringify(npm)), parse(npm));
  assert.throws(() => parse('not a lockfile'), /yarn.lock/i);
  assert.throws(() => parse('{"lockfileVersion": 3'), SyntaxError);
});

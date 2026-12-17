'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const read = require('../site/yarn-reader.js');

const metadata = '__metadata:\n  version: 10\n  cacheKey: 10\n';

test('modern Yarn groups selectors and preserves qualified resolutions and dependency ranges', () => {
  const resolution = '@scope/lib@npm:1.2.3::__archiveUrl=https%3A%2F%2Fexample.test%2Flib.tgz';
  const lock = read(metadata + `
"@scope/lib@npm:^1, @scope/lib@npm:~1.2":
  version: 1.2.3
  resolution: "${resolution}"
  dependencies:
    "@scope/other": "workspace:*"
    plugin: "patch:plugin@npm%3A1.0.0#./patches/plugin.patch"
    binary: "npm:2"
  dependenciesMeta:
    binary:
      optional: true
  peerDependencies:
    view: ^17.0.0 || ^18.0.0
  peerDependenciesMeta:
    view:
      optional: true
`);
  assert.equal(lock.version, 10);
  assert.equal(lock.entries.length, 1);
  const [entry] = lock.entries;
  assert.deepEqual(entry.selectors, ['@scope/lib@npm:^1', '@scope/lib@npm:~1.2']);
  assert.equal(entry.version, '1.2.3');
  assert.equal(entry.resolution, resolution);
  assert.equal(entry.dependencies['@scope/other'], 'workspace:*');
  assert.equal(entry.dependencies.plugin, 'patch:plugin@npm%3A1.0.0#./patches/plugin.patch');
  assert.equal(entry.dependenciesMeta.binary.optional, 'true');
  assert.equal(entry.peerDependencies.view, '^17.0.0 || ^18.0.0');
  assert.equal(entry.peerDependenciesMeta.view.optional, 'true');
});

test('explicit YAML keys include every selector even when the key exceeds 1,024 characters', () => {
  const selectors = Array.from({length: 100}, (_, i) => 'lib@npm:^1.0.' + i);
  const lock = read(metadata + `? "${selectors.join(', ')}"
:
  version: 1.0.99
  resolution: "lib@npm:1.0.99"
`);
  assert.deepEqual(lock.entries[0].selectors, selectors);
});

test('Classic supports quoted and unquoted selectors, comments, CRLF and a BOM', () => {
  const lock = read(`\uFEFF# yarn lockfile v1

lib@^1, "lib@~1.0", "lib@>=1 <2":
  version "1.0.1" # Locked version
  resolved "https://example.test/lib.tgz#abc"
  dependencies:
    "@scope/dep" "^1.0.0"
    helper "~2.0.0"
  optionalDependencies:
    binary "1.0.0"
"@scope/dep@^1.0.0":
  version "1.0.2"
`.replaceAll('\n', '\r\n'));
  assert.equal(lock.version, 1);
  assert.equal(lock.entries.length, 2);
  const [first, second] = lock.entries;
  assert.deepEqual(first.selectors, ['lib@^1', 'lib@~1.0', 'lib@>=1 <2']);
  assert.equal(first.version, '1.0.1');
  assert.equal(first.resolved, 'https://example.test/lib.tgz#abc');
  assert.equal(first.dependencies['@scope/dep'], '^1.0.0');
  assert.equal(first.dependencies.helper, '~2.0.0');
  assert.equal(first.optionalDependencies.binary, '1.0.0');
  assert.deepEqual(second.selectors, ['@scope/dep@^1.0.0']);
});

test('quoted and prototype-like dependency names are ordinary keys', () => {
  const [entry] = read(metadata + `"demo@workspace:.":
  version: 0.0.0-use.local
  resolution: "demo@workspace:."
  dependencies:
    __proto__: "npm:*"
    constructor: 'npm:^1'
    "ab\\u0063": "file:./folder #1"
`).entries;
  assert.equal(Object.getPrototypeOf(entry.dependencies), null);
  assert.equal(entry.dependencies.__proto__, 'npm:*');
  assert.equal(entry.dependencies.constructor, 'npm:^1');
  assert.equal(entry.dependencies.abc, 'file:./folder #1');
});

test('the reader rejects non-lockfiles, missing metadata, broken records and merge conflicts', () => {
  const entry = '"a@npm:1":\n  version: 1.0.0\n  resolution: "a@npm:1.0.0"\n';
  for (const input of [
    null, '', '# unrelated', '{"name":"demo"}', 'name: project', entry, '__metadata:\n  version: broken',
    metadata + 'a:\n  version: 1\n  resolution: a',
    metadata + '"a@npm:1":\n  version: 1.0.0',
    metadata + entry + '  dependencies:\n    lib:',
    metadata + entry + '  dependencies: invalid',
    metadata + entry + '  dependencies:\n   lib: 1',
    metadata + entry + '  dependencies:\n    lib: "bad\\x"',
    metadata + entry + '  dependencies:\n    lib: "unterminated',
    metadata + entry + entry,
    metadata + entry + entry.replace('a@npm:1', 'a@npm:1, a@npm:^1'),
    '__metadata:\n  version:',
    metadata + '? "a@npm:1"\n  version: 1',
    '# yarn lockfile v1\na@1:\n  dependencies:\n    b "*"'
  ]) assert.throws(() => read(input), /yarn\.lock/);
  assert.throws(() => read(metadata + '<<<<<<< HEAD\n' + entry), /conflict/);
});

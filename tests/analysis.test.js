'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const analyze = require('../site/analysis.js');

function graph(edges, roots = ['']) {
  return analyze({
    roots,
    nodes: new Map(Object.entries(edges).map(([id, targets]) => [id, {
      id, name: id.split('/').at(-1), version: id.includes('/') ? '2' : '1',
      edges: targets.map(to => ({ name: to, to, kind: 'prod' })),
    }])),
  });
}

test('the count includes the direct package and excludes shared descendants', () => {
  const g = graph({'': ['a', 'b'], a: ['c', 'd'], b: ['d'], c: ['a'], d: ['f'], f: [], x: ['x']});
  assert.deepEqual([...g.impact], [['a', 2], ['b', 1]]);
  assert.deepEqual(g.removal('a').lost.map(node => node.id), ['a', 'c']);
  assert.deepEqual(g.removal('a').kept.map(node => node.id), ['d', 'f']);
  assert.equal(g.isReachable('x'), false);
  assert.deepEqual(g.paths('f').map(path => path.map(e => e.to)), [['a','d','f'], ['b','d','f']]);
});

test('a direct dependency required by another direct dependency stays', () => {
  const g = graph({'': ['a','b'], a: ['c'], b: ['a'], c: ['a']});
  assert.equal(g.impact.get('a'), 0);
  assert.equal(g.removal('a').kept.length, 2);
  assert.equal(g.paths('a').length, 2);
});

test('group declarations by install path across workspaces and keep workspace roots', () => {
  const g = graph({'': ['a','ws'], ws: ['a','ws/b'], a: ['ws','b',null], b: [], 'ws/b': []}, ['', 'ws']);
  assert.deepEqual([...g.impact], [['a',2], ['ws',0], ['ws/b',1]]);
  assert.equal(g.direct.get('a').length, 2);
  assert.deepEqual(g.paths('b').map(path => path[0].from), ['', 'ws']);
  assert.deepEqual([...g.multiple], ['b','ws/b']);
  assert.equal(g.missing.length, 1);
});

test('impact matches deleting all declarations for a direct install and traversing again', () => {
  let seed = 123;
  function random() {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  }
  for (let i = 0; i < 100; i++) {
    const ids = Array.from({length: 20}, (_, n) => String(n));
    const roots = ['', 'ws'];
    const edges = Object.fromEntries(roots.concat(ids).map(id => [id,
      ids.filter(() => random() < (roots.includes(id) ? 0.22 : 0.09))]));
    const g = graph(edges, roots);
    function count(skip) {
      const seen = new Set(roots);
      for (const key of seen) {
        for (const to of edges[key]) if (!roots.includes(key) || to !== skip) seen.add(to);
      }
      return seen.size;
    }
    for (const [id, n] of g.impact) {
      assert.equal(n, count() - count(id));
      assert.equal(g.removal(id).lost.length, n);
    }
  }
});

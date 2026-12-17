'use strict';

function analyze(lock) {
  const { nodes, roots } = lock;
  const projects = new Set(roots);
  const incoming = new Map();
  const copies = new Map();
  const direct = new Map();
  const missing = [];
  const inferred = [];
  const owners = new Map();
  const impact = new Map();
  const shared = Symbol('shared');

  function append(map, key, value) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(value);
  }

  for (const node of nodes.values()) {
    if (node.id !== '') append(copies, node.actualName || node.name, node);
    for (const edge of node.edges) {
      const request = { ...edge, from: node.id };
      if (edge.inferred) inferred.push(request);
      if (edge.to === null) {
        missing.push(request);
        continue;
      }
      append(incoming, edge.to, request);
      if (projects.has(node.id)) append(direct, edge.to, request);
    }
  }

  // Only the first owner and a change to shared can affect descendants.
  const queue = [];
  function visit(id, owner) {
    if (id === null || projects.has(id)) return;
    const known = owners.get(id);
    if (known === shared || known === owner) return;
    owners.set(id, known === undefined ? owner : shared);
    queue.push(id);
  }
  for (const id of direct.keys()) {
    impact.set(id, 0);
    visit(id, id);
  }
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    for (const edge of nodes.get(id).edges) visit(edge.to, owners.get(id));
  }
  for (const owner of owners.values()) {
    if (owner !== shared) impact.set(owner, impact.get(owner) + 1);
  }

  const multiple = new Set();
  for (const group of copies.values()) {
    if (new Set(group.map(node => node.version)).size > 1) {
      for (const node of group) multiple.add(node.id);
    }
  }

  function removal(id) {
    const lost = [], kept = [];
    const seen = new Set([id]);
    for (const key of seen) {
      const node = nodes.get(key);
      (owners.get(key) === id ? lost : kept).push(node);
      if (projects.has(key)) continue;
      for (const { to } of node.edges) if (to !== null) seen.add(to);
    }
    return { lost, kept };
  }

  // Walk back to each declaration at the project or a workspace.
  function paths(id) {
    const next = new Map([[id, null]]);
    const declarations = [];
    for (const key of next.keys()) {
      for (const edge of incoming.get(key) || []) {
        if (projects.has(edge.from)) declarations.push(edge);
        else if (!next.has(edge.from)) next.set(edge.from, edge);
      }
    }
    return declarations.map(first => {
      const path = [first];
      for (let step = next.get(first.to); step; step = next.get(step.to)) path.push(step);
      return path;
    });
  }

  return { ...lock, projects, incoming, copies, direct, multiple, missing, inferred, impact, removal, paths,
    isReachable: id => projects.has(id) || owners.has(id) };
}

if (typeof module !== 'undefined') module.exports = analyze;

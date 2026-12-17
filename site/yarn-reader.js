'use strict';

(function () {
  const readMappings = typeof module === 'undefined' ? globalThis.readLockMappings : require('./lockfile-mappings.js');

  function readYarnLock(text) {
    if (typeof text !== 'string') throw new Error('Expected a yarn.lock file.');
    text = text.replace(/^\uFEFF/, '');
    const classic = /^#\s*yarn lockfile v1\b/im.test(text) || /^  version[ \t]+/m.test(text);
    const records = readMappings(text, 'yarn.lock', classic);
    const rawVersion = classic ? '1' : records.__metadata?.version;
    const version = typeof rawVersion === 'string' ? Number(rawVersion) : NaN;
    if (!Number.isSafeInteger(version) || (!classic && version < 2)) {
      throw new Error('Missing or invalid yarn.lock metadata version.');
    }

    const grouped = new Map();
    const seen = new Set();
    for (const [key, record] of Object.entries(records)) {
      if (!classic && key === '__metadata') continue;
      if (!grouped.has(record)) {
        if (typeof record.version !== 'string' || !record.version ||
            (!classic && (typeof record.resolution !== 'string' || !record.resolution))) {
          throw new Error('Invalid yarn.lock package version or resolution.');
        }
        for (const field of ['dependencies', 'optionalDependencies', 'devDependencies', 'peerDependencies']) {
          const values = record[field];
          if (values !== undefined && (typeof values !== 'object' || Array.isArray(values) || Object.values(values).some(v => typeof v !== 'string'))) {
            throw new Error('Invalid dependency in yarn.lock.');
          }
        }
        grouped.set(record, { ...record, selectors: [] });
      }
      for (const selector of classic ? [key] : key.split(/,\s*(?=@?[^@\s,]+@)/)) {
        const at = selector.indexOf('@', 1);
        if (at < 1 || at === selector.length - 1 || /\s/.test(selector.slice(0, at))) {
          throw new Error('Invalid package selector in yarn.lock.');
        }
        if (seen.has(selector)) throw new Error('Duplicate package selector in yarn.lock.');
        seen.add(selector);
        grouped.get(record).selectors.push(selector);
      }
    }
    return { version, entries: [...grouped.values()] };
  }

  globalThis.readYarnLock = readYarnLock;
  if (typeof module !== 'undefined') module.exports = readYarnLock;
})();

'use strict';

(function () {
  // Yarn emits nested mappings with two-space indentation and JSON string escapes.
  function readMappings(text, classic) {
    const lines = text.split(/\r?\n/);
    const levels = [Object.create(null)];
    let line;

    function invalid() {
      throw new Error('Invalid yarn.lock at line ' + (line + 1) + '.');
    }

    function scalar(raw) {
      const token = raw.trim();
      if (token.startsWith('"')) {
        try { return JSON.parse(token); } catch { invalid(); }
      }
      if (token.startsWith("'")) {
        if (!/^'(?:[^']|'')*'$/.test(token)) invalid();
        return token.slice(1, -1).replaceAll("''", "'");
      }
      return token;
    }

    for (line = 0; line < lines.length; line++) {
      const raw = lines[line];
      let row = raw.trim();
      if (!row || row.startsWith('#')) continue;
      if (/^(<<<<<<<|=======|>>>>>>>)/.test(row)) throw new Error('Resolve merge conflicts in yarn.lock first.');
      const depth = raw.match(/^ */)[0].length / 2;
      if (!levels[depth] || raw[depth * 2] === '\t') invalid();
      levels.length = depth + 1;

      // Yarn writes keys longer than 1,024 characters using YAML's explicit key form.
      if (row.startsWith('? ')) {
        if (lines[line + 1]?.trim() !== ':') invalid();
        row = row.slice(2) + ':';
        line++;
      }

      const keys = [];
      let start = 0, split = -1, quote = '';
      for (let i = 0; i < row.length; i++) {
        const ch = row[i];
        if (quote) {
          if (quote === '"' && ch === '\\') i++;
          else if (ch === quote) quote = '';
        } else if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (ch === '#' && row[i - 1] === ' ') {
          row = row.slice(0, i).trimEnd();
          break;
        } else if (split < 0) {
          if (classic && depth === 0 && ch === ',') {
            keys.push(scalar(row.slice(start, i)));
            start = i + 1;
          } else if ((ch === ':' && (!row[i + 1] || row[i + 1] === ' ')) || (classic && depth && ch === ' ')) {
            split = i;
          }
        }
      }
      if (quote || split <= start) invalid();
      keys.push(scalar(row.slice(start, split)));
      const field = row.slice(split + 1).trim();
      const value = field ? scalar(field) : Object.create(null);
      if (!field) levels.push(value);
      for (const key of keys) {
        if (!key || Object.hasOwn(levels[depth], key)) invalid();
        levels[depth][key] = value;
      }
    }
    return levels[0];
  }

  function readYarnLock(text) {
    if (typeof text !== 'string') throw new Error('Expected a yarn.lock file.');
    text = text.replace(/^\uFEFF/, '');
    const classic = /^#\s*yarn lockfile v1\b/im.test(text) || /^  version[ \t]+/m.test(text);
    const records = readMappings(text, classic);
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
          if (values !== undefined && (typeof values !== 'object' || Object.values(values).some(v => typeof v !== 'string'))) {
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

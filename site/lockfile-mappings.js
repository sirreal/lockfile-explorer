'use strict';

(function () {
  // Generated lockfiles use two spaces for each level of nesting.
  function readLockMappings(text, filename, classic = false) {
    const lines = text.split(/\r?\n/);
    const levels = [Object.create(null)];
    let line;

    function invalid() {
      throw new Error('Invalid ' + filename + ' at line ' + (line + 1) + '.');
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

    function inlineMap(field, depth = 0) {
      if (depth > 32 || !field.endsWith('}')) invalid();
      const values = Object.create(null);
      let start = 1, key, nesting = 0, quote = '';
      for (let i = 1; i < field.length; i++) {
        const ch = field[i];
        if (quote) {
          if (quote === '"' && ch === '\\') i++;
          else if (ch === quote) quote = '';
        } else if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (ch === '{' || ch === '[') {
          nesting++;
        } else if (nesting && (ch === '}' || ch === ']')) {
          nesting--;
        } else if (!nesting && key === undefined && ch === ':' && field[i + 1] === ' ') {
          key = scalar(field.slice(start, i));
          start = i + 1;
        } else if (!nesting && (ch === ',' || ch === '}')) {
          if (ch === '}' && i !== field.length - 1) invalid();
          const raw = field.slice(start, i).trim();
          if (!raw && key === undefined && ch === '}') break;
          if (!key || !raw || Object.hasOwn(values, key)) invalid();
          values[key] = raw.startsWith('{') ? inlineMap(raw, depth + 1) : scalar(raw);
          key = undefined;
          start = i + 1;
        }
      }
      if (quote || nesting || key !== undefined) invalid();
      return values;
    }

    for (line = 0; line < lines.length; line++) {
      const raw = lines[line];
      let row = raw.trim();
      if (!row || row.startsWith('#')) continue;
      if (/^(<<<<<<<|=======|>>>>>>>)/.test(row)) throw new Error('Resolve merge conflicts in ' + filename + ' first.');
      const depth = raw.match(/^ */)[0].length / 2;
      if (!levels[depth] || raw[depth * 2] === '\t') invalid();
      levels.length = depth + 1;

      if (Array.isArray(levels[depth])) {
        if (!row.startsWith('- ')) invalid();
        levels[depth].push(scalar(row.slice(2)));
        continue;
      }

      // YAML requires explicit keys beyond 1,024 characters.
      if (row.startsWith('? ')) {
        const value = lines[++line]?.trim();
        if (!/^:( |$)/.test(value || '')) invalid();
        row = row.slice(2) + value;
      }

      const keys = [];
      let start = 0, split = -1, quote = '';
      for (let i = 0; i < row.length; i++) {
        const ch = row[i];
        if (quote) {
          if (quote === '"' && ch === '\\') i++;
          else if (quote === "'" && ch === "'" && row[i + 1] === "'") i++;
          else if (ch === quote) quote = '';
        } else if ((ch === '"' || ch === "'") && (i === start || row[i - 1] === ' ')) {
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
      let value;
      if (!field) {
        value = !classic && lines[line + 1]?.trim().startsWith('- ') ? [] : Object.create(null);
        levels.push(value);
      } else if (!classic && field.startsWith('{')) {
        value = inlineMap(field);
      } else if (/^[|>][+-]?$/.test(field)) {
        const content = [];
        const indent = ' '.repeat((depth + 1) * 2);
        while (line + 1 < lines.length && (!lines[line + 1].trim() || lines[line + 1].startsWith(indent))) {
          content.push(lines[++line].slice(indent.length));
        }
        value = content.join(field[0] === '>' ? ' ' : '\n').trimEnd();
      } else {
        value = scalar(field);
      }
      for (const key of keys) {
        if (!key || Object.hasOwn(levels[depth], key)) invalid();
        levels[depth][key] = value;
      }
    }
    return levels[0];
  }

  globalThis.readLockMappings = readLockMappings;
  if (typeof module !== 'undefined') module.exports = readLockMappings;
})();

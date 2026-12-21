const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

test('the page links to sirre.al, Spacefast and the project source', () => {
  const html = readFileSync(join(__dirname, '../site/index.html'), 'utf8');
  const header = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
  const footer = html.slice(html.indexOf('<footer'), html.indexOf('</footer>'));
  const links = footer.match(/<a [^>]*>/g) ?? [];
  const badge = links.find(tag => tag.includes('href="https://spacefast.com/"'));

  assert.ok(header.includes('href="https://sirre.al/"'));
  assert.ok(badge?.includes('aria-label="Made with Spacefast"'));
  const source = links.find(tag => tag.includes('href="https://github.com/sirreal/lockfile-explorer"'));
  assert.ok(source);
  const contents = footer.split(source)[1].split('</a>')[0];
  assert.match(contents, /<svg [^>]*aria-hidden="true"/);
  assert.match(contents, />GitHub</);
});

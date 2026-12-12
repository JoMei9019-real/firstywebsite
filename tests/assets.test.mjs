import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
test('published pages share one immutable asset version matching current sources', async () => {
  const names = (await readdir(new URL('assets/', root), { withFileTypes: true }))
    .filter(file => file.isFile() && /\.(js|css|svg|png|webp|ico)$/.test(file.name)).map(file => file.name).sort();
  const versions = new Set();
  for (const page of ['index.html', '404.html', 'beta/index.html', 'airport-rtw/index.html', 'feixiao/index.html']) {
    const url = new URL(page, root);
    const html = await readFile(url, 'utf8');
    const references = [...html.matchAll(/(?:src|href)="([^"#]*assets\/[^"#]+)"/g)];
    assert.ok(references.length >= 4);
    for (const [, reference] of references) {
      const version = reference.match(/\/releases\/([a-f0-9]{16})\//)?.[1];
      assert.ok(version, `${page}: unversioned ${reference}`);
      versions.add(version);
      await readFile(reference.startsWith('/') ? new URL(reference.slice(1), root) : new URL(reference, url));
    }
  }
  assert.equal(versions.size, 1, 'All page assets must use the same published version');
  const [version] = versions;
  for (const name of names) {
    assert.deepEqual(await readFile(new URL(`assets/releases/${version}/${name}`, root)), await readFile(new URL(`assets/${name}`, root)), `Published ${name} differs from its source; run npm run prepare:assets`);
  }
});

test('404 navigation and artwork work from a nested missing path', async () => {
  const page = await readFile(new URL('404.html', root), 'utf8');
  const home = await readFile(new URL('index.html', root), 'utf8');
  const missing = new URL('https://www.jomei.qzz.io/missing/deep/link/?test=true');
  assert.match(page, /<meta name="robots" content="noindex">/);
  assert.match(page, /<h1>.*404/);
  assert.match(page, /href="\/#compatibility"/);
  assert.match(page, /href="\/"/);
  assert.doesNotMatch(page, /http-equiv="refresh"/i);
  for (const [, ref] of page.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const url = new URL(ref, missing);
    if (url.origin !== missing.origin) continue;
    if (ref.startsWith('#')) {
      assert.ok(page.includes('id="' + url.hash.slice(1) + '"'), ref);
    } else if (url.pathname.startsWith('/assets/')) {
      await readFile(new URL(url.pathname.slice(1), root));
    } else {
      assert.equal(url.pathname, '/', ref);
      if (url.hash) assert.ok(home.includes('id="' + url.hash.slice(1) + '"'), ref);
    }
  }
});

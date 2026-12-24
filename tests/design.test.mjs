import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = file => readFile(new URL('../' + file, import.meta.url), 'utf8');
const css = await read('assets/style.css');

function luminance(hex) {
  const rgb = hex.slice(1).match(/../g).map(channel => parseInt(channel, 16) / 255);
  const [r, g, b] = rgb.map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
}

test('light and dark text, actions and status colors meet 4.5:1', () => {
  const palette = {};
  for (const selector of [':root', ':root[data-theme="dark"]']) {
    const block = css.split(selector + ' {')[1].split('}')[0];
    for (const [, token, value] of block.matchAll(/--([\w-]+): (#[\da-f]{6});/g)) palette[token] = value;
    function check(fg, bg) {
      const first = luminance(fg === 'white' ? '#ffffff' : palette[fg]);
      const second = luminance(palette[bg]);
      const ratio = (Math.max(first, second) + .05) / (Math.min(first, second) + .05);
      assert.ok(ratio >= 4.5, `${selector} ${fg} on ${bg} has contrast ${ratio}`);
    }
    for (const bg of ['bg-cell', 'bg-grouped', 'fill-2']) {
      for (const fg of ['label', 'label-2', 'accent-text', 'violet', 'placeholder']) check(fg, bg);
    }
    check('white', 'accent-fill');
    check('white', 'violet-fill');
    check('accent-text', 'accent-soft');
    check('violet', 'violet-soft');
    check('warning', 'warning-bg');
    check('label', 'warning-bg');
    check('accent-text', 'warning-bg');
  }
});

test('each guide links to the same build throughout and its section links resolve', async () => {
  for (const project of ['airport-rtw', 'feixiao']) {
    const page = await read(project + '/index.html');
    const version = page.match(/data-guide-version="v([\d.]+)"/)[1];
    const downloads = [...page.matchAll(/releases\/download\/v([\d.]+)\/[\w-]+-([\d.]+)\.zip/g)];
    assert.ok(downloads.length);
    for (const [, tag, zip] of downloads) {
      assert.equal(tag, version);
      assert.equal(zip, version);
    }
    for (const [, fragment] of page.matchAll(/href="#([^"]+)"/g)) {
      assert.ok(page.includes(`id="${fragment}"`), fragment);
    }
  }
});

test('published download, checksum, hardware checker and beta fallback agree on stable releases', async () => {
  const beta = await read('beta/index.html');
  const compatibility = await read('assets/compatibility.js');
  for (const [path, name, archive, tag] of [
    ['airport-rtw', 'AirPort-RTW', 'AirPortRTW', '1.3.1'],
    ['feixiao', 'Feixiao', 'Feixiao', '1.1.0'],
  ]) {
    const html = await read(path + '/index.html');
    const zip = 'https://github.com/JoMei9019-real/' + name + '/releases/download/v' + tag + '/' + archive + '-' + tag + '.zip';
    assert.ok(html.includes('data-guide-version="v' + tag + '"'));
    assert.ok(html.includes('href="' + zip + '"'));
    assert.ok(html.includes('href="' + zip + '.sha256"'));
    assert.ok(compatibility.includes(name + ' ' + tag));
    if (path === 'airport-rtw') assert.ok(beta.includes('data-stable="v' + tag + '"'));
    for (const [, version] of html.matchAll(/\/(?:blob|releases\/tag)\/v([\d.]+)/g)) assert.equal(version, tag);
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(new Set(ids).size, ids.length);
    for (const [, target] of html.matchAll(/(?:data-airport-copy|data-copy-target)="([^"]+)"/g)) assert.ok(ids.includes(target));
    for (const [, fragment] of (await read('index.html')).matchAll(/href="([^/]+\/#\S+?)"/g)) {
      if (fragment.startsWith(path + '/')) assert.ok(ids.includes(fragment.split('#')[1]));
    }
  }
});

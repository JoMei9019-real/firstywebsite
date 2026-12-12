import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { cardSupport, initCompatibility } from '../assets/compatibility.js';
import { setLanguage } from '../assets/i18n.js';

test('card checker distinguishes support, limited testing and unsupported devices', () => {
  assert.match(cardSupport('RTL8821CE'), /best-tested/);
  for (const card of ['RTL8822BE', 'RTL8822CE']) assert.match(cardSupport(card), /less testing/);
  assert.match(cardSupport('RTL8814AE'), /experimental/);
  assert.match(cardSupport('RTL8812AE'), /^Only Feixiao/);
  assert.match(cardSupport('other-bus'), /Neither driver/);
  assert.match(cardSupport('unknown'), /unconfirmed/);
  assert.equal(cardSupport(''), '');
});

test('checker follows the published hardware table and language without querying GitHub', async context => {
  const page = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const guide = await readFile(new URL('../airport-rtw/index.html', import.meta.url), 'utf8');
  const model = { value: '', addEventListener(_, fn) { this.change = fn; } };
  const result = {
    set textContent(text) { this.text = text; },
    append(node) { this.text += ' ' + node.textContent; },
  };
  const prompt = {};
  const fields = { '#card-model': model, '#card-prompt': prompt, '#card-result': result, '#card-picker': { hidden: true } };
  let refresh;
  globalThis.document = {
    querySelector: key => fields[key],
    createElement: () => ({}),
    addEventListener(_, fn) { refresh = fn; },
    documentElement: {}, querySelectorAll: () => [], dispatchEvent: () => refresh(),
  };
  context.after(() => { delete globalThis.document; setLanguage('en', { persist: false }); });
  initCompatibility();
  assert.equal(fields['#card-picker'].hidden, false);
  const menu = page.match(/<select id="card-model"[^>]*>([\s\S]*?)<\/select>/)[1];
  assert.doesNotMatch(menu, /Choose your model|value=""/);
  assert.match(page, /id="card-prompt"[^>]*>Choose your model<\/span>/);
  assert.equal(model.selectedIndex, -1);
  assert.equal(prompt.hidden, false);
  const models = [...page.matchAll(/<option>(RTL\w+)<\/option>/g)].map(m => m[1]);
  assert.equal(models.length, 5);
  for (const card of models) {
    model.value = card;
    model.change();
    assert.equal(prompt.hidden, true);
    assert.ok(result.text.includes('AirPort-RTW 1.3.0 and Feixiao 1.1.0'));
    const ids = result.text.match(/10ec:\w+/g) || [];
    const row = guide.split('<tr>').find(row => row.split('</tr>')[0].includes(card));
    if (card === 'RTL8812AE') assert.deepEqual(ids, []);
    else assert.deepEqual(ids, row.split('</tr>')[0].match(/10ec:\w+/g));
    const original = result.text;
    const english = cardSupport(card);
    setLanguage('de', { persist: false });
    assert.ok(!result.text.includes(english));
    setLanguage('en', { persist: false });
    assert.equal(result.text, original);
  }
  model.value = '';
  model.change();
  assert.equal(prompt.hidden, false);
  assert.equal(result.text, '');
});

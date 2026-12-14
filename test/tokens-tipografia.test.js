// Type scale, number face and spacing grid: the tokens exist and no sheet goes back to a loose font size or weight.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'renderer', 'css');
const hojas = () => fs.readdirSync(DIR).filter((f) => f.endsWith('.css')).sort().map((f) => [f, fs.readFileSync(path.join(DIR, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')]);

test('tokens: five sizes, three weights, mono figures and the 8 px grid', () => {
  const t = fs.readFileSync(path.join(DIR, '00-tokens.css'), 'utf8');
  for (const [k, v] of [['--fs-22', '22px'], ['--fs-16', '16px'], ['--fs-13', '13px'], ['--fs-12', '12px'], ['--fs-11', '11px'], ['--e-1', '4px'], ['--e-2', '8px'], ['--e-4', '16px'], ['--e-6', '24px'], ['--e-8', '32px']])
    assert.match(t, new RegExp(`${k}: ${v};`), k);
  assert.match(t, /--num: "Paddock Mono"/);
  const html = fs.readFileSync(path.join(DIR, '..', 'index.html'), 'utf8');
  assert.ok(html.indexOf('css/00-tokens.css') < html.indexOf('css/01-base.css'), 'tokens load first');
});

test('no loose font sizes or weights are left in the sheets', () => {
  const fijos = new Set(['28', '30', '40', '44']);   // big display figures (clock, month total): outside the text scale on purpose
  for (const [f, css] of hojas()) {
    if (f === '00-tokens.css') continue;
    for (const m of css.matchAll(/font-size:\s*([\d.]+)px/g)) assert.fail(`${f}: font-size ${m[1]}px should be a --fs-* token`);
    for (const m of css.matchAll(/font:\s*(?:\d{3}\s+)?([\d.]+)px/g)) assert.ok(fijos.has(m[1]), `${f}: font ${m[1]}px should be a --fs-* token`);
    for (const m of css.matchAll(/font(?:-weight)?:\s*(550|650|700)\b/g)) assert.fail(`${f}: weight ${m[1]} is not one of 400 / 500 / 600`);
  }
});

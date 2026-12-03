import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const postcss = createRequire(require.resolve('vite/package.json'))('postcss');
const root = new URL('../', import.meta.url);
const css = (file: string) => postcss.parse(readFileSync(new URL(`src/client/${file}`, root), 'utf8'));
const sheets = readdirSync(new URL('src/client', root), { recursive: true }).filter(file => String(file).endsWith('.css')).map(file => ({ file, css: css(String(file)) }));
const rules = (file: string, selector: string) => {
  const found: Array<Record<string, string>> = [];
  css(file).walkRules((rule: { selector: string; walkDecls: (callback: (d: {prop: string; value: string}) => void) => void }) => {
    if (rule.selector !== selector) return;
    const values: Record<string, string> = {};
    rule.walkDecls(d => { values[d.prop] = d.value; });
    found.push(values);
  });
  return found;
};
const first = (file: string, selector: string) => rules(file, selector)[0]!;

test('hero keeps its fluid title, paper/yellow gradient and isolated track artwork', () => {
  assert.match(first('home-entry.css', '.home > .hero.carnival-stage').background!, /radial-gradient.*var\(--brand-yellow\).*var\(--paper\)/);
  assert.equal(first('home-entry.css', '.home .hero h1')['font-size'], 'clamp(32px, 5.2vw, 96px)');
  assert.equal(first('home-entry.css', '.home .carnival-stage .hero-art.stage-racers').isolation, 'isolate');
  const header = first('ui-theme.css', '.site-header');
  assert.equal(header.background, 'var(--paper)');
  assert.equal(header['border-bottom'], '2px solid var(--ui-text)');
});

test('cards retain isolation below the sticky confirmation at rest, hover and keyboard focus', () => {
  const card = Object.assign({}, ...rules('character-cards.css', '.character-card'));
  assert.equal(card.isolation, 'isolate');
  assert.equal(card['border-radius'], 'var(--radius-lg)');
  assert.equal(card.background, 'var(--paper)');
  assert.equal(card.border, '2px solid var(--ui-text)');
  assert.equal(card['box-shadow'], 'var(--shadow-tactile)');
  const selected = Object.assign({}, ...rules('character-cards.css', '.character-card.selected'));
  assert.equal(selected.outline, '2px solid var(--brand-blue)');
  assert.equal(selected['box-shadow'], 'var(--shadow-hard)');
  const hover = first('character-cards.css', '.character-card:hover');
  assert.equal(hover.transform, 'translateY(-2px)');
  assert.equal(hover['box-shadow'], 'var(--shadow-hard)');
  assert.equal(first('character-cards.css', '.character-card.selected:hover')['box-shadow'], 'var(--shadow-hard)');
  const focus = first('character-cards.css', '.character-card button:focus-visible');
  assert.equal(focus.outline, '3px solid var(--ui-focus)');
  assert.equal(focus['outline-offset'], '3px');
  assert.equal(first('styles.css', '.sticky-action').position, 'sticky');
  assert.equal(first('styles.css', '.sticky-action')['z-index'], 'var(--z-sticky)');
  assert.match(first('character-cards.css', '.duo-selection .character-card, .duo-selection .character-card button')['scroll-margin-bottom']!, /190px.*var\(--selection-action-bottom\)/);
});

test('HUD surfaces use crisp tactile paper without backdrop blur or full active-strip tinting', () => {
  for (const { file, css: sheet } of sheets) {
    sheet.walkDecls('backdrop-filter', () => { assert.fail(`${file}: backdrop-filter is retired in Phase 3`); });
  }
  const chip = first('race-ui.css', '.race-track-toggle, .minimap-toggle, .race-order-toggle, .race-status-pill, .fast-forward-summary');
  const popover = first('race-ui.css', '.floating-racers.is-popover');
  for (const rule of [chip, popover]) {
    assert.equal(rule.background, 'var(--ui-surface)');
    assert.equal(rule.border, '1.5px solid var(--ui-control-border)');
    assert.equal(rule['box-shadow'], 'var(--shadow-1)');
  }
  const touch = first('race-ui.css', ':is(.lobby-return-chip.is-compact, .race-menu-toggle, .camera-quick-btn, .race-track-toggle, .minimap-toggle, .race-order-toggle, .race-status-pill > button, .fast-forward-summary > button)::after');
  assert.equal(touch.width, 'max(100%, var(--ui-touch-size))');
  assert.equal(touch.height, 'max(100%, var(--ui-touch-size))');
  assert.equal(touch.transform, 'translate(-50%, -50%)');
  assert.equal(first('race-ui.css', '.race-status-pill').height, '34px');
  assert.equal(first('race-ui.css', '.minimap-toggle').height, '36px');
  assert.equal(first('race-ui.css', '.race-order-toggle').height, '36px');
  const dock = first('choice-dock.css', '.immersive-race .floating-choice.race-choice-dock');
  assert.equal(dock.background, 'var(--paper)');
  assert.equal(dock.border, '2px solid var(--ui-text)');
  assert.equal(dock['box-shadow'], 'var(--shadow-tactile)');
  const active = first('race-ui.css', '.floating-racer.is-active::before');
  assert.equal(active.height, '3px');
  assert.equal(active.background, 'var(--player-color)');
  assert.equal(first('race-ui.css', '.floating-racer').background, 'transparent');
  assert.equal(dock.overflow, 'visible', '44px heading controls need room for the outer focus ring');
  assert.equal(first('choice-dock.css', '.immersive-race .floating-choice.race-choice-dock .choice-dock-body').overflow, 'auto');
  assert.equal(first('choice-dock.css', '.immersive-race .floating-choice.race-choice-dock.is-collapsed').height, '44px');
});

test('medals use exact metal tokens and large bold numerals across viewports', () => {
  const tokens = first('ui-theme.css', ':root');
  assert.equal(tokens['--rank-gold'], 'var(--ui-gold)');
  assert.equal(tokens['--ui-gold'], '#b57422');
  assert.equal(tokens['--rank-silver'], '#7d8a84');
  assert.equal(tokens['--rank-bronze'], '#a06a3b');
  for (const selector of ['.rank-medal', '.ranking-number']) {
    const entries = rules('results-panel.css', selector);
    assert.equal(entries[0]!['font-family'], 'var(--font-display)');
    assert.equal(entries[0]!['font-weight'], '700');
    assert.equal(entries[0]!.color, 'var(--ui-text-muted)');
    for (const entry of entries) if (entry['font-size']) assert.ok(parseFloat(entry['font-size']) >= 20);
  }
});

test('all game width queries share the 640 and 1024 boundaries', () => {
  let checked = 0;
  for (const {file, css: sheet} of sheets) sheet.walkAtRules('media', (rule: {params: string}) => {
    assert.doesNotMatch(rule.params, /(?:570|571)px/);
    if (/max-height:\s*600px/.test(rule.params)) assert.match(rule.params, /orientation:\s*landscape/);
    for (const match of rule.params.matchAll(/(?:width\s*[:<>]=?\s*)(\d+(?:\.\d+)?)px/g)) {
      checked++;
      assert.ok([640, 1024].includes(Number(match[1])), `${file}: ${rule.params}`);
    }
  });
  assert.ok(checked > 30);
  // These landscape rules must still include 568x320 and 844x390, without
  // replacing the old 480px floor with a 640px floor that strands small phones.
  for (const file of ['home-entry.css', 'choice-dock.css', 'race-ui.css', 'ui-theme.css']) {
    const source = readFileSync(new URL(`src/client/${file}`, root), 'utf8');
    assert.match(source, /orientation:\s*landscape\) and \(max-height:\s*600px\)/);
    assert.doesNotMatch(source, /orientation:\s*landscape\) and \(min-width:/);
  }
});

test('focus rings use one color, width and offset, excluding intentionally unfocused headings', () => {
  for (const {file, css: sheet} of sheets) sheet.walkRules((rule: {selector: string; walkDecls: (callback: (d: {prop: string; value: string}) => void) => void}) => {
    if (!rule.selector.includes(':focus')) return;
    rule.walkDecls(d => {
      if (d.prop === 'outline' && d.value !== 'none' && d.value !== '0') assert.equal(d.value, '3px solid var(--ui-focus)', `${file}: ${rule.selector}`);
      if (d.prop === 'outline-offset') assert.equal(d.value, '3px');
      if (d.prop === 'outline-color') assert.equal(d.value, 'var(--ui-focus)');
    });
  });
});

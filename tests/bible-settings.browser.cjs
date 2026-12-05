/* eslint-disable @typescript-eslint/no-require-imports -- Node browser test entry point. */
// Run after npm run build: node --test tests/bible-settings.browser.cjs
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, getBase } = require('./helpers/swipe-browser.cjs');
const { reader, verses } = require('./helpers/bible-settings-browser.cjs');
before(() => start());
after(stop);
const settled = panel => panel.evaluate(async node => {
  await Promise.all(node.getAnimations().map(animation => animation.finished.catch(() => {})));
});

test('a cached chapter opens before presentation and reuses its rendered verses when the tools open', async t => {
  const passage = verses.slice(0, 8);
  const { page, surface, errors } = await reader(t, 'chromium', { passage });
  let roomChecks = 0;
  await page.route('**/presentation/check/reader-fixture', route => {
    roomChecks++;
    return route.fulfill({ json: { exists: false }, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.evaluate(() => localStorage.setItem('myLivePresentationId', 'reader-fixture'));
  await page.reload();
  const firstVerse = surface.locator('[data-bible-verse]').first();
  await firstVerse.evaluate(node => { node.__presentedChapter = true; });
  assert.equal(roomChecks, 0);
  assert.equal(await page.locator('[data-feature="hymn-presentation"]').count(), 0);
  let releaseChunks;
  const gate = new Promise(resolve => { releaseChunks = resolve; });
  await page.route('**/_next/static/chunks/*.js', async route => {
    await gate;
    await route.fallback();
  });
  const placeholder = page.locator('[data-page-skeleton="presentation"]');
  let versePlaceholderCenter;
  try {
    await surface.getByTitle('Data Show', { exact: true }).click();
    await placeholder.waitFor();
    const versePlaceholder = placeholder.locator('[data-presentation-verse-placeholder]:visible');
    const rect = await versePlaceholder.boundingBox();
    versePlaceholderCenter = rect.y + rect.height / 2;
    assert.equal(await placeholder.locator('.grid').count(), 0);
    assert.equal(await page.getByText(/^Loading presentation/).count(), 0);
  } finally {
    releaseChunks();
  }
  const presentation = page.locator('[data-feature="hymn-presentation"]');
  await presentation.waitFor();
  await placeholder.waitFor({ state: 'detached' });
  const slide = await presentation.locator('#mobileSlideArea').boundingBox();
  assert.ok(Math.abs(versePlaceholderCenter - (slide.y + slide.height / 2)) < 10);
  await presentation.getByText(passage[0].text.trim(), { exact: false }).first().waitFor();
  await page.waitForFunction(() => !localStorage.getItem('myLivePresentationId'));
  assert.equal(roomChecks, 1);
  await presentation.getByRole('button', { name: 'Close', exact: true }).click();
  await presentation.waitFor({ state: 'detached' });
  assert.equal(await firstVerse.evaluate(node => node.__presentedChapter), true);
  assert.deepEqual(errors, []);
});

test('a joined room matches the presenter’s Arabic verse typography and line breaks', async t => {
  const text = 'وَيَشْمَعِيَا الْجِبْعُونِيُّ الْبَطَلُ بَيْنَ الثَّلَاثِينَ وَعَلَى الثَّلَاثِينَ، وَيَرْمِيَا وَيَحْزِيئِيلُ وَيُوحَانَانُ وَيُوزَابَادُ الْجَدِيرِيُّ،';
  const { page, surface } = await reader(t, 'chromium', { passage: [{ ...verses[0], text }] });
  await surface.getByTitle('Data Show', { exact: true }).click();
  const hostVerse = page.locator('#mobileSlideArea').getByText(text, { exact: true });
  await hostVerse.waitFor();

  const joined = await page.context().newPage();
  await joined.setViewportSize({ width: 1024, height: 640 });
  await joined.route(url => url.origin !== getBase(), route =>
    route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } }));
  await joined.routeWebSocket(url => url.pathname.includes('/socket.io/'), socket => {
    socket.send('0{"sid":"engine","upgrades":[],"pingInterval":25000,"pingTimeout":20000,"maxPayload":100000}');
    socket.onMessage(message => {
      if (typeof message !== 'string') return;
      if (message.startsWith('40')) socket.send('40{"sid":"viewer"}');
      if (message.includes('join-session')) socket.send('42' + JSON.stringify(['display-update', {
        type: 'sync', currentHymnId: 'bible-Genesis-1', currentSlide: 0, slides: [{ type: 'verse', text }],
      }]));
    });
  });
  await joined.goto(getBase() + '/presentation/display/?dataShowId=verse-font');
  const joinedVerse = joined.locator('.presentation-wrapper').getByText(text, { exact: true });
  await joinedVerse.waitFor();
  await Promise.all([page, joined].map(view => view.evaluate(() => document.fonts.ready.then(() => {}))));
  const typography = verse => verse.evaluate(element => {
    const { fontFamily, fontSize, fontWeight, letterSpacing, lineHeight, direction, whiteSpace } = getComputedStyle(element);
    const range = document.createRange();
    range.selectNodeContents(element);
    const slide = element.closest('[data-bible-presentation-slide]');
    const scale = slide.getBoundingClientRect().width / slide.clientWidth;
    const lines = Array.from(range.getClientRects(), rect => Math.round(rect.width / scale));
    return { fontFamily, fontSize, fontWeight, letterSpacing, lineHeight, direction, whiteSpace, lines };
  });
  const actual = await typography(joinedVerse);
  assert.match(actual.fontFamily, /Noto Naskh Arabic/);
  assert.deepEqual(actual, await typography(hostVerse));
});

test('Live Session opens immediately and enforces dashboard pause on Create and Join', async t => {
  const { page, surface, errors } = await reader(t, 'chromium', { passage: verses.slice(0, 8) });
  const settings = surface.locator('[data-bible-settings]');
  await surface.getByTitle('Settings', { exact: true }).click();
  await settings.getByText('AI response mode', { exact: true }).waitFor();
  const room = settings.getByRole('textbox', { name: 'Room name' });

  let releaseChunks;
  const gate = new Promise(resolve => { releaseChunks = resolve; });
  let chunkRequests = 0;
  await page.route('**/_next/static/chunks/*.js', async route => {
    chunkRequests++;
    await gate;
    await route.fallback();
  });
  let availabilityRequests = 0;
  await page.route('**/presentation/availability', route => {
    availabilityRequests++;
    return route.abort();
  });
  const requests = [];
  const rejectPaused = route => route.fulfill({
    status: 503,
    json: { code: 'LIVE_SESSIONS_PAUSED' },
    headers: { 'access-control-allow-origin': '*' },
  });
  await page.route('**/api/presentation/create', route => {
    requests.push(['create', route.request().postDataJSON()]);
    return rejectPaused(route);
  });
  await page.route('**/api/presentation/check/reader-test-room', route => {
    requests.push(['join']);
    return rejectPaused(route);
  });

  try {
    await settings.getByRole('button', { name: /live session/i }).click();
    await room.fill('reader-test-room');
    assert.equal(chunkRequests, 0);
    await settings.getByRole('button', { name: 'Create', exact: true }).click();
    await settings.getByRole('button', { name: 'Creating...', exact: true }).waitFor();
    assert.equal(await room.inputValue(), 'reader-test-room');
    assert.equal(await page.getByText('Loading presentation?').count(), 0);
    assert.deepEqual(requests, []);
  } finally {
    releaseChunks();
  }
  await page.getByText(/Live Sessions are temporarily paused/).first().waitFor();
  assert.equal(await room.inputValue(), 'reader-test-room');
  assert.deepEqual(requests, [['create', { dataShowId: 'reader-test-room' }]]);
  assert.ok(chunkRequests > 0);
  await settings.getByRole('button', { name: 'Join', exact: true }).click();
  await settings.getByRole('button', { name: 'Join', exact: true }).waitFor();
  assert.deepEqual(requests, [['create', { dataShowId: 'reader-test-room' }], ['join']]);
  assert.equal(await room.inputValue(), 'reader-test-room');
  assert.equal(availabilityRequests, 0);
  await page.keyboard.press('Escape');
  assert.equal(await settings.locator('.bible-live-session-border').evaluate(node => getComputedStyle(node).animationName), 'none');
  assert.deepEqual(errors, []);
});

test('opening Live Session checks a saved room only when the form opens', async t => {
  const { page, surface } = await reader(t, 'chromium', { passage: verses.slice(0, 8) });
  let roomChecks = 0;
  await page.route('**/presentation/check/saved-reader-room', route => {
    roomChecks++;
    return route.fulfill({
      json: { exists: false }, headers: { 'access-control-allow-origin': '*' },
    });
  });
  await page.evaluate(() => localStorage.setItem('myLivePresentationId', 'saved-reader-room'));
  await surface.getByTitle('Settings', { exact: true }).click();
  assert.equal(roomChecks, 0);
  const settings = surface.locator('[data-bible-settings]');
  await settings.getByRole('button', { name: /live session/i }).click();
  await settings.getByRole('textbox', { name: 'Room name' }).waitFor();
  await page.waitForFunction(() => !localStorage.getItem('myLivePresentationId'));
  assert.equal(roomChecks, 1);
});

for (const [engine, mode, input] of [['webkit', 'paragraph', 'touch'], ['chromium', 'list', 'mouse']]) {
  test(`${engine}: double ${input} on a verse toggles the current chapter selection in ${mode} mode`, async t => {
    const passage = verses.slice(0, 8);
    const { page, surface, errors } = await reader(t, engine, { mode, passage });
    const selected = surface.locator('[data-bible-verse][data-selected="true"]');
    const first = surface.locator('[data-bible-verse]').first();
    const second = surface.locator('[data-bible-verse]').nth(1);
    const tap = verse => input === 'touch' ? verse.tap() : verse.click();

    await tap(first);
    assert.equal(await selected.count(), 1);
    await tap(second);
    assert.equal(await selected.count(), 2);
    const third = surface.locator('[data-bible-verse]').nth(2);
    const doubleTap = async verse => {
      if (input === 'mouse') return verse.dblclick();
      const point = await verse.locator('span').first().boundingBox();
      const x = point.x + point.width / 2;
      const y = point.y + point.height / 2;
      await page.touchscreen.tap(x, y);
      await page.touchscreen.tap(x, y);
    };
    await doubleTap(third);
    await page.waitForFunction(count => document.querySelectorAll('[data-bible-verse][data-selected="true"]').length === count, passage.length);
    await doubleTap(third);
    await selected.first().waitFor({ state: 'detached' });
    await surface.locator('[data-bible-selection-panel]').waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
  });
}

test('typing a note and comparing a selected verse leave the long chapter render alone', async t => {
  const { page, surface, errors } = await reader(t, 'chromium');
  await surface.locator('[data-bible-verse]').first().click();
  const actions = page.locator('[data-bible-selection-panel]');
  await actions.getByRole('button', { name: 'Note', exact: true }).click();
  const chapterMaps = await page.evaluate(() => window.__chapterMaps);
  await actions.getByRole('textbox', { name: 'Note', exact: true }).fill('A chapter note');
  await actions.getByRole('button', { name: 'Cancel', exact: true }).click();
  await actions.getByRole('button', { name: 'Compare', exact: true }).click();
  await page.getByText('All available versions are displayed', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.__chapterMaps), chapterMaps);
  assert.deepEqual(errors, []);
});

test('an offline note and highlight appear on the same verse after reload', async t => {
  const { page, surface, errors } = await reader(t, 'chromium', { passage: verses.slice(0, 8) });
  await page.context().setOffline(true);
  const verse = surface.locator('[data-bible-verse]').first();
  const verseId = await verse.getAttribute('data-bible-verse');
  const actions = page.locator('[data-bible-selection-panel]');
  await verse.click();
  await actions.locator('[data-bible-highlight-palette] button').first().click();
  await page.waitForFunction(id => {
    const node = document.querySelector(`[data-bible-verse="${id}"]`);
    return node && node.style.borderInlineStartColor !== 'transparent';
  }, verseId);
  await verse.click();
  await actions.getByRole('button', { name: 'Note', exact: true }).click();
  await actions.getByRole('textbox', { name: 'Note', exact: true }).fill('Offline note');
  await actions.getByRole('button', { name: 'Save Note', exact: true }).click();
  await verse.getByTitle('Has note').waitFor();
  await page.context().setOffline(false);
  await page.reload();
  await verse.getByTitle('Has note').waitFor();
  assert.notEqual(await verse.evaluate(node => node.style.borderInlineStartColor), 'transparent');
  assert.deepEqual(errors, []);
});

test('the custom highlight picker adjusts hue and applies an exact HEX color', async t => {
  const { page, surface, errors } = await reader(t, 'chromium', { passage: verses.slice(0, 8) });
  await page.setViewportSize({ width: 320, height: 640 });
  const verse = surface.locator('[data-bible-verse]').first();
  const actions = page.locator('[data-bible-selection-panel]');
  await verse.click();
  await actions.getByRole('button', { name: 'Custom highlight color' }).click();

  const picker = actions.locator('[data-bible-highlight-picker]');
  const hex = picker.getByRole('textbox', { name: 'HEX' });
  const hue = picker.getByRole('slider', { name: 'Hue' });
  const apply = picker.getByRole('button', { name: 'Apply' });
  const initialHex = await hex.inputValue();
  await hue.press('Home');
  const redHex = await hex.inputValue();
  assert.notEqual(redHex, initialHex);
  const slider = await hue.boundingBox();
  await page.touchscreen.tap(slider.x + slider.width * 0.65, slider.y + slider.height / 2);
  assert.notEqual(await hex.inputValue(), redHex);

  await hex.fill('#12');
  assert.equal(await apply.isDisabled(), true);
  await hex.fill('#12AB34');
  const bounds = await apply.boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 320);
  await apply.click();
  await picker.waitFor({ state: 'hidden' });
  await page.waitForFunction(() =>
    document.querySelector('[data-bible-verse]')?.style.borderInlineStartColor === 'rgb(18, 171, 52)');
  assert.deepEqual(errors, []);
});

for (const engine of ['chromium', 'webkit']) {
  for (const mode of ['paragraph', 'list']) {
    test(`${engine}: ${mode} settings opening/closing skips chapter rendering and preserves scrolling and selection`, async t => {
      const { page, surface, errors, verseCount } = await reader(t, engine, { mode });
      assert.equal(verseCount, 176);
      assert.equal(await surface.locator('[data-bible-verse]').count(), 176);
      const trigger = surface.getByTitle('Settings', { exact: true });
      const chapterMaps = await page.evaluate(() => window.__chapterMaps);
      const retained = surface.locator('[data-bible-settings]');
      await retained.waitFor({ state: 'hidden' });
      assert.equal(await retained.getAttribute('inert'), '');
      await retained.evaluate(node => { node.__mountedProof = 'same-panel'; });
      await trigger.tap();
      const panel = page.getByRole('dialog', { name: 'Settings', exact: true });
      await panel.waitFor(); await settled(panel);
      assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
      assert.equal(await page.evaluate(() => window.__chapterMaps), chapterMaps, 'opening must not map the chapter again');
      const appearance = await panel.evaluate(node => {
        const style = getComputedStyle(node), rect = node.getBoundingClientRect();
        return { filter: style.backdropFilter || style.webkitBackdropFilter, background: style.backgroundColor, transform: style.transform, left: rect.left, bottom: rect.bottom, right: rect.right };
      });
      assert.equal(appearance.filter, 'none');
      assert.match(appearance.background, /^rgb\(/, 'panel background is opaque');
      assert.ok(appearance.left >= 0 && appearance.right <= 391 && appearance.bottom <= 844);
      assert.ok(['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(appearance.transform));
      await page.touchscreen.tap(5, 320);
      await retained.waitFor({ state: 'hidden' });
      assert.equal(await retained.evaluate(node => node.__mountedProof), 'same-panel');
      assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
      assert.equal(await page.evaluate(() => window.__chapterMaps), chapterMaps, 'closing must not map the chapter again');
      await trigger.tap(); await panel.waitFor(); await settled(panel);
      await page.keyboard.press('Escape'); await retained.waitFor({ state: 'hidden' });
      assert.equal(await trigger.evaluate(node => node === document.activeElement), true);
      assert.equal(await page.evaluate(() => window.__chapterMaps), chapterMaps);
      await trigger.tap(); await panel.waitFor(); await settled(panel);
      await page.touchscreen.tap(300, 300); // Outside the floating panel.
      await retained.waitFor({ state: 'hidden' });
      assert.equal(await surface.locator('[data-bible-verse][data-selected="true"]').count(), 0, 'dismissal must not select a verse');
      await page.waitForTimeout(410);
      const verse = surface.locator('[data-bible-verse]').first();
      await verse.tap();
      await page.waitForFunction(() => document.querySelector('[data-bible-verse][data-selected="true"]'));
      assert.deepEqual(errors, []);
    });
  }

  test(`${engine}: font, spacing and gap controls update and persist without layout animations`, async t => {
    const { page, surface, errors } = await reader(t, engine);
    await surface.getByTitle('Settings', { exact: true }).tap();
    const panel = page.getByRole('dialog', { name: 'Settings', exact: true });
    await panel.waitFor(); await settled(panel);
    const verse = surface.locator('[data-bible-verse]').first();
    const fontBefore = await verse.evaluate(node => parseFloat(getComputedStyle(node).fontSize));
    await panel.getByTitle('Increase font size').tap();
    await page.waitForFunction(font => Number(localStorage.getItem('taspe7_bible_verse_font_size')) === font, fontBefore + 2);
    assert.equal(await verse.evaluate(node => parseFloat(getComputedStyle(node).fontSize)), fontBefore + 2);
    await panel.getByTitle('Increase spacing').tap();
    await page.waitForFunction(() => Number(localStorage.getItem('taspe7_bible_verse_spacing')) > 16);
    const gap = panel.getByRole('group', { name: 'Verse gap', exact: true });
    const decrease = gap.getByRole('button', { name: 'Decrease verse gap' });
    const verseNumber = surface.locator('[data-bible-verse]').nth(1);
    assert.equal(await gap.locator('output').textContent(), '0px');
    assert.equal(await verseNumber.evaluate(node => getComputedStyle(node).marginInlineStart), '-10px');
    assert.equal(await decrease.isDisabled(), true);
    await gap.getByRole('button', { name: 'Increase verse gap' }).tap();
    assert.equal(await gap.locator('output').textContent(), '2px');
    assert.equal(await verseNumber.evaluate(node => getComputedStyle(node).marginInlineStart), '-8px');
    await decrease.tap();
    assert.equal(await gap.locator('output').textContent(), '0px');
    assert.equal(await decrease.isDisabled(), true);
    const properties = await surface.locator('[data-bible-verse]').evaluateAll(nodes => nodes.flatMap(node => {
      const transition = element => {
        const style = getComputedStyle(element);
        return style.transitionDuration.split(',').some(duration => parseFloat(duration) > 0) ? [style.transitionProperty] : [];
      };
      const text = node.querySelector('p');
      return [...transition(node), ...transition(text || node.parentElement)];
    }));
    assert.ok(properties.every(property => !/\ball\b|font-size|line-height|margin/.test(property)), 'font and spacing must apply immediately, without per-frame layout');
    for (const name of ['Vertical', 'Continuous', 'Select All', 'Deselect All']) {
      assert.equal(await panel.getByRole('button', { name, exact: true }).count(), 0);
    }
    await page.reload();
    await surface.getByTitle('Settings', { exact: true }).waitFor();
    assert.equal(await surface.locator('[data-bible-verse]').count(), 176);
    assert.equal(await verse.evaluate(node => parseFloat(getComputedStyle(node).fontSize)), fontBefore + 2);
    assert.deepEqual(errors, []);
  });

  test(`${engine}: Arabic settings fit a narrow screen and reduced motion removes movement`, async t => {
    const { page, surface, errors } = await reader(t, engine, { reducedMotion: true, language: 'ar' });
    await page.setViewportSize({ width: 320, height: 568 });
    const trigger = surface.getByTitle('\u0627\u0644\u0625\u0639\u062f\u0627\u062f\u0627\u062a', { exact: true });
    await trigger.tap();
    const panel = page.getByRole('dialog', { name: '\u0627\u0644\u0625\u0639\u062f\u0627\u062f\u0627\u062a', exact: true });
    await panel.waitFor();
    const state = await panel.evaluate(node => {
      const rect = node.getBoundingClientRect(), style = getComputedStyle(node);
      return { direction: style.direction, transform: style.transform, animations: node.getAnimations().length, left: rect.left, right: rect.right, bottom: rect.bottom };
    });
    assert.equal(state.direction, 'rtl'); assert.equal(state.transform, 'none'); assert.equal(state.animations, 0);
    assert.ok(state.left >= 0 && state.right <= 320 && state.bottom <= 568);
    await page.keyboard.press('Escape');
    await surface.locator('[data-bible-settings]').waitFor({ state: 'hidden' });
    assert.deepEqual(errors, []);
  });
}

for (const engine of ['chromium', 'webkit']) {
  test(`${engine}: the first opening before preparation commits an invisible panel before animating`, async t => {
    const { page, surface, errors } = await reader(t, engine, { warmSettings: false });
    await surface.evaluate(node => {
      const observer = new MutationObserver(records => {
        for (const record of records) for (const added of record.addedNodes) {
          if (added.nodeType !== 1 || !added.matches('[data-bible-settings]')) continue;
          window.__initialSettingsPaint = { opacity: getComputedStyle(added).opacity, state: added.dataset.state };
          observer.disconnect();
        }
      });
      observer.observe(node, { childList: true });
    });
    await surface.getByTitle('Settings', { exact: true }).tap();
    const panel = page.getByRole('dialog', { name: 'Settings', exact: true });
    await panel.waitFor(); await settled(panel);
    assert.deepEqual(await page.evaluate(() => window.__initialSettingsPaint), { opacity: '0', state: 'closed' });
    assert.equal(await panel.getAttribute('data-state'), 'open');
    assert.deepEqual(errors, []);
  });

  test(`${engine}: a tap before idle preparation starts hidden and rapid toggles cannot flash or reopen a dismissed panel`, async t => {
    const { page, surface, errors } = await reader(t, engine, { warmSettings: false });
    const trigger = surface.getByTitle('Settings', { exact: true });
    const retained = surface.locator('[data-bible-settings]');
    assert.equal(await retained.count(), 0, 'idle has not prepared this panel');
    await trigger.evaluate(node => { node.click(); node.click(); });
    await page.waitForTimeout(200);
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
    await retained.waitFor({ state: 'hidden' });
    await trigger.click();
    await page.getByRole('dialog', { name: 'Settings', exact: true }).waitFor();
    await settled(retained);
    await trigger.evaluate(node => { node.click(); node.click(); node.click(); });
    await retained.waitFor({ state: 'hidden' });
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
    assert.equal(await retained.getAttribute('aria-hidden'), 'true');
    assert.equal(await retained.getAttribute('inert'), '');
    assert.deepEqual(errors, []);
  });
}

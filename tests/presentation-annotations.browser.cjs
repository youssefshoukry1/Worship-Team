const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, getBase } = require('./helpers/swipe-browser.cjs');
const { reader, verses } = require('./helpers/bible-settings-browser.cjs');

const arabic = 'مُبَارَكٌ أَنْتَ يَا رَبُّ. عَلِّمْنِي فَرَائِضَكَ.';
const passage = [{ ...verses[0], text: arabic }, { ...verses[1], text: 'The next verse.' }];
before(() => start());
after(stop);

async function painted(canvas, expected = true) {
    await canvas.page().waitForFunction(({ selector, expected }) => {
        const canvas = document.querySelector(selector);
        if (!canvas) return !expected;
        const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        for (let index = 3; index < pixels.length; index += 4) if (pixels[index]) return expected;
        return !expected;
    }, { selector: canvas.selector, expected });
}

function canvas(page, selector) {
    return { page: () => page, selector };
}

for (const engine of ['chromium', 'webkit']) {
    test(engine + ' presenter highlights Arabic words and draws without changing slides', async t => {
        const { page, surface, errors } = await reader(t, engine, { passage });
        await surface.getByTitle('Data Show', { exact: true }).click();
        const host = page.locator('#mobileSlideArea');
        const verse = host.getByText(arabic, { exact: true });
        await verse.waitFor();
        await page.getByRole('button', { name: 'Annotation tools', exact: true }).click();
        await page.getByRole('button', { name: 'Highlight words' }).click();
        const points = await verse.evaluate(element => {
            const words = [...element.textContent.matchAll(/\S+/gu)];
            const range = document.createRange();
            return [words[0], words[2]].map(word => {
                range.setStart(element.firstChild, word.index);
                range.setEnd(element.firstChild, word.index + word[0].length);
                const rect = range.getBoundingClientRect();
                return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
            });
        });
        await page.mouse.move(points[0].x, points[0].y);
        await page.mouse.down();
        await page.mouse.move(points[1].x, points[1].y, { steps: 12 });
        await page.mouse.up();
        const committed = canvas(page, '#mobileSlideArea canvas:first-of-type');
        await painted(committed);
        assert.equal(await verse.textContent(), arabic);
        await page.getByRole('button', { name: 'Undo annotation' }).click();
        await painted(committed, false);

        await page.getByRole('button', { name: 'Draw', exact: true }).click();
        const bounds = await host.locator('[data-annotation-input]').boundingBox();
        await page.mouse.move(bounds.x + 55, bounds.y + bounds.height / 2);
        await page.mouse.down();
        await page.mouse.move(bounds.x + bounds.width - 55, bounds.y + bounds.height / 2, { steps: 20 });
        await painted(canvas(page, '#mobileSlideArea canvas:nth-of-type(2)'));
        await page.mouse.up();
        await painted(committed);
        assert.equal(await verse.isVisible(), true);
        await page.getByRole('button', { name: 'More annotation actions' }).click();
        await page.getByRole('button', { name: 'Clear slide' }).click();
        await painted(committed, false);
        assert.deepEqual(errors, []);
    });
}

test('viewer paints a committed snapshot and reconciles missing preview points', async t => {
    const { page } = await reader(t, 'chromium', { passage });
    const viewer = await page.context().newPage();
    await viewer.route(url => url.origin !== getBase(), route =>
        route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } }));
    const base = { deck: 'deck', hymnId: 'bible-Psalm-119', slide: 0 };
    let push;
    await viewer.routeWebSocket(url => url.pathname.includes('/socket.io/'), socket => {
        push = (event, data) => socket.send('42' + JSON.stringify([event, data]));
        socket.send('0{"sid":"engine","upgrades":[],"pingInterval":25000,"pingTimeout":20000,"maxPayload":100000}');
        socket.onMessage(message => {
            if (typeof message !== 'string') return;
            if (message.startsWith('40')) socket.send('40{"sid":"viewer"}');
            if (message.includes('join-session')) {
                push('display-update', { type: 'sync', currentHymnId: base.hymnId, currentSlide: 0, slides: [{ type: 'verse', text: arabic }] });
                push('annotations:snapshot', { ...base, revision: 1, marks: [{ id: 'highlight', kind: 'highlight', start: 1, end: 2 }] });
            }
        });
    });
    await viewer.goto(getBase() + '/presentation/display/?dataShowId=annotation-room');
    const committed = canvas(viewer, '.display-root canvas:first-of-type');
    const preview = canvas(viewer, '.display-root canvas:nth-of-type(2)');
    await painted(committed);
    push('annotations:preview', { ...base, revision: 1, id: 'pen', sequence: 3, points: [400, 400, 500, 500] });
    await painted(preview);
    push('annotations:delta', { ...base, revision: 2, action: 'add', mark: { id: 'pen', kind: 'pen', points: [100, 100, 400, 400, 500, 500] } });
    await painted(preview, false);
    push('annotations:preview', { ...base, revision: 1, id: 'pen', sequence: 4, points: [600, 600, 700, 700] });
    push('annotations:delta', { ...base, revision: 3, action: 'clear' });
    await painted(committed, false);
    await painted(preview, false);
});

test('live presenter sends a word range and streams a pen stroke for the active room slide', { timeout: 15000 }, async t => {
    const { page, surface } = await reader(t, 'chromium', { passage, platform: 'web' });
    page.setDefaultTimeout(5000);
    const sent = [];
    await page.route('**/presentation/check/annotation-room', route =>
        route.fulfill({ json: { exists: true }, headers: { 'access-control-allow-origin': '*' } }));
    const target = { deck: 'room-deck', slide: 0, hymnId: 'bible-المزامير-119' };
    let serverRevision = 0;
    let finishPen;
    const penArrived = new Promise(resolve => { finishPen = resolve; });
    const packets = [];
    const push = (event, data) => packets.push('42' + JSON.stringify([event, data]));
    function receive(message) {
        if (message.startsWith('40')) return packets.push('40{"sid":"host"}');
        const parsed = /^42(\d*)(\[.*\])$/.exec(message);
        if (!parsed) return;
        const [, ack, body] = parsed;
        const [event, data] = JSON.parse(body);
        if (event === 'join-session') push('display-update', { type: 'sync', slides: [] });
        if (event === 'hymn-change') {
            target.hymnId = data.hymnId;
            push('annotations:snapshot', { ...target, revision: serverRevision, marks: [] });
        }
        if (!event.startsWith('annotations:')) return;
        sent.push({ event, data });
        if (event === 'annotations:commit') {
            push('annotations:delta', { ...target, revision: ++serverRevision, action: data.action, mark: data });
            packets.push('43' + ack + '[{"ok":true}]');
            if (data.kind === 'pen') finishPen();
        }
    }
    await page.route(url => url.pathname.includes('/socket.io/'), async route => {
        const method = route.request().method();
        const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
        if (method === 'OPTIONS') return route.fulfill({ status: 204, headers });
        if (method === 'POST') {
            route.request().postData()?.split('\x1e').forEach(receive);
            return route.fulfill({ headers, body: 'ok' });
        }
        if (!new URL(route.request().url()).searchParams.has('sid')) {
            return route.fulfill({ headers, body: '0{"sid":"engine","upgrades":[],"pingInterval":25000,"pingTimeout":20000,"maxPayload":100000}' });
        }
        if (!packets.length) await new Promise(resolve => setTimeout(resolve, 35));
        return route.fulfill({ headers, body: packets.splice(0).join('\x1e') || '6' });
    });
    await page.evaluate(() => localStorage.setItem('myLivePresentationId', 'annotation-room'));
    await surface.getByTitle('Data Show', { exact: true }).click();
    const verse = page.locator('#mobileSlideArea').getByText(arabic, { exact: true });
    await verse.waitFor();
    await page.getByRole('button', { name: 'Annotation tools', exact: true }).click();
    await page.getByRole('button', { name: 'Highlight words' }).click();
    const point = await verse.evaluate(element => {
        const range = document.createRange();
        range.setStart(element.firstChild, 0);
        range.setEnd(element.firstChild, element.textContent.indexOf(' '));
        const rect = range.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(point.x, point.y);
    await painted(canvas(page, '#mobileSlideArea canvas:first-of-type'));
    assert.deepEqual(sent[0].data, {
        room: 'annotation-room', deck: target.deck, slide: 0, revision: 0,
        action: 'add', id: sent[0].data.id, kind: 'highlight', start: 0, end: 0,
    });
    await page.getByRole('button', { name: 'Draw', exact: true }).click();
    const stage = await page.locator('#mobileSlideArea').boundingBox();
    await page.mouse.move(stage.x + 80, stage.y + stage.height / 2);
    await page.mouse.down();
    await page.mouse.move(stage.x + stage.width - 80, stage.y + stage.height / 2, { steps: 24 });
    await page.mouse.up();
    await penArrived;
    assert.ok(sent.some(packet => packet.event === 'annotations:preview'));
    assert.equal(sent.at(-1).data.kind, 'pen');
    assert.ok(sent.at(-1).data.points.length >= 4);
    assert.equal(await verse.isVisible(), true);
});

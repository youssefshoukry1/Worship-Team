const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, getBase, newContext } = require('./helpers/swipe-browser.cjs');
const { reader, verses } = require('./helpers/bible-settings-browser.cjs');
const { version } = require('../public/version.json');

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

async function expectHighlightPixel(layer, point, visible) {
    await layer.page().waitForFunction(({ selector, point, visible }) => {
        const canvas = document.querySelector(selector);
        const bounds = canvas.getBoundingClientRect();
        const x = Math.floor((point.x - bounds.x) * canvas.width / bounds.width);
        const y = Math.floor((point.y - bounds.y) * canvas.height / bounds.height);
        const [red, green, blue, alpha] = canvas.getContext('2d').getImageData(x, y, 1, 1).data;
        return visible ? red < 30 && blue > green && alpha >= 37 && alpha <= 40 : alpha === 0;
    }, { selector: layer.selector, point, visible });
}

async function wordPositions(verse) {
    return verse.evaluate(element => {
        const tokens = [...element.textContent.matchAll(/\S+/gu)];
        const range = document.createRange();
        function measure(start, end) {
            range.setStart(element.firstChild, start);
            range.setEnd(element.firstChild, end);
            const rect = range.getBoundingClientRect();
            return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, width: rect.width };
        }
        return {
            words: tokens.slice(0, 3).map(token => measure(token.index, token.index + token[0].length)),
            gaps: tokens.slice(0, 2).map((token, index) => measure(token.index + token[0].length, tokens[index + 1].index)),
        };
    });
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
        const { words, gaps } = await wordPositions(verse);
        const committed = canvas(page, '#mobileSlideArea canvas:first-of-type');
        const preview = canvas(page, '#mobileSlideArea canvas:nth-of-type(2)');
        const [first, , third] = words;
        const partial = { x: first.x - first.width / 4, y: first.y };
        await page.mouse.move(first.x, first.y);
        await page.mouse.down();
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await painted(preview, false);
        await page.mouse.move(partial.x, partial.y);
        await expectHighlightPixel(preview, { x: (first.x + partial.x) / 2, y: first.y }, true);
        await expectHighlightPixel(preview, { x: first.x - first.width * .4, y: first.y }, false);
        await expectHighlightPixel(preview, { x: first.x + 2, y: first.y }, false);
        await page.mouse.move(third.x, third.y, { steps: 12 });
        await expectHighlightPixel(preview, gaps[0], true);
        await expectHighlightPixel(preview, gaps[1], true);
        await page.mouse.move(partial.x, partial.y);
        await expectHighlightPixel(preview, gaps[1], false);
        await page.mouse.move(third.x, third.y, { steps: 12 });
        await page.mouse.up();
        await expectHighlightPixel(committed, gaps[0], true);
        await expectHighlightPixel(committed, gaps[1], true);
        await expectHighlightPixel(committed, { x: first.x + first.width / 2 + 2, y: first.y }, false);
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

test('pen reaches the blank slide margins and leaves the mobile controls usable', async t => {
    const { page, surface } = await reader(t, 'chromium', { passage });
    await surface.getByTitle('Data Show', { exact: true }).click();
    await page.getByRole('button', { name: 'Annotation tools', exact: true }).click();
    const pen = page.getByRole('button', { name: 'Draw', exact: true });
    await pen.click();
    const host = page.locator('#mobileSlideArea');
    const stage = await host.locator('[data-bible-presentation-slide]').boundingBox();
    const surfaceBounds = await host.locator('[data-annotation-input]').boundingBox();
    assert.ok(surfaceBounds.y < stage.y && surfaceBounds.x < stage.x);
    const committed = canvas(page, '#mobileSlideArea canvas:first-of-type');

    for (const y of [surfaceBounds.y + 12, surfaceBounds.y + surfaceBounds.height - 12]) {
        await page.mouse.move(surfaceBounds.x + 8, y);
        await page.mouse.down();
        await page.mouse.move(surfaceBounds.x + 76, y, { steps: 8 });
        await page.mouse.up();
        await expectPenPixel(committed, { x: surfaceBounds.x + 40, y });
    }
    await host.getByText(arabic, { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Hide slide controls' }).click();
    await page.getByRole('button', { name: 'Show slide controls' }).click();
    assert.equal(await pen.getAttribute('aria-pressed'), 'true');
    await page.locator('#presentation-mobile-controls button').first().click();
    await host.getByText('The next verse.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await host.waitFor({ state: 'detached' });
});

async function expectPenPixel(layer, point) {
    await layer.page().waitForFunction(({ selector, point }) => {
        const canvas = document.querySelector(selector);
        const bounds = canvas.getBoundingClientRect();
        const x = Math.floor((point.x - bounds.x) * canvas.width / bounds.width);
        const y = Math.floor((point.y - bounds.y) * canvas.height / bounds.height);
        return canvas.getContext('2d').getImageData(x, y, 1, 1).data[3] > 80;
    }, { selector: layer.selector, point });
}

test('touch dragging across English lines keeps their blue highlights separate', async t => {
    const lines = ['These words are on line one', 'Another row begins here'];
    const { page, surface } = await reader(t, 'chromium', { passage: [{ ...verses[0], text: lines.join('\n') }] });
    await surface.getByTitle('Data Show', { exact: true }).click();
    const host = page.locator('#mobileSlideArea');
    await page.getByRole('button', { name: 'Annotation tools', exact: true }).click();
    await page.getByRole('button', { name: 'Highlight words' }).click();
    const firstLine = await wordPositions(host.getByText(lines[0], { exact: true }));
    const secondLine = await wordPositions(host.getByText(lines[1], { exact: true }));
    const start = firstLine.words[0];
    const end = secondLine.words[1];
    const preview = canvas(page, '#mobileSlideArea canvas:nth-of-type(2)');
    const committed = canvas(page, '#mobileSlideArea canvas:first-of-type');

    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start.x, y: start.y }] });
    for (let step = 1; step <= 12; step++) {
        await touch.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x: start.x + (end.x - start.x) * step / 12, y: start.y + (end.y - start.y) * step / 12 }],
        });
    }
    await expectHighlightPixel(preview, firstLine.gaps[0], true);
    await expectHighlightPixel(preview, secondLine.gaps[0], true);
    await expectHighlightPixel(preview, secondLine.gaps[1], false);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expectHighlightPixel(committed, firstLine.gaps[0], true);
    await expectHighlightPixel(committed, secondLine.gaps[0], true);
    await expectHighlightPixel(committed, secondLine.gaps[1], false);
});

async function mockJoinedRoom(viewer, text, snapshot) {
    viewer.setDefaultTimeout(7000);
    await viewer.goto(getBase() + '/__seed');
    await viewer.evaluate(version => {
        for (const [key, value] of Object.entries({ Token: 'test-token', ID: 'tester', Username: 'tester', GlobalRole: 'USER' })) {
            localStorage.setItem('user_Taspe7_' + key, value);
        }
        localStorage.setItem('app-language', 'en');
        localStorage.setItem('wasla_splash_version', version);
    }, version);
    await viewer.route(url => url.origin !== getBase(), route =>
        route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } }));
    let push;
    await viewer.routeWebSocket(url => url.pathname.includes('/socket.io/'), socket => {
        push = (event, data) => socket.send('42' + JSON.stringify([event, data]));
        socket.send('0{"sid":"engine","upgrades":[],"pingInterval":25000,"pingTimeout":20000,"maxPayload":100000}');
        socket.onMessage(message => {
            if (typeof message !== 'string') return;
            if (message.startsWith('40')) socket.send('40{"sid":"viewer"}');
            if (message.includes('join-session')) {
                push('display-update', { type: 'sync', currentHymnId: snapshot.hymnId, currentSlide: 0, slides: [{ type: 'verse', text }] });
                push('annotations:snapshot', snapshot);
            }
        });
    });
    await viewer.goto(getBase() + '/presentation/display/?dataShowId=annotation-room');
    return (...args) => push(...args);
}

test('viewer paints a committed snapshot and reconciles missing preview points', async t => {
    const { page } = await reader(t, 'chromium', { passage });
    const viewer = await page.context().newPage();
    const base = { deck: 'deck', hymnId: 'bible-Psalm-119', slide: 0 };
    const push = await mockJoinedRoom(viewer, arabic, {
        ...base, revision: 1, marks: [{ id: 'highlight', kind: 'highlight', start: 1, end: 2 }],
    });
    const committed = canvas(viewer, '.display-root canvas:first-of-type');
    const preview = canvas(viewer, '.display-root canvas:nth-of-type(2)');
    await painted(committed);
    const { gaps } = await wordPositions(viewer.getByText(arabic, { exact: true }));
    await expectHighlightPixel(committed, gaps[1], true);
    push('annotations:preview', { ...base, revision: 1, id: 'pen', sequence: 3, points: [400, 400, 500, 500] });
    await painted(preview);
    push('annotations:delta', { ...base, revision: 2, action: 'add', mark: { id: 'pen', kind: 'pen', points: [100, 100, 400, 400, 500, 500] } });
    await painted(preview, false);
    push('annotations:preview', { ...base, revision: 1, id: 'pen', sequence: 4, points: [600, 600, 700, 700] });
    push('annotations:delta', { ...base, revision: 3, action: 'clear' });
    await painted(committed, false);
    await painted(preview, false);
});

test('a live pen circle stays around the same Arabic word across screen sizes and zoom', { timeout: 25000 }, async t => {
    const text = 'وَهَؤُلَاءِ هُمُ الَّذِينَ جَاءُوا إِلَى دَاوُدَ إِلَى صِقْلَغَ وَهُوَ بَعْدُ مَحْجُوزٌ عَنْ وَجْهِ شَاوُلَ بْنِ قَيْسٍ، وَهُمْ مِنَ الأَبْطَالِ مُسَاعِدُونَ فِي الْحَرْبِ،';
    const { page, surface } = await reader(t, 'chromium', { passage: [{ ...verses[0], text }], platform: 'web' });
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
        if (event === 'annotations:layout') {
            if (data.layout) target.layout = data.layout;
            if (data.inkMargin) target.inkMargin = data.inkMargin;
            push('annotations:layout', { deck: target.deck, slide: target.slide, layout: data.layout, inkMargin: data.inkMargin });
            return;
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
    const roomReady = page.waitForResponse(async response =>
        response.url().includes('/socket.io/') && response.request().method() === 'GET' &&
        (await response.text().catch(() => '')).includes('annotations:snapshot'));
    await surface.getByTitle('Data Show', { exact: true }).click();
    await roomReady;
    const verse = page.locator('#mobileSlideArea').getByText(text, { exact: true });
    await verse.waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => {}));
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
    const presenterWord = page.locator('#mobileSlideArea [data-presentation-word]').last().locator('span');
    await presenterWord.waitFor();
    const word = await presenterWord.evaluate(element => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const rect = range.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, w: rect.width, h: rect.height };
    });
    const radiusX = word.w / 2 + 8;
    const radiusY = word.h / 2 + 5;
    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: word.x + radiusX, y: word.y }] });
    for (let i = 1; i <= 32; i++) {
        const angle = i / 32 * Math.PI * 2;
        await touch.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x: word.x + Math.cos(angle) * radiusX, y: word.y + Math.sin(angle) * radiusY }],
        });
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await penArrived;
    assert.ok(sent.some(packet => packet.event === 'annotations:preview'));
    const pen = sent.at(-1).data;
    assert.equal(pen.kind, 'pen');
    assert.ok(pen.points.length >= 4);

    const presenterCanvas = canvas(page, '#mobileSlideArea canvas:first-of-type');
    await expectPenPixel(presenterCanvas, { x: word.x + radiusX, y: word.y });
    const presenterSurface = await page.locator('#mobileSlideArea [data-annotation-input]').boundingBox();
    const presenterSlide = await page.locator('#mobileSlideArea [data-bible-presentation-slide]').boundingBox();
    const x = (presenterSurface.x + presenterSlide.x) / 2;
    const y = (presenterSurface.y + presenterSlide.y) / 2;
    const marginArrived = new Promise(resolve => { finishPen = resolve; });
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 68, y, { steps: 8 });
    await page.mouse.up();
    await marginArrived;
    await expectPenPixel(presenterCanvas, { x: x + 32, y });
    const marginPen = sent.findLast(packet => packet.event === 'annotations:commit').data;
    assert.ok(marginPen.points[0] < 0 && marginPen.points[1] < 0, JSON.stringify({
        points: marginPen.points,
        inkMargin: target.inkMargin,
        presenterSurface,
        slide: presenterSlide,
    }));
    assert.ok(target.inkMargin[0] > 0 && target.inkMargin[1] > 0);

    const viewer = await page.context().newPage();
    await viewer.setViewportSize({ width: 1080, height: 640 });
    const pushViewer = await mockJoinedRoom(viewer, text, { ...target, revision: serverRevision, marks: [pen] });
    const joinedWord = viewer.locator('[data-presentation-word]').last().locator('span');
    const committed = canvas(viewer, '.display-root canvas:first-of-type');
    await painted(committed);
    await viewer.evaluate(() => document.fonts.ready.then(() => {}));
    const checkCircle = (displayWord = joinedWord) => displayWord.evaluate(element => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const word = range.getBoundingClientRect();
        const sharedBox = element.parentElement.getBoundingClientRect();
        const canvas = element.closest('[data-bible-presentation-slide]').parentElement.querySelector('canvas');
        const bounds = canvas.getBoundingClientRect();
        const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        let left = canvas.width, right = -1, top = canvas.height, bottom = -1;
        for (let pixel = 0; pixel < canvas.width * canvas.height; pixel++) {
            if (pixels[pixel * 4 + 3] < 80) continue;
            const x = pixel % canvas.width;
            const y = Math.floor(pixel / canvas.width);
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
        }
        const wordX = (word.x + word.width / 2 - bounds.x) / bounds.width;
        const wordY = (word.y + word.height / 2 - bounds.y) / bounds.height;
        return {
            width: bounds.width,
            dx: Math.abs((left + right + 1) / 2 / canvas.width - wordX),
            dy: Math.abs((top + bottom + 1) / 2 / canvas.height - wordY),
            enclosesWord: left / canvas.width < (sharedBox.left - bounds.left) / bounds.width
                && (right + 1) / canvas.width > (sharedBox.right - bounds.left) / bounds.width
                && top / canvas.height < (sharedBox.top - bounds.top) / bounds.height
                && (bottom + 1) / canvas.height > (sharedBox.bottom - bounds.top) / bounds.height,
        };
    });
    const wide = await checkCircle();
    assert.ok(wide.enclosesWord && wide.dx < .005 && wide.dy < .005, JSON.stringify(wide));

    await viewer.setViewportSize({ width: 320, height: 700 });
    const stage = viewer.locator('[data-bible-presentation-slide]');
    await viewer.waitForFunction(() => document.querySelector('[data-presentation-ink]')?.getBoundingClientRect().width < 320);
    const narrowStageWidth = (await stage.boundingBox()).width;
    const narrow = await checkCircle();
    assert.ok(narrow.enclosesWord && narrow.dx < .005 && narrow.dy < .005, JSON.stringify(narrow));

    await viewer.getByTitle('Zoom', { exact: true }).click();
    await viewer.getByTitle('Zoom in', { exact: true }).click();
    await viewer.getByTitle('Zoom in', { exact: true }).click();
    const zoomed = await checkCircle();
    assert.ok((await stage.boundingBox()).width >= narrowStageWidth * 1.19);
    assert.ok(zoomed.enclosesWord && zoomed.dx < .005 && zoomed.dy < .005, JSON.stringify(zoomed));
    await viewer.getByTitle('Reset to 100%', { exact: true }).click();
    await viewer.waitForFunction(width =>
        Math.abs(document.querySelector('[data-bible-presentation-slide]')?.getBoundingClientRect().width - width) < .6, narrowStageWidth);
    pushViewer('annotations:delta', { ...target, revision: serverRevision + 1, action: 'add', mark: marginPen });
    const joinedStage = await stage.boundingBox();
    const middle = Math.floor(marginPen.points.length / 4) * 2;
    await expectPenPixel(committed, {
        x: joinedStage.x + marginPen.points[middle] * joinedStage.width / 1000,
        y: joinedStage.y + marginPen.points[middle + 1] * joinedStage.height / 1000,
    });

    await page.context().close();
    const webkitContext = await newContext(t, 'webkit', { viewport: { width: 492, height: 810 } });
    const webkitViewer = await webkitContext.newPage();
    await mockJoinedRoom(webkitViewer, text, { ...target, revision: serverRevision, marks: [pen] });
    await painted(canvas(webkitViewer, '.display-root canvas:first-of-type'));
    await webkitViewer.evaluate(() => document.fonts.ready.then(() => {}));
    const webkit = await checkCircle(webkitViewer.locator('[data-presentation-word]').last().locator('span'));
    assert.ok(webkit.enclosesWord && webkit.dx < .005 && webkit.dy < .005, JSON.stringify({ webkit, wide }));
});

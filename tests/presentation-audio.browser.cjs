const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { start, stop, getBase } = require('./helpers/swipe-browser.cjs');

test('display keeps slides live through SFU failure and offers Listen when autoplay is blocked', async t => {
    await start([]);
    t.after(stop);
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ serviceWorkers: 'block' });
    const errors = [], operations = [], socketMessages = [];
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    await page.route(url => url.origin !== getBase(), route => route.fulfill({
        status: 503, headers: { 'access-control-allow-origin': '*' }, body: '',
    }));
    await page.addInitScript(() => {
        localStorage.setItem('app-language', 'en');
        localStorage.setItem('user_Taspe7_Token', 'fixture-token');
        localStorage.setItem('user_Taspe7_ID', 'fixture-user');
        localStorage.setItem('user_Taspe7_Username', 'fixture');
        localStorage.setItem('user_Taspe7_GlobalRole', 'USER');
        window.__audioPlaying = false;
        let attemptedAutoplay = false;
        HTMLMediaElement.prototype.play = function () {
            if (!attemptedAutoplay) {
                attemptedAutoplay = true;
                return Promise.reject(new DOMException('Tap required', 'NotAllowedError'));
            }
            if (!navigator.userActivation.isActive) return Promise.reject(new DOMException('Tap required', 'NotAllowedError'));
            window.__audioPlaying = true;
            return Promise.resolve();
        };
        HTMLMediaElement.prototype.pause = function () { window.__audioPlaying = false; };
        window.RTCPeerConnection = class extends EventTarget {
            connectionState = 'new';
            iceGatheringState = 'complete';
            async setRemoteDescription() {
                const event = new Event('track');
                Object.assign(event, { track: { kind: 'audio' }, streams: [new MediaStream()] });
                this.dispatchEvent(event);
            }
            async createAnswer() { return { type: 'answer', sdp: 'receiver-sdp' }; }
            async setLocalDescription(answer) {
                this.localDescription = answer;
                this.connectionState = 'connected';
                this.dispatchEvent(new Event('connectionstatechange'));
            }
            close() { this.connectionState = 'closed'; }
        };
    });

    let push, listenCount = 0;
    await page.routeWebSocket(url => url.pathname.includes('/socket.io/'), socket => {
        push = (name, body) => socket.send('42' + JSON.stringify([name, body]));
        socket.send('0' + JSON.stringify({ sid: 'engine', upgrades: [], pingInterval: 25000, pingTimeout: 20000, maxPayload: 100000 }));
        socket.onMessage(data => {
            if (typeof data !== 'string') return;
            socketMessages.push(data);
            if (data.startsWith('40')) return socket.send('40{"sid":"display"}');
            const match = /^42(\d*)(\[.*\])$/.exec(data);
            if (!match) return;
            const [, ack, body] = match;
            const [name, payload] = JSON.parse(body);
            if (name === 'join-session') {
                push('display-update', { type: 'sync', currentHymnId: 'example', currentHymnTitle: 'Example', slides: [{ type: 'verse', text: 'First slide' }, { type: 'verse', text: 'Second slide' }], currentSlide: 0 });
                return;
            }
            if (!name.startsWith('live-audio:')) return;
            operations.push({ name, payload });
            let result = { ok: true };
            if (name === 'live-audio:prepare') result.iceServers = [{ urls: 'turn:mock' }];
            if (name === 'live-audio:listen') {
                result = ++listenCount === 1 ? { ok: false, code: 'AUDIO_SERVICE_UNAVAILABLE' }
                    : { ok: true, description: { type: 'offer', sdp: 'cloudflare-sdp' } };
            }
            if (ack) socket.send('43' + ack + JSON.stringify([result]));
        });
    });

    await page.goto(getBase() + '/presentation/display/?dataShowId=example');
    try {
        await page.getByText('First slide', { exact: true }).waitFor();
    } catch (error) {
        throw new Error(JSON.stringify({ errors, socketMessages, body: (await page.locator('body').innerText()).slice(0, 700) }), { cause: error });
    }
    assert.deepEqual(operations, []);
    push('live-audio:status', { available: true, active: true });
    const retry = page.getByRole('button', { name: 'Retry audio' });
    await retry.waitFor();
    push('display-update', { type: 'slide-change', currentHymnId: 'example', currentHymnTitle: 'Example', currentSlide: 1 });
    await page.getByText('Second slide', { exact: true }).waitFor();

    await retry.click();
    const listen = page.getByRole('button', { name: 'Listen', exact: true });
    await listen.waitFor();
    assert.ok(operations.some(operation => operation.name === 'live-audio:answer' &&
        operation.payload.description.sdp === 'receiver-sdp'));
    await listen.click();
    await page.getByText('Live audio', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.__audioPlaying), true);
    assert.equal(await page.locator('[data-live-audio-playback]').getAttribute('data-live-audio-playback'), 'cloudflare');

    push('live-audio:status', { available: true, active: false });
    await page.getByText('Live audio', { exact: true }).waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => window.__audioPlaying), false);
    await page.getByText('Second slide', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
});

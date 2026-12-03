const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../src/app/hooks/usePresentation.js'), 'utf8')
  .replace(/^import .*;$/gm, '').replaceAll('export function', 'function')
  .replace("import('socket.io-client')", 'loadSocketClient()')
  .replaceAll("import('../presentation/presentationSfuAudio')", 'loadSfu()');
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

test('Bible slides carry a compact reference in the selected translation language', () => {
  const sourceFiles = ['bible_form/translationLanguages.js', 'presentation/biblePresentationDetails.js', 'utils/hymnSlides.js'];
  const source = sourceFiles.map(file => fs.readFileSync(path.join(__dirname, '../src/app', file), 'utf8')
    .replace(/^import .*;$/gm, '').replaceAll('export ', '')).join('\n');
  const sandbox = {};
  vm.runInNewContext(source + ';globalThis.details = { buildBiblePresentation, buildHymnPresentationSlides, readBiblePresentationReference };', sandbox);
  const { buildBiblePresentation, buildHymnPresentationSlides, readBiblePresentationReference } = sandbox.details;
  const passage = { bookName: 'أخبار الأيام الأول', chapter: 12, verses: [{ bookNumber: 13, verseNumber: 5, text: 'Verse text' }] };
  for (const [translation, expected] of [['AVD', 'أخبار الأيام الأول 12:5'], ['KJV', '1 Chronicles 12:5']]) {
    const presentation = buildBiblePresentation({ ...passage, translation });
    const [slide] = buildHymnPresentationSlides(presentation.lyrics, { showChords: false });
    assert.equal(readBiblePresentationReference(presentation.title, slide), expected);
  }
  assert.equal(readBiblePresentationReference('أخبار الأيام الأول · Chapter 12', { title: 'آية 5' }), 'أخبار الأيام الأول 12:5');
});

function setup(session, load, audio = {}) {
  const effects = [], events = new Map(), handlers = new Map(), emitted = [], intervals = new Map();
  let connections = 0, disconnects = 0, stateIndex = 0;
  const states = [];
  const socket = { id: 'controller-id', connected: true,
    on(event, fn) { handlers.set(event, fn); return this; },
    emit(...args) { emitted.push(args); },
    disconnect() { disconnects++; },
  };
  const io = (url, options) => {
    connections++;
    assert.deepEqual(Array.from(options.transports), ['polling', 'websocket']);
    assert.equal(options.tryAllTransports, true);
    return socket;
  };
  const context = {
    AbortController, navigator: { mediaDevices: { getUserMedia: audio.getUserMedia } }, loadSfu: audio.loadSfu,
    getApiBaseUrl: () => 'https://api.test/api', process: { env: {} }, console: { log() {}, error() {} },
    useRef: current => ({ current }), useCallback: fn => fn,
    useState(value) { const index = stateIndex++; states[index] = value; return [value, next => { states[index] = typeof next === 'function' ? next(states[index]) : next; }]; },
    useEffect(fn) { effects.push(fn); },
    loadSocketClient: () => load ? load(io) : Promise.resolve({ io }),
    setInterval(fn, ms) { intervals.set(ms, fn); return ms; }, clearInterval: id => intervals.delete(id),
    localStorage: { removeItem() {} }, fetch: async () => ({}),
    window: { addEventListener: (name, fn) => events.set(name, fn), removeEventListener: name => events.delete(name) },
  };
  const sandbox = { ...context, session };
  vm.runInNewContext(source + ';globalThis.api=usePresentation(session, "controller");', sandbox);
  const cleanups = effects.map(effect => effect());
  return { api: sandbox.api, io, handlers, emitted, events, intervals, states, get connections() { return connections; }, get disconnects() { return disconnects; },
    cleanup() { cleanups.forEach(fn => fn?.()); } };
}

test('ordinary Hymns browsing does not load the socket client or start keep-alive', async () => {
  let loads = 0;
  const h = setup(null, async () => { loads++; return {}; });
  await flush(); assert.equal(loads, 0); assert.equal(h.intervals.size, 0);
  h.cleanup();
});

test('the Live Session button checks availability on tap and shows a toast while paused', async () => {
  const entry = fs.readFileSync(path.join(__dirname, '../src/app/hooks/useLiveSessionPanelToggle.js'), 'utf8')
    .replace(/^import .*;$/gm, '').replaceAll('export ', '');
  let paused = true;
  let opened = false;
  let requests = 0;
  const toasts = [];
  const sandbox = {
    AbortController, setTimeout, clearTimeout,
    useRef: current => ({ current }), useEffect() {},
    useLanguage: () => ({ t: key => key }),
    getApiBaseUrl: () => 'https://api.test/api',
    showToast: toast => toasts.push(toast.message),
    setOpen: update => { opened = update(opened); },
    fetch: async url => {
      requests++;
      assert.equal(url, 'https://api.test/api/presentation/availability');
      return { ok: true, json: async () => ({ paused }) };
    },
  };
  vm.runInNewContext(entry + ';globalThis.tap=useLiveSessionPanelToggle(false, setOpen, false);', sandbox);
  assert.equal(requests, 0);
  await sandbox.tap();
  assert.deepEqual(toasts, ['liveSessionsPaused']);
  assert.equal(opened, false);
  paused = false;
  await sandbox.tap();
  assert.equal(opened, true);
  assert.equal(requests, 2);
});

test('an existing live session connects automatically and retains keep-alive, join and cleanup behavior', async () => {
  const h = setup('restored-session'); await flush();
  assert.equal(h.connections, 1);
  assert.equal(h.intervals.has(10 * 60 * 1000), true);
  h.handlers.get('connect')();
  assert.equal(h.states[0], true);
  assert.equal(h.emitted[0][0], 'join-session');
  assert.equal(h.emitted[0][1].dataShowId, 'restored-session');
  assert.equal(h.emitted[0][1].role, 'controller');
  h.cleanup(); assert.equal(h.disconnects, 1); assert.equal(h.events.size, 0); assert.equal(h.intervals.size, 0);
});

test('closing or switching sessions while the socket chunk loads cannot create an abandoned connection', async () => {
  const gate = deferred();
  const h = setup('old-session', async io => { await gate.promise; return { io }; });
  h.cleanup(); gate.resolve(); await flush();
  assert.equal(h.connections, 0); assert.equal(h.events.size, 0);
});

test('a failed socket import retries on reconnection instead of disabling the live session', async () => {
  let attempts = 0;
  const h = setup('restored-session', async io => { attempts++; if (attempts === 1) throw Error('offline'); return { io }; });
  await flush(); assert.equal(h.connections, 0);
  h.events.get('online')(); await flush();
  assert.equal(attempts, 2); assert.equal(h.connections, 1);
  h.handlers.get('connect')();
  assert.equal(h.emitted[0][1].dataShowId, 'restored-session');
  h.cleanup();
});


test('mic starts SFU lazily and stopping it releases capture without disconnecting slides', async () => {
  let mediaStops = 0;
  let loads = 0;
  let signal;
  const stream = { getTracks: () => [{ stop: () => mediaStops++ }] };
  const h = setup('pilot-room', null, {
    getUserMedia: async () => stream,
    loadSfu: async () => {
      loads++;
      return { connectPresentationAudio: async params => {
        assert.equal(params.stream, stream);
        signal = params.signal;
      } };
    },
  });
  await flush();
  h.handlers.get('connect')();
  h.handlers.get('live-audio:status')({ available: true, active: false });
  h.handlers.get('display-update')({ type: 'sync', slides: [] });
  assert.equal(loads, 0);
  await h.api.toggleAudio();
  assert.equal(loads, 1);
  assert.equal(h.emitted.some(([event]) => event === 'audio-started'), false);
  await h.api.toggleAudio();
  assert.equal(signal.aborted, true);
  assert.equal(mediaStops, 1);
  assert.equal(h.disconnects, 0);
  h.cleanup();
});

test('a pending capture is released if the presenter leaves during the permission prompt', async () => {
  const permission = deferred();
  let mediaStops = 0;
  const h = setup('pilot-room', null, { getUserMedia: () => permission.promise });
  await flush();
  h.handlers.get('connect')();
  h.handlers.get('live-audio:status')({ available: true, active: false });
  h.handlers.get('display-update')({ type: 'sync', slides: [] });
  const pending = h.api.toggleAudio();
  h.cleanup();
  permission.resolve({ getTracks: () => [{ stop: () => mediaStops++ }] });
  await pending;
  assert.equal(mediaStops, 1);
  assert.equal(h.emitted.some(([event]) => event === 'audio-started'), false);
});

test('a room without Cloudflare audio does not request the microphone', async () => {
  let captures = 0;
  const h = setup('slides-only-room', null, { getUserMedia: async () => { captures++; } });
  await flush();
  h.handlers.get('connect')();
  h.handlers.get('display-update')({ type: 'sync', slides: [] });

  await h.api.toggleAudio();

  assert.equal(captures, 0);
  assert.equal(h.states[5], 'AUDIO_SERVICE_UNAVAILABLE');
  assert.deepEqual(h.emitted.map(([event]) => event), ['join-session']);
  h.cleanup();
});

test('a Cloudflare connection failure releases capture and leaves slides connected', async () => {
  let mediaStops = 0;
  const h = setup('pilot-room', null, {
    getUserMedia: async () => ({ getTracks: () => [{ stop: () => mediaStops++ }] }),
    loadSfu: async () => ({
      connectPresentationAudio: async () => {
        throw new Error('Cloudflare is unreachable');
      },
    }),
  });
  await flush();
  h.handlers.get('connect')();
  h.handlers.get('live-audio:status')({ available: true, active: false });
  h.handlers.get('display-update')({ type: 'sync', slides: [] });

  await h.api.toggleAudio();

  assert.equal(mediaStops, 1);
  assert.equal(h.states[2], false);
  assert.equal(h.states[5], 'AUDIO_SERVICE_UNAVAILABLE');
  assert.equal(h.disconnects, 0);
  assert.deepEqual(h.emitted.map(([event]) => event), ['join-session']);
  h.cleanup();
});

test('Cloudflare transport negotiates one send-only microphone track before reporting ready', async () => {
  const mediaSource = fs.readFileSync(path.join(__dirname, '../src/app/presentation/presentationSfuAudio.js'), 'utf8')
    .replace('export async function', 'async function');
  const operations = [];
  const operation = new AbortController();
  const track = {};
  const stream = { getAudioTracks: () => [track] };
  let peer;
  class Peer extends EventTarget {
    iceGatheringState = 'complete';
    connectionState = 'new';
    constructor(options) { super(); peer = this; assert.equal(options.iceServers[0].urls, 'turn:fixture'); }
    addTransceiver(audio, options) {
      assert.equal(audio, track);
      assert.equal(options.direction, 'sendonly');
      assert.equal(options.streams[0], stream);
      return { mid: '0' };
    }
    async createOffer() { return { type: 'offer', sdp: 'host-sdp' }; }
    async setLocalDescription(offer) { this.localDescription = offer; }
    async setRemoteDescription(answer) {
      assert.equal(answer.sdp, 'cloudflare-sdp');
      this.connectionState = 'connected';
    }
    close() { this.connectionState = 'closed'; }
  }
  const socket = {
    connected: true,
    timeout() {
      return { emit: (event, payload, reply) => {
        operations.push(event);
        if (event.endsWith(':prepare')) return reply(null, { ok: true, iceServers: [{ urls: 'turn:fixture' }] });
        if (event.endsWith(':publish')) {
          assert.equal(payload.mid, '0');
          assert.equal(payload.description.sdp, 'host-sdp');
          return reply(null, { ok: true, description: { type: 'answer', sdp: 'cloudflare-sdp' } });
        }
        assert.equal(peer.connectionState, 'connected');
        return reply(null, { ok: true });
      } };
    },
    emit: event => operations.push(event),
  };
  const sandbox = { RTCPeerConnection: Peer, clearTimeout, setTimeout };
  vm.runInNewContext(mediaSource + ';globalThis.connect=connectPresentationAudio;', sandbox);
  await sandbox.connect({ socket, stream, signal: operation.signal, onConnectionLost: assert.fail });
  operation.abort();
  assert.deepEqual(operations, [
    'live-audio:prepare', 'live-audio:publish', 'live-audio:ready', 'live-audio:stop',
  ]);
  assert.equal(peer.connectionState, 'closed');
});

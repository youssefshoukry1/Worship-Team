const ACK_TIMEOUT_MS = 10000;
const ICE_GATHER_TIMEOUT_MS = 3500;
const CONNECT_TIMEOUT_MS = 8000;
const DISCONNECT_GRACE_MS = 4000;

function audioError(code) {
    return Object.assign(new Error(code), { code });
}

function request(socket, name, payload, signal) {
    signal.throwIfAborted();
    if (!socket.connected) throw audioError('AUDIO_CONNECTION_LOST');
    return new Promise((resolve, reject) => {
        const onAbort = () => reject(signal.reason);
        signal.addEventListener('abort', onAbort, { once: true });
        socket.timeout(ACK_TIMEOUT_MS).emit('live-audio:' + name, payload, (error, reply) => {
            signal.removeEventListener('abort', onAbort);
            if (signal.aborted) return reject(signal.reason);
            if (error) return reject(audioError('AUDIO_TIMEOUT'));
            if (!reply?.ok) return reject(audioError(reply?.code || 'AUDIO_SERVICE_UNAVAILABLE'));
            resolve(reply);
        });
    });
}

function waitForPeer(peer, { event, ready, failed, timeout, signal, allowTimeout = false }) {
    signal.throwIfAborted();
    if (ready()) return Promise.resolve();
    if (failed?.()) return Promise.reject(audioError('AUDIO_CONNECTION_LOST'));
    return new Promise((resolve, reject) => {
        function finish(error) {
            clearTimeout(timer);
            peer.removeEventListener(event, onChange);
            signal.removeEventListener('abort', onAbort);
            error ? reject(error) : resolve();
        }
        function onChange() {
            if (ready()) finish();
            else if (failed?.()) finish(audioError('AUDIO_CONNECTION_LOST'));
        }
        function onAbort() { finish(signal.reason); }
        const timer = setTimeout(() => finish(allowTimeout ? undefined : audioError('AUDIO_TIMEOUT')), timeout);
        peer.addEventListener(event, onChange);
        signal.addEventListener('abort', onAbort, { once: true });
        onChange();
    });
}

async function localDescription(peer, description, signal) {
    await peer.setLocalDescription(description);
    await waitForPeer(peer, {
        event: 'icegatheringstatechange', ready: () => peer.iceGatheringState === 'complete',
        timeout: ICE_GATHER_TIMEOUT_MS, signal, allowTimeout: true,
    });
    const { type, sdp } = peer.localDescription;
    return { type, sdp };
}

export async function connectPresentationAudio({ socket, stream, signal, onTrack, onConnectionLost }) {
    let peer;
    let disconnectTimer;
    let inboundStream;
    let connected = false;
    let prepareSent = false;
    const stop = () => {
        clearTimeout(disconnectTimer);
        peer?.close();
        if (prepareSent && socket.connected) socket.emit('live-audio:stop', {}, () => {});
        prepareSent = false;
    };
    signal.throwIfAborted();
    signal.addEventListener('abort', stop, { once: true });

    try {
        if (typeof RTCPeerConnection === 'undefined') throw audioError('AUDIO_UNSUPPORTED');
        prepareSent = true;
        const { iceServers } = await request(socket, 'prepare', {}, signal);
        signal.throwIfAborted();
        peer = new RTCPeerConnection({ iceServers });

        if (stream) {
            const track = stream.getAudioTracks()[0];
            if (!track) throw audioError('AUDIO_MIC_MISSING');
            const audio = peer.addTransceiver(track, { direction: 'sendonly', streams: [stream] });
            const description = await localDescription(peer, await peer.createOffer(), signal);
            const result = await request(socket, 'publish', { description, mid: audio.mid }, signal);
            await peer.setRemoteDescription(result.description);
        } else {
            peer.addEventListener('track', event => {
                if (!signal.aborted && event.track.kind === 'audio') {
                    inboundStream = event.streams[0] || new MediaStream([event.track]);
                    if (connected) onTrack(inboundStream);
                }
            });
            const { description } = await request(socket, 'listen', {}, signal);
            await peer.setRemoteDescription(description);
            const answer = await localDescription(peer, await peer.createAnswer(), signal);
            await request(socket, 'answer', { description: answer }, signal);
        }

        await waitForPeer(peer, {
            event: 'connectionstatechange',
            ready: () => peer.connectionState === 'connected',
            failed: () => peer.connectionState === 'failed' || peer.connectionState === 'closed',
            timeout: CONNECT_TIMEOUT_MS,
            signal,
        });
        if (stream) await request(socket, 'ready', {}, signal);
        signal.throwIfAborted();
        connected = true;
        if (inboundStream) onTrack(inboundStream);

        const monitor = () => {
            clearTimeout(disconnectTimer);
            if (signal.aborted) return;
            if (peer.connectionState === 'failed') onConnectionLost();
            if (peer.connectionState === 'disconnected') {
                disconnectTimer = setTimeout(() => onConnectionLost(), DISCONNECT_GRACE_MS);
            }
        };
        peer.addEventListener('connectionstatechange', monitor);
        monitor();
    } catch (error) {
        signal.removeEventListener('abort', stop);
        stop();
        throw error;
    }
}

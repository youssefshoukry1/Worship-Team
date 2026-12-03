'use client';
import { useEffect, useRef, useCallback, useState } from 'react';
import { getApiBaseUrl } from '../utils/apiBase';

const API_URL = getApiBaseUrl();
const SOCKET_URL = (process.env.NEXT_PUBLIC_SOCKET_URL || API_URL.replace(/\/api\/?$/, '')).replace(/\/+$/, '');

const ICE_SERVERS = {
    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
    ]
};

/**
 * usePresentation
 * Manages a Socket.io connection for the real-time hymn presentation system & WebRTC audio.
 */
export function usePresentation(dataShowId, role = 'controller') {
    const socketRef = useRef(null);
    const [isConnected, setIsConnected] = useState(false);
    const [displayState, setDisplayState] = useState(null);

    // WebRTC logic
    const [isAudioActive, setIsAudioActive] = useState(false);
    const [remoteAudioStream, setRemoteAudioStream] = useState(null);
    const [audioPending, setAudioPending] = useState(false);
    const [audioError, setAudioError] = useState(null);
    const [audioTransport, setAudioTransport] = useState(null);
    const [remoteAudioLive, setRemoteAudioLive] = useState(false);
    const audioStatusRef = useRef(null);
    const audioConnectionRef = useRef(null);
    const hostAudioRef = useRef(null);
    const joinedRef = useRef(false);


    // Controller specific
    const localStreamRef = useRef(null);
    const peersRef = useRef({}); // { viewerId: RTCPeerConnection }

    // Viewer specific
    const viewerPeerRef = useRef(null);
    const currentControllerIdRef = useRef(null);

    // Session timer & Limit exceeded state
    const [remainingSeconds, setRemainingSeconds] = useState(null);
    const [limitModalInfo, setLimitModalInfo] = useState({ show: false, message: '', resetAt: null });

    const closeLimitModal = useCallback(() => {
        setLimitModalInfo({ show: false, message: '', resetAt: null });
    }, []);

    const stopSfu = useCallback(() => {
        const connection = audioConnectionRef.current;
        audioConnectionRef.current = null;
        connection?.abort();
    }, []);

    const stopHostAudio = useCallback(() => {
        const host = hostAudioRef.current;
        hostAudioRef.current = null;
        if (host?.transport === 'legacy' && socketRef.current?.connected) {
            socketRef.current.emit('audio-stopped', { dataShowId });
        }
        stopSfu();
        localStreamRef.current?.getTracks().forEach(track => track.stop());
        localStreamRef.current = null;
        Object.values(peersRef.current).forEach(peer => peer.close());
        peersRef.current = {};
        setIsAudioActive(false);
        setAudioPending(false);
        setAudioTransport(null);
    }, [dataShowId, stopSfu]);

    const retryRemoteAudio = useCallback(async () => {
        const socket = socketRef.current;
        if (role === 'controller' || !socket?.connected || !audioStatusRef.current?.active ||
            audioConnectionRef.current) return;
        const operation = new AbortController();
        audioConnectionRef.current = operation;
        setAudioPending(true);
        setAudioError(null);
        try {
            const { connectPresentationAudio } = await import('../presentation/presentationSfuAudio');
            await connectPresentationAudio({
                socket, signal: operation.signal,
                onTrack: stream => setRemoteAudioStream(stream),
                onConnectionLost: () => {
                    if (audioConnectionRef.current !== operation) return;
                    stopSfu();
                    setRemoteAudioStream(null);
                    setAudioTransport(null);
                    setAudioPending(false);
                    setAudioError('AUDIO_CONNECTION_LOST');
                },
            });
            if (audioConnectionRef.current === operation) setAudioTransport('cloudflare');
        } catch (error) {
            if (audioConnectionRef.current !== operation) return;
            stopSfu();
            setRemoteAudioStream(null);
            setAudioError(error.code || 'AUDIO_SERVICE_UNAVAILABLE');
        } finally {
            if (!operation.signal.aborted || !audioConnectionRef.current) setAudioPending(false);
        }
    }, [role, stopSfu]);

    const cleanupWebRTC = useCallback(() => {
        audioStatusRef.current = null;
        joinedRef.current = false;
        hostAudioRef.current = null;
        stopSfu();
        setAudioPending(false);
        setAudioError(null);
        setAudioTransport(null);
        setRemoteAudioLive(false);

        if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach(track => track.stop());
            localStreamRef.current = null;
        }
        Object.values(peersRef.current).forEach(pc => { pc.close(); });
        peersRef.current = {};
        setIsAudioActive(false);

        if (viewerPeerRef.current) {
            viewerPeerRef.current.close();
            viewerPeerRef.current = null;
        }
        setRemoteAudioStream(null);
        currentControllerIdRef.current = null;
    }, [stopSfu]);

    // Countdown interval for presenter timer
    useEffect(() => {
        if (remainingSeconds === null || remainingSeconds === Infinity || remainingSeconds <= 0) return;

        const timer = setInterval(() => {
            setRemainingSeconds(prev => {
                if (prev === null || prev <= 1) {
                    clearInterval(timer);
                    localStorage.removeItem('myLivePresentationId');
                    cleanupWebRTC();
                    if (socketRef.current) socketRef.current.disconnect();
                    setLimitModalInfo(modalPrev => ({
                        ...modalPrev,
                        show: true,
                        message: modalPrev.message || 'لقد انتهت مهلة الجلسة المباشرة المسموح بها.'
                    }));
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);

        return () => clearInterval(timer);
    }, [remainingSeconds, cleanupWebRTC]);

    // Keep-alive: ping the server every 10 minutes while a session is active.
    useEffect(() => {
        if (!dataShowId) return;
        const PING_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes
        const keepAlive = setInterval(() => {
            fetch(`${SOCKET_URL}/api/ping`).catch(() => {}); // silent — best-effort
        }, PING_INTERVAL_MS);
        return () => clearInterval(keepAlive);
    }, [dataShowId]);

    useEffect(() => {
        if (!dataShowId) return;

        let cancelled = false;
        let loading = false;
        let socket;
        const connect = () => {
            if (cancelled || loading || socket) return;
            loading = true;
            import('socket.io-client').then(({ io }) => {
                if (cancelled) return;
                socket = io(SOCKET_URL, {
                    auth: callback => {
                        let liveSessionToken = null;
                        try { liveSessionToken = localStorage.getItem('user_Taspe7_Token'); }
                        catch { /* Storage may be blocked on a public display. */ }
                        callback({ liveSessionToken });
                    },
                    transports: ['polling', 'websocket'],
                    tryAllTransports: true,
                    reconnectionAttempts: Infinity,
                    reconnectionDelay: 1000,
                    reconnectionDelayMax: 15000,
                    timeout: 20000,
                });
                socketRef.current = socket;

                socket.on('connect', () => {
                    setIsConnected(true);
                    socket.emit('join-session', { dataShowId, role });
                    console.log(`[Socket] Connected as ${role} to show:${dataShowId}`);
                });

                socket.on('disconnect', () => {
                    setIsConnected(false);
                    cleanupWebRTC();
                });

                socket.on('session-timer-init', ({ remainingMinutes, resetAt }) => {
                    if (remainingMinutes === Infinity) {
                        setRemainingSeconds(Infinity);
                    } else if (typeof remainingMinutes === 'number') {
                        setRemainingSeconds(Math.floor(remainingMinutes * 60));
                    }
                    if (resetAt) {
                        setLimitModalInfo(prev => ({ ...prev, resetAt }));
                    }
                });

                socket.on('session-limit-exceeded', ({ message, resetAt }) => {
                    localStorage.removeItem('myLivePresentationId');
                    cleanupWebRTC();
                    setIsConnected(false);
                    setLimitModalInfo({
                        show: true,
                        message: message || 'لقد انتهت مهلة الجلسة المباشرة.',
                        resetAt: resetAt || null
                    });
                });

                socket.on('live-audio:status', status => {
                    audioStatusRef.current = status;
                    if (role === 'controller') return;
                    setRemoteAudioLive(Boolean(status.active));
                    if (status.active) {
                        if (viewerPeerRef.current) {
                            viewerPeerRef.current.close();
                            viewerPeerRef.current = null;
                            setRemoteAudioStream(null);
                        }
                        currentControllerIdRef.current = null;
                        void retryRemoteAudio();
                    } else {
                        const hasSfu = Boolean(audioConnectionRef.current);
                        stopSfu();
                        if (hasSfu) setRemoteAudioStream(null);
                        setAudioPending(false);
                        setAudioError(null);
                        if (hasSfu) setAudioTransport(null);
                    }
                });

                // Display / remote roles listen for updates.
                socket.on('display-update', (state) => {
                    if (state.type === 'sync') joinedRef.current = true;
                    setDisplayState(prev => {
                        if (
                            prev && state.slides === undefined &&
                            prev.currentHymnId === state.currentHymnId &&
                            prev.currentSlide  === state.currentSlide  &&
                            prev.type          === state.type
                        ) return prev;

                        return {
                            ...prev,
                            ...state,
                            slides: state.slides !== undefined ? state.slides : (prev ? prev.slides : [])
                        };
                    });
                });

                // --- WebRTC signaling ---

                socket.on('audio-started', ({ controllerId }) => {
                    if (role === 'controller' || audioStatusRef.current?.active) return;
                    currentControllerIdRef.current = controllerId;
                    socket.emit('request-audio', { targetId: controllerId });
                });

                socket.on('audio-stopped', () => {
                    if (role === 'controller' || audioStatusRef.current?.active) return;
                    setRemoteAudioStream(null);
                    currentControllerIdRef.current = null;
                    if (viewerPeerRef.current) {
                        viewerPeerRef.current.close();
                        viewerPeerRef.current = null;
                    }
                });

                socket.on('request-audio', async ({ from }) => {
                    if (role !== 'controller' || hostAudioRef.current?.transport !== 'legacy' || !localStreamRef.current) return;
                    peersRef.current[from]?.close();

                    const pc = new RTCPeerConnection(ICE_SERVERS);
                    peersRef.current[from] = pc;

                    pc.onicecandidate = (event) => {
                        if (event.candidate) {
                            socket.emit('webrtc-ice-candidate', { targetId: from, candidate: event.candidate });
                        }
                    };

                    localStreamRef.current.getTracks().forEach(track => {
                        pc.addTrack(track, localStreamRef.current);
                    });

                    try {
                        const offer = await pc.createOffer();
                        await pc.setLocalDescription(offer);
                        socket.emit('webrtc-offer', { targetId: from, offer });
                    } catch (err) {
                        console.error('Error creating offer', err);
                    }
                });

                socket.on('webrtc-offer', async ({ from, offer }) => {
                    if (role === 'controller' || audioStatusRef.current?.active) return;
                    if (currentControllerIdRef.current && currentControllerIdRef.current !== from) return;

                    if (viewerPeerRef.current) {
                        viewerPeerRef.current.close();
                    }

                    const pc = new RTCPeerConnection(ICE_SERVERS);
                    viewerPeerRef.current = pc;

                    pc.onicecandidate = (event) => {
                        if (event.candidate) {
                            socket.emit('webrtc-ice-candidate', { targetId: from, candidate: event.candidate });
                        }
                    };

                    pc.ontrack = (event) => {
                        if (viewerPeerRef.current !== pc || audioStatusRef.current?.active) return;
                        if (event.streams && event.streams[0]) {
                            setRemoteAudioStream(event.streams[0]);
                        } else {
                            const inboundStream = new MediaStream([event.track]);
                            setRemoteAudioStream(inboundStream);
                        }
                    };

                    try {
                        await pc.setRemoteDescription(new RTCSessionDescription(offer));
                        const answer = await pc.createAnswer();
                        await pc.setLocalDescription(answer);
                        socket.emit('webrtc-answer', { targetId: from, answer });
                    } catch (err) {
                        console.error('Error setting up remote offer and answering', err);
                    }
                });

                socket.on('webrtc-answer', async ({ from, answer }) => {
                    if (role !== 'controller') return;
                    const pc = peersRef.current[from];
                    if (pc) {
                        try {
                            await pc.setRemoteDescription(new RTCSessionDescription(answer));
                        } catch (err) {
                            console.error('Error setting remote description from answer', err);
                        }
                    }
                });

                socket.on('webrtc-ice-candidate', async ({ from, candidate }) => {
                    try {
                        if (role === 'controller') {
                            const pc = peersRef.current[from];
                            if (pc) await pc.addIceCandidate(new RTCIceCandidate(candidate));
                        } else {
                            const pc = viewerPeerRef.current;
                            if (pc) await pc.addIceCandidate(new RTCIceCandidate(candidate));
                        }
                    } catch (err) {
                        console.error('Error adding ice candidate', err);
                    }
                });

            }).catch(error => {
                if (!cancelled) console.error('Presentation connection could not load:', error);
            }).finally(() => { loading = false; });
        };
        connect();
        window.addEventListener('online', connect);

        return () => {
            cancelled = true;
            window.removeEventListener('online', connect);
            cleanupWebRTC();
            socket?.disconnect();
            socketRef.current = null;
            setIsConnected(false);
        };
    }, [dataShowId, role, cleanupWebRTC, retryRemoteAudio, stopSfu]);

    const toggleAudio = useCallback(async () => {
        const socket = socketRef.current;
        if (!socket?.connected || !dataShowId || role !== 'controller') return;
        if (hostAudioRef.current) {
            stopHostAudio();
            setAudioError(null);
            return;
        }
        if (!joinedRef.current) {
            setAudioError('AUDIO_ROOM_REQUIRED');
            return;
        }

        const host = { transport: null };
        hostAudioRef.current = host;
        setAudioPending(true);
        setAudioError(null);
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            if (hostAudioRef.current !== host || socketRef.current !== socket || !socket.connected) {
                stream.getTracks().forEach(track => track.stop());
                return;
            }
            localStreamRef.current = stream;
            if (audioStatusRef.current?.available) {
                const operation = new AbortController();
                audioConnectionRef.current = operation;
                try {
                    const { connectPresentationAudio } = await import('../presentation/presentationSfuAudio');
                    await connectPresentationAudio({
                        socket, stream, signal: operation.signal,
                        onConnectionLost: () => {
                            if (hostAudioRef.current !== host) return;
                            stopHostAudio();
                            setAudioError('AUDIO_CONNECTION_LOST');
                        },
                    });
                    host.transport = 'cloudflare';
                } catch (error) {
                    if (hostAudioRef.current !== host || error.code !== 'AUDIO_HOST_NOT_ELIGIBLE') throw error;
                    stopSfu();
                }
            }
            if (hostAudioRef.current !== host) return;
            if (!host.transport) {
                host.transport = 'legacy';
                socket.emit('audio-started', { dataShowId, controllerId: socket.id });
            }
            setAudioTransport(host.transport);
            setIsAudioActive(true);
        } catch (error) {
            if (hostAudioRef.current !== host) return;
            const code = localStreamRef.current ? error.code || 'AUDIO_SERVICE_UNAVAILABLE' : 'AUDIO_MIC_UNAVAILABLE';
            stopHostAudio();
            setAudioError(code);
        } finally {
            if (hostAudioRef.current === host) setAudioPending(false);
        }
    }, [dataShowId, role, stopHostAudio, stopSfu]);

    const broadcastHymn = useCallback((hymn, slides) => {
        if (!socketRef.current || !dataShowId) return;
        socketRef.current.emit('hymn-change', {
            dataShowId,
            hymnId: hymn._id,
            hymnTitle: hymn.title,
            slides,
        });
    }, [dataShowId]);

    const broadcastSlide = useCallback((slideIndex) => {
        if (!socketRef.current || !dataShowId) return;
        socketRef.current.emit('slide-change', { dataShowId, slideIndex });
    }, [dataShowId]);

    const clearDisplay = useCallback(() => {
        if (!socketRef.current || !dataShowId) return;
        socketRef.current.emit('clear-display', { dataShowId });
    }, [dataShowId]);

    const formattedRemainingTime = remainingSeconds === null ? null : (
        remainingSeconds === Infinity ? 'غير محدود' : `${Math.floor(remainingSeconds / 60).toString().padStart(2, '0')}:${(remainingSeconds % 60).toString().padStart(2, '0')}`
    );

    return {
        isConnected,
        broadcastHymn,
        broadcastSlide,
        clearDisplay,
        displayState,
        toggleAudio,
        isAudioActive,
        remoteAudioStream,
        remoteAudioLive,
        retryRemoteAudio,
        audioPending,
        audioError,
        audioTransport,
        remainingSeconds,
        formattedRemainingTime,
        limitModalInfo,
        closeLimitModal,
        setRemainingSeconds
    };
}

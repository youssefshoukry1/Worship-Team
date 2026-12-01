'use client';

import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import BibleReader from './BibleReader';
import { useBibleForm } from './useBibleForm';
import { LiveSessionButton, LiveSessionPanel } from '../components/LiveSession';
import { createDeferredFeature } from '../components/DeferredFeature';
import { openLocalDisplay } from '../presentation/local/openLocalDisplay';

const PresentationTools = createDeferredFeature(() => import('./BiblePresentationTools'), 'presentation');

export default function BibleFormPage() {
  const router = useRouter();
  const displayRef = useRef(null);
  const [request, setRequest] = useState(null);
  const [liveHost, setLiveHost] = useState(null);
  const [toolsReady, setToolsReady] = useState(false);
  const [showSessionPanel, setShowSessionPanel] = useState(false);
  const [dataShowIdInput, setDataShowIdInput] = useState('');
  const [createSessionError, setCreateSessionError] = useState('');

  const liveSessionForm = {
    showSessionPanel, setShowSessionPanel, dataShowIdInput, setDataShowIdInput,
  };
  const requestSession = action => {
    if (request) return;
    if (!dataShowIdInput.trim()) {
      setCreateSessionError('Enter a room name.');
      return;
    }
    setCreateSessionError('');
    setRequest({ action });
  };
  const idlePresenter = {
    ...liveSessionForm,
    setShowSessionPanel: toggle => {
      const open = toggle(showSessionPanel);
      setShowSessionPanel(open);
      if (open && !request && localStorage.getItem('myLivePresentationId')) {
        setRequest({ action: 'restore' });
      }
    },
    createSessionError,
    isCreatingSession: request?.action === 'create',
    isJoiningSession: request?.action === 'join',
    isRestoringSession: request?.action === 'restore',
    handleCreateSession: () => requestSession('create'),
    handleJoinSession: () => requestSession('join'),
  };
  const present = useCallback(passage => {
    if (!passage?.bookName || passage.chapter == null || !passage.verses?.length) return;
    if (window.innerWidth >= 640) void openLocalDisplay(displayRef);
    setRequest({ passage });
  }, []);
  const controller = useBibleForm({
    isOpen: true,
    onClose: () => router.back(),
    onPresent: present,
  });

  return (
    <>
      <BibleReader controller={controller} isPage settingsActions={<>
        <div ref={setLiveHost} />
        {!toolsReady && <>
          <div className="flex items-center"><LiveSessionButton presenter={idlePresenter} withinBibleSettings /></div>
          <LiveSessionPanel presenter={idlePresenter} compact />
        </>}
      </>} />
      {request && (
        <PresentationTools controller={controller} request={request} displayRef={displayRef} liveHost={liveHost}
          liveSessionForm={liveSessionForm} loadingFallback={request.action ? null : undefined}
          onReady={setToolsReady} onLoadClose={() => { setRequest(null); setToolsReady(false); }} />
      )}
    </>
  );
}

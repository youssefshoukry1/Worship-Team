'use client';

import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import BibleReader from './BibleReader';
import { useBibleForm } from './useBibleForm';
import { LiveSessionButton, LiveSessionPanel } from '../components/LiveSession';
import { createDeferredFeature } from '../components/DeferredFeature';
import { readPresentationControlsCollapsed } from '../presentation/presentationControlsPreference';
import { openLocalDisplay } from '../presentation/local/openLocalDisplay';

const PresentationTools = createDeferredFeature(() => import('./BiblePresentationTools'), 'presentation');

function PresentationSkeleton({ onClose }) {
  const controlsCollapsed = readPresentationControlsCollapsed();
  const verse = <div data-presentation-verse-placeholder className="mx-auto w-full max-w-md space-y-4 motion-safe:animate-pulse">
    <div className="mx-auto h-5 w-11/12 rounded-md bg-slate-400/20" />
    <div className="mx-auto h-5 w-4/5 rounded-md bg-slate-400/20" />
    <div className="mx-auto h-5 w-1/2 rounded-md bg-slate-400/20" />
  </div>;
  return createPortal(
    <div className="fixed inset-0 z-10000 flex flex-col overflow-hidden bg-app-page" data-lenis-prevent data-page-swipe="off">
      <div className="flex shrink-0 justify-end px-4 py-2 sm:px-6">
        <button type="button" onClick={onClose} aria-label="Close" title="Close"
          className="flex size-11 items-center justify-center rounded-xl bg-white/5 text-white/70 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400">
          <X className="size-5 sm:size-6" />
        </button>
      </div>
      <div data-page-skeleton="presentation" role="status" aria-label="Loading presentation" aria-busy="true" className="flex min-h-0 flex-1 flex-col">
        <div aria-hidden="true" className={`flex min-h-0 flex-1 items-center px-6 sm:hidden ${controlsCollapsed ? '' : 'pb-[167px]'}`}>
          {verse}
        </div>
        <div aria-hidden="true" className="hidden min-h-0 flex-1 justify-end bg-[#0a0f1c] p-8 pt-[6.5rem] sm:flex">
          <div className="flex h-44 w-[calc(50%-0.625rem)] items-center rounded-2xl border border-white/10 bg-white/5 px-5 md:w-[calc(33.333%-0.833rem)] lg:h-auto lg:w-80 lg:self-stretch lg:rounded-3xl lg:p-8 xl:w-[450px]">
            {verse}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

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
  const closeTools = () => {
    setRequest(null);
    setToolsReady(false);
  };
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
          liveSessionForm={liveSessionForm} loadingFallback={request.passage ? <PresentationSkeleton onClose={closeTools} /> : null}
          onReady={setToolsReady} onLoadClose={closeTools} />
      )}
    </>
  );
}

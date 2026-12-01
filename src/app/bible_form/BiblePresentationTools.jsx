'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LiveSessionButton, LiveSessionPanel } from '../components/LiveSession';
import { usePresentationControls, usePresenterBible } from '../hooks/usePresenter';
import HymnPresentation from '../hymns/HymnPresentation';

export default function BiblePresentationTools({ controller, request, displayRef, liveHost, onReady, liveSessionForm }) {
  const [selectedLyricsHymn, setSelectedLyricsHymn] = useState(null);
  const [showChords, setShowChords] = useState(false);
  const controls = usePresentationControls({
    selectedLyricsHymn, setSelectedLyricsHymn, showChords, setShowChords,
    displayRef, isBiblePage: true, liveSessionForm,
  });
  const presenter = usePresenterBible(controls, controller);
  const { openBiblePresentation, handleCreateSession, handleJoinSession } = controls;
  const handled = useRef(null);
  useEffect(() => { onReady(true); return () => onReady(false); }, [onReady]);
  useEffect(() => {
    if (handled.current === request) return;
    handled.current = request;
    if (request.passage) openBiblePresentation({ ...request.passage, openDisplay: false });
    if (request.action === 'create') void handleCreateSession();
    if (request.action === 'join') void handleJoinSession();
  }, [request, openBiblePresentation, handleCreateSession, handleJoinSession]);

  return <>
    {liveHost && createPortal(<>
      <div className="flex items-center"><LiveSessionButton presenter={presenter} withinBibleSettings /></div>
      <LiveSessionPanel presenter={presenter} compact />
    </>, liveHost)}
    {presenter.showDataShow && selectedLyricsHymn && <HymnPresentation view={presenter} />}
  </>;
}

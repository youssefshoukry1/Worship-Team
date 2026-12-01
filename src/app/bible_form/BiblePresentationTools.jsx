'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LiveSessionButton, LiveSessionPanel } from '../components/LiveSession';
import { usePresentationControls, usePresenterBible } from '../hooks/usePresenter';
import HymnPresentation from '../hymns/HymnPresentation';

export default function BiblePresentationTools({ controller, request, displayRef, liveHost, onReady }) {
  const [selectedLyricsHymn, setSelectedLyricsHymn] = useState(null);
  const [showChords, setShowChords] = useState(false);
  const controls = usePresentationControls({
    selectedLyricsHymn, setSelectedLyricsHymn, showChords, setShowChords,
    displayRef, isBiblePage: true,
  });
  const presenter = usePresenterBible(controls, controller);
  const { openBiblePresentation, setShowSessionPanel } = controls;
  const handled = useRef(null);
  useEffect(() => { onReady(true); return () => onReady(false); }, [onReady]);
  useEffect(() => {
    if (handled.current === request) return;
    handled.current = request;
    if (request.passage) openBiblePresentation({ ...request.passage, openDisplay: false });
    if (request.live) setShowSessionPanel(true);
  }, [request, openBiblePresentation, setShowSessionPanel]);

  return <>
    {liveHost && createPortal(<>
      <div className="flex items-center"><LiveSessionButton presenter={presenter} /></div>
      <LiveSessionPanel presenter={presenter} compact />
    </>, liveHost)}
    {presenter.showDataShow && selectedLyricsHymn && <HymnPresentation view={presenter} />}
  </>;
}

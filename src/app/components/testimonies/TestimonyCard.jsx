'use client';

import { Pin } from 'lucide-react';
import { memo, useLayoutEffect, useRef } from 'react';
import { observeNotePreview } from './fitNotePreview';
import { noteTextLanguage } from './noteContent';
import { formatNoteTime } from './noteTime';
import OfflineAvatar from '../OfflineAvatar';
import styles from './testimonies.module.css';

export default memo(function TestimonyCard({ item, onRead, index = 0, hideAuthor = false, isFeed = true, now, unread = false, measure = true }) {
  const name = item.author.Name || item.author.username || 'Friend';
  const createdAt = item.createdAt ? new Date(item.createdAt) : null;
  const showTime = createdAt && Number.isFinite(createdAt.getTime());
  const timeLabel = formatNoteTime(item.createdAt, isFeed, now);
  const body = item.body?.trim() || '';
  const title = item.title?.trim() || '';
  const preview = body
    ? (body.startsWith(title) ? body : `${title} ${body}`)
    : title;
  const language = noteTextLanguage(preview);
  const buttonRef = useRef(null);
  const fittedText = useRef(null);
  useLayoutEffect(() => {
    if (!measure && fittedText.current === preview) return;
    return observeNotePreview(buttonRef.current, { once: !measure, onFit: () => { fittedText.current = preview; } });
  }, [measure, preview]);
  return <article data-rail-note={item._id} data-profile-note={isFeed ? undefined : item._id} className={styles.miniCard} style={{ '--tilt': `${[-1.5, 1, -.8][index % 3]}deg` }}>
    <div data-note-surface data-unread={unread || undefined} className={`${styles.miniNote} ${hideAuthor ? styles.withoutAuthor : ''} ${styles[item.style] || styles.olive}`}>
      <button ref={buttonRef} type="button" className={styles.noteReadButton} aria-label={`Read testimony: ${item.title}`} onClick={event => onRead(item, event.currentTarget)}>
        <h3 dir="auto" lang={language}>{preview}</h3>
        <span className={styles.previewMeasures} aria-hidden="true">
          <span dir="auto" lang={language} data-preview-size="10">{preview}</span>
          <span dir="auto" lang={language} data-preview-size="9">{preview}</span>
        </span>
      </button>
      {!hideAuthor && <div className={styles.miniAuthor}>
        <OfflineAvatar userKey={item.author._id} remoteUrl={item.author.profilePhoto} name={name} className={styles.pinnedAvatar} />
        <span className={styles.noteAuthorName} dir="auto">{name}</span>
      </div>}
      <Pin className={`${styles.pin} ${unread ? styles.unreadPin : ''}`} strokeWidth={unread ? 2.2 : 1.8} aria-hidden="true" />
      {showTime && <time className={`${styles.noteTime} ${timeLabel === 'Just now' ? styles.justNow : ''}`} dateTime={createdAt.toISOString()} title={createdAt.toLocaleString()}>
        {timeLabel}
      </time>}
    </div>
  </article>;
});

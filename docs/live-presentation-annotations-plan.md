# Live Bible presentation annotations

Let the presenter drag a finger across specific words to highlight them and draw freehand on the current Bible slide. Joined viewers see the annotations live. Returning to a slide restores its annotations while the room is open.

## Current presentation flow

- The Bible presenter and joined display share the verse renderer. It keeps Arabic text and tashkeel intact with Noto Naskh Arabic. Keep this renderer as the source of truth for the text and its layout. [Verse renderer](../src/app/presentation/BiblePresentationVerse.jsx) · [Presenter](../src/app/hymns/HymnPresentation.jsx) · [Joined display](../src/app/presentation/display/page.jsx)
- The presenter already uses horizontal touch gestures to change slides. Annotation tools need to claim the gesture before that handler interprets it as navigation. [Presenter gestures](../src/app/hooks/usePresenter.js)
- Socket.IO already relays slide changes and sends the current room state when a viewer joins. Add annotation events and current-slide state to this connection. [Client transport](../src/app/hooks/usePresentation.js) · [Room server](../../backend/api/index.js)

## Presenter and viewer experience

| Action | Behavior |
| --- | --- |
| Open annotation tools | Tap a single pen icon in the existing presenter controls. A compact row shows **Highlight**, **Pen**, and **Undo**. Use one readable default color per tool, with labels for screen readers and Arabic and English support. |
| Highlight words | Drag over part of a verse. Even a short drag snaps to complete words. Show the selection under the finger immediately and share the highlight when the finger lifts. Keep the verse readable as ranges overlap. |
| Draw | Draw with a finger, stylus, or mouse. The presenter sees ink immediately. Viewers see the stroke appear in short batches as it is drawn. |
| Undo or clear | Undo removes the latest committed annotation on the current slide. Put **Clear slide** in the toolbar’s overflow menu. Show only the actions that apply. |
| Navigate | Turning a tool off restores ordinary swipe navigation. While a tool is active, the presenter can move between slides with the existing arrows and thumbnails. Tapping an active tool exits it. |
| Join or reconnect | Viewers receive the current slide’s committed highlights and strokes as part of room sync. Viewer controls stay focused on reading and listening. |

Keep the toolbar outside the verse. Keep its footprint fixed while toggling tools so the verse and thumbnails avoid jumping. Preserve text zoom, the waiting screen, the joined header, and the existing room pause behavior.

### Alignment across screen sizes

- **Word highlights attach to the text.** Identify a contiguous range of logical word indexes on the exact slide text. Preserve Unicode combining marks, Arabic shaping, punctuation, and source whitespace. Compute highlight rectangles on each device from DOM ranges or an equivalent verified technique that keeps the underlying text nodes intact. Recompute on slide changes and geometry changes such as zoom, font readiness, and rotation. This lets a highlighted passage wrap differently on a phone and desktop while covering the same words.
- **Pen strokes attach to the drawing area.** Store normalized coordinates in a shared, fixed-aspect annotation area and fit it inside each viewer’s slide viewport. Keep the stroke’s shape when the screen rotates or changes size. The Pen is a slide overlay. If the verse wraps differently across devices, an outline drawn around a specific word can land differently relative to the letters. Use Highlight for exact word emphasis. Text-relative stroke anchoring can be evaluated after the first version if that distinction matters in practice.

## Transport and performance

- Scope state to the room instance, deck revision, and slide ID. A new chapter or translation gets a new revision. Index ranges refer to the unchanged slide text for that revision. Keep server-side slide annotation state in memory for the room lifetime and release it when the room ends or expires. Keep personal Bible highlights and local media storage out of this flow.
- Accept edits from the admitted room controller. Check current room membership, slide identity, operation type, bounds, and payload size before accepting packets. A guessable room name or a viewer connection gives no write access. Leave current slide delivery compatible with clients that ignore annotation events.
- Give committed actions stable IDs and server revisions. Use current-slide snapshots on join, reconnect, and slide change. Discard late previews for a previous slide or canceled stroke. In-progress previews can be skipped if the network falls behind. The final committed stroke reconciles the viewer with the presenter.
- Keep pointer movement out of React state. Draw the local stroke on an overlay canvas using animation-frame updates and reuse it until the viewport or device pixel ratio changes. Batch preview points about every **80–100 ms** as a starting point. Quantize coordinates, drop nearly identical points, and simplify completed strokes. Keep buffers bounded when the app is backgrounded or the connection stalls.
- Start with limits of **256 stored points per stroke**, **32 strokes per slide**, **32 highlight ranges per slide**, and **128 KiB of annotation state per room**. Measure these values before release. Simplify long strokes before committing them. Merge overlapping highlight ranges where practical. When the room reaches a cap, give the presenter a short message and keep existing annotations intact.
- Load input and rendering code when the presentation needs it. Presentation annotations should add no requests to the main Bible reader or app startup. Record packet counts and byte totals during testing without logging verse text or stroke coordinates.

### Expected cost

Annotations use the existing Wasla backend. They add no Cloudflare Realtime audio traffic and require no new R2 objects, database writes, or paid service. Server traffic rises with the number of viewers and the bytes sent per action. For illustration, **50 strokes × 1 KB × 100 viewers ≈ 5 MB** of committed drawing payload. Preview batches, room sync, and transport framing add to that figure. Measure total bytes on the wire during the room load test before treating the example as a budget.

## Implementation steps

Proceed one step at a time. Review the acceptance checks and measurements before advancing.

1. **Baseline and interaction prototype.** Record the unmodified presentation on the Galaxy A24 and in desktop Chrome. Measure frame timing while swiping and baseline Socket.IO traffic. Prototype toolbar placement, the shared drawing area, and Arabic word hit testing. Check both mobile and desktop presentation paths and a narrow joined view. **Pass when** the toolbar placement is approved and there is a working gesture design for highlight, pen, and slide navigation without layout jumps.
2. **Add local tools to the presenter.** Implement the compact toolbar, finger dragging across words, local ink preview, Undo, and Clear slide. Give the active annotation tool ownership of the gesture only within the slide surface. Handle pointer cancel, a second finger, loss of focus, and closing or switching slides mid-stroke. Keep ordinary swipes available outside annotation mode. **Pass when** the user can annotate Arabic and English slides, Undo and Clear work, and drawing never changes slides by accident.
3. **Sync committed highlights.** Add the room-scoped Socket.IO protocol, controller validation, stable slide identity, and bounded room state. Render accepted word ranges in the joined display. Include the current slide’s state in the initial sync and after navigation. **Pass when** two viewers, a late joiner, and a reconnecting viewer all see the same highlights, including after undo, clear, and chapter or translation changes.
4. **Sync freehand ink.** Add batched previews, final stroke reconciliation, and redraw from committed state. Verify that dropped previews heal on commit and that stale batches cannot reappear after a clear or slide change. Keep the canvas lifecycle tied to the presentation. **Pass when** viewers see smooth streaming ink, consistently see completed strokes, and the same shape fits portrait and landscape drawing areas.
5. **Measure and release.** Test on the Galaxy A24 Android WebView, iOS Safari or WebView, and desktop Chrome. Exercise Arabic with tashkeel, English, mixed-direction text, differing line wraps and zoom levels, slow links, rapid slide changes, late joins, and old clients. Simulate rooms with **25 and 100 viewers** and compare frame timing, packet sizes, server CPU and memory, and reconnect cost with the baseline. **Initial targets** are local ink visible by the next rendered frame under normal load, no sustained frame-rate drop while drawing on the A24, and viewer preview under **250 ms p95** on a stable connection. Record observed results and revise the limits if needed. Deploy the backend before shipping the web and OTA clients, then document the verified behavior in an implementation report.

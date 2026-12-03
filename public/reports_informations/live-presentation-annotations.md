# Live Bible presentation annotations

Open the pencil button in a Bible presentation to show **Highlight words**, **Draw**, and **Undo**. The overflow menu clears the current slide. The toolbar opens over the existing controls so it takes no extra room. Arabic and English use the same controls. The active tool owns touches inside the slide surface, and turning it off restores the existing slide swipe. Navigation controls remain usable in either mode.

## Rendering and room behavior

- The presenter and joined display render each Bible verse on the same 480 × 360 logical slide with a fixed text width and font size. Longer text scales down inside that slide to fit. Each screen fits the entire slide, and zoom scales the full slide, including the verse and any marks.
- Word highlights use a rounded translucent blue fill covering the spaces between selected words. The presenter sees the fill extend or retract with the finger. On release, the selected word indexes are shared with viewers.
- Start on an existing highlight and drag against the direction it was drawn to erase words as the finger passes them. Releasing commits the removal and updates the joined displays.
- Freehand ink uses normalized points relative to that same slide. When the presenter first uses the pen on a live slide, the host sends the measured positions of the words and their spaces. The room keeps that layout in memory and includes it in snapshots for late joiners. This preserves the presenter's line breaks even when browser text measurement differs.
- A faint outline shows the presenter’s drawable area between the verse label and slide controls. In the joined view, ink spans the space below the logo and chapter reference and above the bottom controls. Points over the verse keep their shared slide coordinates. Points outside the verse frame are mapped proportionally through each blank margin, so the edge of the presenter’s area reaches the edge of the joined area at normal zoom. The presenter declares the allowed margin through the existing room event before sending a stroke that uses it. Incoming ink keeps the viewer’s zoom and position steady.
- On mobile, the Bible slide controls overlay the presentation. Opening them clips ink and pen input above the arrow row while the verse and stroke coordinates stay in place. Closing the controls restores the full drawing area and reveals any ink behind them. While a finger stays down, ink is constrained to the boundary and the same stroke continues when the finger moves back inside.
- The presenter draws immediately in a preview canvas. Preview batches go out about every 90 ms, and the committed stroke arrives reliably with up to 256 points. Viewers draw from reliable commits even when some preview packets are dropped. Cancel, slide navigation, and revision checks discard obsolete previews. The overlay limits its backing resolution and does no work on the main Bible reader.
- A signed-in room owner can share annotations. A presentation without a live room keeps annotations in the presenter view for its lifetime. Shared marks stay in room memory and follow the same deck and slide on rejoin. Changing the deck clears its marks. The server releases marks when the room ends, its allowance expires, or there has been no admitted controller for 15 minutes. Viewers receive a snapshot on join or slide changes and small deltas for subsequent edits.
- Limits start at 32 highlights and 32 strokes per slide, 256 annotated slides, and 128 KiB of serialized room marks. Authorization, word indexes, point coordinates, deck revision, and slide identity are verified before an edit is broadcast. Ordinary slide and Cloudflare audio events still work for clients that lack annotation support.

## Local verification

Chromium and WebKit presenter tests exercised dragging across Arabic words, preview ink, undo, clear, and staying on the active slide. The wide desktop presenter also passed the highlight and drawing checks. A mobile touch test drew a circle around an Arabic word and confirmed that joined Chromium and WebKit viewers received it over the same word. The Chromium viewer also passed after resizing and zooming. The joined-display tests checked replay from a committed snapshot, a missing preview batch, and stale drawing packets after a newer revision. The server tests covered viewer write rejection, invalid layout and drawing bounds, repeat commits, changing slides and decks, room expiry, late joins, and reconnect.

The initial implementation ran on the Galaxy A24 in Chrome with synthetic Arabic verses and touch input. Highlighting committed successfully, three pen drags stayed on the current slide, and normal swipe navigation returned after the pen was turned off. The browser recorded a 16.7 ms p95 animation-frame interval over 113 frames. The three measurements from pointer down to the first canvas stroke call were 33.2 ms, 0.7 ms, and 1.0 ms. This short run measured browser frames and canvas calls. It did not measure when the pixels appeared on screen.

The Socket.IO load fixture used real loopback WebSockets in a single Node process. The sample had one slide-change message, one 15-point preview batch, and one 48-point stroke commit at each load level. Counts are outgoing Socket.IO message bytes received by the viewers and exclude WebSocket, TLS, and IP overhead.

The four-word layout fixture added one 160-byte broadcast per viewer, or 16,000 bytes across 100 viewers. Longer verses use more layout bytes. The room includes the saved layout in later snapshots and sends no layout data with each preview batch or stroke commit.

| Viewers | Slide change | Preview | Stroke commit | Time to last local commit receipt |
| ---: | ---: | ---: | ---: | ---: |
| 25 | 2,325 B | 6,075 B | 13,225 B | 6.4 ms |
| 100 | 9,300 B | 24,400 B | 53,000 B | 6.9 ms |

The process used about 31 ms and 16 ms of combined fixture CPU at those load levels. Heap usage grew by about 0.9 MB and 1.9 MB during the short samples. The figures include the test clients and their allocations. They are single-run diagnostics and do not establish production CPU use, long-running memory use, or WAN latency. Annotation traffic goes through the existing Socket.IO backend and uses no additional Cloudflare audio traffic, R2 storage, or database writes.

## Release verification

Desktop WebKit with a mobile viewport covered the WebKit path. Native Android WebView, physical iOS, input-to-display timing, and WAN preview p95 need release verification. Deploy the backend that stores the presenter layout before releasing the web and OTA clients. Both presenter and viewer need the shared-layout client to align across browsers.

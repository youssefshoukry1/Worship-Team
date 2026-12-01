# Swipe performance and tab rendering

Code review of Wasla frontend v2.0.32, December 1, 2026. Covers Pray, Bible, Friends, and Profile on the touch pager. The implementation can ship in independent steps.

## What the current code tells us

The previous A24 comparison reduced an isolated cold Friends slide request from 322 ms to 63 ms and Profile from 340 ms to 128 ms. The updated test build still reached Profile on the third swipe in only one of three cold bursts. Those measurements ended when JavaScript requested the slide. They leave time spent drawing frames and committing the route unaccounted for. [Previous device measurements](cold-start-tab-rendering-plan.md#friends-and-profile-implementation-and-a24-verification)

| Priority | Code finding | What it can explain |
| --- | --- | --- |
| High | The pager keeps the swipe session occupied through destination readiness, CSS settle, service-worker availability, and Next.js route commit. A new gesture is rejected while the session exists. The bottom bar can already show the destination during this interval. | A faster page can still miss a deliberate second swipe. Log the input rejection and route commit before changing gesture sensitivity. [Pager](../src/app/components/PrimaryTabPager.jsx#L195) · [Bottom-bar navigation](../src/app/hooks/useTabNavigation.js) |
| High | Readiness is inferred from a subtree query for any preview marker or alert. Friends marks its heading only when the selected people list is ready, and the Profile error branch has neither signal. Cold release also unlocks the shared background-work gate before mounting the destination as active. | A usable screen can wait for unrelated data or the 1.2-second fallback. Deferred parsing, updates from other tabs, and destination effects can compete with the first frame. The amount of contention needs measurement. [Pager](../src/app/components/PrimaryTabPager.jsx#L195) · [Friends](../src/app/friends/page.jsx#L261) · [Profile error](../src/app/normal_UserProfile/page.jsx#L868) · [Work gate](../src/app/utils/navigationWork.js) |
| High on large histories | Pray already windows journal and Circle rows. The page still reconciles the local snapshot, deduplicates, partitions and derives unread and delete state from the history. The journal and Circle therefore have bounded DOM but work that can scale with the full loaded index. | A large index, a save or a sync batch can make the first journal update or a return transition heavier while the visible row count stays small. [Pray selectors](../src/app/pray/page.jsx#L194) · [Storage publication](../src/app/utils/prayRecordings.js#L145) |
| Medium | Bible mounts through the hymn presenter hook. The reader owns chapter rendering and interactive tools in one large component. Continuous mode maps the entire current chapter in the reader render. | Optional features increase the code the tab has to evaluate, and unrelated state changes can rebuild the chapter. Offline chapter reads already exist, and the previous partial-chapter experiment failed to improve the handoff. [Bible entry](../src/app/bible_form/page.jsx) · [Presenter](../src/app/hooks/usePresenter.js) · [Continuous renderer](../src/app/bible_form/BibleReader.jsx#L1283) |
| Medium | Friends assembles people lists, optimistic changes, search and notification routing in one component. Disabled people hooks still subscribe and install listeners. The global testimony provider starts socket and directory work independently of the active tab. The feed maps loaded notes into cards. | Store changes can reach retained views, and background work can overlap the first few swipes. Requests are already paginated and My Friends search is already local. [Friends page](../src/app/friends/page.jsx#L42) · [People hook](../src/app/utils/usePeoplePage.js) · [Shared provider](../src/app/components/testimonies/TestimonyFeedProvider.jsx) |
| Medium | Profile combines its default menu, public profiles, settings, annotation lists and photo editing in one route module. The cropper and animation library are statically imported. The menu creates both annotation collection stores, although collection loads are already gated to their screens. The profile note rail measures and observes its layout even as a retained neighbor. | The first menu mount pays for optional modules and can trigger work tied to dormant views. [Profile entry](../src/app/normal_UserProfile/page.jsx#L3) · [Annotation lifecycle](../src/app/normal_UserProfile/page.jsx#L292) · [Note rail](../src/app/components/testimonies/NoteRailCards.jsx) |

## Step 1 — Map ownership and establish a baseline

- Trace one tap and one swipe through gesture recognition, destination module resolution, first stable layout, first presented frame, settle, route commit, and next accepted input. Record the reason an input is rejected. Inspect a cold burst in each direction and repeat after warming the tabs. Use the same swipe coordinates and cadence on the A24 and distinguish native WebView from Chrome.
- Capture route reloads and worker waits separately from JavaScript, layout and paint. The existing worker helper can wait up to four seconds before document fallback. Include a cold run immediately after launch, an offline run with cached data, and a large-history or large-directory fixture. Record launch-to-splash-removal and launch-to-first-accepted prayer input.
- Inventory the code downloaded, evaluated and mounted for each tab plus the effects and observers attached by its neighbors. Use the trace to rank work. The deliverable is a short table showing where the slow runs spend time and which module or lifecycle owns each interval.

### Step 1 results — December 1, 2026

Eight process-cold launches ran on the Galaxy A24 in a separate release-mode WebView APK with the current pager and an isolated synthetic account. The three cold outward bursts began around half a second after the splash and attempted Pray → Bible → Friends → Profile. Two additional launches opened Profile by tap first and attempted the reverse sequence. Android injected 90 ms swipes at the same screen coordinates with a 320 ms pause between commands. Command and event timing varied, so the trace records the actual gesture events.

| Interval or scenario | Result on the A24 | Code to inspect first |
| --- | --- | --- |
| Cold successful swipe, release to slide request | Bible 109–120 ms across two accepted cold releases. Friends 41–78 ms across four. Profile 27 ms twice, plus one 1,203 ms fallback. | Shared imports and destination readiness in the pager. |
| Ready swipe, release to slide request | 0–1 ms in the observed commits. | The ready visual path can respond immediately. |
| Slide request to route push | Usually 160–178 ms. One cold Bible slide took 422 ms before push, with a long task overlapping the start. | Settle duration depends on remaining distance and velocity. The cold path resets travel to zero, so an accepted cold swipe can still spend the full distance settling. |
| Worker check, then route push to active panel | All 24 worker checks returned control in 0–1 ms. After push, successful swipes took 28–80 ms to change the active panel. The trace showed no document fallback. | The pager keeps the gesture session occupied through route commit, even with a ready worker. |
| Missed rapid inputs | All 3 first outward bursts stopped short of Profile. A later outward burst reached Profile in 2 of 3 runs. The reverse sequence reached Pray in 1 of 2 runs. Two attempted inputs were rejected during settle in cold-launch runs, plus one in a reverse test. Two more were rejected while waiting for Profile readiness. Several other touches failed to qualify as commits or never reached the pager; their causes are unresolved. | Rejection spans distinct phases: the touch recognizer, settle and readiness. Measure these independently when changing the pager. |
| Cold Friends tap | 107 ms from tap to active panel, 123 ms to module resolution, and 404 ms to the active page effect. | The router can select a destination before that destination mounts. Route selection alone is an incomplete responsiveness metric. |
| Startup | Native splash removal median 917 ms across eight launches, range 773–988 ms. One typing trial accepted its character at 1,656 ms from launch, including the scripted 350 ms pause after tapping. | Preserve the native handoff and measure first input separately. |

The Profile fallback fired with no ready marker present, while the module had already resolved. That confirms the readiness dependency on the synthetic account. Its frequency on signed-in production sessions is still unknown. The browser-frame proxy, measured with two animation callbacks after the slide request, ranged from 8 to 66 ms. It does not measure the first frame shown by Android’s compositor.

A separate desktop Chromium replay of the trusted Friends → Profile drag used mocked API and native bridge responses. That single trace recorded 11.18 ms total style recalculation, 0.27 ms layout and 3.55 ms paint on the measured timeline. The 2,000-prayer fixture traversed all rows with at most 22 mounted at once, and the cached offline reply test passed. These checks cover rendering and data behavior. Same-phone Chrome and a precise first-presented-frame timing are still pending. Automatic approval blocked launching the local fixture in Android Chrome.

#### Import and mount inventory

Sizes are uncompressed files listed by each dynamic import in the reviewed export. They can include shared chunks already in memory and omit subsequent imports. They are an inventory for tracing and splitting code, not measurements of download or JavaScript execution time.

| Tab | Direct import files | First entry and retained work to audit |
| --- | --- | --- |
| Pray | 3 JS files, 171.0 KiB | Composer and prayer session. After the splash signal, the history subscription, local index, repair and profile refresh can overlap the first swipe. Journal measurement is active-only. |
| Bible | 4 JS files, 200.6 KiB; 1 CSS file, 0.6 KiB | Reader, cached chapter initialization, presenter hook and linked tools. Activation opens the selected translation index and enables reader effects. |
| Friends | 3 JS files, 94.8 KiB; 1 CSS file, 37.2 KiB | Note rail, request and suggestion hooks, directory and search subscriptions, and notification routing. The testimony provider runs its connection and directory sync at session scope. |
| Profile | 4 JS files, 214.2 KiB; 2 CSS files, 41.8 KiB | Summary, note rail, annotation collection stores and statically imported editing tools. Profile rail observers can attach while the tab is a neighbor. |

**Step 2 order.** Fix the readiness signal and separate visual readiness from activation first. Then review the interval between the end of motion and route commit, along with the cold path that starts its settle at full distance. Use the recorded input reasons to decide whether a queued swipe is warranted. Keep asset splitting and page-specific work in their respective steps.

## Step 2 — Give the pager one navigation lifecycle

- Make gesture, settle, route commit and cancellation explicit phases with one owner for the current intent. Keep the touch recognizer and CSS motion. Reconcile the pager and bottom bar so taps, swipes, Back and deep links agree on the displayed tab and stale imports or pushes cannot win later.
- Give each tab an explicit signal for a committed, usable surface. Include cached, empty and error states. Use the page’s existing stable layout for data that arrives later. Reserve the deadline for a failed handoff and keep route fallback separate from content readiness.
- Separate a prepared visual surface from page activation. During a swipe, serve the cached state needed for the incoming frame. Start ordinary refresh, pagination and measurements at the appropriate visible or committed phase. Give the transition a way to release its own work without waking every deferred task into the same frame.
- If the trace still shows valid input arriving during route or settle work, prototype a single queued swipe intent after a completed gesture. Resolve it from the tab that actually commits and clear it on cancellation, tab tap, Back or unmount. Compare both directions before adopting it.
- Acceptance uses the existing gesture feel and settings Back behavior, correct URL and tab highlight, no duplicate pushes, and no missed deliberate swipe attributable to a readiness wait at the recorded cadence.

### Step 2 implementation and verification

The pager now distinguishes dragging, waiting for a usable tab surface, settling, waiting for the navigation worker, and committing the route. It uses tab-specific markers for readiness and enables active-page effects only when the route commits. One completed follow-up can wait behind a settling or routing swipe. It runs from the tab that actually commits. A competing tap, Back, resize or unmount clears it. Gesture recognition and the settle curve use the existing implementation.

| Galaxy A24 sequence | Before | After |
| --- | --- | --- |
| Original 90 ms flicks with a 320 ms pause, cold Pray → Profile | 0 of 3 full sequences | 0 of 3 full sequences |
| Original flicks, reverse from Profile opened by tap | 1 of 2 reached Pray | 2 of 2 reached Pray |
| 140 ms drags covering approximately 76% of screen width with a 120 ms pause, cold Pray → Profile | 0 of 2 reached Profile | 2 of 2 reached Profile |
| Same longer drags, reverse from Profile opened by tap | 0 of 2 reached Pray | 2 of 2 reached Pray |

The longer-input control captured baseline rejections while settling or committing. The browser regression also holds the first route before commit and checks that a second completed gesture produces exactly the next history entry. The physical results cover isolated release-mode WebView builds with synthetic data. The shorter flick sequence still needs investigation. Its travel is below the slow-drag threshold after the 16 px allowance, so it depends on recent movement velocity.

In the eight-launch check, median splash removal was 917 ms before and 941 ms after. The first synthetic character was accepted at 1,656 ms in both runs with the same scripted pause. This is a startup guard sample with timing variation between batches. It cannot establish startup parity.

## Step 3 — Make Pray history independent of the composer

- Keep the composer and session state on the immediate launch path. Move history subscriptions, legacy repair, derived list data and Circle orchestration behind a clear history boundary. Move repeated full-list derivations into a shared snapshot selector as justified by the trace, preserving stable row identity. Limit Circle-specific sorting and projection to its selected view and the shared badge or notification data it actually needs.
- Retain the existing journal window and Circle’s focused reply behavior. Verify the snapshot cache before proposing a storage rewrite. If parsing a large index remains the dominant cost, design a separate migration for the native index and web localforage format.
- Acceptance covers first keystroke, cached journal return without flashing, reading position, offline drafts and recording, sharing, notifications, exact reply/read state, and acknowledgement after durable delivery. [Pray page rules](../src/app/pray/README.md)

### Step 3 implementation and verification

The Pray shell mounts the composer and privacy settings immediately. The history controller owns its storage subscription, projections, profile lookup, repair, and sync. The native handoff gates ordinary history work. An explicit notification can mount the controller earlier. An early save still persists through the existing action service and appears once when history mounts. Manual backup reads the history only when invoked. [Pray ownership guide](../src/app/pray/README.md)

Each history update builds one ID index and derives journal rows, Circle classifications, unread state, and delete candidates in a single pass over unique entries. The current snapshot preserves the canonical row references when no pending action needs to be merged. Circle sorting remains scoped to the selected view. Full-index decoding and the existing native and browser storage formats remain available for a separate performance study.

On the Galaxy A24, each isolated release-mode build ran five process-cold passive launches and two typing trials. Median native cover removal was 1,027 ms before and 1,158 ms after. Median launch to active Pray DOM was 1,315 ms and 1,341 ms. Both typing trials accepted the character on both builds. The updated trials took 1,745–1,956 ms from launch, compared with 2,106–2,593 ms before, including the scripted input delay. The small, sequential batches leave startup parity unresolved.

The browser checks verified saving before the native handoff and returning from Bible with cached cards and the draft preserved. The 2,000-prayer traversal reached every entry with at most 22 cards mounted. The delivery retry fixture now opens Circle after reload, where ordinary delivery is scheduled.

## Step 4 — Make Bible a reader-first entry

- Separate the chapter controller and viewport from hymn presentation, comparison, AI and settings. Load optional features when opened by their existing entry points. Narrow subscriptions so search text, dialogs and unrelated settings leave the chapter alone. Keep chapter layout derived from verses and the annotation or typography inputs it actually uses.
- Keep the current translation and chapter cache as the first render input. Review synchronous cache decoding separately from chapter DOM work. Verify the reader with a short and a long chapter, continuous and vertical modes, offline chapter changes, selection, notes, highlights and restored scroll. Include the hymn presentation entry in regression coverage.

### Step 4 implementation and verification

- The Bible tab owns the reader controller. Data Show and Live Session load their presentation code on first use and reuse the open passage. The reader does no live-room check during ordinary reading. Hymns still opens presentation through its own entry.
- The chapter viewport receives verse text, annotations, typography, selection and stable action handlers. Settings controls mount on first open. Compare and AI response rendering load on demand. Settings stays above the verse action panel so Select All and Deselect All can both be used from Settings.
- The first render reads the position and one matching cached chapter. Subsequent reads use the active translation’s chapter index. When IndexedDB confirms the same verse data, the reader keeps the rendered chapter. This avoids remapping the verses during the handoff from the synchronous cache.
- The direct Bible tab’s route-specific JavaScript fell from about 200 KiB to 122 KiB uncompressed in the Step 3 and Step 4 exports. These are bundle sizes. Swipe feel and splash duration require a device timing run.
- The production export, 34 unit checks and 36 targeted browser checks passed. Chromium and WebKit covered reader layout, scroll restoration, typography, selection, comparison, AI and presentation. The tests also covered local chapter reads during navigation and offline annotation persistence. Three broader search fixtures expect an unavailable translation to stay selected. The previous build reproduced the AVD fallback on the representative test. Search fallback behavior is outside this step.

## Step 5 — Narrow Friends updates to the visible section

- Split the note rail, request lists, My Friends, search, and notification targeting into components with clear owners. Attach visible-section work to the selected section. Keep session-level push invalidation and directory deltas alive while defining one owner for each refresh. Use narrower snapshot subscriptions for the bottom-nav dot and inactive view consumers.
- Keep local search and all existing cursor contracts. Check large directories for full-list work on delta publication and large feeds for offscreen card and avatar cost. Window the feed only if loaded cards dominate, reusing the rail behavior where it fits. Preserve note expiry, deletion, unread pins, optimistic actions, notification targets and offline search. [Friends system report](../public/reports_informations/friends-system.md)

### Step 5 implementation and verification

- Friends renders Requests, Sent and My Friends through separate sections. Discovery owns its debounce and online results. Summary refresh and notification targeting have their own hooks. Request rows and avatar prefetch follow the selected section. Suggestions and discovery can check the directory membership index without building the full friend list.
- The authenticated session invalidates people caches before notifying active readers to refresh. A loaded directory keeps its normalized search index and materializes sorted rows on demand. A synthetic 10,000-person sync made zero full-list sorts in the background and one shared sort on the first list read. Active local text searches still scan the saved index. Cursor and persistence contracts stay the same.
- The bottom-nav indicator subscribes to the unread boolean. The visible Friends note board subscribes to the feed. Feeds above 12 loaded notes reuse the Profile rail window, including offscreen spacing, focus retention and the reading anchor. In mobile Chromium and WebKit, a 100-note fixture mounted six cards initially and could open the last note after scrolling.
- The production build, targeted lint, 60 unit checks and 35 browser checks passed. Browser coverage includes offline directory search, paginated requests, optimistic actions, cached and deep notification targets, expiry, reconnect deletion, unread pins, the author reaction notification, swipe traversal and the direct Pray startup frame. This pass used a production export and synthetic accounts. Galaxy A24 startup and swipe timing were not measured.

## Step 6 — Make the Profile menu independent of settings and editing

- Give the owner menu, visitor profile, Bible collections, and photo editor clear entry boundaries. Load cropper and edit code on entry to editing. Create and subscribe to the selected Bible collection inside its view. Keep counts on the summary path. Verify and remove unused helpers such as `SummaryCard` and `ListPanel` during extraction.
- Keep the menu geometry and note text stable on the first frame. Pause note rail measurements on retained neighbors and restore the anchor when active. Include cached, offline and error states, return-to-settings scroll, photo edit, public profile access and paginated annotations in the checks.

### Step 6 implementation and verification

- The owner menu and visitor profile use separate data paths. The owner menu renders its cached summary and keeps its Bible counts separate from records. The visitor view reads the authorized social profile and owns friendship controls. Social note updates only change the owner header when its friend count changes.
- Bible settings, Bible records, profile identity editing and the photo cropper load from their existing entry points. Only the requested annotation collection is created and subscribed to. Previously visited collections retain their pages and anchor for the signed-in session. Summary counts still reconcile with the annotation journal.
- The Profile note rail stops measuring while retained offscreen. A newly mounted note fits its text once for the preview. Returning to Profile resumes measurement and restores the horizontal anchor. Photo previews and uploads remain owned by the authenticated session through navigation.
- The Profile scripts absent from the direct Pray entry totalled 157.0 KiB in the retained Step 3 export and 101.7 KiB in the Step 6 export. The Profile-only stylesheet total fell from 41.8 KiB to 32.6 KiB. These are uncompressed asset sizes. Browser checks confirmed that the menu does not request the cropper or Bible records bundle.
- The production export, targeted lint, 24 unit checks and 45 browser checks passed. Browser coverage includes first-frame geometry, offline records and archive reuse, pagination, visitor access, identity and photo editing, and Back to the same settings-menu position. Physical Galaxy A24 timings remain for the combined verification.

## Step 7 — Verify the combined result and leave a maintenance guide

- Compare each step against the same baseline before stacking more changes. Review frame timing on warm swipes too. The Android pager already suppresses common backdrop blur during movement. Change paint-heavy surfaces only where traces show them contributing, and check the Bible scrollbar and tab scroll positions for layout shifts.
- Require repeatable navigation through all four tabs in both directions at the recorded cadence, stable first frames, and no repeatable splash or first-typing regression. Check mixed taps and swipes, cancellation, offline and reconnect, account switches, and memory after repeated round trips. Run existing Chromium and WebKit checks and record physical-device coverage separately.
- Update the swipe report with the lifecycle, file ownership, cached-versus-live render rules, measured results and rollback points. Keep commits independent so a page-specific change can be reverted without losing the other fixes. [Swipe navigation report](../public/reports_informations/swipe-navigation.md)

### Step 7 combined verification

The Galaxy A24 ran the retained pre-study baseline and the combined frontend in the same isolated release-mode diagnostic shell. The install order was baseline, combined, combined, baseline. Each build ran ten process-cold launches. The synthetic account and test coordinates were shared. Each sequence attempted three adjacent moves. The cold forward sequences began about 475 ms after the native cover cleared. Cold reverse started from Profile after a tap from Pray.

| Galaxy A24 outcome | Baseline | Combined |
| --- | ---: | ---: |
| Median native cover removal | 996 ms | 957 ms |
| Cold forward, 140 ms drags with 120 ms command pauses | 0/2 reached Profile | 2/2 reached Profile |
| Cold reverse, same drags | 0/2 reached Pray | 2/2 reached Pray |
| Cold forward, 90 ms flicks with 320 ms command pauses | 1/2 reached Profile | 2/2 reached Profile |
| Warm drags, both directions | 8/8 completed | 8/8 completed |
| Warm flicks, both directions | 4/4 completed | 2/4 completed |
| Warm drag WebView frame gaps above 25 ms | 59/554 (10.6%) | 67/543 (12.3%) |
| Reported first character across eight scripted typing attempts per build | 7/8 | 6/8 |
| Median launch to first character among successful attempts | 2,014 ms | 1,721 ms |

The 140 ms drag used 820 physical pixels of horizontal travel and the 90 ms flick used 650. Android input delivery varied. Both combined warm flick sequences that stopped early had three eligible touch starts and two observed releases. A touch-cancellation trace is needed to identify the cause. Frame gaps here come from WebView animation callbacks. Measuring displayed frames requires an Android compositor trace. The samples show improved cold traversal at this cadence, with warm pacing and flick reliability still open.

The typing sample includes a second baseline–combined–combined–baseline run with three typing attempts per block. The script tapped the editor after cover removal and waited 350 ms before injecting the character. All three missing input markers also lacked the expected touch marker in the editor region. The successful-attempt median leaves first-input reliability unresolved.

The 358 unit checks and 109 targeted browser checks covered all four tabs, competing navigation intents, cancellation, independent scroll offsets, the Bible viewport and selection sheet, settings Back, offline restore, reconnect and account switching. The large Prayer fixture traversed all 2,000 entries with at most 22 cards mounted. The offline repeated-navigation test kept at most three mounted tab panels and its post-collection JS heap samples ranged from 8.2 to 8.7 MiB in desktop Chromium. A separate trusted-touch replay on the combined Chromium export completed 18/18 warm sequences in the same document. Its post-collection heap samples ranged from 7.9 to 8.5 MiB. Browser memory timings apply to the desktop fixture. Physical coverage applies to the Android WebView diagnostic app. Step 7 changes are confined to regression fixtures and documentation.

# Rapid tab swipes after a cold launch

Status on 1 December 2026 — The two initial scheduling candidates were rejected. The resolved Bible entry is implemented and measured on the Galaxy A24. Friends and Profile remain outside this change. The comparison target is the behavior observed on the Galaxy A24. WhatsApp’s internal rendering strategy is unknown.

**Goal.** Starting as soon as Pray appears, three forward swipes should reach Profile and three reverse swipes should return to Pray. Each accepted swipe should show the corresponding content and bottom-tab selection. Preserve the existing finger tracking, release thresholds, easing, settle duration, direct tab taps and per-tab scroll positions.

**Baseline.** In both cold Wasla trials, the third forward swipe left the user on Friends. Both warm repeats reached Profile. The unlocked WhatsApp cold run completed all six transitions. The [swipe-navigation report](../public/reports_informations/swipe-navigation.md) records the original implementation and rollback revision.

### Step 1 — Locate the missed swipe

Use a release-equivalent A24 build and the same account, saved chapter and navigation state. Start from a stopped process with app data intact. Repeat the recorded 90 ms swipes with 320 ms pauses, then repeat warm. Align the recording with the first visible Pray frame. Capture swipe start, recognizer availability, destination preview readiness, release, bottom-tab selection, first destination frame, route commit and session cleanup. Use temporary local instrumentation only where the recording cannot distinguish those events. Measure splash-to-Pray and first accepted editor input separately.

Identify which gesture was missed and what was still running at that instant. If the pager listener was late, prioritize its existing startup dependencies. If a ready page was waiting on route commit, investigate that delay. Proceed to earlier preview preparation when the trace shows a cold destination on the critical path.

#### Step 1 results

Another recording of the installed release captured only Pray → Bible → Pray on the bottom navigation during the cold six-swipe sequence. The warm repeat also missed tabs. The release exposes no WebView inspection socket. To resolve event ordering, a separate release-mode APK on the same phone used the existing synthetic startup fixture and buffered JavaScript timestamps. It ran three cold swipe sequences with warm repeats, plus two separate cold editor trials. The test package was removed afterward. Fixture data differs from the signed-in account.

| Cold trace | Destination | Release to start of slide | Slide duration requested | Route push to session cleanup | Next gesture |
| --- | --- | ---: | ---: | ---: | --- |
| 1 | Bible | 1,282 ms | 160 ms | 21 ms | Next forward gesture arrived during the preview wait |
| 2 | Bible | 342 ms | 160 ms | 27 ms | Next forward gesture arrived during the slide |
| 3 | Friends, after a ready Bible | 324 ms | 175 ms | 32 ms | Third forward gesture arrived during the slide |

In trace 3 the ready Bible started sliding 1 ms after release. The next destination, Friends, was cold. At each missed gesture listed above the recognizer ran and found the previous session active. The slide start marker measures the JavaScript transform request. Actual frame presentation was not instrumented. The longest sample includes the pager’s fallback window and any main-thread scheduling delay. These traces do not separate module loading, mounting and chapter reads within the preview wait.

The swipe listener was installed 214–290 ms after native cover removal across the three gesture runs. A gesture begun immediately at the splash handoff can therefore encounter a separate readiness gap. In the two editor trials, the cover came off 913 and 923 ms after the launch measurement began. The live editor appeared 226 and 175 ms later, respectively. Both first test characters were accepted, 744 and 879 ms after cover removal, including test-driver waits.

**Decision.** Proceed with the narrowly scoped Bible preview pilot. Measure release to first motion and first editor input against this baseline. Friends is the next candidate if its preview wait persists. The route handoff and gesture thresholds are lower priority for the reproduced misses. The trace does not establish the cause of every missed gesture on the installed release.

### Step 2 — Pilot Pray to Bible

After the live Pray UI accepts input, give the existing Bible module loader the first available idle opportunity. Start with module preparation alone. Measure whether it makes Bible’s existing preview-ready marker appear sooner. If mounting or reading the chapter dominates, trial preparing just the visible portion of the last-opened chapter from local storage. Preserve the existing loading and offline states. Keep work out of active drags, yield to input, and cancel pending work when the user leaves. Check that opening Pray alone adds no Bible network refresh or full-translation read.

#### Step 2 results

The pilot used a separate release-mode test package with synthetic sign-in on the same phone. The baseline and candidate ran in the same binary, alternating across process-cold launches. Each comparison used three swipe launches and three separate first-character launches per arm. Both candidates waited for the native launch handoff, a mounted Pray editor and idle time. They reused the existing Bible module and inactive reader, whose last-chapter cache is matched by translation, book and chapter. No additional translation download or storage migration was introduced.

| Candidate and swipe timing after cover removal | Release to slide request, median (baseline → candidate) | Launch to cover removal, median (baseline → candidate) |
| --- | ---: | ---: |
| Warm the module only, swipe scheduled at 850 ms | 0 → 1 ms | 1,049 → 1,103 ms |
| Prepare the existing inactive reader earlier, swipe scheduled at 475 ms | 342 → 358 ms | 1,075 → 1,168 ms |

All twelve first-character trials across the two comparisons accepted the test character. In the earlier-swipe comparison, cover removal to first accepted character was 789 ms versus 873 ms median, including test-driver time. The candidate work was gated after handoff. The difference in splash measurements from this small sample cannot establish a causal slowdown. The earlier-swipe candidate reached the idle preparation call before the gesture in only one of its three swipe runs.

**Decision.** Restore the original pager. Neither candidate improved the targeted wait. Before another scheduling change, break the interval from opening Bible to its preview-ready marker into module resolution, React mount/commit and chapter availability. For each future step compare process launch to native cover removal, first editor input and the swipe itself on the same phone. Keep a candidate only when its benefit survives that comparison.

#### Follow-up timing breakdown on the A24

The baseline pager was instrumented only in a temporary release-mode APK with synthetic sign-in. Six process-cold launches used the same 90 ms swipe scheduled 475 ms after native cover removal. The first launch also had fresh app storage. The last three swipe trials each committed a cached 31-verse chapter. Times below are milliseconds from the recognized finger release. A negative value means the event happened before release.

| Event | Cached run 1 | Cached run 2 | Cached run 3 |
| --- | ---: | ---: | ---: |
| Bible module resolved | −59 | −47 | −18 |
| First reader render attempt | 23 | 22 | 22 |
| Cached verses committed to the DOM | 308 | 314 | 306 |
| Pager requested slide | 348 | 354 | 342 |
| Chapter storage read began | 424 | 432 | 421 |

The dominant interval was 284–292 ms from first render attempt to DOM commit. Several render attempts occurred in each run. This measures elapsed time, including scheduling, rather than continuous CPU usage. Two recordings showed the incoming panel marker 396 and 414 ms after the release marker first appeared on screen. The visual measurements include frame sampling.

The other launches differed. On fresh storage the pager reached its fallback at 1,203 ms after release while the translation index was still opening. In one run no release was recognized. In another the slide started after 317 ms with an empty ready container before the verses appeared. Two separate first-input checks removed the splash at 934 and 931 ms from launch and both accepted the first character. These diagnostic runs do not measure the signed-in account or establish timings on iOS.

**Next experiment.** Test whether the first visible portion of the matching cached chapter can commit cheaply on navigation, then render the remaining verses with the reader's existing scroll, selection and accessibility behavior. Compare that first commit against the same baseline. Keep splash work, gesture recognition and settle timing outside the experiment. Investigate fresh-storage index initialization separately.

#### Partial-chapter preview trial

On the A24, a temporary release-mode binary compared the existing 31-verse chapter with a preview capped at 12 verses until the Bible route opened. Both used the same synthetic account, chapter cache and pager. A saved scroll position bypassed the cap. The reduced preview expanded to all 31 verses on route activation in every comparable candidate run.

Across 17 process-cold swipe attempts, five satisfied all three comparison conditions: the pager accepted the swipe while its destination was cold, the cached 31-verse chapter committed before the slide, and both timestamps were captured. Release to slide request took **343 and 354 ms** with the full chapter and **340, 341 and 355 ms** with the reduced preview. Other attempts included a fresh or empty cache, a ready destination, or no recognized release. This small sample showed overlapping timings. Six separate editor trials accepted the first character. Median launch-to-cover-removal in those input trials was 1,005 ms for the baseline and 983 ms for the candidate.

**Decision.** Keep full-chapter rendering. The partial preview did not resolve the delay and would add a second render when opening the page. A future diagnostic could isolate the pager's React Suspense fallback and retry timing before changing the reader again.

#### Resolved Bible module and Suspense trial

On the same A24, both arms ran in a separate release-mode package, using the full cached 31-verse chapter, the same import schedule and the original swipe animation. For the controlled comparison the harness let the normal import finish, held the neighbor unmounted, then injected one physical-screen swipe through Android. The baseline first mounted the reader through React.lazy. The candidate rendered the resolved default export directly when available, selecting a stable component type for that mount and retaining the original lazy path if the module was still pending.

| From recognized release, five process-cold runs per arm | Existing lazy path | Resolved component |
| --- | ---: | ---: |
| Median time to full cached chapter DOM commit | 312 ms | 25 ms |
| Median time to slide request | 356 ms | 62 ms |
| Range of slide request times | 352–356 ms | 60–64 ms |

This isolates about 294 ms of avoidable delay when the code is already in memory but the Bible page has yet to mount. Timings measure the request to start the slide, rather than the first frame on the display. The result does not require importing the Bible earlier, reducing verse count, or changing gesture timing.

With the usual neighbor scheduling restored and the swipe scheduled 475 ms after cover removal, all four baseline trials took 344–347 ms. One candidate trial took 59 ms. In the other three the first render entered the lazy path while the import was pending, and the slide still took 337–345 ms. The median launch-to-cover-removal across six launches per arm in this batch was 1,048 ms for the baseline and 1,069 ms for the candidate. All four separate first-character checks in this batch succeeded. This small sample cannot establish a splash timing difference.

In six additional normal-scheduling runs with the swipe scheduled at 625 ms, all three candidate previews and one of three baseline previews were ready at release (0–2 ms to request the settle animation). The other two baseline trials took 349–350 ms. This batch illustrates how the timing of the gesture relative to neighbor preparation affects the result.

#### Implemented Bible entry and A24 verification

The production pager now uses the resolved component and waits for the shared import on an accepted cold Bible swipe. The existing neighbor schedule, full chapter, gesture recognition and slide deadline are preserved. A cancelled or superseded session cannot open Bible when its import resolves.

An instrumented release-mode APK used the production export, synthetic account and normal idle scheduling. On four cold six-swipe bursts per arm, the first accepted Bible release to slide request fell from 335–360 ms (median 345 ms) to 47–107 ms (median 72 ms). Later rapid swipes still missed Profile in both arms. This change addresses the Bible handoff only.

All eight first-character checks succeeded. In a dedicated no-input comparison of six process-cold launches per arm, median launch to native cover removal was 1,306 ms baseline and 1,309 ms updated. The longest launches were 1,399 ms and 1,829 ms respectively. The small run does not establish worst-case equivalence. The separate swipe and typing batch had splash medians of 906 ms and 982 ms. The production build passed, along with 13 targeted browser checks and 11 launch and gesture unit checks. No physical iPhone measurement was taken.

### Step 3 — Verify the trade-off

Alternate baseline and candidate runs on the same A24. Use at least five cold launches per build and repeat the six-swipe sequence warm. Record the tab reached after each input, release-to-first-motion delay, frame intervals, splash-to-Pray time and time to first accepted prayer character. Compare medians and worst runs against baseline variation. Keep the pilot only if its targeted delay improves consistently, first input is retained, and startup and warm scrolling show no repeatable regression.

### Step 4 — Extend only where measured

Galaxy A24 release-build measurements with an isolated test account, December 1, 2026. Timings run from finger release to the JavaScript request to start sliding.

- Friends took 325–327 ms on five cold entries and 0–1 ms when the destination was ready. During four rapid sequences from Pray, all four reached Friends and none reached Profile on the outward leg. In one sequence Friends was still settling when the Profile swipe began.
- Profile took 336–345 ms on three measured cold entries. On a return visit its rendered error screen had neither a content-ready marker nor an alert role. The pager waited 1,201 ms for its fallback before starting the slide.
- Mark the rendered Profile error state ready first. Then test rendering the existing first visible content sooner on cold entry to each tab. Recheck cold launch and rapid swipes independently.

If Friends or Profile still opens late, apply the successful preparation strategy one destination at a time. Reuse the existing inactive-tab rendering and cached content. Keep feed refreshes, requests, profile details and long lists on their existing activity and pagination rules. Preserve the current mounted-panel limit. If a missed gesture occurs while the destination is already ready, isolate the route or session delay and report it before proposing any gesture change.

#### Friends and Profile implementation and A24 verification

Three outward swipes on the installed signed-in release stopped on Friends on all three cold runs. The same sequence reached Profile on all three warm runs. A single swipe from Friends after a pause reached Profile twice.

The shared pager now applies the Bible resolved-component handoff to both destinations. In a separate release-mode test installation with a synthetic account, an isolated cold Friends swipe took 322 ms from release to slide request with lazy mounting and 63 ms with direct mounting. Profile took 340 ms and 128 ms respectively. In three rapid cold bursts per configuration, Friends improved from 317?337 ms to 61?62 ms. One of three updated bursts reached Profile on the outward leg, compared with zero of three baseline bursts. Full-sequence reliability is still open. The measurements do not establish why each remaining gesture missed.

Across six additional launches per configuration, median launch to native splash removal was 952 ms with lazy mounting and 997 ms with direct mounting. Individual samples overlapped (868?1,035 ms and 932?1,066 ms). Both configurations used the same Pray startup path. This small comparison does not establish equivalent startup latency.

### Step 5 — Acceptance and rollback

Target five consecutive cold runs reaching every tab in order in both directions at the reference cadence. Check offline launch, direct tab taps, cancelled swipes, restored scroll position, prayer draft and privacy blur. Run the production build and swipe suites listed in the baseline report. Compare memory after several round trips to catch retained pages. Record measured results and device coverage in the report. Keep the experiment in an isolated commit so it can be reverted independently if the gains do not hold.

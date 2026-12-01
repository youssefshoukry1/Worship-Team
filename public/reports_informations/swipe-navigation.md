# Swipe navigation across Pray, Bible, Friends and Profile

Read this before changing primary-tab gestures, page previews or decorative blur inside a tab. Paths below are relative to the frontend repository.

## What made Android swipes smoother

The Galaxy A24 traces showed that Android WebView spent extra time presenting frames while two pages containing blurred cards and controls slid across the screen. Temporarily disabling decorative backdrop filters on the panels improved frame delivery. Restoring the original styling between experiments brought the slower frames back.

The fix lives in `src/app/components/PrimaryTabPager.jsx` and `src/app/globals.css`. With swiping enabled, the native Android pager sets `data-android-pager`. Inside that pager, hidden panels and panels marked `data-swipe-moving` disable backdrop filtering on `.app-card`, `.app-reading-surface` and elements with a `backdrop-blur` class. After a completed or cancelled swipe, the stationary active panel automatically regains its normal styling.

When adding a glass surface to a tab, check whether the existing rule covers it. Keep the rule scoped to decorative **backdrop** filters. The Pray editor uses a separate text filter for privacy, and its text must stay blurred throughout a swipe. The Android-specific rule leaves phone Chrome and iOS styling under their existing stylesheets.

## How a swipe works

1. **Recognize intent.** `src/app/utils/interiorSwipe.js` uses horizontal distance and recent release velocity. A short, quick flick can advance one tab. A small, slow drag eases back. The outer 24 CSS pixels on either side are reserved for system gestures. Vertical scrolling, horizontal carousels, text selection, sliders and open modal dialogs keep their own interactions.
2. **Prepare the neighbor.** The pager keeps at most the current tab and its immediate neighbors mounted. It warms adjacent pages during idle time after the current page commits. A ready neighbor follows the finger. If the destination is still cold, the current page stays visible during the drag. Accepting that swipe lets the destination load, with a bounded wait before the slide starts.
3. **Move two panels.** The pager measures and clips the source and destination to the visible area, retaining the document height and scroll offsets. Each drag frame updates their `translate3d` transforms. Keep layout reads, React state updates and list processing outside that per-frame path. Memoized page boundaries let preparation updates skip redundant page renders while activity, selection and data updates still reach subscribers.
4. **Settle and navigate.** An accepted swipe updates the bottom-tab highlight, finishes the slide and then navigates once. A cancellation returns to the current page and preserves its history and draft. Reduced-motion preference skips the settling animation. Cleanup releases deferred work and removes temporary panel styles. Tab taps and Back can interrupt an in-progress swipe.

### Galaxy A24 gesture calibration

On 28 November 2026, a same-phone comparison used Android touch input on WhatsApp's main tabs and a local Wasla export in its installed WebView. The A24 display was 1,080 pixels wide, corresponding to a 384 CSS-pixel viewport. Bottom-tab taps on WhatsApp switched content directly in the recording. Keep Wasla's direct tap navigation separate from the finger-driven slide.

| Leftward touch on the A24 | WhatsApp | Wasla |
| --- | --- | --- |
| 80 physical pixels in 45 ms | Advance | Advance |
| 105 pixels in 60 ms | Advance | Advance |
| 105 pixels in 150 or 500 ms | Return | Return |
| 600 pixels in 1,400 ms | Return | Return |
| 680 pixels in 1,350 ms | Return | Return |
| 750 pixels in 1,400 ms | Advance | Advance |

### How Wasla decides where to land

Wasla uses CSS pixels for gesture calculations. The physical-pixel values above are examples for this A24. For a ready neighbor, the gesture follows these rules in either direction.

| Phase | Rule | What the user sees |
| --- | --- | --- |
| Start | Claim the gesture once horizontal travel reaches 8 CSS px and is at least 1.2 times the vertical travel. Subtract the first 16 CSS px from the visible offset. | A slight movement leaves the page still. Once the allowance is crossed, the page follows the finger one-for-one. |
| Release a flick | Total travel is at least 25 CSS px and recent forward velocity exceeds 0.4 CSS px/ms. | A short, deliberate flick advances one tab. |
| Release a drag | Visible page displacement reaches 60% of viewport width and release velocity is greater than −0.4 CSS px/ms. | A sufficiently long pull advances even after a pause. A shorter pull or a strong reversal returns to the starting tab. |
| Settle | Both panels use `cubic-bezier(.23,.875,.58,1)`. Completing a swipe takes 160–420 ms according to remaining distance and velocity. Returning takes 360–460 ms according to displacement. Reduced motion or less than 1 CSS px left to travel sets the duration to zero. | The pages move quickly after release and ease into place. A cancelled swipe keeps the same route. |

On the tested 384 CSS-pixel viewport, a slow swipe needs about 246 CSS px of **finger travel** to move the **page** through 60% of its width. That is about 693 physical pixels on this phone, which explains why the 680-pixel drag returned and the 750-pixel drag advanced. Release velocity uses samples from the last 120 ms. A pause of 80 ms after the last movement clears flick momentum. Inside Profile settings, a rightward swipe still uses the separate Back rule to return to the previous settings view.

The two moving panels share one decelerating transform. A sampled 105-pixel flick settled in roughly 0.42 seconds on WhatsApp and 0.45 seconds in the instrumented Wasla WebView. These are observed timings on this phone. Recorded video frames and WebView animation callbacks sample different parts of the rendering pipeline. Respect reduced motion in both settling directions.

When the owner's Profile menu has rendered but private header data is pending, the settings rows provide the preview-ready marker. This lets Friends reveal the neighboring Profile during a drag while the private summary still waits for activation.

### Note text during a swipe

Friends and Profile share `TestimonyCard.jsx`. A neighboring tab can already be on screen while the finger is down, before the route changes. Each mounted card therefore prepares its compact text size during browser layout. Two hidden samples wrap the note at 10 and 9 px in the same width as its visible title. A `ResizeObserver` uses their heights and the button's content height to select the largest size that fits, falling back to 8 px with an ellipsis for long notes. Apply that result in the observer callback before paint. Waiting for tab selection or scheduling another animation frame makes long notes visibly shrink.

## Measured result

On 19 November 2026, Android FrameTimeline recorded the same 240 ms gestures in all six directions on one Galaxy A24. The table shows the share of measured display-frame intervals longer than 25 ms during dragging and early settling.

| Build on the phone | Swipes | Intervals over 25 ms |
| --- | ---: | ---: |
| Installed Android app 2.0.3 | 24 | 58 / 304 (19.1%) |
| Phone Chrome | 12 | 22 / 166 (13.3%) |
| Updated Android build | 24 | 7 / 373 (1.9%) |

Every swipe reached its target. In the later window as the destination became active, the app's 95th-percentile interval improved from 67.1 ms to 56.1 ms. The longest measured interval was still about 101 ms. The full measurement method and separate drag, settle and handoff results are in `docs/android-swipe-latency-plan.md`.

## Rollback baseline before the cold-start swipe experiment

On 1 December 2026 the frontend working tree matched commit `75044cda4c25e27a767b562980ec839f9d87a928`. This revision preserves the exact pager, gesture handlers, bottom navigation and styles described above.

- **Neighbor preparation.** Once the active page commits and swipe navigation is enabled, `PrimaryTabPager.jsx` waits 200 ms before requesting idle time. The idle callback has a 1,500 ms timeout. Browsers without that API use a 250 ms timer. The pager prepares the next neighbor first, then the previous one. An active gesture defers preparation.
- **Cold destination.** On an accepted swipe, the pager signals the bottom navigation immediately. If the destination preview is missing, it requests the page and starts the slide when content appears or the 1,200 ms fallback fires. A new swipe cannot begin while the previous swipe session is active.
- **A24 comparison.** Starting at Pray, three 90 ms left swipes with a 320 ms pause between inputs reached Friends in both cold trials. Repeating after warm-up reached Profile in both. With WhatsApp unlocked, the same cold sequence reached Calls and three reverse swipes returned to Chats. For a future trial, compare tabs reached as well as splash duration and time to first prayer input.

To roll back a trial committed separately, revert its commit. For an uncommitted pager-only trial, run these commands from `frontend`. Review the diff, then select only the experimental hunks in the interactive restore so independent edits are preserved.

```sh
git diff 75044cda4c25e27a767b562980ec839f9d87a928 -- src/app/components/PrimaryTabPager.jsx
git restore --patch --source=75044cda4c25e27a767b562980ec839f9d87a928 -- src/app/components/PrimaryTabPager.jsx
```

## Verify a future change

### Bible, Friends and Profile on a cold swipe

The pager keeps the component returned by each shared page import. After an accepted cold swipe to Bible, Friends or Profile, it waits for that import and mounts the resolved component directly. The mounted page keeps its component identity through route activation. Neighbor preparation, page data loading and the Pray startup sequence keep their existing schedules.

The import callback checks the swipe session before opening the panel. A tab tap, Back action or unmount invalidates the old session. The 1,200 ms reveal deadline still runs from release, including time waiting for the import. The lazy entry and page error boundary remain available for ordinary direct entry and import failures. See the cancellation regression in `tests/primary-tab-swipe.browser.cjs` and the [A24 cold-launch measurements](../../docs/cold-start-tab-rendering-plan.md).

The pager uses a marker owned by the destination tab. Friends can show its heading and note rail while people lists load. Bible signals from the standalone reader surface. Profile signals from its menu, header or error state. The shared page boundary also marks render and import errors. A prepared destination keeps its active-page effects disabled until the route commits. The shared navigation work gate stays held through the slide and is released when the pager clears the session.

A second horizontal drag can interrupt a completed swipe while its panels are settling. The pager samples the visible offset, requests the first route immediately and hands the current drag to the new pair of panels when that route commits. A cold destination can show its loading surface during this handoff. Canceling the second drag returns to the first destination. [Engineering plan and device verification](../../docs/swipe-rendering-engineering-plan.md#step-2--give-the-pager-one-navigation-lifecycle)

### Checks

Run from `frontend` so the browser tests exercise the current production export. The recorded fix passed all 47 tests in these suites.

```sh
npm run build
node --test tests/primary-tab-swipe.browser.cjs tests/swipe-velocity.test.cjs tests/swipe-work.test.cjs
```

For a rendering change, repeat the same-phone comparison in the installed app and Chrome. Swipe from Pray through Profile and back, and measure dragging, settling and destination activation separately. Also try a short flick, a slow cancellation and a return to a scrolled tab. Check the tab highlight, scroll position, prayer draft and privacy blur after each interruption. These checks catch regressions that a fast desktop browser can hide.

## Combined rendering verification

The December 1 A24 comparison alternated the baseline and combined exports in the same isolated release-mode diagnostic app with synthetic data. Cold 140 ms sequences completed in both directions in all four combined trials, compared with zero of four on the retained baseline. Median native cover removal was 957 ms across ten combined launches and 996 ms across ten baseline launches. Both builds completed eight of eight warm long-drag sequences. The combined build completed two of four warm short-flick sequences, compared with four of four on the baseline. Two interrupted combined flick sequences each logged three touch starts and two releases. The cause still needs a touch-cancellation trace.

The warm long-drag sample recorded WebView animation-frame gaps above 25 ms in 12.3% of combined intervals and 10.6% of baseline intervals. Use the native compositor for any display-frame claim. The combined build reported the first character in six of eight typing attempts, compared with seven of eight on the baseline. The successful-attempt median improved from 2,014 ms to 1,721 ms. Warm flick reliability, warm frame pacing and first-input reliability need separate verification. [Trial method and results](../../docs/swipe-rendering-engineering-plan.md#step-7-combined-verification)

### Ownership and timing

| Area | Behavior to preserve |
| --- | --- |
| `PrimaryTabPager.jsx`, `TabPageActivity.jsx` | One owner coordinates dragging, ready-surface reveal, settling and route commit. A follow-up drag can take over a settling transition. A competing intent clears it. The active route alone enables ordinary page effects. Visual preparation can use cached data. |
| `BottomNav.jsx`, `useTabNavigation.js`, `profileNavigation.js` | A pending destination drives the tab highlight. Back restores the settings menu position or the previous tab entry. Readiness and worker fallback are separate. |
| `pray/page.jsx`, `pray/PrayerHistory.jsx` | Keep the composer on the initial launch path. The history controller owns journal reads, projection and Circle activation. The notification path can activate history early for a targeted item. |
| `bible_form/page.jsx`, `BibleChapter.jsx` | Render a matching cached chapter first. The active translation index verifies it. Reuse the visible chapter when the rows match and defer presentation, comparison and AI response rendering to their controls. |
| `friends/page.jsx`, `usePeoplePage.js`, `TestimonyFeedProvider.jsx` | The selected section owns its list work. The session owns cache invalidation and directory deltas. The bottom-nav dot reads a boolean. Large note rails mount nearby cards. |
| `normal_UserProfile/page.jsx`, `ProfileBibleCollection.jsx`, `NoteRailCards.jsx` | Render the cached owner summary and a stable menu. Load only the selected annotation list or editor. Pause the Profile rail's measurement observers while offscreen and restore its anchor on activation. |

For source comparison, the branch tip before these worktree edits was `609d719b7d0b678f4da7495df677221314ab0897`. The earlier gesture baseline is recorded above. Review and revert source changes by owner. Pager changes span the pager, activity context and boundaries. Page-specific changes are grouped in the Pray, Bible, Friends and Profile modules with their related stores and tests. Keep those groups separate when committing or selectively restoring changes. The device probe was removed after measurement.

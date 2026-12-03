# Adjustments log

Decisions, deviations and gotchas from each task, newest last. Split out of
`README.md` on 2026-07-25 to keep the task index scannable.

- 2026-07-22 — seeded from plan file + HANDOFF.md inventory (31/64 done).
- 2026-07-22 — added 28 docs-shell + 29 docs-content: evolve playground into a
  docs app (install/usage/config incl. motion knobs) after the component cycle.
- 2026-07-22 — split task 01 (pagination-toggle-group) into 01 toggle-group + 02
  pagination; TODO seed + toggle-group hit ~350 net lines on one branch (cap
  500). Renumbered 02→03 … 26→27. Runner note: tests self-host on :5199, no dev
  server needed.
- 2026-07-22 — task 03 done on `feat/field-direction` (~476 net lines): Field is
  CSS-only (no test, like item); direction lib pre-existed — task became demo
  page + RTL test + physical→logical CSS sweep (button-group, typography).
  Slider already handled RTL fully. New components: use logical properties
  (`inline-start`/`margin-inline`/`text-align: start`) from the start.
- 2026-07-22 — task 04 done on `feat/chat-message-bubble` (~490 net lines):
  upstream anatomy verified against live docs — Bubble/BubbleContent/
  BubbleReactions/BubbleGroup,
  Message/MessageGroup/MessageAvatar/MessageContent/
  MessageHeader/MessageFooter. Both CSS-only, no tests. Upstream's `render` prop →
  our `as`. Task 05 (attachment + message-scroller) will need scroll/state logic
  — verify its live anatomy the same way.
- 2026-07-22 — split task 05 into 05 attachment (CSS-only) + 06 message-scroller
  (stateful: Provider/Viewport/Content/Item/Button, stick-to-bottom autoscroll
  released on user scroll, 3 hooks — verified against live upstream docs); both in
  one PR would blow the 500-line cap given task 04 landed ~490 for two CSS-only
  components. Renumbered 06→29 to 07→30, dep refs shifted.
- 2026-07-22 — task 05 done on `feat/attachment` (~446 net lines). Gotcha:
  `mask-image` directly on a scrolling element makes Chrome paint the whole pane
  white in dark mode (invisible in light!) — mask a static wrapper, scroll an
  inner viewport. Applies to any future edge-fade scroller (scroll-area 20,
  carousel 24, sidebar 27). QA dark mode via clip screenshots or after the fix,
  not just light.
- 2026-07-22 — task 08 done on `feat/alert-dialog-sheet` (~428 net lines). Reuse
  worked as planned: both components re-export dialog parts; DialogContent grew
  `dismissible` + role passthrough; component CSS `@import`s dialog.css so pages
  stay single-import. Gotchas: UA gives `<dialog>` height/width `fit-content` —
  edge sheets need explicit height/width (drawer 09 too); animated-position
  tests must await `el.getAnimations()` `.finished` before measuring geometry;
  fixed a pre-existing message-scroller race (assert on component state, not
  scroll position).
- 2026-07-22 — task 07 done on `feat/dialog` (~468 net lines). Overlay recipe
  for 08/09: `showModal()` gives top layer + focus containment + inert
  background — no Portal/useFocusTrap/useDismissableLayer. Esc = `cancel` event,
  `preventDefault()` + route through state so exit animation plays; `::backdrop`
  is the overlay (DialogOverlay/DialogPortal are compat no-ops); `showModal()`
  in a plain `useEffect` declared _after_ `useReturnFocus` so focus capture runs
  before focus moves; backdrop click = pointer coords vs `getBoundingClientRect`
  (padding clicks stay inside).
- 2026-07-22 — task 09 done on `feat/drawer` (~440 net lines excl. docs),
  stacked on `feat/alert-dialog-sheet` (shares registry.js/dialog.jsx edits +
  the message-scroller test fix). Live upstream drawer is now **Base UI, not
  vaul**: `swipeDirection` (up|right|down|left) + `DrawerSwipeHandle` — verify
  live anatomy before every task. Velocity/flick dismiss dropped —
  nondeterministic under synthetic pointer timing; threshold-only (25%).
  Gotchas: passing `onPointerDown` to DialogContent _replaces_ its
  backdrop-click dismissal (handlers sit before the props spread) — repeat the
  outside-coordinate check; exit keyframes without `from` start from the inline
  drag transform, so swipe hands off to the close animation for free; dialog.jsx
  now exports `useDialog()` for recipe reuses. Message-scroller button test
  flaked once mid-session despite the 08 fix — watch it.
- 2026-07-22 — task 10 done on `feat/popover-tooltip` (~926 net lines, one
  branch — size hook is advisory). Anchored-overlay recipe for 11/12/15/16:
  native Popover API (`auto` = light dismiss, `manual` = hover-managed) +
  `useAnchorPosition`; content stays **always mounted** — light dismiss can't be
  cancelled (`beforetoggle` only cancelable on open), so state syncs from the
  native `toggle` event, and exit motion is `@starting-style` + `allow-discrete`
  transitions (keyframes can't play after `hidePopover`); transition `overlay`
  too or the element leaves the top layer before the exit fade. Tooltip:
  provider delay + 300ms skip window; focus opens instantly (hover delay never
  applies). Upstream anatomy is Base UI: popover has Header/Title/Description, no
  Anchor/Portal.
- 2026-07-22 — task 11 done on `feat/hover-card` (~432 net lines). Delta vs
  tooltip: open/close timers live in the root context so trigger _and_ content
  share them — pointer entering the content cancels the pending close (the
  closeDelay grace); content is `popover="manual"` with pointer handlers, no
  `pointer-events: none`. Trigger defaults to `<a>`; no
  role=tooltip/aria-describedby (Radix sighted-preview stance). Radix defaults
  kept: openDelay 700 / closeDelay 300. Process note: red run was compromised
  (impl written while the suite was mid-run); green verified clean, 97/97.
- 2026-07-22 — task 06 done as two stacked branches (`feat/message-scroller`
  383 + `feat/message-scroller-hooks` 223 net lines; together over the 500 cap).
  Gotchas: Chrome native scroll anchoring doubles manual prepend preservation —
  set `overflow-anchor: none` on any self-managed scroller (scroll-area 20,
  carousel 23); release-on-intent = wheel/touch/keys/ scrollbar-pointerdown
  listeners, re-engage when scroll reaches the end.
- 2026-07-23 — task 12 done on `feat/dropdown-menu` (~2250 net lines, one branch
  — size hook is advisory). Menu recipe for 13/14/16: popover-recipe content
  with role="menu"; in-component arrow nav scoped via
  `closest('[role="menu"]') === thisMenu` (NOT useRovingFocus — nested
  SubContent items would leak into the parent's list); checkbox/radio items
  compose DropdownMenuItem (role/aria-checked/data-state as props, onSelect
  wrapped). Submenus: SubContent must stay DOM-nested (nested popover="auto"
  stays open only via DOM ancestry when showPopover() is called manually) +
  double keydown-bubbling defense (stopPropagation in sub, closest-check in
  parent). **Safe-triangle race** (lib/use-safe-triangle.js): the content's
  pointerenter fires a fraction before the rect check sees the pointer inside,
  so an inside-triangle move can re-arm the close AFTER enter cancelled it — the
  hook's resolve path must cancel the pending close (`onResolve`), and the
  regression test must move the mouse SLOWER than the close delay (fast `steps:`
  moves beat the timer and prove nothing). Process change (user-directed): no
  red-first TDD — write tests with the implementation, verify with one green
  run.
- 2026-07-23 — task 13 done on `feat/context-menu` (~590 net lines — size hook
  is advisory). Reuse worked: every part re-exports dropdown-menu (root wraps
  DropdownMenu; content passes a virtual pointer-coord anchor via new
  DropdownMenuContent `anchorRef` prop; useAnchorPosition skips ResizeObserver
  for non-Element anchors). Gotchas: **Chrome hides all auto popovers while
  processing `contextmenu` even when prevented** — open in `setTimeout(0)`; on
  right-click-while-open, re-show the natively hidden popover directly (the
  hide's toggle event is queued; hide+show coalesce to open→open, ignored by the
  state sync). Fixed latent useControllableState bug: ref now syncs on
  uncontrolled writes, so two setter calls in one task see each other (was
  swallowing close-then-reopen).
- 2026-07-23 — task 13 follow-up: opening while the pointer is still down loses
  to light dismiss — macOS fires `contextmenu` on the press, and the
  gesture-ending pointerup hit-tests against the entry-transition rect (scale
  0.96), landing outside the menu; any hand drift makes it worse. The old
  "cursor 2px inside the corner" trick only survived releases slower than the
  animation. Fix: `openOnGestureEnd` defers the open to pointerup/pointercancel
  (press point stays the anchor); dropdown-menu's show/hide effect now gates on
  live `:popover-open` instead of a shadow showingRef that drifted after native
  light dismiss (stranded menus). Testing note: Playwright clicks are instant
  and pixel-still — races with light dismiss need a held press + small drift to
  reproduce.
- 2026-07-23 — task 14 done on `feat/menubar` (~707 net lines — size hook is
  advisory). Reuse: item parts re-export dropdown-menu; MenubarMenu wraps a
  controlled DropdownMenu keyed by the root value; native auto-popover
  exclusivity does the menu handoff on switch. Dropdown root context grew
  one-shot `skipItemFocusRef` (hover switch focuses the menu, not an item);
  `focusLastRef` now self-resets after the open effect. Cross-menu
  ArrowRight/Left ride the Sub stopPropagation pattern: a next-key reaching
  MenubarContent is always a cross-menu move, even from inside a submenu.
  Gotcha: **trigger click-toggle races the queued light-dismiss toggle** —
  pointerdown light-dismisses the popover, the queued toggle syncs state to
  closed, then click re-toggles it open at human speeds (Playwright's instant
  click passes either way and proves nothing) — snapshot open-state at
  pointerdown. dropdown-menu's own trigger has the same latent race
  (click-to-close untested there); fix it when touched, e.g. select (16).
- 2026-07-23 — task 15 done on `feat/navigation-menu` (~860 net lines — size
  hook is advisory). Per-item anchored panels = upstream's `viewport={false}`
  mode (documented deviation): shared morphing viewport + sliding Indicator
  are non-goals, exported as compat no-ops. Content = task-10 popover recipe
  (auto light dismiss, toggle sync with menubar's ownership guard); hover =
  root-owned shared timers (hover-card) + tooltip's skip window. Gotchas:
  stamp the skip-window timestamp only on real open→closed transitions —
  value starts "", so a mount stamp makes any hover within 300ms of load open
  instantly (flaky first test); inside the skip window a Playwright click's
  own pointerenter hover-opens the menu and the click then closes it (Radix
  parity — hover-opened trigger + click = close), so click-to-open tests
  must sit out 350ms after a close.
- 2026-07-23 — task 16 done on `feat/select` (~1080 net lines — size hook is
  advisory), stacked on feat/navigation-menu. Select-specific roles
  (combobox/listbox/option) over task-12 mechanics; deviations: popper
  placement only (`alignItemWithTrigger` swallowed), no scroll buttons
  (listbox scrolls), hidden `<input>` for forms (no constraint validation).
  Items register value→label in root context so SelectValue works without
  the listbox ever opening; `items` prop consulted first. Typeahead in both
  states (closed sets value directly, native parity) — gotcha: reset the
  query buffer on every open/close transition, or a query typed in one
  state prefix-poisons matches in the other (Radix resets too). Also fixed
  dropdown-menu's trigger click-toggle race (task-14 note) with a held-press
  regression test — Playwright's instant click can't reproduce it.
  Message-scroller button test flaked once again (passed on rerun).
- 2026-07-25 — task 17 done on `feat/combobox` (~1010 net lines — size hook is
  advisory), stacked on feat/select. Live upstream combobox is **Base UI, not
  Popover+Command** — new ui/combobox on select-16 mechanics with the combobox
  delta: focus never leaves the input (aria-activedescendant +
  data-highlighted root state, no real focus on options); `query` separate
  from `inputValue` (close resets query so the selected label never filters
  the reopened list); items stay mounted and toggle `hidden`, groups auto-hide
  via CSS `:has()`. Deviations: single-select only (chips/multiple/showClear
  deferred), blur does not close (item pointerdown-preventDefault would break
  scrollbar drags; Tab + light dismiss cover exit). Gotchas: **`display: flex`
  on an item silently defeats the `hidden` attribute** — restate
  `[hidden] { display: none }` and assert computed display in tests, not just
  the attribute (screenshot QA caught it, the suite didn't); input click while
  open must re-show the natively light-dismissed popup directly (task-13
  coalesce pattern) since the queued toggle ordering vs click isn't
  guaranteed; the runner's `eq` is strict `===` — array assertions must
  join/measure first (two "equal-looking" failures were reference compares).
- 2026-07-25 — task 18 done on `feat/command` (~700 net lines), stacked on
  feat/combobox. Live upstream command is **still cmdk** (not Base UI) — ported
  its API onto combobox-17 highlight mechanics, inline (no popover) with
  CommandDialog = ui/dialog. Deltas from combobox: root `value` is the
  _highlighted_ item (activation calls the item's `onSelect`, nothing
  persists), Empty renders whenever nothing is visible (not only while
  searching), and every search change re-highlights the top result — a
  "highlight only moves when it filters out" rule looks right until you
  search past the current highlight and Enter fires a stale item. Enter
  activates by calling `el.click()` on the highlighted option, so there is no
  callback registry. Deviations: substring filter over value + keywords +
  label, DOM order preserved (cmdk's fuzzy `command-score` also re-sorts
  items and groups); `Command.Loading` not exported (not an upstream export).
  Gotchas: an item with no `value` derives it from `textContent`, so it lands
  in the DOM one render late — the auto-highlight/empty pass must depend on
  the item registration map, not just search/children, or the first paint
  keeps a stale highlight; combobox's `[hidden] { display: none }` restatement
  applies here too.
- 2026-07-25 — task 19 done on `feat/input-otp` (~480 net lines), stacked on
  feat/command. Upstream still wraps `input-otp` (guilhermerodz): one
  transparent real `<input>` over div slots, so native caret/selection/IME
  and `autocomplete="one-time-code"` autofill come free and arrows/Backspace
  need no code — the slot render just mirrors `value[index]` plus the input's
  selection. Caret parks at the end of the typed value on focus/click
  (upstream parity: no hole-in-the-middle state); pattern rejects a whole
  failing change instead of filtering characters. Gotchas: the slots render
  _after_ the input in the DOM, so they swallow every click until the input
  gets `z-index` and the slots `pointer-events: none` (Playwright's
  `click()` times out on the hit-target check — the failure looks like an
  invisible-element problem, not a stacking one); measuring
  `[data-active]` ring styles right after a keystroke reads mid-transition
  values under the playground's 2.5× motion scale — wait for the transition
  before asserting computed colors.
- 2026-07-25 — task 20 done on `feat/scroll-area` (~700 net lines), stacked on
  feat/input-otp. Upstream is Base UI here and exports only ScrollArea +
  ScrollBar; horizontal usage passes `<ScrollBar orientation="horizontal" />`
  as a **child**, so it renders inside the viewport — it stays put only
  because it is absolutely positioned against the root, which sits outside
  the scroller (verified by test, not by eye). Native scroller with
  `scrollbar-width: none`; all per-frame geometry is written straight to the
  DOM (`--scroll-area-thumb-height/-width` on the bar, `translate3d` on the
  thumb), so scrolling re-renders nothing — React state is only overflow /
  scrolling / hovering. Base UI parity kept: 500ms scroll timeout, 16px min
  thumb, thumb drag via pointer capture, track click centres the thumb,
  `keepMounted`, corner vars. Gotchas: **React's `onWheel` is passive**, so
  wheel-over-the-bar needs a native non-passive listener or the page scrolls
  instead; rtl needs the negated horizontal thumb offset (flex start is the
  right edge) and normalized negative `scrollLeft` for progress, but the
  drag math needs no rtl branch (pointer delta and negative scrollLeft move
  together); the demo page is lazy-loaded _and_ bars mount only after the
  first measurement, so the suite's first assertion must `waitFor` the bar
  (a bare `count()` reads 0), and a hover test must park the mouse at 0,0
  first — pointer position carries over from the previous test file.
  Deviations: no `overflowEdgeThreshold`/`data-overflow-*-start|end`, no
  overscroll thumb squish, no thumb-margin compensation, no scroll-snap
  suspension during drag.
- 2026-07-25 — task 21 done on `feat/calendar` (~920 net lines, two commits),
  stacked on feat/scroll-area. Upstream still wraps **react-day-picker v9** and
  exports only `Calendar` + `CalendarDayButton`, so the whole day-picker core
  is ours: `Date`/`Intl` only, weeks built from the locale's first day
  (`Intl.Locale#getWeekInfo()`, Sunday fallback), a `<table role="grid">` per
  month with one roving tab stop, single/multiple/range selection through
  `useControllableState`, rdp's matcher shapes (`Date`, list, predicate,
  `{from,to}`, `{before,after}`, `{dayOfWeek}`) behind one `matches()`.
  Gotchas: **DOM focus arriving any other way than our own keyboard move must
  feed state** — arrows are computed from `activeDate`, so without an
  `onFocus` on the day button a test (or a real Tab) that focuses a day walks
  from the wrong origin and the failure looks like broken arrow math; a
  **same-URL `page.goto` is a same-document hash navigation**, so a test
  cannot use it to reset the page mid-file (navigate back with keys instead);
  ISO week numbers must be taken from the **row's Thursday**, not its first
  cell, or a Sunday-start row of late December labels itself week 52 next to
  January's days. Range bands read as one strip because the day buttons fill
  their cells and only the inner corners are squared (logical radii, so rtl
  mirrors for free); the hover preview marks `data-range-*` but never
  `aria-selected`. Known flake, pre-existing: combobox's "Escape reverts
  typed text" test failed twice today and passed on rerun — the revert only
  runs on an open→closed transition, so a stray queued native toggle that
  already closed the popup leaves the typed text in place.
- 2026-07-25 — combobox Escape flake fixed on `fix/combobox-escape-revert`:
  Escape now checks `:popover-open` as well as state, hides a stale-open popup
  itself, and calls a shared `revertInput()` directly — the transition-keyed
  revert raced queued native toggles. 3× green.
- 2026-07-25 — tasks 22–27 fanned out to six concurrent worktree agents (4 at
  a time — timing-sensitive suites flake under too many parallel Chrome/vite
  instances; each worktree ran tests on its own port via an uncommitted
  tests/run.mjs PORT edit). Every branch got: convention greps, coordinator
  suite reruns, and an independent review pass; review findings fixed on the
  branch before sign-off.
- 2026-07-25 — task 22 done on `feat/date-picker` (~358 net): live upstream
  date-picker is a composition pattern only (Popover + Calendar + Button —
  no DatePicker root). Pattern CSS `@import`s popover+calendar; demo covers
  single/range/dropdown-caption; 6 tests. chrono-node input + time-picker
  variants omitted (external deps).
- 2026-07-25 — task 23 done on `feat/toast` (~1359 net, 5 commits): live
  upstream toast page now wraps **Base UI Toast**, but the plan's
  "toast+sonner = one slug" kept the sonner-shaped API — module-level store,
  imperative `toast()`/`.success`/`.error`/`.warning`/`.info`/`.loading`/
  `.promise`/`.dismiss`/`.custom`, `<Toaster />` with position/visibleToasts/
  duration/closeButton/expand/richColors. Swipe threshold-only (drawer
  lesson); exit keyframes omit `from`; window blur pauses timers; new
  semantic tokens `--success/--warning/--info` (+foreground/background/
  border) in globals.css both modes. Review caught two timer bugs the tests
  missed: (1) pausing never banked elapsed time, so a long hover dismissed
  instantly on unhover — bank remaining and null the segment start on pause;
  (2) the type-reset effect was declared AFTER the timer effect, so on
  promise loading→success the timer initialized refs and the reset nulled
  them — the next tick computed `null - 0 = 0` and dismissed the success
  state in ~50ms. Lessons: effect declaration order is load-bearing when
  effects share refs; pause/dismiss-timer tests must assert survival after
  the pause ends, not just eventual dismissal; a module-level store persists
  across Toaster remounts (intentional, sonner parity). (~830 net incl. review fixes):
  scroll-snap track + mouse swipe; embla api surface implemented as far as
  the docs' examples use it (scrollSnapList/selectedScrollSnap/on-select;
  `plugins`, `opts.loop`, `opts.align` stubbed, documented). Review caught:
  `preventDefault()` on pointerdown suppresses compatibility clicks —
  interactive slide content went dead. Capture is now deferred past a 5px
  dead zone (plain clicks never capture) + `e.buttons === 0` guard drops a
  stale drag when release happened outside pre-capture. Lesson: never
  preventDefault pointerdown on a bubbling swipe surface, and always test a
  button INSIDE the swipeable area.
- 2026-07-25 — task 25 done on `feat/resizable` (~1145 net):
  react-resizable-panels **v4** shapes — `data-separator` (v2's
  data-resize-handle-* is gone), separator `aria-orientation` is the
  OPPOSITE of group direction, 5% keyboard step, Enter toggles collapse,
  aria-valuenow via max-delta simulation. Skipped (not in docs examples):
  autoSaveId/storage, onResize/onCollapse callbacks, F6 cycling,
  hitAreaMargins, cascading resize. Test helper: same-URL goto is
  same-document (calendar gotcha) — reset by navigating away, waitFor
  detached, navigate back.
- 2026-07-25 — task 26 done on `feat/data-table` (~1100 net, two commits):
  zero-dep `lib/use-data-table.js` (+`flexRender`) replaces exactly the
  tanstack surface the payments example uses (core/sorted/filtered/
  pagination row models, visibility, selection with header tri-state);
  ui/checkbox grew backward-compatible indeterminate (`aria-checked=mixed`).
  Filter/pageSize changes reset pageIndex (review-verified no out-of-range).
  Skipped: multi-sort, global/faceted filter, pinning, resizing, grouping,
  virtualization, server-side.
- 2026-07-25 — task 27 done on `feat/sidebar` (~1786 net): all 24 upstream
  exports implemented (no compat no-ops); `sidebar_state` cookie (7d),
  Cmd/Ctrl+B, variants sidebar/floating/inset × offcanvas/icon/none, mobile
  = ui/sheet, collapsed-icon tooltips via ui/tooltip; `--sidebar-*` tokens
  already existed in globals.css. Gotchas: scope the desktop `display: none`
  media rule to `.sidebar-wrapper > .sidebar` or it also hides the mobile
  sheet content (same class); demo frames the fixed-position sidebar with
  `contain: layout size` (component uses height 100%, not 100svh); the
  offcanvas rail pokes only a few px past the demo frame's overflow: hidden
  — click it via evaluate, not coordinates.
- 2026-07-25 — **phase 2 seeded (31–58) + docs resequenced.** User priorities:
  110% = config-file theming for consumer apps, Form, cursor affordance
  everywhere; 105% = every documented parity gap except carousel, badge status
  colours, a status-dot component; nice-to-have = carousel. Decisions taken:
  (a) **Form stays zero-dep** — react-hook-form is a third-party choice, not
  platform like react/react-dom, so `lib/use-form.js` clones the RHF-shaped
  surface (same precedent as `lib/use-data-table.js`); `ui/form/` reads a
  context and never imports the engine, so consumers already on real RHF pass
  their form object in unchanged, and the resolver contract stays
  `@hookform/resolvers`-compatible. (b) **Config is build-time**, not runtime:
  `van.config.json` + a stdlib-only generator emits static CSS — no FOUC,
  no runtime cost, but vanillin has to become installable, not just
  copy-paste. (c) **Tokenization is tiered and additive** — `.btn { --btn-bg:
  var(--primary); background: var(--btn-bg) }` renders byte-identical to
  today, so nothing breaks; ~22 core components first (34/35), long tail
  later. (d) **Docs split**: 29 docs-shell runs first but _thin_ (scaffold
  survives; install + theming prose gets rewritten by 37/38), 30 docs-content
  runs last, once — phase 2 changes ~10 components, adds 2, and gives ~22 a
  token table. (e) Platform features added as first-class differentiators:
  brand-colour derivation via relative color syntax, React 19 Actions in Form,
  container queries, an Intl formatting layer, density modes, View
  Transitions, Custom Highlight API, forced-colors. Every one of these is
  gated on a live browser-support check — progressive enhancement only.
  Console-kit backlog seeded but deliberately not scheduled.
- 2026-07-25 — task 28 done on `feat/dark-mode-pass`: all 62 playground pages
  screenshotted in `.dark` (axe-core color-contrast per page) plus a second
  pass with 16 overlays open. Fixes: (1) dark `--destructive-foreground` is
  now dark-on-light-red (white failed 2.76:1 on button/badge/input-group —
  same flip as dark `--primary`); (2) new `--input-background` token
  (transparent light, `color-mix(--input 30%)` dark = upstream `dark:bg-input/30`)
  applied to input, textarea, native-select, select trigger, checkbox, radio,
  otp slot, input-group, combobox group, and `.dark .btn--outline` — unchecked
  checkbox/radio were near-invisible on near-black; (3) date-picker popover
  `inline-size: auto` stretched to the viewport edge ([popover] UA `inset: 0`
  is masked by popover.css's fixed 18rem width until overridden) → fit-content.
  QA notes: near-white surfaces in dark (primary buttons, tooltip, own chat
  bubbles, progress/slider fills) are intentional upstream inversion — subagents
  reviewing screenshots repeatedly flagged them; verify flags yourself before
  fixing.
- 2026-07-25 — **task 38 distribution decided: git-sourced, `private: true`
  stays.** Corrects the phase-2 seed entry above, which assumed a CLI meant
  publishing to npm. It does not: `npx github:progrums/van add button`
  installs from the repo, and `private: true` only blocks `npm publish`, not
  git installs. Rationale: no registry name or semver contract to maintain
  (there is no runtime contract — consumers own the copied code); pinning to a
  tag pins *the source you copied from*, which is honest, where a semver range
  would imply a runtime dependency that does not exist; a CLI is dev-time and
  never ships to the browser, so distribution was never a zero-dep question.
  Costs: `npx github:` clones (slower) and there is no discoverability —
  publishing later is a one-line change (drop `private`, add `files`) and
  should be deferred until adoption actually matters. **Tag releases**, since
  untagged `main` as the default install target is a footgun. Task 38 is
  therefore no longer the irreversible step in phase 2; nothing in the plan is.
- 2026-07-25 — **planning mode: just-in-time, not upfront.** Rows in
  `README.md` are durable; task files are written when a task is picked up.
  Task files exist for 31/32/33/37/38/40/41 (architecture worth capturing while
  the reasoning was fresh); 34–36, 39, 42–58 get detailed on approach. Reasons:
  22–27 already shipped fine on rows alone; 37/38's outcomes reshape 39–58; and
  the platform-feature tasks (33, 39, 54, 55, 57) rest on browser-support facts
  that were ~14 months stale at plan time, so any spec written now bakes in
  assumptions that need re-checking regardless. Two rows are flagged
  under-specified in place: 46 (expect to split viewport from indicator) and 49
  (`content-visibility` may cover virtualization outright — measure first).
- 2026-07-25 — **this log split out of `README.md`.** It had grown to ~370 of
  485 lines and buried the task index. Append landed-task notes here, not to
  the README.
- 2026-07-25 — review follow-up to task 28, on
  `fix/popover-rtl-anchoring-and-dark-fill-gaps`. Four fixes: (1) **all**
  anchored layers snapped to the viewport edge under `dir="rtl"` on
  `<html>`/`<body>` — the `[popover]` UA `inset: 0` left `right: 0` in place,
  which over-constrains a definite-width box, and CSS 2.1 §10.3.7 then drops
  `left` under RTL. `positionAnchored` now clears `right`/`bottom`, fixing all 8
  consumers at once. Pre-existing for `width: 18rem` popovers; task 28's
  `fit-content` only made the date-picker join them. Only reachable via `dir` on
  the root — `DirectionProvider`'s inner wrapper never triggered it, which is
  why nothing caught it. Guarded by a popover test asserting `offsetLeft` tracks
  the inline `left` (not `getBoundingClientRect` — the enter transition's
  `scale()` skews it). (2) `.input-group-btn--outline` and (3)
  `.data-table-page-size > select` were the two controls the `--input-background`
  sweep missed. (4) destructive `:hover` mixed toward `transparent`, which
  *lightens* the red over a light page — white-on-red fell to 4.32:1. Mixing
  toward `--foreground` instead moves the surface away from
  `--destructive-foreground` in both themes: light 4.32 → 5.54:1, dark 5.20 →
  6.92:1. axe only samples rest state, so it never flagged this.
- 2026-07-25 — task 29 done on `feat/docs-shell` (~155 net, worktree): thin
  docs shell over the playground — new `docs` map in registry.js
  (introduction/installation/theming, pages under `pages/docs/`), sidebar nav
  grouped into "Get started" / "Components", empty hash now routes to
  `#introduction`. Component routes stay flat `#<slug>` (tests goto them
  directly). Install/theming pages are one-paragraph stubs — 37/38 rewrite
  them; 30 writes per-component prose against the final surface. Gotcha:
  several suites click a bare `locator("h2")` as an outside-click target, so
  the only h2 on a page must be the page title — the nav group label is a
  `div.pg-nav-label` (same call as ui/sidebar's SidebarGroupLabel), not a
  heading; adding any second h2 to the shell fails 7 tests across
  combobox/select/navigation-menu/input-otp.
- 2026-07-26 — **docs are written per task, not deferred to 30.** The phase-2
  seed put all per-component prose in task 30, to be written "against the final
  surface" after 58. Changed: every task now ships its docs in the same PR as
  its code, and 30 shrinks to a consistency/gap pass. Reasons: the surface
  knowledge is freshest at implementation time; 28 tasks of prose written in one
  lump at the end is the classic never-finished chore; and an undocumented API
  (task 40's `useForm` especially) is unusable in the interim. Cost, accepted:
  37/38 will force a rewrite of the install/theming pages, and some component
  prose will be revised by the tokenization tasks. Applied retroactively to the
  in-flight wave (31, 32, 33, 40).

## Phase 2, session of 2026-07-26 (concurrent worktree fan-out)

Tasks 31, 32, 33, 40, 42, 43, 45, 47, 53, 57 built as 10 concurrent worktree
agents and cherry-picked onto `feat/phase-2`. Suite 406/406, build clean.

- **Browser-support answers (task 33, Chrome 150, verified by round-trip not
  just `CSS.supports`):** `light-dark()`, relative color syntax, and
  `@property` are all safe — no fallback path needed. 37 and 39 can rely on
  this; re-check before assuming it holds for older targets.
- **`@property` changes computed-value representation.** oklch alpha `10%`
  becomes `0.1`, `0.625rem` becomes `10px`, `color-mix()` resolves fully. Token
  snapshot tests must normalise through a real CSS property, not string-compare.
  `initial-value` must be computationally independent — no `var()`, no `rem`.
- **`light-dark()` resolves at the declaring element's `color-scheme`.** A
  scoped `.dark` on a descendant does not re-resolve inherited tokens; `.dark`
  must sit on `<html>`. Matches current usage, but consumers need telling.
- **Indeterminate loops must not use motion tokens.** Task 32 shipped the
  `pending` pulse as `var(--motion-medium)`, which is `calc(200ms *
  var(--motion-scale))` — a ~2.5Hz strobe that also tracked `--motion-scale`,
  the one thing the spec forbade. Fixed to a literal `2s`, matching
  `ui/skeleton`. Precedent: `ui/spinner` `1s linear`, `ui/skeleton` `2s`.
- **`tests/run.mjs` imports every `tests/*.test.mjs` and calls its default
  export.** Pure-node tests must therefore be named `*.unit.mjs`
  (`parse-date`, `command-score`). One that was not aborted the entire browser
  suite and hid ~350 results. The runner now isolates per-file failures instead
  of dying, and reports a missing default export as a normal FAIL.
- **`message-scroller: button click returns to bottom` is a genuine
  pre-existing flake** — reproduced on a clean base (285/286, then 286/286 on
  identical code). Not caused by any phase-2 branch. Worth a dedicated fix; it
  is the second such flake after the combobox one in the 22–27 session.
- **Concurrency gotchas for the next fan-out session:** the test runner's port
  is now `VANILLIN_TEST_PORT` (was hard-coded 5199), and worktree
  `node_modules` symlinks need `node_modules` (no trailing slash) in
  `.git/info/exclude` or `git add -A` will stage them. Do not leave per-agent
  vite servers running — a dozen of them destabilises Chrome and produces
  test failures that look like real regressions.
- **zod/RHF devDependencies were added and then removed.** Task 40's spec
  called for verifying `@hookform/resolvers`' `zodResolver` against our
  resolver contract as a test-only dependency. It verified clean
  (`@hookform/resolvers` 5.5.3 + `zod` 4.4.3, 2026-07-26), but the agent also
  imported zod from a playground page, which broke `npm run build`. Decision:
  keep the verified result, drop all three packages, and guard our side of the
  contract with a hand-written RHF-shaped resolver instead — the zod test
  asserted zod's output, never that our engine consumed it correctly.
- **`@starting-style { transform: scale(0.96) }` corrupts
  `getBoundingClientRect`** taken right after `showPopover()` (task 43).
  Item-aligned select sets `transform: none` to measure, popper clears it.
- 2026-07-26 — task 52 landed (velocity threshold **1.0 px/ms**, not the
  spec's 0.5: Playwright's `mouse.move` produces ~0.65 px/ms for a short drag,
  which is indistinguishable from a slow deliberate swipe). Added a 16ms
  minimum-dt guard — velocity over a sub-frame interval is noise. Two testing
  gotchas: `dispatchEvent` on a modal `<dialog>` fires natively but React's
  delegated handlers never run, so drawer tests must use real Playwright
  pointer input (toast, not being modal, is fine with `dispatchEvent`); and
  `mouse.move({ steps: N })` varies 20–50ms run to run, so velocity assertions
  need wide margins.
- 2026-07-26 — task 54 done on `feat/view-transitions`. Browser support
  confirmed in Chrome 150 headless: `document.startViewTransition` and
  `view-transition-name` CSS both available. Cross-document transitions
  (`@view-transition { navigation: auto }`) exist in Chrome 126+ but are
  not relevant for SPA usage. Three call sites, all `withViewTransition`:
  theme toggle (circular clip-path wipe from button center), hash-route
  changes (default crossfade), list-detail shared-element demo. Duration
  and easing read from `--motion-medium`/`--motion-ease`; reduced motion
  skips the transition entirely. `setTransitionName` guarantees uniqueness
  by setting the name only on the active element at click time and clearing
  after. Pre-existing flakes: 2 resizable tests fail on the base commit
  (hover state timing, strict `>` where values are equal).
- 2026-07-26 — batch 49/61/62 landed via three concurrent worktrees,
  cherry-picked onto `feat/batch-49-61-62` with zero conflicts (written
  disjoint file lists held; 62 was sole owner of `registry.js`). One
  cross-task integration miss, fixed at the head: 62's Schema docs page made
  four docs-nav entries where `docs-shell.test.mjs` asserted three — workers
  correctly run only their own test files, so only the integrated suite
  caught it. Task 49: grouping + `manual*` modes; no windowing, no
  `content-visibility: auto`, per the measurements in the task file. Task 61:
  foregrounds now picked by measured WCAG contrast; object `brand` validates
  every key through `parseOklch` + `isSafeCSSValue`, unknown keys are errors;
  a primary-less object derives only the keys given (kit defaults fill the
  rest); string brand proven byte-identical to pre-61 output. Task 62:
  `lib/schema.js` + `schemaResolver`; zero new deps in either dependency
  block; pure-node tests correctly named `schema.unit.mjs`. Task file for 61
  named `tests/config-schema.test.mjs`; real file is `config-schema.unit.mjs`
  — caught at detail time, brief corrected it.
- 2026-07-26 — batch **59/60/63** dispatched to three worktrees. Chosen over
  64-first (HANDOFF's suggestion) because 64 records file hashes for every
  component and 39 rewrites every component's CSS: both conflict with 63's
  component edits and with each other, so each now runs alone after this batch.
  Task file for 59 written at detail time (it was the last unwritten one);
  design call recorded there — the bindings layer gets **its own slug**
  (`ui/form-fields/`) rather than a file inside `ui/form/`, because it imports
  `lib/use-form.js` and `ui/form` must stay copyable without the engine.
  File ownership assigned in writing, one owner per shared file:
  59 owns `site/registry.js`, 60 owns `styles/globals.css` + the theme
  scripts, 63 owns `ui/badge` / `ui/combobox` / `ui/data-table` /
  `lib/use-highlight.js`. Base commit suite: 583/583.
- 2026-07-26 — batch **59/60/63** all three passed supervision. Full suite run
  by the head in each worktree: 59 → 594/594, 60 → 589/589, 63 → 596/596; builds
  clean; ownership checks empty; 60's generator proved deterministic
  (`rm styles/defaults.css && npm run build` regenerates byte-identical). No
  rework sent. Three findings worth keeping:
  - **Task 59 found a live a11y bug it was posited to prevent.**
    `ui/select/select.jsx:41` destructures a fixed prop list with no `...props`,
    so the `id`/`aria-describedby`/`aria-invalid` that `FormControl` clones onto
    a `<Select>` vanish — the trigger has no id and `FormLabel`'s `htmlFor`
    points at nothing. Shipped and live in `site/pages/form.jsx:132-163`.
    `SelectField` wraps `SelectTrigger` instead. Fix for the demo page is written
    out in `docs/TODO/reports/task59.md`; giving `Select` a `...props` rest so
    the failure is loud belongs to 63/64.
  - **Task 63 found header column pinning was already broken on main.**
    `.data-table-sized .table-head { position: relative }` (0,2,0) out-specified
    `.data-table-pinned` (0,1,0), so pinned `<th>`s were never sticky. The
    existing test passed **vacuously** — it asserted computed
    `inset-inline-start === "0px"`, true for `relative` too. Fixed, and the test
    now asserts `scrollLeft > 0` and compares bounding rects.
  - **Task 60 revived a dead `prefers-contrast: more` border repair.**
    `forced-colors.css` was imported before globals' own `:root` at equal
    specificity (0,1,0) and lost on source order. New order is
    `defaults.css` → `forced-colors.css` → machinery, so the repair wins. A
    behaviour change nobody asked for; taken because the alternative was writing
    the order down while knowingly re-cementing a dead a11y repair.
  Task 60's `van.defaults.json` deliberately carries **no `theme.brand`** — the
  kit palette is greyscale and brand derivation produces different numbers, so
  the 53 colour tokens are literal light/dark pairs. Machinery that stayed
  hand-written: shadows, the radius/space/motion ramps, `--*-hover` relative-colour
  derivations, `color-scheme`.
- 2026-07-26 — batch 59/60/63 merged to `main` (`bc53d3cc3c42`). Integrated
  suite **613/613** = 583 base + 11 + 6 + 13; the three test sets were disjoint,
  so unlike the previous batch there was no cross-task integration miss. All
  three worktrees and local branches removed. Two operational lessons for the
  next `--spawn`, both now in HANDOFF's fan-out section: **never detect worker
  liveness by tmux `pane_title`** (claude overwrites it with its own status line
  within seconds, so the supervisor reports every pane dead immediately — match
  on `pane_id`), and **never poll with a bare zsh glob** (`for f in
  reports/*.done` aborts the whole monitor on `nomatch`).
- 2026-07-27 — task 64 (component-contracts) done on `feat/component-contracts`,
  8 commits, suite **667/667** (665 + the 2 known drawer flakes, 14/14 in
  isolation), build clean. `scripts/manifest.mjs` writes `ui/*/.van.json`
  sidecars (SRI-style hashes, unknown fields preserved, idempotent `--write`);
  `tests/conformance.unit.mjs` (19 checks) + `tests/manifest.unit.mjs` (15) now
  run inside `npm test` — `tests/run.mjs` executes every `*.unit.mjs` as a child
  process before the browser files. Findings the suite forced out:
  - **36 real ui→ui edges, not the 19 estimated** — and one was fiction:
    `data-table` imported `Checkbox` without using it. Dead import removed.
  - **7 stateful components had no tests at all** (accordion, checkbox,
    collapsible, radio-group, switch, tabs, toggle — the oldest components,
    pre-convention). 47 browser tests added.
  - **18 exported components destructured props without a rest.** 12 are
    provider-only (no DOM node) and sit in a reasoned `PROVIDER_COMPONENTS`
    allowlist; 6 were real: four data-table parts now spread rest, and
    `Select`/`Combobox` forward leftover root props to trigger/input via
    context — which fixes the live form-page bug where `FormControl`'s cloned
    `id`/`aria-describedby` vanished (task 59's finding; regression test in
    `tests/form.test.mjs`).
  - Every conformance rule was deliberately broken once to prove the failure
    names file, rule and fix; that exercise itself caught two holes (the
    registry-duplicate regex matched nothing against unquoted keys — now also
    asserts non-empty extraction — and one-line CSS rules evaded the motion
    checks).
  Docs: `site/pages/docs/contracts.jsx` (manifest format, lint-contract
  caveat, add-a-component checklist). Conformance keys allowlists by intent —
  indeterminate loops, static components, providers — each entry with a reason.
- 2026-07-27 — task 38 (cli) done on `feat/cli`, 8 commits, suite **669/669**,
  build clean. `bin/van.mjs` ships `init` / `add` / `diff` / `build` / `list`
  with `--cwd`, `--dry-run`, `--overwrite` (`--force` alias), `--yes`,
  `--silent`, `--no-color`; `registry.json` is generated by
  `scripts/build-registry.mjs` from the same `deriveRequires` the manifests use,
  so the upstream graph and the per-copy sidecars cannot disagree.
  `npm run contracts` refreshes both. Decisions and surprises:
  - **Sub-task 8 added mid-task, user-approved: framework awareness.** shadcn
    detects frameworks for four reasons; two cannot apply here (no Tailwind
    config, no npm deps) and two do. `init` sniffs `package.json` for
    next/vite/remix/astro, records `framework` + `rsc` as top-level config keys
    and puts stylesheets where that framework keeps them (`app/` for App
    Router, `src/styles/` for Vite). Under `rsc`, `add` prepends
    `"use client"` to copied JSX that calls a hook or `createContext`.
    **Zero of the 68 components carried the directive**, so before this every
    stateful component was broken in a Next App Router server component. The
    kit's own files stay directive-free: shipping them would make non-Next
    bundlers warn about module-level directives, and it would touch 60 files.
  - **The sidecar must hash the bytes written, not the kit's tree.** With RSC
    injection the copied file legitimately differs from `ui/<slug>/<slug>.jsx`,
    so recording kit hashes made every injected file read as consumer-edited on
    the next `add`. `fileState` now takes the expected *content*, and `diff`
    compares against `kitFileContent()` too — one transform, three call sites.
  - **Four per-file states, and only `edited` blocks**: `missing` /
    `identical` / `unmodified` (matches the record, so upstream moved — safe to
    overwrite) / `edited`. Atomicity is per component; other components in the
    same `add` still land.
  - **Path safety is an allowlist, not a filter** — slugs are looked up in the
    registry, so `../evil` fails as "unknown component" before touching a path.
    `paths.*` values are validated by `pathError()` (no absolute, no `..`, no
    backslashes) in both the schema and `loadProject`.
  - `van diff` on the kit's own checkout reports all 68 components matching —
    a free self-check that the registry, manifests and working tree agree.
  - **Verified from a bare clone with no `node_modules`** (`git clone` +
    `node <clone>/bin/van.mjs init && add button dialog data-table` → 28 files,
    `diff` clean), which is what the `npx github:` path reduces to. The
    over-the-network `npx github:parkrw/vanillin#feat/cli` check and rendering
    the result in a real app still need the branch pushed — user-gated.
  - Small parity items all landed in the same file: `--cwd`, shadcn's flag
    vocabulary, `@/*` resolution through `tsconfig`/`jsconfig`
    `compilerOptions.paths` (JSONC-tolerant), a registry `type` field, and a
    four-escape ANSI helper that disables itself when piped or `NO_COLOR` is set.
  Docs: `site/pages/docs/installation.jsx` and the README install section both
  said a CLI "is planned"; both now document the real thing.

## Task 39 — container queries (2026-07-27)

- **Support (Chrome 150, round-tripped, not just `CSS.supports`):**
  `container-type: inline-size`, `cqi` units and even `container-type:
  scroll-state` all resolve. No fallback path is needed for the target, but
  every rule is still written as a *narrow override* (`max-width`) so a browser
  without support renders the pre-task layout rather than a broken one. The one
  exception is `.field--responsive`, whose base state is the stacked layout and
  whose enhancement is `min-width` — no support there also means stacked, which
  is the safe direction.
- **An element never matches a query against a container it declares itself.**
  `@container (min-width: X) { .foo { … } }` where `.foo` also sets
  `container-type` resolves against `.foo`'s *ancestor* container, so it either
  matches the wrong box or (with no ancestor container) never matches at all.
  Verified empirically: `flexDirection` stayed `column` on a 300px self-querying
  container asking for `min-width: 200px`, while the same query on a child of a
  300px container gave `row`.
  - **This was a live bug in `ui/field`.** `.field--responsive` declared
    `container-type` and then queried itself, so it never switched to the
    horizontal layout on its own. It appeared to work only because
    `site/pages/field.jsx` wrapped the demo in an *outer* `containerType:
    inline-size` div, which the anonymous query then matched — the field was
    responding to the wrapper's width by accident. The wrapper's
    `containerType` is now removed and the field queries its own named
    container correctly.
  - **Consequence for the whole task: layout flips must be expressed as
    descendant properties.** `flex-direction`/`grid-template-columns` on the
    container's own box cannot respond to its width, so the pattern is
    `flex-wrap: wrap` (or the grid) declared unconditionally on the root and
    only the *children's* `flex-basis`/`grid-column` inside the query.
    `.field--responsive` uses `gap: var(--space-2) var(--space-3)` so row-gap
    serves the stacked layout and column-gap the side-by-side one, since `gap`
    is a root property and cannot be queried either.
- **Every container is named** (`vanillin-card`, `vanillin-item`,
  `vanillin-field`, …). A query naming a container that does not exist silently
  never matches — verified — so names must be exact, but the same property makes
  a mis-scoped query fail safe instead of claiming an unrelated ancestor.
- **Thresholds are literal `rem` values.** Container query conditions cannot
  read custom properties, so this is a deliberate exception to the tokens-only
  rule.
- **Stacked table mode lives in `ui/table`, not `ui/data-table`** — a deviation
  from the task file's file list. `.table--stack` is a modifier of `.table`, and
  `ui/data-table` does not render a table at all: it ships helpers and the
  consumer composes `TableRow`/`TableCell` itself. Putting the rules in
  `data-table.css` would have made a `ui/table` feature invisible to anyone
  using `ui/table` directly. `data-table.css` carries only the part that is
  genuinely its own — pinning and the resize handle standing down, since column
  features are meaningless once there are no columns. Those selectors are each
  one step more specific than the rule they switch off, because `@container`
  adds no specificity and the pinning rules run up to (0,4,0).
- **`ui/table` now sets explicit ARIA roles.** Changing `display` on table parts
  strips their table semantics, so a stacked row would be announced as orphaned
  text. Explicit `role="table"/"rowgroup"/"row"/"columnheader"/"cell"` survives
  the display change and is spread *before* `{...props}` so a consumer can still
  pass `role="rowheader"`. The header row is therefore visually hidden and never
  `display: none` — assistive tech keeps announcing the real column headers, and
  the `::before` label from `data-label` is decoration for sighted users only.
  `data-label` is the consumer's to set: `ui/table` never sees the column list.
- **Sheet headers stay start-aligned** (`.dialog.sheet .dialog-header`). Moving
  dialog reflow onto the container means a 20rem side sheet now qualifies as
  "narrow", and it would otherwise have picked up the centred-header treatment
  that only belongs to centred modals. Its footer does stack, which is the win.
- **Dialog reflow changed behaviour on purpose.** The header/footer switch was a
  viewport media query at 640px and is now a 24rem container query, so dialogs
  on viewports of roughly 416–640px get the roomy row layout they always had
  room for, and side sheets get the narrow one at any viewport. 24rem was chosen
  over a closer-parity 28rem for slack: the 32rem desktop dialog has 464px of
  content, and a density change that grows padding must not be able to flip it
  into the mobile layout.
- **`ui/sidebar` deliberately gets no container.** It swaps to a Sheet via
  `matchMedia` in JS with the CSS mirroring that same 768px breakpoint. A
  container query cannot drive a render decision, so a second mechanism would
  only desynchronise from `isMobile`.
- **Verification note:** the popover case does not assert which side the overlay
  opens on — collision handling flips it legitimately. It opens the same popover
  with containment on and then off and requires identical geometry relative to
  the trigger, which is the actual claim. Width is compared as a delta against
  the trigger because the popover's min-width tracks its anchor and dropping
  containment reflows the table's columns by a fraction of a pixel.

## mode-toggle + task 68 E1 — light/dark swap (2026-07-29)

Landed `ui/mode-toggle` + `lib/use-color-scheme.js` + a demo page; the nav toggle *is* the component now, which pays down ISSUES A2 for one component. Shape and the rejected alternatives are in `docs/DECISIONS.md`; what's worth keeping here is why E1's three defects were invisible:

- **The duration was silently pinned to a fallback.** `--motion-medium` is `calc(200ms * var(--motion-scale))` and is **not** `@property`-registered, so `getPropertyValue` returns that literal string and `parseFloat` gives `NaN`. The old code fell through to 200ms while the site runs `--motion-scale: 2.5`, i.e. everything else was 500ms.
- **A second clock raced the first.** `site.css` killed `animation` on `::view-transition-old/new(root)` but not on `::view-transition-group(root)`, which kept its 250ms UA default and outlasted the reveal. That was the mid-sweep stutter.
- **Two sources of truth for `.dark`** — `site/app.jsx` and the demo page each held `useState` and both wrote the class, so whichever rendered last won and clicking one then the other did nothing. Fixed by `site/color-scheme.js` (site plumbing, not kit API), which seeds from `systemPrefersDark()`.
- **The first version of these tests asserted the shape of the animation object and passed while nothing rendered.** Every motion assertion in `tests/mode-toggle.test.mjs` is now about rendered output — the swing read back as a computed rotation at sampled instants, the light as a screenshot diff.

## Task 68 — bug batch, sub-tasks 5/6/7 by concurrent fan-out (2026-07-30)

Three worktrees off `da1ea95caac5`, one commit each. Worktree shas were C5 `76c28b8da75b`, E2 `913325d47400`, C4 `6e0d45a6167c`; all three were **rebased on merge**, so on `main` they are C5 `ff6cac152716` + `6a18d1e31d51`, E2 `197b9a9d0afe` + `a9512c7946cf`, C4 `6f1470ab2948`. Mechanics and the lessons are in `AGENTS.md` under Fan-out. What the work itself established:

- **Two of the three stated diagnoses were wrong**, and both survived only because the workers were told to measure first and to stop rather than force the stated fix. E2's two suspected causes were falsified outright — the real cause is that `height: 0` cannot collapse a padded border-box, and a zero-height flex child keeps its `gap` slot. C4's cause held but its prescription needed `white-space: nowrap` added and `min-width: 0` dropped.
- **E2's fix landed in neither of its listed files**, because `ui/accordion` already implemented the contract `ui/collapsible` was missing. The two share the `usePresence` recipe almost line for line; the divergence looked accidental.
- **Three of the specified assertions would have passed against broken code** — written up under H1 in `docs/ISSUES.md` as the starting point for sub-task 9.
- The `files:` lists in task bodies are wishes, not inventories: two named test files did not exist, and two sub-tasks needed a demo-page fixture they didn't list.

## Task 68 — sub-task 8, D8 empty-state misalignment (2026-07-31)

One commit on `fix/empty-page-alignment`: `71aa0516b940`.

- **The stated diagnosis was wrong outright** — the third time in this task. `.pg-section` was already on every section of `site/pages/empty.jsx`, and the page's chrome measures pixel-identical to `card` and `alert`. Nothing about the page was misaligned; the demo just had no visible bounds, so `ui/empty`'s own centring read as drift against a column of left-anchored bordered demos.
- **The fix belonged to the docs site, not `ui/`.** Upstream leaves Empty full-bleed on purpose so it can fill a parent slot, and supplies the frame from its docs. `.pg-empty-frame` reuses `.pg-cq-panel`'s dashed convention.
- **Geometry could not have caught this.** The specified assertion passes against the broken code, and so does a left-edge check on the demo box — a container with `border-width: 0` reports the same rect as one that paints. Only a pixel sample distinguishes them, and a *dashed* border needs the whole edge scanned: a single mid-height sample lands in a gap and reads as unpainted.

## Task 68 — sub-task 9, H1 assertion sweep (2026-07-31)

One commit on `test/assertion-precondition-sweep`, `12cc896f9787` in the branch, **`c7f0664d119e` as merged**. Only `tests/` changed.

- **Four real instances out of twenty candidate files**, the rest already sound — the triage and the reason for each exclusion are under H1 in `docs/ISSUES.md`. Grepping for `eq(..., "none")` and friends over-reports badly: readouts of demo `textContent`, explicit opt-in values like `forced-color-adjust: none`, and reads of inline style or custom properties (which return `""` when absent) are all self-guarding.
- **`ui/scroll-area`'s overscroll squish had shipped with no real coverage.** Both tests asserted `transform: none`, no positive case existed, and deleting the feature left the suite green. Two independent causes, either alone sufficient: the gesture fired one `touchmove` when the transform is not written until a *later* move, and CDP's `Input.dispatchTouchEvent` delivers no touch events to the listeners in this harness at all.
- **`Input.dispatchTouchEvent` does not work here** — instrumented with listeners, zero events, `hasTouch` on or off. It was the suite's only CDP-touch user. Synthesise `TouchEvent` in-page instead; `tests/scroll-area.test.mjs` has the recipe.
- **The check that matters is deletion, not green.** Every amended assertion was confirmed by removing the feature and watching it fail — the squish (3 failures) and the status-dot pulse (2). An absence-assertion that survives deleting the thing it describes is not a test.
- Worth its own task, deliberately not absorbed: this swept assertions expecting an absence. The squish suggests the inverse question — which features have tests that never exercise them at all.

## Replan — 71/72/73 added, task 68 closed out (2026-07-31, `/cycle --adjust`)

No code. Three rows added and the index reconciled against what actually merged.

- **Order is now `68 ✓ → 71 → 72 → 73 → 65 → 66 → 67 → 69 → 70 → 30`.** 71 and 72 inherit 68's rationale — user-visible bugs before new features. 73 sits ahead of the CLI because H1's origin bug survived on `main` for months behind a passing test, but it is the one row here that can slide right.
- **71 is triage-only, deliberately.** Task 68's stated diagnoses were wrong three times out of nine and its `files:` lists were incomplete four times. Splitting find-and-measure from fix means 72 works from measured causes, and 71's output is what makes 72 estimable at all — `~L` on 72 is a placeholder until then.
- **The unswept surface is 42 pages, not "~40 components"** — `site/pages/form.jsx` through `view-transitions.jsx`. Counted, not estimated.
- **72 absorbs the residue 68 left unowned**: D1–D6, F1–F4, C6, E3, I1. G1–G4 stay out — load-dependent timing flakes need a reproduction approach, not a component fix.
- **Four recorded shas resolved to no branch.** C5, E2, C4 and H1 were each rebased before merge and the docs kept the pre-rebase sha; `git branch --contains` found them on nothing. Corrected in `docs/ISSUES.md`, `task68-bug-batch.md` and above. `docs/TODO/reports/` was left alone — it is point-in-time worker scratch and was accurate when written. **Record the sha after merge, not at commit time.**

## Task 71 — docs-site sweep (2026-08-01)

Branch `docs/site-sweep-triage`. Triage only: two new scripts, `docs/ISSUES.md` rewritten in the D/F/C/I sections, no `ui/`, `lib/` or `site/` change. Suite unchanged.

- **Swept 79 pages, not the 42 the banner named.** The banner counted `site/pages/form.jsx` onward and got 42 where the directory has 44; it also never counted the five `site/pages/docs/` pages. Routes come from `site/registry.js` now — a page file nothing routes to is unreachable, and a route is what the reader actually sees.
- **56 raw contrast hits and 38 cursor hits collapse into four root causes.** `--border` at 1.26:1 light / 1.48:1 dark (D9), `--muted-foreground` on `--muted` at 4.34:1 light (D10), seven component `cursor: default` declarations out-specifying the global element-selector rule (F5), and that rule listing ARIA roles but no native input types (F6). D1/D2/D3/D5 are all D9; F1/F2/F3 are all F5. 72 fixes four declarations, not twenty components.
- **axe cannot see the D family at all.** Its `color-contrast` rule measures text only, and every original D item is a border or a track — non-text, WCAG 1.4.11. A text-only sweep reports a design system with a 1.26:1 border token as clean. That is why `scripts/contrast-nontext.mjs` exists as a second tool rather than a flag on the first.
- **The control probe is what proved the diagnosis.** `.input`'s border was measured as a baseline nobody had complained about and failed identically to the four reported components. Without it the evidence reads as four component bugs. Add an unreported control to any sweep that is trying to tell "systemic" from "local" apart.
- **Two of the user's items did not reproduce as described** — re-aimed, not closed. D4 blames calendar borders, but `.calendar-day-button` is `border: none` (`ui/calendar/calendar.css:122`); what the eye saw was D9 on the surrounding frame. D6 blames the time text, which measures 19.80:1; the muddy element is `.time-picker-separator`, which is D10's token pair.
- **Computed colours come back as `oklch()`/`oklab()`.** The first version of the probe parsed the numbers out of the string and reported a uniform 1.00:1 for everything — plausible-looking garbage that would have sent 72 after every token in the kit. Convert via canvas `fillStyle` and composite alpha over the resolved backdrop. Any future colour measurement in this repo hits this.
- **Dark mode has zero text-contrast violations across all 79 pages.** The D items were written "light **and** dark unless noted"; for text that framing is wrong. Non-text still fails in both.
- **The screenshot half found almost nothing** — four opus agents over 88 images returned three defects, all docs-page markup (C7, C8), none in `ui/`. Machine measurement found everything else. Weight the next sweep accordingly.
- **K1 became task 74 rather than joining 72.** 73 of 79 pages overflow at 380px and nothing overflows at 1280; that is a reflow project across `site/pages/`, and it needs a scope call — whether the docs site targets phones — before anyone details it.

## Task 91 — console-ck-look (2026-08-25)

- **Scoped token overrides re-theme a whole subtree of kit components.** `.ck-console { --background: …; --primary: …; --sidebar: … }` gave tables, badges, cards and the panels the CloudKey palette with zero component CSS changes. Two traps: `--primary-hover` is derived at `:root` and must be re-derived alongside `--primary`, and `light-dark()` resolves where the token is declared, so a `color-scheme: dark` topbar still sees the light values and needs its own neutrals.
- **A custom property set on the element itself beats the ancestor override its API promises.** `live-value.css` first declared `--live-value-up` on `.live-value`; the console's orange never applied and the docs test passed because it probed a sibling. Read with `var(--x, fallback)`, and test overrides on the element with a forced attribute.
- **Fixed-width icon strips do not fit percent-sized ResizablePanels.** The folded rail renders outside the group; the group is keyed on the fold state so panels re-register cleanly.
- **The user's four open questions were answered by defaults after a 60s silence**: breadcrumb-only third bar, ring always pulses + badge glow opt-in, keep Acme Cloud, branch immediately. Recorded in the task file so the user can reverse any of them.

## Index history through 90 — moved out of README.md (2026-08-27, `/cycle --adjust`)

Verbatim copy of the README `**History:**` paragraph as it stood on 2026-08-27; per-task detail is also in each task file's `## Handoff`.

**History:** batch 5 merged 2026-08-17 — **85** ✓ (`docs/shell-width-gap`: gutter 40→80px at laptop widths, cap 68→72rem, one `--pg-gutter` knob task 74 must keep) and **86** ✓ (`docs/usage-order`, PR #7: Default leads, Usage on the Code tab sits second, on every page; 7 documented raw-coordinate/nav-menu exceptions; `scripts/sweep-section-order.mjs` is the rerunnable guard). **Suite baseline correction from 86: 759/762, not 760/762** — the third failure is the known `navigation-menu` hover flake, confirmed against unmodified sources; post-merge suite is recorded in each task file's Handoff. **87 merged 2026-08-17** (`feat/home-console-showcase` — CloudKey console mock below the hero, kit-only, glass chrome; the design reference turned out to be the "CloudKey Console" claude.ai/design project, built in a separate session, dep on 85 waived by the user). **2026-08-17 second review of 87:** rebrand Acme Cloud 1.0.0, grouped sidebar per the user screenshot, Support/Settings panels, decorative theme toggle, tooltips, richer row actions, progress-ring showcase — seeded as **88 + 89** (Owns disjoint, spawn together; supervisor wires 89's panels into 88's slots after both merge). **Batch 6 merged + integrated 2026-08-17:** 88 ✓ and 89 ✓ merged into local main, then `feat/console-integrate` wired 89's `SupportPanel`/`SettingsPanel` into 88's page cases, mounted `StatusShowcase` on the Utilization page, and deleted the placeholder `PanelSlot`. **Suite baseline is now 784/787** (same 3 known failures; drawer timeouts seen once in a full run were load flakes, 15/15 in isolation). Worktrees `../vanillin-task{88-console-rebrand,89-console-panels}` and their merged branches are safe to remove; remote branches `feat/console-rebrand-nav`/`feat/console-panels` deletable by the user after push. After both merge, the head wires 89's panels into 88's `SupportPanelSlot`/`SettingsPanelSlot` and places `StatusShowcase` (~20 lines in `site/showcase/console.jsx`). `main` sits 3 ahead of origin (user pushes); PR #7 closable; remote branches `docs/shell-width-gap`/`docs/usage-order` deletable by the user. **Next: 90 (console route, ~S), then 84 (token guard), 74 (mobile), console kit.** 82 COMPLETE 2026-08-16 (suite 760/762); worktree `../vanillin-task82`, branches `docs/completeness`/`docs/emdash-sweep`, and the "task82 interrupted-worker pages" stash are all safe to remove. **Batch 4 landed after an interrupted run (2026-08-16).** The 82 worker (Opus 5, `--effort max` from since-fixed skill text) fanned out 12 subagents and was killed mid-flight on 2026-08-13; a salvage session sorted the wreckage. Merged into `main`: **83 complete** (`fix/overlay-stacking` — nav-menu viewport z-index + regression test + probe covers all ten overlays) and **82 partial** (`docs/completeness` — `defaultTab` API, full page audit in the task file, use-form/form-fields/home/data-table + ~30 small pages to standard). Merged suite **759/761**, build clean; the 2 failures are the pre-existing slider-cursor pair. **82's remaining work:** 20 pages whose half-written rewrites were reverted (stashed as "task82 interrupted-worker pages" for reference — treat as unreviewed), plus the em-dash sweep (334 left, do last). **81 merged 2026-08-16** (`docs/layout-measure`, finish commit `66533a1`); post-merge suite **760/762** — only the slider-cursor pair. Worktrees `../vanillin-task{81,83}` are safe to remove; `../vanillin-task82` stays. **Next: 82's remaining 20 pages, then 84, 74 (now unblocked), console kit.** Run `/cycle --adjust` to reconcile. Note for future fan-outs: caps now live in `~/.claude/CLAUDE.md` — max 4 agents total, never `--effort max`, workers at session model or one tier lower.

## Order wizard relayout — a quarter of tabs beside one card (2026-09-24)

Branch `feat/order-two-column`, reshaping PR #68 per issue #67. Left quarter: the steps as `ui/tabs` in two centred rows, the current step's options, one CTA foot. Right three quarters: one `ui/card` whose header holds the total (a region, not a card in a card) and the tools, then the vDC/VM table edge to edge, then the pager. Location is the site only — a users radio, the recommendation, site cards with DFW/CHI/SLC monograms on `ui/avatar`, Compare sites; billing and name moved to Review. Quick/Custom path, workload picker, header cart, price rail, mobile bar, on-page receipt and the Compact/Comfortable toggle are deleted; rows are compact only. No `ui/` edits.

- **Every override of a kit class wins on specificity, never on source order.** Arriving at `#order` from `#console` loads the order's kit sheets (`toggle-group`, `radio-group`, `pagination`, `menubar`, …) *after* `console.css`; a fresh `/order.html` loads them before it. A bare `.ck-users { display: grid }` therefore lost to `.toggle-group { display: inline-flex }` on one route only, and the users control ran under the table — which is why earlier QA on a fresh load missed it. Every such rule now carries the kit class (`.radio-group.ck-users`, `.card.ck-site`, `.input.ck-vm-input`, `.hover-card.ck-spec-card`, …). A CDP audit (`CSS.getMatchedStylesForNode`, every property where a `console.css` rule and a `ui/` rule tie on specificity for a rendered element) found 34 ties across 13 classes and now finds none; the suite walks both routes and compares the computed layout. Two kit-only ties surfaced on the way: `ui/pagination`'s Previous/Next padding against `ui/button`'s (pinned in `console.css`), and a consumer `display` at two classes against `.hover-card:not(:popover-open) { display: none }` — so `.ck-spec-card`'s grid is declared for `:popover-open` only.
- **Five labelled tab triggers do not fit the quarter.** Measured at 1280: 304px of column, ~390px of triggers at the kit's padding, 304px of label ink alone. Chosen with the user: two rows, `1 Location 2 Infrastructure 3 Storage` over a centred `4 Add-ons 5 Review`, plain digits instead of the circled number, 0.75rem labels. Montserrat is only named in the font stack, so the ink follows each machine's fallback; three labels have to fit row one under a wider fallback than the Mac's, and 0.75rem leaves ~10px there, ~30px here. `ui/tabs` cannot wrap as-is (`.tabs-trigger { height: calc(100% - 1px) }` of a one-row list paints row two under the panel); the trigger's block size is overridden, as the software tabs already do. Kit issue to file.
- **`@container ck-console` measures the whole frame, not the quarter** (~19rem at 1280), so every narrow-column rule is a base rule; the only order container query left is the 64rem stack. The card's own `vanillin-card` container stacks the total under the name below 34rem.
- **The vDC group row keeps to the columns.** One `colSpan` cell printed site, GHz, GB and storage under MACHINE while SITE/SIZE/IMAGE/COUNT stayed empty and POOL DRAW sat over the vDC's price. It is now one fact per visible header (`VDC_FACTS`, keyed by column id, so hiding a column drops its cell too), and the price column reads "Monthly" for both rows. Cell inline padding is 0.5rem: eight columns of selects and inputs have to fit three quarters of a 1280 frame without a sideways scroll.
- **The card fills the row.** A short table beside a long step left the three quarters bare; the section stretches, the table region grows, the pager holds the foot. Nothing is sticky (a sticky column taller than the viewport hides its own far edge).
- **The receipt cap is `min(70vh, 40rem)`.** Measured at the card's 24rem width, where each line's meta wraps under its label: 37rem default, 57rem with protection, backups and three add-ons. At 30rem every receipt scrolled and hid the total with tax.
- **`draft.workload` stays as a hidden default** ("general"): it still picks the new VM's size. Old exports carrying `path` import; `sanitizeVdc` drops it.

**Second pass, same day.** The steps went back to one strip across the top (`.tabs.ck-order-wizard` › `.tabs-list.ck-order-steps`: main's numbered circles and orange rule, kit classes in every selector); the two-row quarter is gone and the side column is a plain div. Location lost the users question and the recommendation line; the site cards keep the Recommended chip, read from `draft.users`, which stays a hidden default like `workload`. Infrastructure lost Software, Size and Compare all plans and is Network and Included. Access moved into `access-dialog.jsx`: Add VM (toolbar and row menu) opens it as "Add a machine to ‹vdc›" and saves the vDC's access with the machine; the access issue's link opens the same dialog as a fix, so `goTo(step, "access")` opens it instead of a step. It validates with `accessIssue()` before it closes, so no machine lands without a way in and a committed vDC never carries the problem.

- **The pools follow the machines.** With the sliders gone an overdraw had no control left to fix it, so `fitPools` grows CPU and RAM to the step that fits, never shrinking, on Add VM, count/size/image edits, Duplicate and import. The cpu/ram issues survive only past a pool's ceiling and say so. `draft.image` is a hidden default for the same reason, and `sanitizeVdc` checks an imported image against the catalogue.
- `COMPUTE_PRESETS`, `SOFTWARE_TABS` and `ORDER_COPY.headroom` had no consumer left and are gone.

**Third pass, same day.** The user wanted CPU and RAM back and the layout turned around: the options on the left three quarters, the price card on the right quarter, the table under both at the full width. Infrastructure is Size (the four plan cards and Custom, the CPU and RAM pool sliders, the draw line, Reserve headroom, Compare all plans), Network and Included again; `COMPUTE_PRESETS` and `ORDER_COPY.headroom` are back. `fitPools` stays: Add VM still grows a pool it would overdraw, and the slider is now the way to shrink one, so the cpu/ram issue reads "Grow the pool or shrink a machine" again unless the machines draw more than the pool's ceiling. `total-card.jsx` became `price-card.jsx`: `PriceCard` is the kit's card (`.card.ck-order-total-card`, kit class in the selector) holding the name and site, the live total with the receipt hover behind it, one button per billed group that sums the receipt's lines and jumps to the step that sets them, the sums, the whole order, and the billing note. It is `position: sticky` in the aside because it is short; the 64rem stack turns that off. The table card lost the total and gained a title with its counts. The foot is a row again: summary at the start, Continue or Deploy at the end at its natural width. Sections stay one column, hints capped at 72ch, and the grids take the width: sites three across, plans five, sliders and `.ck-order-two` two, BCDR three, all stacking under 48rem; the plans go three across under 72rem (three quarters of the frame is short of five), back to five once the body stacks, three under 48rem and two under 40rem.

**Fourth pass, 2026-09-25.** Infrastructure fits one 14-inch laptop screen (1512×860 viewport in the docs SPA, under its nav) on either size tab; the table is a scroll below, behind a `ui/separator` at the top of its section. Plans and Custom are `ui/tabs` in the Size head (four plan cards, then the pool sliders and headroom), the live draw line takes the place of the static hint, and Network sits beside Included (`.ck-order-two.ck-infra-pair`). The step lede, the header lede (no 72ch cap), the pool and IPv4 blurbs and the per-plan "estimate" were cut to fit; measured with Verdana forced as the sans, the foot still ends inside 860, so CI's fallback font should not break the fit test. A new vDC starts empty: `newOrder` and Add vDC add no machine, the last machine can be removed, and an empty vDC gets one placeholder leaf row (`placeholder: true`) so the table's own grouping, filter and paging carry it. Groups order by vDC id (`lib/use-data-table` sorts by value), not by where the placeholder sits. Access moved from the vDC to each machine (`vm.access`, `ACCESS_DEFAULTS`), with a username beside the password; Add VM still asks first and starts from the vDC's last machine, else the order's, and each machine's row menu carries "Access…". The access issue names its machine and opens that machine's dialog; `sanitizeVm` gives a machine from an older export its vDC's access. Only a vDC with machines needs storage.

**Fifth pass, 2026-09-25.** Six steps: Location, Infrastructure, Storage, Backup & DR (the explainer, protection, backups), Add-ons (edge services, licences), Checkout (billing and name, save and share, deploy). Each is an icon in a 1.75rem ring with an uppercase label under it and a 2px rule to the next; the steps behind the current one fill orange and so do their rules, the current one is ringed, the rest wait in grey. The rules are `aria-hidden` spans between the triggers inside the kit's `TabsList` (its roving focus selects `[role="tab"]`, so they are skipped). "Done" is positional, not validated: a flagged step still carries its count on the ring's shoulder. Continue left the foot for the strip's end, beside a Machines button that scrolls the table section into view and focuses it (`tabIndex={-1}`, no ring: the scroll is the feedback); the foot renders only with issues to list, or on Checkout, where it holds the deploy summary and Deploy. Protection and the add-ons gate on the three base steps' issues (`BASE_STEPS`), not on every other step's, so an unnamed vDC no longer locks the add-ons; `IssueGate` in `form.jsx` is the one alert for both and for Checkout's "Not ready to deploy".

- **The price card fills the column.** The body grid stretches (`align-items: stretch`), the aside is a flex column, the card `flex: 1` and its content `justify-content: space-between` over a 1rem gap: on a short step the card is the taller column and the blocks sit at the floor; on Backup & DR they spread evenly through ~1100px. Nothing is sticky any more.
- **The table is one element on every step.** It moved inside `.ck-order-body` after the aside; `grid-template-areas` puts it under both columns (`"main aside" "table table"`) and on Checkout beside the card (`"main aside" "table aside" "foot aside"`), with the foot rendered after it in the DOM on that step only, so reading order and layout agree and the table's grouping, filter and open rows survive the step change. The separator that closes the wizard hides on Checkout.
- **Compare sites is always open**, a `.ck-compare-block` with its own head under the cards: Site and the three latency columns. Tax stays on the card and the receipt; `queue` and `seismic` left `SITE_FACTS`. Plans keep their disclosure.
- Measured 1280, 1512×860 (Infrastructure still on one screen on either size tab; the strip grew ~16px, the foot's ~60px went), 700 (the actions wrap under the steps at the 64rem stack). Suite 22/22.

**Sixth pass, 2026-09-25.** The step heading is gone: the strip names the step, and each panel opens on its sections, whose hints absorbed the step ledes (`STEPS` carries id and label only). The strip sticks to the top of the scroll (`.ck-order-strip`, z-index 5, a `::before` bleeding the page background 1.25rem past both edges so a card's shadow at the column's edge never peeks past it); the price card is its own height again and sticks 0.75rem under the strip, whose measured height the page writes into `--ck-order-strip-h` from a `ResizeObserver` (the actions wrap under the steps at the stack, and a fixed figure would be wrong there); the same variable is the table section's `scroll-margin-block-start`, so Machines lands the table under the strip, not behind it. The table sits in the left column under the options on every step (`"main aside" "table aside" "foot aside"`, no Checkout-only areas), so the card runs beside both; the rule still closes the sections above it except on Checkout. The order page's own theme toggle is gone: the site nav has one. Continue precedes Machines at the strip's end. The table has a head like every section's ("vDCs and machines", the count as a chip, one line), and the card's toolbar lost its title.

- **Infrastructure** is Size, then Network beside Advanced networking, both always open (no disclosure): Network holds what costs, the IPv4 slider and the uplink; Advanced the default network and anti-affinity. Reserve headroom and anti-affinity are `CheckLine`s in `form.jsx`: the kit checkbox, a bold label, a muted clause, no card. `ORDER_COPY.headroom` is now that clause.
- **Add-ons** gained Included, beside Licences; the edge services are two across.
- **Storage** carries a note under the mix: the tier names (HDD, Hybrid, SSD, NVMe) are performance classes, not the hardware (`ORDER_COPY.media`, `.ck-order-note`).
- **Backup & DR**: the protection tiers are three cards across, the meta a line under the name (not a pill, which wrapped on Hot standby) and the delta on the card's last line; backups are the switch beside its retention and price line.
- **Compact pass**: section gaps 0.5→0.375rem, bodies 0.75→0.5rem, panels 1.25→1rem; option, check, switch and line rows at 0.5rem 0.75rem; plan and site cards, BCDR items, compare tables and presets tightened. Storage was the reference density and is unchanged.
- Measured 1440×900 and 1280×720 on every step; Infrastructure still fits 1512×860 on either size tab (the foot ends ~780px). Suite 22/22.

**Seventh pass, same day.** The strip sticks (`position: sticky` at the scroller's top, z-index 5, a `::before` bleeding the page background 1.25rem past both edges) and the price card sticks 0.75rem under it, at `calc(var(--ck-order-strip-h) + 0.75rem)`; the page measures the strip into that variable with a `ResizeObserver`, since the actions wrap under the steps at the stack. The same variable is the table section's `scroll-margin-block-start`, so Machines lands the table under the strip. The table sits in the left column under the options on every step (`"main aside" "table aside" "foot aside"`), the card beside both. The order page's own theme toggle is gone (the docs nav has one; the standalone `order.html` now has none).

- **Nothing is priced by the hour.** `HOURS_PER_MONTH`, `hourly` and `moneyHr` left `pricing.js` with every consumer: the card's hourly line, the receipt's hourly column and its 730-hour note, the plan cards (monthly is the price), the plan comparison's Per hour column, the vDC row's `/hr`, the deploy label ("Deploy — up to $x/mo"), the CSV's `hourly_usd` and the mail summary.
- **The card lists one line per billed step, always**: Compute, Network, Storage, Backup & DR, Add-ons, at zero until they bill, each a way to its step (`GROUPS` in `price-card.jsx` carries the step and field). The receipt's groups follow: the edge services and Windows licences are "Add-ons", replication and backups "Backup & DR". The card names the site alone; the vDC's name is the table's.
- **The total says it hovers**: a blue "Itemised receipt" cue under the figure, its chevron pointing left, where the card now opens (`side="left"`, `align="start"`), over the options, where a tall receipt has the room. `lib/anchor-position` clamps the card 8px inside the viewport on the cross axis and the cap is `min(calc(100vh - 1rem), 40rem)`, so the bottom is never cut off; the receipt scrolls inside.
- Site cards stack: the monogram over the name with the radio across from it. Figures in every table sit at the right, header included (`.ck-num` on the comparison headers, `data-col` on the order table's cells, `justify-content: flex-end` on the vDC price, which is a flex row). The latency headers read "Texas & the South", "Midwest & Northeast", "Mountain West & Pacific".
- Suite 22/22 on the order page; the full suite was 944/944 before the last batch and is rerun after it.

**Eighth pass, 2026-09-26.** Location: the Site hint runs the column (no 72ch cap on that one section); the site cards lost the city and sales-tax line (tax stays in the receipt and the price card) and carry the monogram at the top's end, just left of the radio; Compare sites folds behind a `Disclosure` again, and its latencies sit centred (`.ck-compare--center`), while the plans' figures stay at the right. Continue and Machines are one size, a two-column `1fr` grid, so Machines follows Continue's label from step to step. Every vDC row's (…) and right-click menus end in Delete, the draft's included: a committed vDC leaves the order, the draft takes its machines with it and the form holds a fresh draft (`freshDraft`, shared with Add vDC, keeps users, site, workload and image). The site cards are one row of name, monogram and radio centred on each other, the sentence under it, and DFW's sentence is now where it is and who it suits, like Chicago's and SLC's, with no capacity or catalogue claims (the hidden "Everywhere" rationale too), so all three run the same three lines at 1280 and 1440. The cards' grid has `grid-auto-rows: 1fr`, so a fourth site wraps to a card as tall as the rest. Suite 22/22 on the order page.

**CI fix, 2026-10-01.** `context-menu` failed CI on this PR (#80), and fails about half of local runs on an unmodified `main`: Chrome 154 stopped hiding an open popover on `contextmenu`, so the second-spot test pressed Escape before `openAt`'s deferred open ran, and that open re-showed the menu over the Escape. `openAt` now skips the open after an Escape or a press; a new test drives the race in one task, red 3/3 on the old component, and the suite went 6/6. Recorded in `docs/QUIRKS.md`. The next CI run failed on the rail-restore test instead (#81): the rails re-fit in a render after the frame's `ResizeObserver` fires, and the test measured once the frame was wide, before that render; it now waits on `--pri-w`/`--sec-w`, as its narrowing loop already did (6/6 locally, from 1 in 3).


## ui/chart — upstream's chart shell on hand-rolled SVG (2026-10-01)

Branch `feat/chart`. `ui/chart` ships `ChartContainer`/`ChartStyle`/`ChartTooltip[Content]`/`ChartLegend[Content]` as upstream has them, over cartesian primitives drawn here under the Recharts names (`BarChart`/`LineChart`/`AreaChart`, `Bar`/`Line`/`Area`, `XAxis`/`YAxis`, `CartesianGrid`, `LabelList`); the scales, nice ticks, stacking, bar slots, curve paths and tick thinning are pure functions in `lib/chart-math.js` with their own Node suite. Settled in `docs/DECISIONS.md`: cartesian first, `light-dark()` for `theme` config, `natural`/`basis` → monotone. The tooltip is absolute inside `.chart-plot` from plot-relative pointer coordinates, not an overlay. Sparkline (#46) stays open and can reuse `pointScale` + `linePath`.

## ui/sparkline — the console's trend line as a kit component (2026-10-02)

Branch `feat/sparkline`, closes #46. `ui/sparkline` is the console's hand-rolled `Sparkline` rebuilt on `lib/chart-math.js`: `pointScale` for x, `linearScale` for y, `linePath` for the stroke, `areaPath` for the wash, with `area` and `dot` on by default, `min` 0, `max` the data maximum, and a 72×24 box with a 2px inset that doubles as the dot's radius so nothing clips. One point draws only the dot, which `pointScale(1, …)` already centres; an empty series draws the box alone. The stroke is `currentColor` and the dot reads `--sparkline-dot`, so the console tints the line `--ck-blue` and the dot `--ck-orange` from `.ck-stat-spark` and the `.ck-spark*` rules are gone; the dashboard passes `max={100}` to keep its percentage scale. Settled in `docs/DECISIONS.md`: its own slug, not a chart primitive, always `aria-hidden`.
## ui/chart — pie, radar, radial (2026-10-02)

Branch `feat/chart-polar`, #85. `ui/chart` gains a second root, `PolarChart`, behind `PieChart`/`RadarChart`/`RadialBarChart`, with `Pie`/`Radar`/`RadialBar`, `Cell`, `Label`, `PolarGrid`, `PolarAngleAxis` and `PolarRadiusAxis` under the Recharts names; the shell, `ChartTooltip`, `ChartLegend` and the keyboard layer carry over because the polar layout exposes the same `category`/`payloadAt`/`anchorAt` shape (the active index is a slice, a spoke or a ring). The interaction state moved out of `CartesianChart` into a shared `useActiveIndex` hook, and `ChartTooltip` anchors a keyboard tooltip through `layout.anchorAt` instead of reading the band scale. The math (`polarToCartesian`, `arcPath` with clamped `cornerRadius`, `arcLinePath` for text, `pieSlices`, `sliceIndexAt`, `nearestAngleIndex`, `radarPath`, `polarGridPath`, `resolveLength`) lives in `lib/chart-math.js` with its own Node tests; a full circle is two half arcs. Radial bars take Recharts' defaults (`startAngle=0`, `endAngle=360`), radar `90`/`-270`; a sector's stroke is the page background so `strokeWidth` reads as a gap. No new contrast rows: the polar fills are the same `--chart-1..5` tokens as the bars.

Follow-up on the same branch (#86): `Pie` gains Recharts' `label`/`labelLine` (a value 20px past the edge along the slice's middle, joined by a line in the slice colour; object, function and element forms), `activeShape`/`activeIndex` (a controlled index wins over the pointer, the pointer reaches only the pie it is over) and an exported `Sector` so Recharts' interactive-pie shape pastes in. A second `Pie` now drives the tooltip: `pieLayout` hit-tests by radius across pies (topmost paint wins) and hands the hosts `focus(k)`, the same layout with the tooltip view on pie k, so `ChartTooltip` still reads `category`/`payloadAt`/`anchorAt`; the legend and the keys stay on the first pie. Page: Pie with labels, Pie with an active slice, Pie with a pinned slice (a `NativeSelect` sets `activeIndex`), Two pies. No new contrast rows.

## ui/chart — Pie inactiveShape (2026-10-02)

Branch `feat/chart-inactive-shape`, #88. `Pie` takes Recharts' `inactiveShape`: while any slice is active (controlled `activeIndex`, or the pointer or keys on that pie) every other slice renders through it, with the same function, object and element forms `activeShape` accepts via `renderShape`; nothing changes at rest. The "Pie with an active slice" section fades the rest with `{ fillOpacity: 0.4 }`.

## ui/chart — legend over every Pie (2026-10-02)

Branch `feat/chart-pie-legend-2`, #89. `pieLayout`'s `legendPayload` spans every `Pie` in the chart, each name once with the colour from the first pie that names it, where #86 had listed the first pie only; the keyboard still steps the first. The "Two pies" section gains a `ChartLegend`.

## ui/chart — tooltip on click (2026-10-02)

Branch `feat/chart-tooltip-click-3`, #90. `ChartTooltip` takes Recharts' `trigger="click"`: `useActiveIndex` swaps its surface handlers for a single pointerdown that toggles the pressed category (the same one again clears), ignores movement, and leaves dismissal to the document pointerdown listener the touch path already had. Both roots read it off the tooltip element beside `defaultIndex`, so pie, radar and radial charts take it unchanged. Page: "Tooltip on click" after "Tooltip without cursor".

## ui/sparkline — a Live series section on the page (2026-10-02)

Branch `docs/sparkline-live-series`. The page said how the box is scaled but not that the component is a pure function of `points`, so a reader of the console could take the movement for the sparkline's own. A "Live series" section between Beside a figure and Without area now says it holds no state and samples nothing, shows the consumer wiring (last 24 readings kept in state, `max` pinned), and previews a 24-point window sliding on the shared `useTicker` beat with the figure beside it. The test pins the vertex count across a tick and that the figure equals the value under the dot.

## ui/chart — radial sweep spans the data (2026-10-02)

Branch `fix/chart-radial-domain-3`. A `RadialBarChart` without a `PolarAngleAxis` had its angle domain rounded to nice ticks, so the stacked gauge on the page stopped at 164.7° of its 180° (1,830 of a rounded 2,000). Recharts rounds only through an axis element with a `tickCount`; the implicit angle axis spans the data exactly. `radialLayout` now does the same: no axis, exact extent (zero included), nice ticks kept within it for the grid; with a `PolarAngleAxis`, the rounded domain as before. The largest ring of the basic radial chart now closes the circle, as in Recharts.

## ui/chart — ScatterChart and ComposedChart (2026-10-02)

Branch `feat/chart-scatter-composed-2`, #87. `ComposedChart` is an alias of the cartesian root: it already took `Bar`, `Line` and `Area` together, and the page now shows a line on bar bands with a test pinning the shared scale. `ScatterChart` is a `kind` of the same root with its own layout, `computeScatterLayout`: both axes numeric (`numericAxis`, nice-ticked `[0, "auto"]`), each `Scatter` with its own rows, a `ZAxis` sizing dots by area over its `range` (px², default 64, Recharts' rule). The active index is a point of one series: the pointer takes the nearest dot across series within 12px or the dot's radius, and the layout hands the hosts `focus(k)` as the pie layout does, so `ChartTooltip` reads the hit series; the keys step the first. No cursor for scatter. `XAxis`, `YAxis` and `CartesianGrid` read `layout.x`/`layout.y` when present. Page: Composed after Stacked area, Scatter after it.
## ui/sparkline — colour props and multiple series (2026-10-03)

Branch `feat/sparkline-colors`. `Sparkline` takes the chart's colour vocabulary as props: `color` or a `theme: { light, dark }` pair (`light-dark()`, as `ChartStyle` emits it) for the line, and with it the wash and dot; `dotColor`, `areaColor` and `areaOpacity` for those parts alone. Each sets `color` or `--sparkline-dot`/`--sparkline-area`/`--sparkline-area-opacity` inline only when passed, so ancestor CSS keeps working. The wash moved from `color-mix(currentColor 12%)` to `fill` + `fill-opacity` so colour and strength vary apart; 0.12 is the same wash. `series` draws several lines, index for index on one x and y scale, each in its own `g.sparkline-series` with the same colour props, the palette `--chart-1…5` by position for an item without one. Page: Color, Light and dark, Area color, Multiple series. Tests pin each prop to the part it paints, the shared scale against a fixture where per-series scales would differ, and the theme across a scheme switch.

## ui/chart — custom bar and line marks, expand stacking, radar ticks and grid fill (2026-10-03)

Branch `feat/chart-shadcn-parity`, #101, #102, #103. `Bar` takes `shape` and `activeBar` (object, element or function) through the shared `renderShape`, with `Rectangle` exported as the plain bar. A bar's box is signed as Recharts hands it over, from the value end toward the base, so a `radius` list flips with a negative bar and stays on its value end. `activeIndex` pins the active bar over the pointer. Colour per bar is `Cell`, then the row's `fill`, then the series. `Dot` is exported, and `dot`/`activeDot` on `Line` and `Area` also take an element or a function of `{ cx, cy, r, index, value, payload }`. `LabelList` takes `content` and places cartesian labels by Recharts' rules against the datum's box (a bar's signed box, a point's empty one), so `top` on a negative bar hangs below it. This also changes `left`, `top` and `bottom` on vertical-layout bars and the inside positions on points to match Recharts. `stackOffset="expand"` on the cartesian roots divides each stack's running sums by its absolute total, so an all-positive stack tops out at exactly 1 and the auto domain stays [0, 1]; the tooltip keeps raw values. `PolarGrid` takes `fill`/`fillOpacity` as attributes on each ring, which beat the `fill: none` the rings inherit from `.chart-polar-grid`. `PolarAngleAxis` `tick` takes an element or a function of `{ x, y, textAnchor, dominantBaseline, index, payload }`, wrapped in `.chart-tick-shape`, which gives text the tick leaves unset the built-in tick's colour and size. Page: a section per shadcn example (11), a bar variant of the 100% stack, Bar shape and Label content; Negative values now shows a `radius` list.

## ui/sparkline — meter thresholds (2026-10-03)

Branch `feat/sparkline-thresholds`. `thresholds={[warn, critical]}` colours the line, wash and dot by zone: green below `warn`, a yellow amber from it, red from `critical`. Line and wash paint `--sparkline-meter`, a per-instance `url(#…)` to a vertical gradient with hard stops at each threshold's height; each `g.sparkline-series` carries `data-zone` for its latest point, which the dot reads. Bands read `--sparkline-ok`/`--sparkline-warn`/`--sparkline-critical`, defaulting to `--success`, `--warning` turned to hue 92 and lifted 0.1, and `--destructive`; `dotColor`/`areaColor` still win. A flat domain puts each threshold wholly above or below the line. Page: Thresholds after Live series, a live 24-point meter and a static fixture. Tests sample the stroke's hue at a vertex in each band from a screenshot, pin ok/critical to their tokens and the amber as yellower than `--warning`, and check the dot's band static and live and that an ancestor `--sparkline-dot` overrides it.

## ui/chart — interactive area, bar and line demos (2026-10-07)

Branch `feat/chart-interactive-demos`, #104. Page only, no `ui/` change. One 91-row daily series, 2024-04-01 to 2024-06-30. Interactive area: a `Select` keeps the last 90, 30 or 7 days, counted back from the fixed 2024-06-30 so neither the demo nor its tests depend on today; that is exactly N rows, where shadcn's inclusive cut-off gives N + 1. Interactive bar and line: a `Card` header whose totals sit in a single `ToggleGroup`, the pressed one naming the plotted series; the handler drops the empty value a single group emits when its pressed item is pressed again. Dates format through `Intl.DateTimeFormat` with `timeZone: "UTC"`, since a date-only ISO string parses as UTC midnight and local formatting shows the previous day west of Greenwich. Tests count points from the `.chart-line` path's C segments per range, and check that a header press swaps the series key, colour and data, that re-pressing keeps it, and the tooltip's date and `nameKey` label.

## console — stat sparklines as meters (2026-10-07)

Branch `feat/console-sparkline-thresholds`. The overview's six stat-card sparklines take `thresholds={[60, 80]}`. `.ck-stat-spark` drops its `color: var(--ck-blue)`, which the bands replace, and its `--sparkline-dot: var(--ck-orange)`, which as an ancestor override would have beaten the zone dot. The test reads each card's line, bands and dot in one pass and checks the dot against the band of its latest value, and that it is no longer `--ck-orange`.

## ui/chart — ReferenceLine, ReferenceArea, ReferenceDot (2026-10-07)

Branch `feat/chart-reference`, #105. Three new cartesian roles, collected into `parts.references`. Both cartesian layouts expose `locate.x`/`locate.y`, built by `axisLocator` from the axis that owns each direction: a category resolves to its band's start, middle or end (`labels.indexOf`), and a number goes through the value scale. Either returns null when the value is off the axis, which is all `ifOverflow="discard"` needs. `edges` give the pixel at each end of the axis, for an omitted `ReferenceArea` side, following Recharts: `x1`/`y1` take the first category or lowest value. `ifOverflow="extendDomain"` values reach the domain before any scale exists, as an extra extent column (`referenceExtents`, part of the layout signature); on a category axis they are ignored. Areas draw after the grid, beneath the cursor and the series; lines and dots draw after the series. Recharts uses JSX order, but this kit's draw order is fixed, so these defaults suit thresholds and bands. `label` takes text, `{ value, position, offset, fill }`, an element or a `({ viewBox })` function. With no position the label is centred, as in Recharts. `cartesianLabelAt` gains the four inside corners, which `LabelList` now accepts too. Page: Reference marks, Reference marks across, Reference marks on a scatter, Marks off the axis. Tests read each mark's attributes against the axis ticks, the bars' boxes or the scatter dots, check the draw order and the label placement, and run the overflow pair.
## ui/sparkline — gaps, zero baseline, pegging, descending thresholds, amber contrast (2026-10-07)

Branch `fix/sparkline-gaps-bands`. A sample that is not a finite number was drawn: `null` at the baseline, as a zero reading, and `undefined`/`NaN` as a `NaN` in the path, which truncates the line. Now it is a gap: `splitRuns` breaks the line and the wash, one subpath per run, and the dot marks the latest finite reading. `min`/`max` default to the data's ends folded with 0, so a negative series keeps its baseline and the wash fills to the zero line; a value past either end pegs to it instead of leaving the box. `thresholds` descending reads lower-is-worse: `zoneOf` compares the other way and the gradient stacks ok, warn, critical top down. The amber band in light mode was `--warning` lifted 0.1, 1.58:1 on a white card; it is now L 0.62 at the same hue 92 (3.6:1), dark unchanged, and `scripts/contrast-nontext.mjs` probes it off the meter fixture's dot. The line takes `vector-effect: non-scaling-stroke`, and `aria-hidden` sits after the prop spread. Page: Gaps and Range after Live series, a descending meter in Thresholds. Tests pin the runs' vertices to their slots with no vertex on the baseline, the dot short of the right edge for a trailing null, the zero line as the wash floor, the pegged vertex, and the flipped stop order against the ascending fixture.

## ui/chart — series hide, legend toggle, syncId (2026-10-07)

Branch `feat/chart-hide-sync`, #106. `hide` on `Bar`, `Line`, `Area` and `Scatter` marks the layout entry hidden: it skips the stack, the bar slots, the domain columns and the tooltip payload, draws nothing, and keeps its legend entry with `inactive: true`, as Recharts' payload does. `hide` joined `SERIES_SIG_KEYS`, or the memoised layout would not rerun. `<ChartLegendContent toggle />` renders each entry as a `button` with `aria-pressed` (shown = pressed) that flips the series through `VisibilityContext`, a per-chart `Map` keyed by the legend's dataKey (a scatter's name) that wins over the prop and is part of the layout signature. Without `toggle`, or in a polar chart, the items stay upstream's `div`s; an inactive one gains `data-inactive`, muted, struck through and with a hollow swatch. On a scatter the keyboard steps the first series still shown. `syncId` on the cartesian roots joins a module-level channel in `useActiveIndex`: a pointer or keyboard change broadcasts the index, and a receiving chart sets it with source `sync` and no point, since the point is in the sender's coordinates, so its tooltip anchors at its own `anchorAt`. A receiver clears only a synced index, and the document dismissal acts only on a pointer index, so tapping one synced chart while another holds a touch tooltip does not clear the new one. Page: Hiding a series, Synced charts; the intro and `docs/DECISIONS.md` no longer list `syncId` as missing. Tests check the prop-hidden start state, the axis and stack before and after a legend click, Space and Enter on an entry, the plain default legend, and the synced tooltip's value, cursor and anchor against an unsynced chart.

## ui/sparkline — type: smooth or stepped line (2026-10-09)

Branch `feat/sparkline-curve`. `type` passes through to `linePath`/`areaPath`, as `Line`/`Area` on the chart take it: `"linear"` (default), `"monotone"` (`curvePath`'s monotone cubic, so the curve passes through every reading, never overshoots one, and stays inside the inset), `"step"`, `"stepBefore"`, `"stepAfter"`; `natural`/`basis` alias monotone. The wash takes the same type so it stays flush with the stroke; its floor is two points at one height, which every type draws flat. No `lib/` change. Page: Smooth line after Usage, straight beside monotone at the default size and at 160×40. Tests pin one cubic per step and no straight segment against the linear fixture, the knots to the straight line's vertices, every control point inside the inset, and the wash's leading edge equal to the line.

## ui/sparkline — sqrt and log scales, readings placed by time (2026-10-09)

Branch `feat/sparkline-scales`. `lib/chart-math.js` gains `logScale` and `sqrtScale`, each a `linearScale` over the transformed domain, so the flat-domain midpoint, `invert`, `domain` and `range` match; `logScale` maps a value at or below zero as the lower domain end, and `sqrtScale` keeps the sign, as d3's does. Both are there for #107 to reuse on chart axes. `scale` on the sparkline picks the y map: `"linear"` (default), `"sqrt"`, `"log"`. On log, `logDomain` takes each unset or non-positive end from the positive readings, then the other end, then 1, and the existing peg puts non-positive readings on the floor; the wash floor is the box edge because the domain never reaches zero. `times` (ms or `Date`, index for index) swaps `pointScale` for a `linearScale` over the time extent of every line; a series item takes its own `times` or the shared one, and a reading without a finite time becomes a gap. Page: Time after Gaps, Scale after Range. Tests pin every vertex of linear, sqrt and log to its formula, with 12 climbing between them as a counter-precondition, zero and the smallest positive reading on the log floor, and the timed x positions against the even index slots, shared and per-item.

## ui/chart — palette at 3:1 on the page (2026-10-09)

Branch `fix/chart-palette-contrast-2`, #84. Light `--chart-4` was 1.72:1 and `--chart-5` 2.13:1 on white, dark `--chart-1` 2.90:1 on the page, each an `exempt` row in `scripts/contrast-nontext.mjs`. `van.defaults.json` keeps their hue angles and moves lightness and chroma: `--chart-4` light `oklch(0.66 0.135 84.429)` (3.15:1), `--chart-5` light `oklch(0.57 0.123 70.08)` (4.58:1), `--chart-1` dark `oklch(0.56 0.24 264.376)` (3.99:1, 3.61:1 on `--card`). `styles/defaults.css` regenerated, `@property` initial values in `styles/globals.css` and `tests/token-snapshot-before.json` follow, the three exemptions are gone. Amber sits darker than gold rather than beside it at the 3:1 ceiling, which keeps the two apart (OKLab ΔE 0.097, was 0.074). The other seven pairs are unchanged. Reasoning in `docs/DECISIONS.md`.
Branch `feat/sparkline-scales`. `lib/chart-math.js` gains `logScale` and `sqrtScale`, each a `linearScale` over the transformed domain, so the flat-domain midpoint, `invert`, `domain` and `range` match; `logScale` maps a value at or below zero as the lower domain end, and `sqrtScale` keeps the sign, as d3's does. Both are there for #107 to reuse on chart axes. `scale` on the sparkline picks the y map: `"linear"` (default), `"sqrt"`, `"log"`. On log, `logDomain` takes each unset or non-positive end from the positive readings, then the other end, then 1, and the existing peg puts non-positive readings on the floor; the wash floor is the box edge because the domain never reaches zero. `times` (ms or `Date`, index for index) swaps `pointScale` for a `linearScale` over the time extent of every line; a series item takes its own `times` or the shared one, and a reading without a finite time becomes a gap. Page: Time after Gaps, Time range and Scale after Range. Time range is composition only: two stat cards with a `DropdownMenuRadioGroup` of twelve ranges behind a horizontal or vertical ellipsis trigger named for the current range, over a stand-in query that rolls one signal into 48 bucket means per window. `ui/dropdown-menu` neither flips nor shrinks a menu that fits on neither side, so the test scrolls the card near the top first. Tests pin every vertex of linear, sqrt and log to its formula, with 12 climbing between them as a counter-precondition, zero and the smallest positive reading on the log floor, the timed x positions against the even index slots, shared and per-item, and a range pick that relabels the trigger, redraws the line edge to edge and keeps the latest reading.

## site — unique TOC slugs (2026-10-09)

Branch `fix/toc-duplicate-slugs-3`, #76. `site/toc.jsx` slugified each `.pg-section > h3` into the anchor id, the active-section observer target and the React key, so the two `useFieldArray` headings on `#use-form` both became `usefieldarray`: React logged a duplicate key on every visit and the second rail link jumped to the first section. A repeated slug now takes `-2`, `-3`… in document order, and a heading that already holds a unique id keeps it, so a re-derive is stable. The sweep's `usefieldarray` allowlist entry is gone. Tests: on `#use-form`, two `useFieldArray` headings (precondition), every id unique, `usefieldarray usefieldarray-2`, the second link's `href` is the second section and clicking it scrolls that section, not the first, to the top and marks only that link active; a heading whose id repeats an earlier one's is renamed on the next derive; on `#checkbox`, unique headings keep their plain slugs.

## ui/progress — tone (2026-10-09)

Branch `feat/progress-tone`, #44. `tone` (`success`, `warning`, `error`) adds a `progress--<tone>` modifier, following the kit's `block--modifier` rule, so a consumer's own `data-tone` passed through props never triggers the kit's paint. Each sets `--progress-tone`, which the indicator, the track tint and the glow halo read, all falling back to `--primary`. The caller resolves the tone, because where a reading turns worrying is domain policy; `error` is StatusDot's name for the `--destructive` family. Raw `--warning` is 2.31:1 on white, so light mixes it 78/22 toward `--warning-foreground` (3.20:1), as StatusDot does, and dark keeps the raw token (10.08:1); success is 4.46:1 and error 4.77:1 light. The fill/track edge carries the level, so a toned bar tints its track at 5% (`--progress-track-tint`) where the default keeps 20%: at 20% the light warning fill was 2.58:1 against its own track, and since the fill itself is only 3.20:1 on white, only a near-white track clears 3:1 (light success 4.16, warning 3.03, error 4.36; dark 6.24, 9.51, 6.57). `scripts/contrast-nontext.mjs` probes the three toned indicators on the page, none exempt; the probe stops at the first opaque backdrop, so the fill-against-track ratio is a test instead. The console's util bars take `tone=` and lose their three `.ck-util-bar[data-tone] .progress-indicator` rules; its task and provisioning bars keep their own palette, which is outside the three tones. Page: Tone, with a live toned bar. Tests pin each fill to its token (the mix in light for warning), each track to its fill at 5% and the default at 20%, every toned fill at 3:1 or better against its composited track in both schemes, the glow halo at the tone's 18% and 28%, the unset bar on `--primary` with no modifier, a consumer `data-tone` painting nothing, and the console's first util bar painted by the prop.
## overlays — shown before the first position (2026-10-09)

Branch `fix/anchor-before-show-4`, #139. `useAnchorPosition`, a layout effect, measured a `display: none` popover (0×0) before the passive effect showed it, so the first frame painted misplaced until the ResizeObserver's rAF corrected it a frame later: the `showcase-order: checkout` flake (955 + 384 = 1339). Tooltip, hover-card, popover, navigation-menu (popover path), dropdown-menu (content and sub), combobox and select (popper) now run their show/hide sync in a layout effect declared before `useAnchorPosition`, so the popover is shown, then positioned, in one task before paint; combobox and select also set `min-inline-size` before the measure. The hook also measures an anchor inside an open popover whose transform is still transitioning as it will sit at the transition's end: a submenu opened during its parent's 0.96 → 1 entry anchored to the shrunken trigger and kept the offset, since a transform fires no observer. A transform the popover rests at is left alone, because that is where the anchor is drawn. Each overlay suite has a first-frame test through `tests/helpers/first-frame.mjs`: a rAF loop armed before the open compares the first painted frame's layout box with the steady state, after waiting for `display: none`, because a reopen during the exit fade borrows the old box. The align-start overlays run in a cut-off viewport that forces a flip; the RTL submenu opens during a 2s parent entry. All seven fail with the fix reverted. Hover-card's delay test now reads the open and close delays from in-page event timestamps: a read after `hover()` raced the 100ms timer, and showing a frame sooner made it lose more often under load.
## ui/chart — generated summary and ChartDataTable (2026-10-09)

Branch `feat/chart-data-table`, #120. Under `accessibilityLayer` the root writes a `p.chart-summary` (`<chartId>-summary`), visually hidden, and points the surface's `aria-describedby` at it: series count and categories with their range, then per series its range, lowest and peak category, and first-to-last change; a pie names its slices, peak, lowest and total; a scatter gives each axis's range per series. The text is built from the data alone, so it is the same on every load. A consumer `aria-describedby` wins and no summary is rendered; without `accessibilityLayer` there is neither. `ChartDataTable`, a direct child of any root, renders the chart's data as a `<table>` inside `div.chart-data[data-state]`: one row per category and a column per series for cartesian, radar and radial, one row per slice for a pie (a Series column when there are several), one row per point for a scatter, row heads as `th[scope=row]`, column heads from config labels. Values go through the tooltip's `formatter`/`labelFormatter`, taken from the chart's `ChartTooltip` content when the table is not given its own and called with the tooltip's own arguments (the config-resolved label, an items array whose `payload` is the row, each item's own index), so a formatter written for the tooltip works unchanged; `formatChartValue` is now the one helper both use. `open` is controlled, as the kit's disclosures are, and there is no built-in button; closed, the table is in the accessibility tree but not painted, and open it covers the chart's own box, so the plot geometry does not move; the covered plot and legend go `inert` while it is open, so focus cannot land under it. Category names in the summary resolve through config, as the table's row heads do, and a chart with nothing to draw says so. Radar and radial layouts expose `category.dataKey` so the table can head its category column. Page: Summary and data table, with a toggle, pie, scatter and radar tables, and a custom formatter with its own `aria-describedby`. Tests pin the summary text for a fixture and the wiring, its absence without `accessibilityLayer`, the consumer's id winning, pie and scatter summaries, table heads and rows against the data for each family, a Series column for several pies or scatter series, the hidden and open states, and formatted cells.
## lib — treemap and Sankey layouts (2026-10-09)

Branch `feat/lib-layouts`, #117, #118. Two pure layouts for the chart families to come, each in its own `lib/` file so a bar-chart consumer copies neither. `treemapLayout(root, { width, height, padding, header })` squarifies (Bruls, Huizing, van Wijk) a `{ name, value, children }` tree into one flat pre-order list, children largest first, each rect carrying `depth`, `path`, `parent` and `headerHeight`: pre-order is the keyboard walk, and `parent` is enough for drill-in. Zero, negative and non-finite leaves drop, and a group left empty goes with them; an empty `children` array is a leaf, as `d3.hierarchy` reads one; a group's own `value` is ignored for its children's sum. Areas are proportional across the tree only with no padding or header, since each frame takes area; within a sibling set they always are. `sankeyLayout({ nodes, links, width, height, nodeWidth, nodePadding, iterations, align })` puts nodes in columns by longest path from the sources, sinks justified right unless `align="left"`, sizes them by `max(in, out)` on one scale set by the tightest column, so a band keeps its width end to end, and relaxes six fixed passes toward the weighted centre of each node's neighbours. `nodePadding` is capped at the tallest column's share of the height and `nodeWidth` at one column's share of the width, as d3-sankey caps padding, so a small box keeps every node inside it. Each link is a centreline cubic `d` stroked at `width`, with its bands ordered at each node by the far node's position so they do not twist. A cycle, a self-link included, throws with the nodes on it; an unknown endpoint or duplicate id throws; a non-positive value drops the link. Ties break by input index throughout, so a layout is a pure function of its input. Unit tests pin area to value, tiling without overlap, aspect ratio against slice-and-dice, flow conservation, band widths summing to node height on both sides, columns, determinism and the cycle message.

## ui/chart-heatmap — heatmap, calendar heatmap, and the family seam (2026-10-09)

Branch `feat/chart-heatmap-4`, #119. The first sibling family, and the seam every later one imports: `ui/chart` exports `useChart`, `useElementSize`, `useActiveIndex`, `collect`, `surfaceA11y` and the three contexts `ChartTooltip` reads, in one block at the end of the file (reasoning in `docs/DECISIONS.md`). `useActiveIndex` also returns `activate(index, source, point)`, since its own `onKeyDown` steps a 1-D index. `HeatmapChart` puts `xKey` × `yKey` cells on two `bandScale`s, flat index `row * cols + col`, in `steps` shades (default 5) between the config entries `low` and `high`, which `ChartStyle` emits as `--color-low`/`--color-high`; the shades between are `color-mix(in oklab, …)`, and the ends fall back to `--muted` and `--chart-1`. A `domain` end left unset or `null` comes from the data, each end on its own, and never crosses a pinned one; a range with no width (equal readings, or a pinned floor above all of them) paints every reading the low shade, so an idle year stays pale. Cells keep their left-to-right order under `dir="rtl"`, so the arrows follow the screen rather than flipping as the shared 1-D handler does. Under forced colours cells and swatches opt out and filled cells take a `CanvasText` edge. A pair with no datum is an outline (`data-empty`), not the low shade. `CalendarHeatmap` lays a `year` of `YYYY-MM-DD` dates (or UTC `Date`s; an impossible date such as `2024-02-30` is dropped rather than rolled onto a real day) as week columns × weekday rows, `weekStart` 0 or 1, square cells on one pitch, month labels over the week holding the 1st, thinned by `thinTicks`. `HeatmapLegend` draws the low label, one swatch per step in the grid's own colours, and the high label; a plain `ChartLegend` draws the same, since a heatmap has no series to list. Arrows step in two dimensions and hold at an edge, or on a day the year does not have; an index with no cell here (one a synced chart of another size hands over, or data that shrank) counts as none, so the next arrow lands on cell 0. Home, End and Escape come from the shared hook. The layout is keyed on `data` identity plus the small props, as the cartesian root is, never a serialised `data`; the config label, which may be an element, is keyed by identity. `yAxisWidth` or `xAxisHeight` of 0 leaves that axis's labels out; `year` and `weekStart` are coerced, so a string from a `<select>` works. Page: Heatmap, Domain and steps, Calendar, Monday start, Order, formatting and bare axes, Linked charts and loose props, with a button that swaps in mirrored readings, A scale with no range, Right to left. Tests pin cells to the bands, the end shades to the config and the middle to neither, the outline for a missing pair, the legend swatches against the grid, the tooltip's row, column and value, the keyboard path and its edges, 2024's 366 days in 53 weeks with 1 Jan on a Monday under both starts, explicit domains, formatters, a zero axis, string props, `Date` input read in UTC, an out-of-range synced index, both no-range cases, RTL arrows against unmirrored columns, and forced-colours paint sampled from a screenshot.
## site — favicon (2026-10-09)

Branch `fix/docs-favicon-2`, #77. None of `site/index.html`, `site/console.html` or `site/order.html` declared an icon, so every first load requested `/favicon.ico` and logged a 404. Each now links `site/favicon.svg` as `/favicon.svg`: the dev server serves it at its root, and `vite build` hashes it into `assets/` and prefixes the Pages base, so the built pages point at `/vanillin/assets/favicon-….svg`. The sweep's `Failed to load resource` allowlist entry is gone, which leaves `KNOWN_OTHER_WARNINGS` empty. Tests: each of the three entries declares an icon and the dev server answers it with an SVG; a missing file fails on the content type, since the SPA fallback answers it 200 with HTML.
## ui/sparkline — hide a series, rescale to the rest (2026-10-09)

Branch `feat/sparkline-series-hide`. A `series` item with `hide` is not drawn but keeps its palette slot (`paletteColor(i)` still indexes the full list) and its share of the x and y scales, so a toggle moves neither the other lines nor their colours; filtering the array did both. `rescale` builds the slots, the time extent and the y domain from the drawn lines only, the chart's behaviour for a hidden series. Default is the fixed scale because a sparkline sits beside a number and a jump reads as a change in the data. No legend: the svg is `aria-hidden` and too small for one, so the page puts a multiple `ToggleGroup` beside it (Showing and hiding series, after Multiple series). Test: both lines drawn and the rescaled dot on the shared scale (precondition), then Inbound off leaves one line on `--chart-2` at the shared height on the fixed sparkline and at outbound's own height under `rescale`; toggled back on after so later suites see the page as loaded. A second row pins x: a hidden longer series keeps polled on 4 of 8 slots, a hidden backfilled source puts minute 0 at 12/25 of the width, and `rescale` runs both edge to edge.

## ui/progress — tone test follow-ups (2026-10-09)

Branch `test/progress-tone-dark-2`, #44. Test fixes that missed #151's merge: the fill-token test now runs in light and dark, so the dark `:where(html).dark .progress--warning` rule is pinned, and both mode-switching tests restore the page's mode in a `finally`, so a failure no longer leaks dark mode into the later progress tests.
## ui/chart — data table follow-ups (2026-10-09)

Branch `fix/chart-data-table-followup-2`, #120. Fixes that missed #150's merge. The plot and legend go `inert` only when the table actually draws, so an empty chart with `<ChartDataTable open />` keeps its surface focusable and its legend live. A single pie's value column takes an explicit `name` over the config label, as the summary and the Series column do. The cartesian API row for `accessibilityLayer` and its polar twin now say it writes a generated summary into `aria-describedby` when none is given. A tooltip precondition that could not fail is gone. Tests: the three empty fixtures with the table open have nothing inert and a focusable surface; a single named pie heads its column with the name.

## ui/chart-boxplot — box-and-whisker plot (2026-10-09)

Branch `feat/chart-boxplot-2`, #134. A sibling family on the seam: `useChart`, `useElementSize`, `useActiveIndex`, `collect`, `surfaceA11y` and the three contexts, plus `bandScale`, `linearScale`, `niceTicks` and `resolveDomain` from `lib/chart-math.js`. The statistics live in a new `lib/chart-stats.js`, heavy enough for Node tests under the `lib/chart-<x>.js` rule: `finiteSorted` drops anything that is not a finite number, `quantile` is R's type 7 (linear between order statistics at `(n − 1)p`, as NumPy's default), and `boxStats` gives the quartiles, Tukey whiskers at the last sample within `whiskerRange` × IQR (1.5 by default, a negative range falls back to it) with the rest as outliers, or `whiskers="minmax"` to the extremes with none; a whisker never ends inside the box: when ties or a narrow range leave no sample between a fence and the box, it ends on the quartile, as matplotlib's `boxplot_stats` does. A datum carries raw samples under `valuesKey`, or its own `q1`, `median`, `q3`, optional `min`/`max` and `outliers`, drawn as given. One box per category on a `bandScale`, vertical or `layout="horizontal"`, each a single stop for the shared tooltip, pointer and keyboard, so the tooltip lists the five numbers and the outlier count. Under `dir="rtl"` the surface keeps left-to-right order and the arrows follow the screen, as the heatmap does. `ChartLegend` lists the `box` config entry in its colour. The outline, median, whiskers and outlier ring are the datum and are probed in `scripts/contrast-nontext.mjs`; the box fill is a tint behind the outline. Under forced colours every mark strokes in the text colour over a `Canvas` fill, so the median never sits on a fill mixed from the page's own theme. A group with no usable samples, or whose `values` is not an array, keeps its slot and label and draws no box; a precomputed box whose `outliers` is not an array draws its box and no dots. Up and down step as left and right do on a horizontal plot; an index with no box here, handed over by a larger synced chart, counts as none, so forward lands on the first box and back on the last, as the heatmap does. Page: Default, Minimum and maximum whiskers, Horizontal, Legend and colour, Right to left, Linked charts, Groups with no usable samples, Linked charts of different sizes, Samples that are not a list. Tests: the type-7 quantiles against R's values (cross-checked with Python's `statistics.quantiles(method="inclusive")`), fences and outliers on both sides, `minmax`, the range fallback and whiskers clamped to the box under ties and under no sample inside the fences in the unit suite; in the browser, marks on the value scale, outliers, precomputed boxes (with no `min`/`max` the whiskers end on the box, and under `minmax` they keep their whisker names), dropped non-numbers, `minmax`, horizontal axes, a zero axis, the tooltip rows, the arrows and their ends in both layouts, RTL arrows against unmirrored boxes, the legend, a config colour other than the fallback, `syncId`, a group of only junk samples, non-array values and outliers, a synced index past the end counting as none on both arrow pairs (after proving the channel delivers), non-default `categoryKey`, `valuesKey`, `tickCount`, `categoryGap` and `margin`, and forced-colours strokes and fills against a counter-precondition.

## ui/chart-gauge — bullet and gauge charts (2026-10-09)

Branch `feat/chart-gauge-3`, #133. The second sibling family; it needs only `useChart` and `useElementSize` from the seam, and `arcPath`, `polarToCartesian`, `linearScale` and `niceTicks` from `lib/chart-math.js`. `BulletChart` is Few's bullet graph: qualitative bands, a measure bar a third of the band's thickness and a target tick two thirds, horizontal or vertical (low end at the bottom), with a scale whose labels `axisSize={0}` leaves out. `GaugeChart` sweeps `startAngle` to `endAngle` (180 to 0 by default, degrees counter-clockwise from 3 o'clock, as the polar charts take them) with a needle over banded ranges, or a fill to the value with dividers where bands meet; any sweep is fitted to the plot by measuring the arc's extent, the needle's hub and the ring's inner edge included. `bands` on both are `(number | { to, label, color })[]`, each running from the one before; a band with no label is named by its span ("50–80" in the readout, "50 to 80" in the summary, since readers skip the dash), so the range is always named. They default to graded neutrals, `--foreground` mixed into `--background` from 30% down to 8%, because the order of the ranges is the information and lightness carries order without hue, and whether high is good depends on the metric. A band may name a tone; the page's warning mixes 30% toward `--warning-foreground` in light, 3.63:1 on the page and about 3.3:1 on the `--muted` track, where the status dot's 22% would not clear 3:1 on the track. A value past either end rests on it, and the printed value stays as given; a target past the end is drawn on it but compared as given, so 105 against 120 on a 0–100 scale is 15 short, not met. A missing or non-numeric value reads "No value" and draws no measure, needle or fill; a target is still drawn and named in the summary, with no shortfall. `formatter` is `(value) => string`: it shapes the readout, the bullet's scale labels and the summary, and the shortfall is rounded to the inputs' decimals first. `GaugeChart` takes no `target`. Both print the value, its range name and a caption beside the drawing; under `accessibilityLayer` the svg is `role="img"`, named by a string `label` or else "Gauge"/"Bullet chart" when no name is given, and described by a generated summary held in a `hidden` paragraph, so it is read once ("72 on a scale from 0 to 100, in the Fair range. Target 85, 13 short. Ranges: …"), and a consumer `aria-describedby` wins. The graded bands sit about 1.4:1 apart, so a `--foreground` line marks each interior boundary on the bullet and the needle gauge (8.7:1 or more against either neighbour in both themes, asserted in-test); text no longer stands in for the bands' contrast. `scripts/contrast-nontext.mjs` probes the measure, target, needle, toned fills and the boundary lines. A `measure` entry in the container config recolours the bullet measure and the gauge fill through `--color-measure`. Under forced colours the marks opt out of adjustment, so the graded bands and a toned fill keep their colours, and the fill takes an edge. Page: Bullet, Bullet, vertical, Gauge, Fill and status colours, Measure colour, Edge cases. Tests pin bands, measure and target to the scale in both orientations, the band grading, the needle's angle for a value and past the end, the bands' arcs, the fill's colour and dividers, a 270° sweep inside the plot, the summary's wiring with its precondition and counter-precondition, a target past the end, a missing value, bare-number bands sorted on a non-default scale, `axisSize={0}`, `aria-labelledby`, the fill's fallback to `--chart-1`, the hub inside a wide short plot, a formatter on scale labels and the shortfall, a gauge ignoring `target`, a value at or past the target reading met, a sweep under 180° inside the svg, a stray `scale` prop not displacing the shell's own, unlabelled bands named by span, the fallback accessible name, tiny differences keeping their precision down to far below a billionth, a huge sweep bounded without looping per turn, a needle gauge with no value, the "Gauge" fallback name, a custom `margin`, a shortfall below 1e-100, bands clamped at the end and dropped at the start or when repeated, the summary paragraph hidden yet still describing the svg, the measure colour from config and a band colour beating it, forced colours, boundary lines in both layouts and their contrast, a fractional shortfall, a reported shortfall never printing value and target alike, the needle on a non-default and a swapped scale, the chart role description, the readout's place, `min` above `max` read as swapped, a band's own colour, and `thickness`.

## ui/chart-treemap — treemap (2026-10-10)

Branch `feat/chart-treemap`, #137. The third sibling family on the seam (`useChart`, `useElementSize`, `useActiveIndex`, `collect`, `surfaceA11y` and the three contexts, nothing added), over the squarified layout in `lib/chart-treemap.js`. `TreemapChart` takes one `{ name, value?, children? }` tree and draws the layout's flat pre-order list as tiles: a group is a framed tile with a header band, an item a tile inside it. That list's index is what the tooltip host, pointer and keyboard address, so a group, its header and an item are each one stop, and the tooltip is titled with the path ("Disk › Media › Video") over one row, the value under the config's `value` label, a group's being the sum of what it holds. Colour is `colorBy="group"` (each top-level group takes `--chart-1…5` by position, repeating after five, and passes it to what it holds; the fill is a 30% tint over the page with the full colour as the edge, so the label stays on the foreground and the edge is the probed datum) or `colorBy="value"` (a continuous mix from `--color-low` to `--color-high` over the items' own range or a pinned `domain`, the fill a 55% tint of it; every item's edge is the high end, so a pale low-end tile is still outlined at 3:1; groups stay neutral). A name that does not fit its tile or header is not drawn rather than clipped, and a value line is added only where there is height for a second; widths are estimated at 7px a character as the heatmap's ticks are. The legend is the family's own, whatever `ChartLegend` or `TreemapLegend` the consumer passes: the top-level groups with their colours (names come from the data, so no config entry is needed), or a ramp with the two end labels by value. Drilling is internal state: Enter on a group makes it the whole chart (its header then shows the full path), Escape climbs one level and leaves the group just left focused, and Escape at the top dismisses as on any chart; double-clicking a group zooms in and double-clicking the zoomed header climbs out. The full tree is laid out once for its shape, and a group's subtree is a contiguous run of that list, so a zoomed view is a re-layout of the same nodes with the same colours. Arrows walk the tiles in layout order (right and down forward, left and up back) and follow the screen under RTL; an index past the end handed over by a synced chart counts as none. Under `accessibilityLayer` the svg is `role="application"` and described by a generated summary held in a `hidden` paragraph ("Treemap of Disk, 2,567 GB in 15 items across 6 groups. Largest: Media 1,240 GB, …"); a consumer `aria-describedby` wins. Under forced colours the tiles take `Canvas` and a `CanvasText` edge, since the tint is mixed from the page theme and could swallow the system-coloured labels; colour is redundant with the headers, legend and tooltip. `scripts/contrast-nontext.mjs` probes an item's edge by group and by value. Page: Default, Zoom into a group, Colour by value, Small tiles, Right to left, Nothing to draw. Tests: tiles against `treemapLayout` at the measured size, area proportional to value and children inside their group's header-inset box, labels inside their tiles and absent on a sliver and in a small chart, group colours (shared down a nesting, distinct across groups), the value scale and its legend, the group legend, the tooltip path and a group's sum, arrows with their ends, Enter and Escape through one and two levels with focus kept, Enter on an item and on the zoomed root, double-click in and out, RTL, the summary's wiring against a chart with no layer, forced colours against a counter-precondition, and an empty tree.

## ui/chart-sankey — Sankey diagram (2026-10-10)

Branch `feat/chart-sankey-2`, #138. A sibling family on the seam (`useChart`, `useElementSize`, `useActiveIndex`, `collect`, `surfaceA11y` and the three contexts) over `lib/chart-sankey.js`. `SankeyChart` takes `nodes` (`{ id, name? }`) and `links` (`{ source, target, value }`) and draws one `rect` per node and one stroked cubic per link, at the layout's own geometry inside a group translated past the label margins (`labelSize` each side, default 72; 0 leaves the names out). A node takes the config entry named by its id (`--color-<id>`, only when the id is a safe identifier) or `--chart-1…5` by input position; a band takes its source's colour, its target's (`linkColor="target"`), or a `userSpaceOnUse` gradient from one to the other. The shared tooltip, pointer and keyboard address one flat list of stops: every node in column order, top to bottom, then every link in the order of its source node. Pointer hits test the node rects first, then solve each band's centreline at the pointer's x and accept it within half the band's width (at least 2px). A node's tooltip lists its inflow and outflow (a source has only the second, a sink only the first); a band's names both ends and lists the flow. The active stop emphasises its flows: a node lights every band it touches, a band lights itself, and `data-emphasis` on the band group fades the rest; the far-end nodes are marked `data-linked`, the stop itself `data-current`, and a current band carries a foreground ring under it, since a pale tint is no focus indicator. Arrows follow the screen and the diagram does not mirror in RTL: up and down step between nodes in a column or between the bands leaving one node, right goes from a node to its first outgoing band and from a band to its target, left goes back, all hold at an edge; Home and End jump to the first node and the last band, Escape dismisses, and an index with no stop here (a synced chart's) counts as none. Under `accessibilityLayer` the svg is focusable and described by a hidden generated paragraph (node and flow counts and the total, the sources and sinks with their values, the largest flow); a consumer `aria-describedby` wins and without the layer there is neither. A cycle in the links draws the empty chart (nothing to draw, in the summary too) rather than throwing; a duplicate id or unknown endpoint still throws. Names come from the config label, then the datum's `name`, then the id; `ChartLegend` lists nodes through config labels only, as a pie's does. The node bars are the datum and are probed in `scripts/contrast-nontext.mjs`; a band is a 35% tint, so each carries an edge line along its top and bottom in its own colour at full strength (a second path, never faded by the emphasis), probed too, so no exemption stands in for its contrast. Under forced colours nodes fill `CanvasText`, bands stroke `CanvasText` at 30%, and the emphasised bands and the current node take `Highlight`. Page: Default, Link colour, Colours and legend, Alignment, Right to left, Sizing and bare, Nothing to draw. Tests pin node and band geometry against `sankeyLayout`, labels beside their bars, `nodeWidth`/`nodePadding`/`labelSize`, `align="left"`, palette and config colours, source, target and gradient bands, node and band emphasis and its fade, band hit testing at the edge and off it, tooltip rows for a node, a source, a sink and a band, the keyboard path in both directions with its edges, Home, End and Escape, RTL arrows, the summary text and wiring with its counter-precondition, an empty chart, a looped input drawing the empty chart, one edge per band and surviving the fade, and forced-colours paint.

## lib/use-drag-resize — pixel drag-resize hook (2026-10-10)

Branch `feat/lib-drag-resize`, #40. `useDragResize({ axis, size, defaultSize, onSizeChange, min, max, step, reverse, disabled })` returns `{ size, dragging, handleProps }` for one element on one axis, clamped in pixels; `ui/resizable` is untouched and stays the percentage model. `handleProps` makes the handle a focusable `role="separator"` with `aria-valuenow/min/max` (max `Number.MAX_SAFE_INTEGER` when unbounded, since an absent one defaults to 100) and `aria-orientation` opposite to the axis, as `ui/resizable` does. A pointer drag takes capture on the handle and tracks on `window`, so it survives leaving the element, sets `row-resize` or `col-resize` on `document.body` and clears it, with the selection lock, on release, on cancel and on unmount mid-drag. The x axis is the inline axis: under `dir="rtl"` from `DirectionProvider` the sign flips, so dragging toward the end edge grows an inline-start element, right in left-to-right and left in right-to-left; the hook has to run below the provider. `reverse` flips the sign again for the bottom-anchored taskbar that grows upward. Arrows step by `step` in the direction they point on screen, Home and End go to `min` and `max` (End does nothing without a finite `max`). Size is controllable through `useControllableState`. Page: three demos on `#primitives` (horizontal, vertical reversed, right to left) plus a reference row. Tests: drag grows, shrinks and clamps at both ends with the pointer far outside the handle, cursor set and cleared with no tracking after release, the reversed and RTL signs with the LTR handle as counter-precondition, arrows and Home/End in all three, the separator attributes, the handle keeping focus after a mouse press (no `preventDefault` on pointerdown), `disabled`, a controlled `size` with `step`, handled keys suppressing their default and the cross-axis arrow left alone, the initial size defaulting to `min` and clamped into range, a controlled `size` outside the bounds read back clamped and a drag or step starting from the clamped value, bounds tightened after mount pulling the size in, an unbounded `max` keeping `aria-valuemax` above the value, `pointercancel` clearing cursor and selection lock, a secondary button and a second pointer ignored, and unmount mid-drag leaving no cursor and no listeners. The handle needs `touch-action: none` from the consumer. The console's two hand-rolled drags are not migrated here.
## ui/chart-candlestick — candlestick and OHLC (2026-10-10)

Branch `feat/chart-candlestick-2`, #135. A sibling family on the seam: `useChart`, `useElementSize`, `useActiveIndex`, `collect`, `surfaceA11y` and the three contexts from `ui/chart`, plus `bandScale`, `extent`, `linearScale`, `niceTicks`, `resolveDomain` and `thinTicks` from `lib/chart-math.js`. `CandlestickChart` draws one mark per row from `openKey`, `highKey`, `lowKey` and `closeKey`: the default `candle` variant is a body between open and close with a wick from low to high, `variant="ohlc"` drops the body for a tick left at the open and a tick right at the close. `CandlestickVolume` is a second root, not a child of the first, and the two are linked by a shared `syncId`, so the tooltip host, pointer and keyboard layer carry the active index from one pane to the other by position; give both the same `syncId`, `margin`, `valueAxisSize` and `categoryGap` and the columns line up; `categoryAxisSize={0}` on the price pane leaves the row labels to the volume pane. A synced index past this chart's last row counts as none for the arrows, as in the box plot. The up and down colours come from the `up` and `down` config entries (`--color-up`, `--color-down`) and fall back to `--chart-2` and `--chart-1`. Direction is not left to hue alone: a rising body is a 22% tint of its colour behind a full-strength outline and a falling body is solid, so the two differ in lightness as well. An open equal to the close is a flat body drawn as a line across the band in the text colour (a rect of height 0 is never painted), and a row missing any of the four prices keeps its slot and label, draws nothing and lists no tooltip rows. Volume bars are solid rather than translucent: the contrast probe ignores `fill-opacity`, so a translucent bar measured as if it were opaque and the measurement was false. The x axis is a band axis, one slot per row in data order, because the time scale of #107 has not landed. The surface is forced to `direction: ltr` so the plot and its labels do not mirror under `dir="rtl"`, and the arrows follow the screen as on the box plot. A volume pane with every volume zero, or no rows, would get `resolveDomain`'s degenerate [-1, 1], so it takes 0 to 1 here and keeps its baseline at the bottom of the pane. Under forced colours the marks opt out of adjustment: a rising body is `Canvas`, a falling body and every volume bar `CanvasText`, all strokes `CanvasText`, and the active mark's edge `Highlight`. `scripts/contrast-nontext.mjs` probes the up and down body outlines and wicks on the default demo and the up and down volume bars on the linked one. Page: Default, OHLC ticks, With a volume pane, No volume, Legend and colour, Default colours, Field names, Linked charts of different lengths, Right to left. Tests: body and wick on the price scale for a rising and a falling row, the rising tint against the falling solid body with the direction attributes, the config colours and legend labels, a flat body painted as a line and the row with no prices keeping its slot and label, OHLC ticks on a pinned domain with no bodies, volume bars on a zero-based scale under their candles, the active index shared from either pane and from the keyboard (focus, arrows, End, Escape), the active row drawn 3 wide against 1.5 so a flat row shows it too, an unlinked chart left alone, and an index past a shorter linked chart's end counting as none on both arrows, right to left against a precondition that the frame is rtl, a surface that still computes ltr and arrows that follow the screen, forced-colours fills, strokes and the active edge against a counter-precondition, the `--chart-2` and `--chart-1` fallback with no up or down entry against a configured fixture, non-default `openKey`, `highKey`, `lowKey`, `closeKey`, `volumeKey` and `categoryKey` drawing the same geometry as the default names, and zero-volume and empty panes with non-negative ticks and the baseline at the plot bottom against the normal pane.

## ui/chart-funnel — funnel (2026-10-10)

Branch `feat/chart-funnel-2`, #136. A sibling family on the seam: `useChart`, `useElementSize`, `useActiveIndex`, `collect`, `surfaceA11y` and the three contexts. `FunnelChart` stacks stages top to bottom, each a trapezoid centred on the plot: the top edge is the stage's value over the largest, the bottom edge the next stage's, so the outline is continuous; the last stage, and any stage followed by one with no value, is a rectangle. A missing, non-numeric or negative value draws nothing and reads "No value" with blank rates; a stage larger than the one before is drawn as is, with a rate over 100%. Labels give name and value, then "X% of previous · Y% of first", mirrored in `data-step-rate` and `data-overall-rate` and in the tooltip. Under `accessibilityLayer` all four arrows step, since the stages run down the page, and Left and Right keep their order in RTL; the svg is forced `direction: ltr`, as in boxplot. A synced index past the last stage counts as none, so forward lands on the first stage and back on the last, on both arrow pairs. `--color-funnel` from config, falling back to `--chart-1`; the stage fill is the datum and has a contrast probe row. An active stage with no shape gets a dashed `--foreground` outline across its row (Highlight in forced colours). A row pitch (row plus `stageGap`) under 32px drops the rate line and under 16px drops the labels; rates near 0% or 100% widen their precision rather than print as either. Tests: widths proportional to value, conversion labels and rate precision, label fit and short rows, the keyboard path, pointer hit testing over labels, gaps and margins, the no-shape outline, sync on both arrow pairs forced colours and RTL.
## ui/chart — Up and Down between series (2026-10-09)

Branch `feat/chart-series-step`, #121. Under `accessibilityLayer`, ArrowDown and ArrowUp move between series at the active category; with none focused, Down takes the top one and Up the bottom, and the ends hold. Order is what a sighted reader sees top to bottom: stack top, else value, on horizontal layouts; slot position, first drawn on top, under `layout="vertical"`; draw order for pies, radar and radial, where "top" means nothing. Ties go by series index, and focus is kept by series identity, since the order can change from one category to the next. A hidden series, or one with no value or no data, is left out, so an empty ring cannot put the index at -1. Left, Right, Home and End keep the focused series; Escape, blur and a pointer move clear it. The focused series' tooltip row carries `data-active-series` and a bold weight (weight, because series colour is the datum), and only its active dot is drawn. A scatter switches series, its index clamped to the new series' length, and its dot is the marker, as is a pie's slice; neither tooltip marks a row, since each already shows only the focused series. Up and Down broadcast through `activate` like the other keys, so a synced chart follows the category and never the series. Page: the Accessibility layer prose, a hidden-series demo, a synced pair, and stacked, tied, vertical and empty-series fixtures. Tests walk a two-series line, a stack, a tie, a vertical bar chart, two pies, a scatter and the empty cases, check the marked row and dot, the synced chart's category without a series, and that Up and Down do nothing without `accessibilityLayer`. Rebuilt on `feat/chart-series-step-3` after the sibling families landed: the tooltip's focused-row mark skips a layout with no series list, so boxplot and heatmap tooltips keep working on the seam.

## ui/data-table — DataTablePagination (2026-10-10)

Branch `feat/data-table-pagination`, #39. `DataTablePagination({ table, pageSizeOptions, showFirstLast, children })` ships from `ui/data-table/data-table.jsx`, bound to a `useDataTable` instance: a `ui/native-select` rows-per-page control, `Page X of Y` from `getPageCount()`, and previous/next buttons gated on `getCanPreviousPage()`/`getCanNextPage()`, with optional first/last. It needs no manual-pagination code of its own, since `getPageCount()` already derives from `pageCount` or `rowCount`. An empty `pageSizeOptions` hides the select, and the table's current page size is added to the options if missing so the select never shows a size the table is not using (`initialPageSize` is private to the hook, so a starting size that must stay reachable goes in the options). `children` fills the leading slot. The four hand-rolled pagers on `site/pages/data-table.jsx` and the pagination snippet now use it; the showcase console and support panel are untouched and migrate separately. `lib/use-data-table.js` is unchanged. The pager's select is now a `NativeSelect` inside a label, so the old `.data-table-page-size > select` rules are gone from `data-table.css` and `forced-colors.css` now matches `.data-table-page-size select`; a consumer copy built from the old raw-select snippet loses that styling on update. The test selectors moved from per-control `data-pg` hooks to one `data-pg` on each pager root plus the controls' accessible names.
## cli — update hardening (2026-10-10)

Branch `fix/update-hardening`, #20. `van update` no longer throws on a recorded file the kit stopped shipping: kit bytes are read only in the states that need them, and each file's work is guarded so a failure is reported and the run continues, exiting 1 with a count. A new `removed` state deletes an unedited local copy with a say-line, keeps an edited one with a report, and clears the record of a file gone from both sides. A file the kit added or renamed to is installed on update; a component with no sidecar is never installed into, and sidecar keys that leave the component directory are ignored. `van diff` and `van update` name installed components (those with a sidecar) the kit no longer ships, counted apart from files, so `diff` no longer calls them a match; registry entries take an optional `deprecated` note from the `DEPRECATED` map in `scripts/build-registry.mjs`, announced for installed components. A merge saves the pre-merge file as `<file>.orig` before writing markers; a backup never overwrites an existing `.orig` (it takes `.orig.1`, …), and while a file still holds markers beside its backup `update` refuses to merge it again and exits 1; `--overwrite` replaces it and keeps the backup. After any merge, clean or conflicted, the sidecar records the kit's bytes for that file, not the merged bytes: the merge is the consumer's edit on top of that version, so the file reads `edited` and the next update leaves it alone, resolved or not. Hashes advance per file and `kitVersion` moves when every file settled, because it selects the next merge base; the base is the release whose copy hashes to the recorded hash (sidecar version first, then every tag, in either RSC form), or the file is refused as "no base" rather than merged against the wrong ancestor. Only a backup beside a file still holding markers counts as an unresolved conflict, so a resolved file or someone else's `.orig` never blocks an update. `git` calls get a 256 MB `maxBuffer`, and a git failure inside a merge is a per-file error, not a conflict. `tests/cli.unit.mjs` builds a throwaway git-tagged kit, which gives the clean-merge path its first end-to-end test.
## ui/meter — capacity reading (2026-10-10)

Branch `feat/meter`, #45. `Meter` is a styled div with `role="meter"`, `aria-valuemin/max/now` and a percentage `aria-valuetext` the caller replaces by passing their own ("41 of 50 GB"); it never takes `role="progressbar"`. A styled div rather than native `<meter>`, because the native fill is reachable only through `::-webkit-meter-*` and `::-moz-meter-bar` and its tone colours are the browser's, outside the status tokens and the 3:1 fill-to-track rule. Parts and tones mirror `ui/progress` (`.meter`, `.meter-indicator`, `success | warning | error` with the same 5% track tint and warning mix) so the two read as siblings; the fill is a `width`, not a `translateX`, so it starts at the inline-start edge in RTL. `low`, `high` and `optimum` follow HTML's `<meter>`, boundary rule included (a reading on the edge beside the optimum is in the optimum's part): below `low`, between, above `high`; a reading in the optimum's region is success, one region away warning, two away error, with `optimum` defaulting to the range midpoint once `low` or `high` is set, and an explicit `tone` wins. `low`, `high` and `optimum` are clamped as native does (low into the range, high into low..max, optimum into the range) and a `max` below `min` is raised to it. A value outside `min`..`max`, or missing, rests on the nearest end. The readout is a page-local composition (name and raw figures above the bar, `aria-valuetext` carrying the same figures), not a shipped part. Page: Default, Label and readout, Thresholds, On the line, Tone, Range, Missing and empty, Right to left. Tests pin role and values, valuetext default and override, clamping, a range starting above zero, tone at each threshold edge, forced-colours paint against its counter-precondition, RTL fill side, every meter on the page having a name that resolves, a missing value, an empty range, a value below the start, a swapped range and thresholds past the end, and no `progressbar` role on the page. Under reduced transparency the track is the same tint laid over the page, opaque; `--muted` would sit at 2.94:1 under the light warning fill. `scripts/contrast-nontext.mjs` probes the indicator for each tone with the track exempt as `progress` does.

## ui/radio-group — segmented variant (2026-10-12)

Branch `feat/radio-group-segmented`. `variant="segmented"` on `RadioGroup` draws the items as one row of outline buttons fused the way `ui/button-group` fuses them, and each item renders its children as its label in place of the dot; the default variant still ignores children. Radio semantics are unchanged: arrow keys move and select, focus selects, and clicking the checked item keeps it checked, which is what separates it from `ToggleGroup type="single"`. The checked item takes the `--primary` fill and is raised above its neighbours so its edge is not covered by the 1px overlap; focus raises further, and the group sets `isolation: isolate` so neither raise reaches past it, over a sticky table column for one. Dark lifts the unchecked items to `--input-background` as `.btn--outline` does, a disabled item takes no hover paint, `aria-invalid` keeps the destructive border, and forced colours paint the checked item `Highlight`. The CSS lives in `radio-group.css` rather than requiring `ui/button`. Horizontal only; no vertical orientation or sizes. Tests: labels without the dot against the default group's dots, fills in light and dark, shared edges and square inner corners, the checked edge on top against an unchecked pair, a z-index 1 layer outside the group still covering the checked item, a focused item over a checked neighbour (with `data-state` swapped by hand, since focus selects), the keyboard skipping a disabled item, hover on enabled, disabled and checked items, `aria-invalid` borders checked or not, a 1rem icon, RTL order, corners and arrows, and forced colours. `scripts/contrast-nontext.mjs` probes the checked fill.
## ui/toggle-group — focus raise kept inside the group (2026-10-12)

Branch `fix/toggle-group-isolation`, #176. A focused item's `z-index: 1`, there so its ring clears the next item, competed with every layer in the enclosing stacking context, so a focused toggle later in the DOM painted over a sticky `.data-table-pinned` column at the same level. `.toggle-group` now sets `isolation: isolate`. Tests: a fixed `z-index: 1` layer before the group covers a keyboard-focused item, and the focused item's ring still paints over a pressed neighbour's `--accent` fill, sampled from pixels, each failing without its rule.

## ui/chart — families fold into one slug (2026-10-12)

Branch `refactor/chart-families`. The seven family slugs (`ui/chart-heatmap`, `-boxplot`, `-gauge`, `-treemap`, `-sankey`, `-candlestick`, `-funnel`) become sibling files in `ui/chart` (`heatmap.jsx`, `boxplot.jsx`, …), each importing the seam from `./chart.jsx`, and `chart.jsx` re-exports their roots at its end, so one import covers every chart and `van add chart` copies the whole family. Their CSS is appended to `chart.css` under a banner each, classes unchanged. The seven docs pages stay as the test fixtures, each importing from `ui/chart/chart.jsx` and showing `van add chart`; the tests drive the same pages and are untouched. `docs/DECISIONS.md` replaces the sibling-slug entry of 2026-10-09 with the reasoning.

## lib/use-form — reset recomputes validity (2026-12-03)

Branch `fix/form-reset-validity`, #179. `reset()` no longer forces `isValid` to `true`: it checks the new values against the rules without writing an error, marking a field touched or setting `isSubmitted`, so a `<Button disabled={!isValid}>` stays disabled after Reset on an empty required form and enables after a reset to values that pass. Rules with no `validate` function and no resolver answer before reset notifies; a resolver or an async `validate` leaves `isValid` false until it answers. Kept errors (`keepErrors`), or a `setError` that lands while the check is awaited, keep the form invalid whatever the rules say. A form with no rules is valid after reset. Reset invalidates every validation already in flight, forced ones included: a `trigger()` started before it cannot write its errors or `isValid`, and a submit started before it calls neither `onValid` nor `onInvalid` and leaves `isSubmitted` false. A validation started after reset supersedes reset's own check. The forced run's `_resetGen` token is new; the per-field and resolver tokens are reused. Page: Submit gated on isValid, a required field with a gated submit and a Reset button. Tests: an empty required form invalid after a failed submit and reset with no errors shown, valid defaults, `reset(values)` with failing and passing values, `keepErrors`, no rules, an async `validate` settling, a check that throws, two quick resets, a trigger in flight across a reset, a trigger after a reset, a submit in flight across a reset, and in the browser the gated button disabled at load, enabled once filled, disabled after Reset.

## ui/data-table — row actions trigger (2026-12-03)

Branch `feat/data-table-row-actions`, #38. `DataTableRowActions({ label, align, children })` ships from `ui/data-table/data-table.jsx`: a "…" button that opens a `ui/dropdown-menu` of the caller's items, so `data-table` now requires `dropdown-menu`. `label` becomes the button's `aria-label`; a development build warns once per instance when no non-blank `label`, `aria-label` or `aria-labelledby` names it. `align` defaults to `"end"` and is logical: `ui/dropdown-menu` aligns physically, so under an RTL `DirectionProvider` start and end swap and `"center"` stays. Other props land on the button, which keeps the existing `.data-table-actions-trigger` class, and its forced-colours focus rule, beside the part class `.data-table-row-actions`; the menu carries `.data-table-row-actions-content`. A click on the button or inside the menu stops there: the menu renders inside the row, so a row click handler would otherwise also run on every item choice. The 2rem target's block margins shrink its layout box to one line height (`1lh`), so it overhangs the cell padding instead of making the row taller: a Payments row measured 57px with the trigger and 46px without, and is now 46px either way. The glyph is `--foreground` and carries no state, so it gets no `scripts/contrast-nontext.mjs` row; a test measures it at 3:1 or better in both schemes. Page: a Row actions section with an RTL variant, whose rows toggle selection on click, and the Payments table's shared "Row actions" name replaced by one per payment. The console showcase's own `RowActions` is untouched. Tests: per-row names and axe on the demo, Enter and Space opening on the first item with Escape returning focus to that row's trigger, an item receiving its row, the selection count unchanged by the trigger and its menu against a row click that does change it, menu edges in LTR and RTL, row height with and without the trigger, the warning, the align mapping and prop pass-through on ad hoc mounts, and glyph contrast in light and dark.

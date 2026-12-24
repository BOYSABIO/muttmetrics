# UI conventions: where buttons go, how things move, and what makes a sound

The groomer uses the app fast, often one-handed, between dogs. Muscle memory is
the point: if *Back* is top left on one screen, it is top left on all of them,
and nothing dangerous ever sits where a common button sits on another screen.

Every new screen follows these rules. If a screen needs to break one, write
down why here first.

## The rules

| What | Where | Label |
|---|---|---|
| **Leave this screen** | Top left, first thing on the page (`PageBack`) | `← Back` on pages; `✕ Close` in the New visit flow |
| **Main action** (save, continue) | Bottom bar (`.action-bar`), **rightmost**. On an edit page (pet, owner, visit) the bar is only there while something has changed: it covers the page | `Save changes` on edit pages; `Continue` / `Save visit` in New visit |
| **Step back inside a flow** | Bottom bar, **left of** the main action | `← Back` |
| **Destructive** (delete) | Its own `.danger-zone` box at the **end of the page**, button on the **left**; always asks to confirm | `Delete <thing>` |
| **Start something new** (start visit) | Next to what it's for (the profile header), not in the bottom bar | `Start visit` |
| **Small inline pair** (e.g. Add pet) | Right-aligned in its card: `Cancel` then the action | `Cancel` / `<Action>` |
| **Main areas** | Computer: header tabs top right, `Home`, `Clients`, `Calendar`, `Money`, then `＋ New`. Phone: a bottom bar, `Home · Clients · ＋ New · Calendar · Money` (`nav.css`); `＋ New` is a tab like the others, its icon a green pill, nothing floats. It opens the same four everywhere, each with its colour: New visit (green), Expense (red), Owner money (blue), Count the cash (mustard) (`QuickAdd.tsx`). Pages don't repeat these as buttons of their own, not even *Count* beside the cash box | — |
| **Period picker** | `Week · Month · All` with `‹ range ›`, the same on Home and Money (`PeriodPicker.tsx`, `usePeriod.ts`), and without All on the calendar: title and picker on one line, then a quiet line: on Money which period it is, and on both *Back to this week* when you've stepped away. Each page remembers its own mode | — |
| **The tab you're on** | Goes back to that area's first screen (the client list, the entries) | — |
| **Home = numbers, Money = records** | Home answers "how's it going" for a week, month or all time, every amount **without VAT** (said once, on the profit label). Top to bottom: the green card with **profit** and, beside it (under it on a phone), *Revenue* and *Expenses* as two plain figures (a bar means progress towards something, like the rent; it isn't used for an amount); two panels of three, **the work** (*Grooms · Hours · €/hour*, against the period before) and **where things stand** (*Cash box · the month's rent · Total hours* since day one, which count towards the master title); the days beside € / hour by coat; *All time* and *Timing* as two lines that close the page. A period with no grooms and no money keeps **where things stand** (`StandingPanel`) under *No grooms logged*. The cash box there is what the books add up to, so it says *by the books*; below zero it says *count the cash*. Money is the books: *Revenue · Expenses · Profit* for the period, then *Cash box* and *VAT* on paper (where things stand), search (wide) with one *Show* list beside it, then the entries as paid under a line per day | — |
| **Say it once** | A number or a fact shows in one place per screen, and has one name in the whole app (*Cash box*, not also *In the business*). In the list, the day is a line over its entries, and a line under an entry only says what its amount and columns don't (a tip, a card payment). Categories are only offered with *Show: Expenses* | — |
| **One heading** | The page's title (*This week*, *Clients*, *Money*) is the only heading on a screen. The brand in the header is a label in the labels' typeface (salon name, then *MuttMetrics*); on a phone it sits right over the title with no rule between | — |
| **No dead controls, no "(optional)"** | A choice with one possible answer isn't shown (*Paid with* waits for the card reader). A date that is nearly always today is one line with *Change* (`DateLine`). Labels don't say *(optional)*: what's required is said when it's missing | — |
| **Lists are one panel** | Clients, Money, and every list you pick from (New visit's pets, matching owners, an owner's pets: `.list-panel`): one outlined panel with hairlines, on every screen size. Not a stack of cards | — |
| **Forms** (`forms.css`) | Fields that belong together are one list (`.rows`): the name on the left, the value on the right with no box of its own, a hairline between rows; chips, longer text and three-way choices put the name on top inside the same list. A screen of data entry is a few short lists, not one long form. Fields and chips wear `--field-edge` (soft), never the cards' ink outline; a chip is its own checkbox. A typed value sits in a faint well (`--well`) with a placeholder, so an empty row shows where to type; the well takes a mustard edge on focus. Dropdowns: on a computer, where the browser allows it (`appearance: base-select`), the list is drawn as a panel like the ＋ menu; phones keep the system picker | — |
| **Money forms** | A dialog the size of the form on a computer, a sheet from the bottom on a phone (`.books-dialog`). Built from `MoneyForm.tsx`: the amount first, big and centred on a line (`AmountInput`); `Segmented` for one-of-a-few; the rest as one list, ending in `DateLine` (today until *Change*); `FormActions` (Cancel / Save at the foot). A tap outside doesn't close a form | `Save · €25.00` |
| **Count the cash** | Set up once (was there cash when the books started? *It was empty* by default), then only counted: one amount, what the books expect beside it, and what a difference was. Money's cash box says how long ago it was counted, in red after a week (`COUNT_DUE_DAYS`) | `Save count` |
| **After saving money** | A small card over the page (`MoneySaved.tsx`): the stamp, what was saved, the amount, and the one thing to do (the receipt number). *Done*; expenses also *Add another* | `Done` |
| **For next time** (`NextTime.tsx`) | One name and one look for the note to self: the mustard slip at the top of the pet's page and through every step of its next visit, the small mark in lists. Nothing to tick off: it's the last groom's note, so the next saved groom retires it, and the box says so and offers *Keep it*. Things that are *always* true about a pet go in its own notes, not here | `For next time` / `Keep it` |
| **Calendar** (`Calendar.tsx`, `BookingBlock.tsx`, `WeekStrip.tsx`, `BookingDialog.tsx`, `BookingSheet.tsx`, `BookingPetDetails.tsx`, `BookingForm.tsx`, `calendarModel.ts`) | A groom is a soft rounded block: one colour, no outline, no bar at the side; under the mouse it gets the app's ink edge and hard shadow, under a thumb it gives a little. `tintOf` gives it the same colour everywhere: green at the salon, blue somewhere else, grey with ✓ done, clay *Not logged*, a dashed outline when it's off; the word is always there too. The day's number is in the serif, today's in a sun. A computer shows a pale rounded lane per day, like *Day by day* on Home, today's with the sun around it, and one block per pet, as tall as its groom; a phone the week strip over one list opened at today. A note is only a mark in the week; its words are in the opened booking. Tap a booking to open it over the page you're on (`BookingDialog`): who, when, where, then the pet as he needs to know it for this groom, a tab per pet, links to the profile and the owner. Its form is a money-style dialog, everything filled in that can be, all of a client's pets ticked. An overlap is a warning, never a refusal | `Save booking` / `Start visit` / `Log visit` |
| **Calendar, month** (`CalendarMonth.tsx`) | To see how full it is; the hours are in the week. `Week · Month` is the Home switch without All (`ModeSwitch`), remembered per device. A computer shows a tile per day with one-line blocks (`tintOf` colours, time, names, note mark) and the hours booked; over four bookings it shows three and *+N more*. Block = open it, empty spot = book that day, number or *+N more* = that week. A phone shows the numbers with a dot per booking and the picked day's rows under them. Days of the month before and after are there, paler | — |
| **Coming up** (`ComingUp.tsx`) | Home's small calendar, second to the numbers: beside them on a computer, under them on a phone. The week strip from today and the picked day's grooms; a tap opens the booking there. Not shown for a period that's over. If it fails to load, Home's numbers don't care | `Open calendar` |
| **Light and dark** | `theme.ts` puts `data-theme` on `<html>` (auto follows the device; the footer's *Theme* pins it); `theme-dark.css` swaps the tokens. Components use role tokens, never hex: `--outline`, `--shadow-ink`, `--on-accent`, `--on-accent-loss`, `--accent-ink` (the accent as *text*: `--accent` is for fills, and too dark to read on dark paper), `--on-sun`, `--field`, `--scrim`, `--dot` | `Theme: auto` |
| **Sticky Save bars on a phone** | Sit on top of the bottom bar: `bottom: var(--nav-space)` | `.action-bar`, `.books-form-actions` |

**Wizards (New visit):** the bottom bar is pinned to the bottom of the screen
(or of the card on a computer) on every step, even when the step is short, so
*Continue* never moves. On the first step, where there's no *Back*, its slot is
kept empty. Progress is a step tracker at the top, not "Step N of M".

**Fixed lists are taps, not dropdowns** (`ChoiceChips`): one tap with a dog on the table, every option visible, tap again to clear. **Yes / No** (`YesNo`) is two chips where neither means "nobody checked"; never a single checkbox for something a model may read. **Unsaved edits:** the bar appears and says *Unsaved changes*, and every way out asks before discarding them: Back, the tabs, ＋ New, Start visit, closing the browser tab. A page with a form calls `useUnsaved(dirty)`; whatever leaves it calls `okToLeave()` (`unsaved.ts`).

## Motion

Added in 0.8.0. Motion is there to explain what just happened, so the app feels
like one thing instead of a stack of pages. It is decoration on top of a screen
that already works: remove `motion.css` from `main.tsx` and nothing breaks.

| Rule | What it means here |
|---|---|
| **Motion says where you went** | Deeper (a client, the next wizard step) slides in from the right; back slides the other way; New visit rises from the bottom and drops away when closed. One helper, `withTransition(update, kind)`, with `forward` / `back` / `up` / `down` / `fade` |
| **Things that stay, stay** | The header, the wizard's step tracker and its bottom bar don't move during a screen change; only the content between them does. The nav pill slides between *Home* and *Clients*; a pet's avatar travels from its row to its profile |
| **Never wait for an animation** | Nothing is longer than about a second, the long ones (bars growing, numbers counting) never block a tap, and no button is disabled while something animates |
| **A message never moves the page** | Status lines are a toast floating above the bottom bar (`Toast`). Good news leaves by itself; a problem stays until the next action or its ✕. A screen has at most one `role="status"` line |
| **Loading has a shape** | A skeleton of what is coming (`DashboardSkeleton`, `ListSkeleton`), not the word "Loading" |
| **A working button says so in place** | `.btn-busy` puts a spinner inside the button at the same width; the label doesn't change to "Saving…" |
| **Numbers count, bars grow** | The dashboard's headline numbers count to their value (`useCountUp`), from the last value when you change week. Bars and the milestone line draw themselves once |
| **One celebration** | Saving a visit is the only moment that gets a show: the stamp, a short burst of confetti, the visit read back like a receipt, and the week's revenue (without VAT) going up by what the groom earned. Everything else stays quiet |
| **Reduced motion is respected everywhere** | With the device's *Reduce motion* setting on, screens cut instead of slide, numbers show their value at once, nothing loops, and the phone doesn't buzz. The guard is at the end of `motion.css`; `reducedMotion()` in `motion.ts` is the same check for code. The e2e tests run this way |

**Timings and curves** are tokens in `motion.css` (`--dur-1` … `--dur-4`, `--ease-out`, `--ease-spring`): a press is about 120 ms, a chip or toast 220 ms, a screen change or a card arriving 380 ms, a bar or a number 650 ms. Use the tokens; don't invent a new duration per component.

**No animation library.** Screen changes use the browser's View Transitions (`document.startViewTransition`); where a browser doesn't have them the change just happens. Everything else is CSS keyframes and one `requestAnimationFrame` loop for numbers.

**The timer** is a stopwatch face (`TimerDial`): sixty ticks light up through each minute and a hand goes round once a minute, so a glance from across the room says "it's running". The hand's position is information, so it still moves under reduced motion (in steps); the ripple around the dial does not.

## Sound

Added in 0.8.0 (`frontend/src/sound.ts`). Five short tones made in the browser, no audio files:

| Sound | When |
|---|---|
| `start` / `stop` | The timer starts (two notes up) / stops (the same two, down) |
| `saved` | A visit is saved: a soft stamp, then three notes as the week's revenue counts up |
| `done` | A success toast (a profile saved, a pet added) |
| `problem` | A toast that needs attention: one low note, not a buzzer |

- **A sound confirms, it never informs.** Everything a sound says is also on the screen; with sound off nothing is lost.
- **Quiet and short.** One master volume (`MASTER`), under 0.4 s each except the last note of `saved`. Taps, chips and screen changes make no sound: a sound on everything is noise.
- **One switch.** *Sound on / off* sits next to the version; the choice is stored on the device. On an iPhone the silent switch mutes it too; on Android it follows the media volume (both the browser's doing).
- Browsers only allow sound after a tap, so the first tap starts the audio engine; a sound never plays before one.
- New sound? Add it to `SOUNDS` and to the table above, and ask whether the moment really needs one.

## The dogs

Added in 0.8.0 (`frontend/src/PixelDogs.tsx`, `pixelSprites.ts`, `dogs.css`). Two pixel-art dogs, drawn as squares in code (a letter per square, 16 × 18, seen from the front), so there are no image files.

| Dog | Character | Where |
|---|---|---|
| **Collie** (black and white, tongue out) | The happy one | Corner of an empty week; on the Saved screen's milestone line (hops when the money lands); the waiting scene |
| **Guard** (all black, tan eyebrow dots, never changes his face) | Guards whatever matters | Looks over the top of Home's money card, tail wagging beside his head; next to the collie on the Saved screen (tail wagging); in the *Delete this visit* box; the waiting scene |

- **They mean something where they sit.** The guard is only ever next to something worth guarding (money, a delete). Don't scatter them as decoration.
- **The waiting scene** (`DogsWaiting`): both dogs look over a line at you. The collie pants, his tongue hanging over the line; the guard looks at him now and then and blinks; both tails wag. It appears only when a wait gets long (`useSlow`: about a second on a loading page, 0.7 s on a tap), so a fast load never flashes it.
- **His face never moves; his tail does.** The guard's tail wags only where there is something to be pleased about (`wag`, and always when he looks over an edge). In the delete box it is still. The collie's never stops.
- **A wag is two drawings of the same tail, up and down, swapped.** Don't animate a tail by changing its shape in place: that reads as swelling, not wagging.
- **No outline around a dog.** No light edge on dark cards. The one exception is a thin dark edge on the collie, whose white fur would vanish on a cream card.
- Pixel art stays on its grid: move a dog by whole squares (its `scale` in px) and never rotate or stretch it.
- Always `aria-hidden`; frames are swapped with `steps()` animations, which the reduced-motion guard stops.

## Seasonal accents

Added in 0.10.0 (`frontend/src/festive.ts`, `festive.css`, `Snowfall.tsx`). A *Christmas on / off* switch next to *Sound*; off by default, stored on the device.

- **One attribute, one file.** The switch sets `html[data-festive='on']`. Every festive rule in `festive.css` starts with it, so off means none of it exists. No component asks "is it Christmas?" except `App` (to mount the snow) and `sound.ts` (to pick the jingle).
- **Accents, not a theme.** The colours, type, layout and where buttons are don't change. What's added sits on top: hats on the dogs (drawn in `pixelSprites.ts`, always in the page, shown by CSS), lights under the header, snow on the money cards, a few flakes in the air, festive confetti and a jingle on the Saved screen.
- **Snow is white in both themes.** It uses `--snow` and `--snow-bank` (festive.css), never a paper or field token: those turn dark with the page (`e2e/theme.spec.ts`).
- **Never where the work happens.** No snow over New visit, nothing that covers a number or a button, nothing that takes a tap (`pointer-events: none`).
- **Reduced motion:** the flakes are hidden and the lights stop glowing; the still parts (hats, snow on the cards) stay.
- **Another season?** Same shape: a second attribute value and its own block of rules. Don't grow this into per-holiday components.

## Why these

- **Back top left, never in the bottom bar.** The bottom bar is where saving
  happens. Keeping "get me out" somewhere else means a quick exit can't save or
  delete by accident.
- **Primary rightmost.** On a phone the right thumb lands there; on a computer
  it's where the eye ends a form. It's the same spot on every screen, so the
  bar never reorders.
- **Delete never in the bar, and never on the right.** On a computer the bar is
  right-aligned; a delete button above it on the right would line up with Save.
  So the danger box sits at the end of the page with its button on the left,
  and there's a gap before the bar.
- **One label per meaning.** "Save changes" everywhere you edit, not "Save" here
  and "Update" there.

## In the code

- `frontend/src/PageBack.tsx`: the top-left button (`label="Close"` for capture).
- `.action-bar` (App.css): sticky bottom bar. Order in JSX = order on screen:
  secondary first, primary (`className="primary"`) last.
- `frontend/src/unsaved.ts`: `useUnsaved`, `okToLeave` (above).
- `.danger-zone` / `.danger-zone-title` (App.css): end-of-page delete box.
- `.actions.inline-actions` (App.css): small right-aligned Cancel / Action pair.
- `.wizard-steps`, `.wizard-body`, `.wizard-bar`, `.slot-placeholder` (App.css):
  the pinned wizard bar and step tracker.
- `frontend/src/motion.ts`: `withTransition`, `useCountUp`, `haptic`, `reducedMotion`.
- `frontend/src/motion.css`: timing tokens, entrance and chart animations, the
  screen-change rules (`html[data-vt=…]`), the reduced-motion guard. Loaded last.
- `frontend/src/ui.tsx` + `ui.css`: `Toast`, the skeletons, the icons, and the
  styles for the timer dial, the saved screen and avatars without a photo.
- `frontend/src/TimerDial.tsx`, `frontend/src/SaveCelebration.tsx`: the two
  set pieces of New visit.
- `frontend/src/sound.ts`: `play(name)`, the sounds, the on / off setting.
- `frontend/src/Books.tsx` + `ExpenseForm.tsx` + `CashBox.tsx` + `booksModel.ts` + `books.css`: the
  **Money** tab (0.12.0): list, expense form, entry sheet, owner money, the receipt
  number screen. Named *Books* because `money.ts` (visit price boxes) already exists,
  and Windows doesn't tell `Money.tsx` from `money.ts`. Rules: [`money.md`](../runbooks/money.md).
  Same rule everywhere: no two `.ts`/`.tsx` files whose names differ only in case
  (`Snowfall.tsx` was `Festive.tsx` next to `festive.ts` until 0.12.0, which broke
  the build on Windows).
- `frontend/src/QuickAdd.tsx` + `nav.css`: the ＋ menu and the phone's bottom bar.
- `frontend/src/MoneyFields.tsx` + `money.ts`: price, tip and "the price changed"
  on New visit and Edit visit, the *Customer paid* check line and the mix-up
  note. What each box means: [`schema.md`](schema.md) → *Money on a visit*.
- `frontend/src/festive.ts` + `festive.css` + `Snowfall.tsx`: the Christmas switch,
  everything it turns on, and the snow.
- `frontend/src/PixelDogs.tsx` + `dogs.css`: `PixelDog`, `DogsWaiting`, where
  the dogs sit; `SlowOverlay` (ui.tsx) and `useSlow` (motion.ts) decide when a
  wait is long enough to show them.

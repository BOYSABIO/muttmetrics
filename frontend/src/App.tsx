import { useEffect, useState } from 'react'
import './App.css'
import { APP_NAME, APP_VERSION, BUSINESS_NAME } from './brand'
import { Books, type BooksIntent } from './Books'
import { Calendar } from './Calendar'
import { readCalendarMode, type CalendarView } from './calendarModel'
import { Capture, type VisitStart } from './Capture'
import { ComingUp } from './ComingUp'
import { Directory, type ClientPage } from './Directory'
import { todayISODate } from './dates'
import { loadDraft, type DraftVisit } from './draft'
import { withTransition } from './motion'
import './nav.css'
import { QuickAdd, type QuickAddChoice } from './QuickAdd'
import { ThisWeek } from './ThisWeek'
import { Snowfall } from './Snowfall'
import { festiveEnabled, setFestiveEnabled } from './festive'
import { setSoundEnabled, soundEnabled } from './sound'
import { followSystemTheme, nextTheme, setThemeChoice, themeChoice } from './theme'
import { okToLeave } from './unsaved'
import { IconCalendar, IconClients, IconEuro, IconHome, IconPlus, Toast } from './ui'

type Screen = 'home' | 'capture'
/** Home shell destinations. Capture is an action (+), not a peer tab. */
type Area = 'this_week' | 'directory' | 'calendar' | 'money'

/** Left to right, as the tabs sit: going right slides forward. */
const AREA_ORDER: Area[] = ['this_week', 'directory', 'calendar', 'money']

/** The shell: home (dashboard / clients / money) or the capture flow. */
function App() {
  // Read a saved draft once, before the first render, and resume straight
  // into capture. (Restoring in an effect rendered an empty screen first.)
  const [resume, setResume] = useState<DraftVisit | null>(() => loadDraft())
  const [screen, setScreen] = useState<Screen>(resume === null ? 'home' : 'capture')
  const [area, setArea] = useState<Area>('this_week')
  // A new number starts the area afresh.
  const [areaVisit, setAreaVisit] = useState(0)
  const [visitStart, setVisitStart] = useState<VisitStart | null>(null)
  // The calendar's week or month, and a page opened from a booking (Back returns there).
  const [calendarView, setCalendarView] = useState<CalendarView>(() => ({
    mode: readCalendarMode(),
    day: todayISODate(),
  }))
  const [calendarNew, setCalendarNew] = useState<number | null>(null)
  const [fromBooking, setFromBooking] = useState<(ClientPage & { area: Area }) | null>(null)
  const [message, setMessage] = useState('')
  const [sound, setSound] = useState(() => soundEnabled())
  const [festive, setFestive] = useState(() => festiveEnabled())
  // Auto (the device's setting), Light or Dark; the page already wears it.
  const [theme, setTheme] = useState(() => themeChoice())
  useEffect(() => followSystemTheme(), [])
  // The ＋ menu, and what it asked the Money tab to open.
  const [adding, setAdding] = useState(false)
  const [booksIntent, setBooksIntent] = useState<BooksIntent | null>(null)

  useEffect(() => {
    if (!adding) return
    // Nothing behind the menu scrolls while it's open.
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = before
    }
  }, [adding])

  function goTo(next: Area): void {
    if (!okToLeave()) return
    // The tab you're on: back to its first screen (the client list, the entries).
    if (next === area) {
      window.scrollTo({ top: 0 })
      if (next === 'this_week') return
    }
    // The Calendar tab always means now; Back from a pet keeps its page.
    setCalendarView((v) => ({ ...v, day: todayISODate() }))
    withTransition(() => {
      setArea(next)
      setAreaVisit((n) => n + 1)
      // What ＋ asked for has been and gone: don't open that form again.
      setBooksIntent(null)
      setCalendarNew(null)
      setFromBooking(null)
      setMessage('')
    }, AREA_ORDER.indexOf(next) > AREA_ORDER.indexOf(area) ? 'forward' : 'back')
  }

  function openCapture(): void {
    withTransition(() => {
      setVisitStart(null)
      setMessage('')
      setScreen('capture')
    }, 'up')
  }

  function startVisit(start: VisitStart): void {
    withTransition(() => {
      setVisitStart(start)
      setCalendarNew(null)
      setMessage('')
      setScreen('capture')
    }, 'up')
  }

  /** A pet's or owner's page from a booking; Back goes to where it was tapped. */
  function openClientPage(page: ClientPage): void {
    withTransition(() => {
      setFromBooking({ ...page, area })
      setArea('directory')
      setAreaVisit((n) => n + 1)
      setCalendarNew(null)
      setMessage('')
    }, 'forward')
  }

  function leaveClientPage(): void {
    withTransition(() => {
      setArea(fromBooking?.area ?? 'calendar')
      setAreaVisit((n) => n + 1)
      setFromBooking(null)
      setMessage('')
    }, 'back')
  }

  function pick(choice: QuickAddChoice): void {
    setAdding(false)
    if (!okToLeave()) return
    if (choice === 'visit') {
      openCapture()
      return
    }
    if (choice === 'booking') {
      const ask = (): void => {
        setCalendarNew(Date.now())
        setArea('calendar')
      }
      if (area === 'calendar') ask()
      else withTransition(ask, 'forward')
      return
    }
    const next: BooksIntent = { name: choice, key: Date.now() }
    if (area === 'money') {
      setBooksIntent(next)
      return
    }
    withTransition(() => {
      setArea('money')
      setMessage('')
      setBooksIntent(next)
    }, 'forward')
  }

  function leaveCapture(doneMessage: string): void {
    withTransition(() => {
      setResume(null)
      setVisitStart(null)
      setMessage(doneMessage)
      setScreen('home')
    }, 'down')
  }

  return (
    <main className={`app ${screen === 'home' ? 'app-home' : 'app-capture'}`}>
      {screen === 'home' && (
        <>
          <div className="page page-wide home-shell">
            <header className="app-header app-header-home">
              <button
                type="button"
                className="brand-home"
                onClick={() => goTo('this_week')}
              >
                {BUSINESS_NAME === '' ? (
                  APP_NAME
                ) : (
                  <span className="brand-stack">
                    <span className="brand-name">{BUSINESS_NAME}</span>
                    <span className="brand-sub">{APP_NAME}</span>
                  </span>
                )}
              </button>
              {/* Both main areas are named tabs in the same spot on every screen,
                  so getting back to the numbers never depends on knowing the logo
                  is a button. */}
              <nav className="home-links" aria-label="Main">
                <button
                  type="button"
                  className="home-link"
                  aria-current={area === 'this_week' ? 'page' : undefined}
                  onClick={() => goTo('this_week')}
                >
                  Home
                </button>
                <button
                  type="button"
                  className="home-link"
                  aria-current={area === 'directory' ? 'page' : undefined}
                  onClick={() => goTo('directory')}
                >
                  Clients
                </button>
                <button
                  type="button"
                  className="home-link"
                  aria-current={area === 'calendar' ? 'page' : undefined}
                  onClick={() => goTo('calendar')}
                >
                  Calendar
                </button>
                <button
                  type="button"
                  className="home-link"
                  aria-current={area === 'money' ? 'page' : undefined}
                  onClick={() => goTo('money')}
                >
                  Money
                </button>
                <button
                  type="button"
                  className="primary header-new-visit"
                  aria-haspopup="menu"
                  aria-expanded={adding}
                  onClick={() => setAdding(!adding)}
                >
                  <IconPlus size={16} /> New
                </button>
              </nav>
            </header>
            {festive && <Snowfall />}
            <Toast message={message} onClear={() => setMessage('')} />
            {area === 'this_week' && (
              <ThisWeek
                onLogVisit={openCapture}
                comingUp={
                  <ComingUp
                    onStartVisit={startVisit}
                    onOpenPet={(id) => openClientPage({ pet: id })}
                    onOpenOwner={(id) => openClientPage({ owner: id })}
                    onCalendar={() => goTo('calendar')}
                    onBook={() => pick('booking')}
                  />
                }
              />
            )}
            {area === 'directory' && (
              <Directory
                key={areaVisit}
                onStartVisit={(pet) => startVisit({ pet })}
                openAt={fromBooking}
                onLeave={leaveClientPage}
              />
            )}
            {area === 'calendar' && (
              <Calendar
                key={areaVisit}
                view={calendarView}
                onView={setCalendarView}
                addNew={calendarNew}
                onStartVisit={startVisit}
                onOpenPet={(id) => openClientPage({ pet: id })}
                onOpenOwner={(id) => openClientPage({ owner: id })}
              />
            )}
            {area === 'money' && <Books key={areaVisit} intent={booksIntent} />}
            <footer className="app-footer">
              <p className="app-version" aria-label={`App version ${APP_VERSION}`}>
                v{APP_VERSION}
              </p>
              <button
                type="button"
                className="linkish sound-toggle"
                aria-pressed={sound}
                onClick={() => {
                  setSoundEnabled(!sound)
                  setSound(!sound)
                }}
              >
                Sound {sound ? 'on' : 'off'}
              </button>
              <button
                type="button"
                className="linkish festive-toggle"
                aria-pressed={festive}
                onClick={() => {
                  setFestiveEnabled(!festive)
                  setFestive(!festive)
                }}
              >
                Christmas {festive ? 'on' : 'off'}
              </button>
              <button
                type="button"
                className="linkish theme-toggle"
                aria-label={`Theme: ${theme}. Tap for ${nextTheme(theme)}`}
                onClick={() => {
                  const next = nextTheme(theme)
                  setThemeChoice(next)
                  setTheme(next)
                }}
              >
                Theme: {theme}
              </button>
            </footer>
          </div>
          {/* Phone: the main places and the ＋ at the bottom, in thumb reach. */}
          <nav className="bottom-bar" aria-label="Main">
            <button
              type="button"
              className="bottom-tab"
              aria-current={area === 'this_week' ? 'page' : undefined}
              onClick={() => goTo('this_week')}
            >
              <span className="bottom-tab-icon" aria-hidden>
                <IconHome size={20} />
              </span>
              Home
            </button>
            <button
              type="button"
              className="bottom-tab"
              aria-current={area === 'directory' ? 'page' : undefined}
              onClick={() => goTo('directory')}
            >
              <span className="bottom-tab-icon" aria-hidden>
                <IconClients size={20} />
              </span>
              Clients
            </button>
            <button
              type="button"
              className="bottom-tab bottom-add"
              aria-label="New: visit, booking, expense, owner money, count the cash"
              aria-haspopup="menu"
              aria-expanded={adding}
              onClick={() => setAdding(!adding)}
            >
              <span className="bottom-tab-icon" aria-hidden>
                <IconPlus size={18} />
              </span>
              New
            </button>
            <button
              type="button"
              className="bottom-tab"
              aria-current={area === 'calendar' ? 'page' : undefined}
              onClick={() => goTo('calendar')}
            >
              <span className="bottom-tab-icon" aria-hidden>
                <IconCalendar size={20} />
              </span>
              Calendar
            </button>
            <button
              type="button"
              className="bottom-tab"
              aria-current={area === 'money' ? 'page' : undefined}
              onClick={() => goTo('money')}
            >
              <span className="bottom-tab-icon" aria-hidden>
                <IconEuro size={20} />
              </span>
              Money
            </button>
          </nav>
          {adding && <QuickAdd onPick={pick} onClose={() => setAdding(false)} />}
        </>
      )}

      {screen === 'capture' && (
        <Capture draft={resume} start={visitStart} onDone={leaveCapture} />
      )}
    </main>
  )
}

export default App

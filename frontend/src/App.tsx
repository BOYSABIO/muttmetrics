import { useEffect, useState } from 'react'
import './App.css'
import { APP_NAME, APP_VERSION, BUSINESS_NAME } from './brand'
import { Books, type BooksIntent } from './Books'
import { Capture } from './Capture'
import { Directory } from './Directory'
import { loadDraft, type DraftVisit, type SelectedPet } from './draft'
import { withTransition } from './motion'
import './nav.css'
import { QuickAdd, type QuickAddChoice } from './QuickAdd'
import { ThisWeek } from './ThisWeek'
import { Snowfall } from './Snowfall'
import { festiveEnabled, setFestiveEnabled } from './festive'
import { setSoundEnabled, soundEnabled } from './sound'
import { followSystemTheme, nextTheme, setThemeChoice, themeChoice } from './theme'
import { okToLeave } from './unsaved'
import { IconClients, IconEuro, IconHome, IconPlus, Toast } from './ui'

type Screen = 'home' | 'capture'
/** Home shell destinations. Capture is an action (+), not a peer tab. */
type Area = 'this_week' | 'directory' | 'money'

/** Left to right, as the tabs sit: going right slides forward. */
const AREA_ORDER: Area[] = ['this_week', 'directory', 'money']

/** The shell: home (dashboard / clients / money) or the capture flow. */
function App() {
  // Read a saved draft once, before the first render, and resume straight
  // into capture. (Restoring in an effect rendered an empty screen first.)
  const [resume, setResume] = useState<DraftVisit | null>(() => loadDraft())
  const [screen, setScreen] = useState<Screen>(resume === null ? 'home' : 'capture')
  const [area, setArea] = useState<Area>('this_week')
  // A new number starts the area afresh.
  const [areaVisit, setAreaVisit] = useState(0)
  const [startPet, setStartPet] = useState<SelectedPet | null>(null)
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
    withTransition(() => {
      setArea(next)
      setAreaVisit((n) => n + 1)
      // What ＋ asked for has been and gone: don't open that form again.
      setBooksIntent(null)
      setMessage('')
    }, AREA_ORDER.indexOf(next) > AREA_ORDER.indexOf(area) ? 'forward' : 'back')
  }

  function openCapture(): void {
    withTransition(() => {
      setStartPet(null)
      setMessage('')
      setScreen('capture')
    }, 'up')
  }

  function startVisitForPet(dog: SelectedPet): void {
    withTransition(() => {
      setStartPet(dog)
      setMessage('')
      setScreen('capture')
    }, 'up')
  }

  function pick(choice: QuickAddChoice): void {
    setAdding(false)
    if (!okToLeave()) return
    if (choice === 'visit') {
      openCapture()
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
      setStartPet(null)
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
              <ThisWeek onLogVisit={openCapture} />
            )}
            {area === 'directory' && (
              <Directory key={areaVisit} onStartVisit={startVisitForPet} />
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
              aria-label="New: visit, expense, owner money, count the cash"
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
        <Capture draft={resume} startPet={startPet} onDone={leaveCapture} />
      )}
    </main>
  )
}

export default App

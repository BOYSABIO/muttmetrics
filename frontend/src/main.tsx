import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { PAGE_TITLE } from './brand'
// Theme layer: loads after App.css. Remove this line for the plain theme.
import './theme-retro.css'
// Shared pieces (toast, skeletons, the timer dial, the saved screen).
import './ui.css'
import './dogs.css'
// Data entry: quiet fields, lists of rows, the big amount.
import './forms.css'
// Dark mode: colours only, switched by <html data-theme> (theme.ts).
import './theme-dark.css'
// Christmas accents: only apply while the switch next to the version is on.
import './festive.css'
import './festive'
// Motion layer: loads last. Remove this line and nothing moves; everything still works.
import './motion.css'

document.title = PAGE_TITLE

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

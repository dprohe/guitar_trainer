import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './ui/App'
import { listenForBack } from './ui/back'
import './ui/styles.css'

listenForBack()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)

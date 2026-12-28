import { createRoot } from 'react-dom/client'
import { ReactFlowProvider } from '@xyflow/react'
import '@fontsource-variable/schibsted-grotesk'
import '@xyflow/react/style.css'
import './style.css'
import { App } from './App'
import { Beside, asked, framed } from './panes'

createRoot(document.getElementById('root')!).render(!framed && asked().length > 1 ? <Beside /> : <ReactFlowProvider><App /></ReactFlowProvider>)

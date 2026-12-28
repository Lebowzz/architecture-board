import { createRoot } from 'react-dom/client'
import { ReactFlowProvider } from '@xyflow/react'
import '@fontsource-variable/schibsted-grotesk'
import '@xyflow/react/style.css'
import './style.css'
import { App } from './App'

createRoot(document.getElementById('root')!).render(<ReactFlowProvider><App /></ReactFlowProvider>)

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { CopilotKitProvider } from '@copilotkit/react-core/v2'
import '@copilotkit/react-core/v2/styles.css'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CopilotKitProvider
      runtimeUrl="/api/copilotkit"
      openGenerativeUI={{}}
      properties={{ project: 'VOIDLOOP', surface: 'debug-only' }}
    >
      <App />
    </CopilotKitProvider>
  </StrictMode>,
)

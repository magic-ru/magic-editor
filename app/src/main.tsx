import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "./index.css"
import App from "./App.tsx"
import WebSessionGate from "./WebSessionGate.tsx"
import { ThemeProvider } from "@/components/theme-provider.tsx"
import { isTauri } from "@/lib/api"
import { WorldWorkspace } from "@/components/world/WorldWorkspace"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
      <ThemeProvider defaultTheme="dark">
        {isTauri() ? <WorldWorkspace><App /></WorldWorkspace> : <WebSessionGate />}
    </ThemeProvider>
  </StrictMode>
)

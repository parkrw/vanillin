import { Button } from "../ui/button/button.jsx"
import { ThemeControls } from "./theme-controls.jsx"
import { isDefaultTheme, resetSiteTheme, setSiteTheme, useSiteTheme } from "./theme.js"

import "./code-example.css"

export default function ThemePanel() {
  const theme = useSiteTheme()

  return (
    <>
      <ThemeControls theme={theme} onThemeChange={setSiteTheme} />
      <Button
        variant="outline"
        size="sm"
        className="pg-theme-reset"
        aria-disabled={isDefaultTheme(theme) || undefined}
        onClick={resetSiteTheme}
        data-pg="theme-reset"
      >
        Reset
      </Button>
    </>
  )
}

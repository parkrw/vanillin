import { Button } from "../ui/button/button.jsx"
import { ThemeControls } from "./theme-controls.jsx"
import { isDefaultTheme, resetSiteTheme, setSiteTheme, useSiteTheme } from "./theme.js"

export default function ThemePanel() {
  const theme = useSiteTheme()

  return (
    <>
      <ThemeControls theme={theme} onThemeChange={setSiteTheme} />
      <Button
        variant="outline"
        size="sm"
        className="pg-theme-reset"
        disabled={isDefaultTheme(theme)}
        onClick={resetSiteTheme}
        data-pg="theme-reset"
      >
        Reset
      </Button>
    </>
  )
}

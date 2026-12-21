import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react"
import { Button } from "../ui/button/button.jsx"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../ui/collapsible/collapsible.jsx"
import { writeClipboard } from "../ui/copy-field/copy-field.jsx"
import { Input } from "../ui/input/input.jsx"
import { Label } from "../ui/label/label.jsx"
import { RadioGroup, RadioGroupItem } from "../ui/radio-group/radio-group.jsx"
import { withViewTransition } from "../lib/view-transition.js"
import { ThemeControls } from "./theme-controls.jsx"
import { PRESETS, SETTINGS, isDefaultTheme, presetSets, resetSiteTheme, setSiteTheme, themeShareUrl, useSiteTheme } from "./theme.js"

import "../ui/collapsible/collapsible.css"
import "../ui/input/input.css"
import "./code-example.css"

function subscribeToRoute(listener) {
  window.addEventListener("hashchange", listener)
  return () => window.removeEventListener("hashchange", listener)
}

export default function ThemePanel() {
  const theme = useSiteTheme()
  const href = useSyncExternalStore(subscribeToRoute, () => window.location.href)
  const link = themeShareUrl(theme, href)
  const field = useRef(null)
  const fieldId = useId()
  const [copied, setCopied] = useState(null)
  const [more, setMore] = useState(false)
  const moreRef = useRef(null)
  const sets = presetSets(theme.preset)
  const governed = [
    sets.radius && "radius",
    sets.density && "density",
    ...Object.entries(SETTINGS).map(([key, setting]) => sets[key] && setting.label.toLowerCase()),
  ].filter(Boolean)

  useEffect(() => {
    const popover = moreRef.current?.closest("[popover]")
    const close = (event) => event.newState === "closed" && setMore(false)
    popover?.addEventListener("toggle", close)
    return () => popover?.removeEventListener("toggle", close)
  }, [])

  const copyLink = () =>
    writeClipboard(link).then(
      () => setCopied(link),
      () => {
        field.current?.focus()
        field.current?.select()
      },
    )

  return (
    <>
      <fieldset className="pg-ss-control">
        <legend>Preset</legend>
        <div className="pg-theme-presets">
          {PRESETS.map((name) => (
            <Button
              key={name}
              size="sm"
              variant={name === theme.preset ? "default" : "outline"}
              aria-pressed={name === theme.preset}
              onClick={() => withViewTransition(() => setSiteTheme({ preset: name }))}
              data-pg={`theme-preset-${name}`}
            >
              {name}
            </Button>
          ))}
        </div>
        {governed.length > 0 && <p className="pg-ss-readout" data-pg="theme-preset-note">This preset sets {new Intl.ListFormat("en").format(governed)}.</p>}
      </fieldset>
      <ThemeControls
        theme={theme}
        onThemeChange={(patch) => ("brand" in patch ? withViewTransition(() => setSiteTheme(patch)) : setSiteTheme(patch))}
      />
      <Collapsible ref={moreRef} open={more} onOpenChange={setMore}>
        <CollapsibleTrigger as={Button} variant="outline" size="sm" className="pg-theme-more" data-pg="theme-more">
          More settings
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="pg-theme-settings">
            {Object.entries(SETTINGS).map(([key, setting]) => (
              <div key={key} className="pg-ss-control">
                <Label>{setting.label}</Label>
                <RadioGroup variant="segmented" value={theme[key]} onValueChange={(id) => setSiteTheme({ [key]: id })} aria-label={setting.label}>
                  {Object.keys(setting.options).map((id) => (
                    <RadioGroupItem key={id} value={id} disabled={sets[key]}>
                      {id}
                    </RadioGroupItem>
                  ))}
                </RadioGroup>
              </div>
            ))}
          </div>
        </CollapsibleContent>
      </Collapsible>
      <div className="pg-ss-control">
        <Label htmlFor={fieldId}>Share</Label>
        <Input ref={field} id={fieldId} readOnly dir="ltr" value={link} onFocus={(event) => event.target.select()} data-pg="theme-share" />
        <Button variant="outline" size="sm" onClick={copyLink} data-pg="theme-copy">
          {copied === link ? "Copied" : "Copy link"}
        </Button>
      </div>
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

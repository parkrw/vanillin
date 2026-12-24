import { Button } from "../../../ui/button/button.jsx"
import { Badge } from "../../../ui/badge/badge.jsx"
import { Input } from "../../../ui/input/input.jsx"
import "../../../ui/button/button.css"
import "../../../ui/badge/badge.css"
import "../../../ui/input/input.css"
import { CodeBlock, ComponentPreview } from "../../code-example.jsx"
import "../../code-example.css"

export default function ConfigurationPage() {
  return (
    <>
      <h2>Configuration</h2>

      <p>
        <code>van.config.json</code> controls theming, component customisation,
        and project layout. The CLI creates it during <code>van init</code>;{" "}
        <code>van build</code> regenerates <code>van.css</code> from it.
        <code>van init</code> writes a JSON Schema
        (<code>van.schema.json</code>) beside it for editor autocompletion,
        and <code>van update</code> keeps it current.
      </p>

      <CodeBlock language="json" code={`{
  "$schema": "./van.schema.json",
  "schemaVersion": 1,
  "theme": {
    "brand": "oklch(0.55 0.2 265)",
    "radius": "0.5rem",
    "density": "comfortable",
    "motion": { "scale": 1, "ease": "ease-out" },
    "font": {
      "sans": "Inter, ui-sans-serif, system-ui, sans-serif",
      "mono": "JetBrains Mono, ui-monospace, monospace"
    }
  }
}`} />

      <h3>Top-level keys</h3>

      <p>
        Six keys at the root besides <code>$schema</code>. Only <code>theme</code> is required for
        theming; the rest are set by <code>van init</code> and rarely
        edited by hand.
      </p>

      <ul>
        <li>
          <code>theme</code>: a preset look, colours, radius, density, motion, shadows,
          borders, focus rings, text size, font weights, disabled opacity,
          stacking layers, control heights, fonts, typeset, and per-mode
          overrides
        </li>
        <li>
          <code>components</code>: per-component token, variant, and size
          overrides
        </li>
        <li>
          <code>paths</code>: where the CLI writes files
          (<code>ui</code>, <code>lib</code>, <code>styles</code>,{" "}
          <code>css</code>)
        </li>
        <li>
          <code>framework</code>: one of <code>next-app</code>,{" "}
          <code>next-pages</code>, <code>vite</code>, <code>remix</code>,{" "}
          <code>astro</code>, <code>unknown</code>
        </li>
        <li>
          <code>rsc</code>: boolean; when true, copied components that
          call hooks, handle events or are classes get a <code>"use client"</code> directive
        </li>
        <li>
          <code>schemaVersion</code>: the version of this file's format.
          Absent reads as 1; any other value the CLI does not know stops
          every command, with a message to update the kit
        </li>
      </ul>

      <h3>theme.preset</h3>

      <p>
        A name for a whole look: <code>"default"</code>,{" "}
        <code>"compact"</code>, <code>"rounded"</code>, <code>"sharp"</code>,{" "}
        <code>"dense"</code> or <code>"soft"</code>. A preset sets other theme
        keys (control height, density, text size, corner radii, focus ring
        width and shadow strength) and nothing else: no colors and no{" "}
        <code>components</code> entries.
      </p>

      <ul>
        <li><code>"default"</code>: the kit's own look; it sets nothing</li>
        <li><code>"compact"</code>: 32px controls, tighter spacing, slightly rounder controls and menus, lighter shadows</li>
        <li><code>"rounded"</code>: pill-shaped controls, rounder menus, cards and dialogs, lighter shadows</li>
        <li><code>"sharp"</code>: square corners, 32px controls, tighter spacing, smaller text and a 2px focus ring; it suits a monospaced font</li>
        <li><code>"dense"</code>: 28px controls, tighter spacing, smaller text, a 2px focus ring and lighter shadows, for screens full of data</li>
        <li><code>"soft"</code>: pill-shaped controls, very round cards, menus and dialogs, and deeper shadows</li>
      </ul>

      <CodeBlock language="json" code={`"preset": "rounded"`} />

      <p>The keys each preset sets, as they would be written under <code>theme</code>:</p>

      <CodeBlock language="json" code={`{
  "default": {},
  "compact": {
    "control": { "scale": "compact" },
    "density": 0.75,
    "radius": { "control": "var(--radius-lg)", "item": "var(--radius-md)", "overlay": "var(--radius-lg)" },
    "shadow": "subtle"
  },
  "rounded": {
    "radius": {
      "control": "calc(var(--radius) * 2.6)",
      "item": "var(--radius-xl)",
      "overlay": "calc(var(--radius) * 1.8)",
      "dialog": "calc(var(--radius) * 2.6)",
      "surface": "calc(var(--radius) * 1.8)",
      "indicator": "6px"
    },
    "shadow": "subtle"
  },
  "sharp": {
    "control": { "scale": "compact" },
    "density": 0.75,
    "text": { "scale": 0.857 },
    "radius": {
      "base": "0px", "control": "0px", "item": "0px", "overlay": "0px", "dialog": "0px",
      "surface": "0px", "panel": "0px", "badge": "0px", "indicator": "0px"
    },
    "ring": { "width": "2px" },
    "shadow": "subtle"
  },
  "dense": {
    "control": { "scale": "dense" },
    "density": 0.75,
    "text": { "scale": 0.857 },
    "radius": { "item": "var(--radius-md)", "overlay": "var(--radius-lg)", "surface": "var(--radius-lg)" },
    "ring": { "width": "2px" },
    "shadow": "subtle"
  },
  "soft": {
    "radius": {
      "control": "calc(var(--radius) * 2.6)",
      "item": "calc(var(--radius) * 1.8)",
      "overlay": "calc(var(--radius) * 2.2)",
      "dialog": "calc(var(--radius) * 2.6)",
      "surface": "calc(var(--radius) * 2.6)",
      "panel": "calc(var(--radius) * 1.8)",
      "indicator": "5px"
    },
    "shadow": "strong"
  }
}`} />

      <p>
        Any key the config sets beside a preset wins, leaf by leaf:{" "}
        <code>"preset": "rounded"</code> with{" "}
        <code>{'"radius": { "control": "4px" }'}</code> keeps the preset's other
        corners and takes <code>control</code> from the config. A radius string
        sets <code>base</code> only: corners a preset gives as a multiple of{" "}
        <code>--radius</code> follow it, and fixed ones such as{" "}
        <code>"sharp"</code>'s <code>0px</code> do not.
      </p>

      <h3>theme.brand</h3>

      <p>
        A single oklch colour string, or an object with up to four keys:{" "}
        <code>primary</code>, <code>secondary</code>, <code>accent</code>,{" "}
        <code>neutral</code>. A string is shorthand
        for <code>{"{ primary: \"...\" }"}</code>.
      </p>

      <CodeBlock language="json" code={`// String shorthand: sets primary only
"brand": "oklch(0.55 0.2 265)"

// Object form: all four keys are optional
"brand": {
  "primary":   "oklch(0.55 0.2 265)",
  "secondary": "oklch(0.65 0.14 190)",
  "accent":    "oklch(0.7 0.15 320)",
  "neutral":   "oklch(0.55 0.02 265)"
}`} />

      <p>
        Each key derives a full token pair (<code>--primary</code> +{" "}
        <code>--primary-foreground</code>) with a dark-mode variant.
        Foregrounds are picked by measured WCAG contrast. The{" "}
        <code>neutral</code> key tints the greys: its hue threads
        through <code>--secondary</code>, <code>--muted</code>, and{" "}
        <code>--accent</code> at the existing lightness ramp. An
        explicit <code>secondary</code> or <code>accent</code> wins
        over the tint.
      </p>

      <p>
        Values must be simple <code>oklch(L C H)</code>. Mid-lightness
        colours (around L 0.58) may not support an accessible foreground;
        nudge the lightness up or down.
      </p>

      <p>
        The derived tokens at work on real components:
      </p>

      <ComponentPreview code={`<Button>Primary</Button>
<Button variant="secondary">Secondary</Button>
<Button variant="outline">Outline</Button>
<Button variant="destructive">Destructive</Button>
<Badge>Badge</Badge>
<Badge variant="secondary">Secondary</Badge>`}>
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="destructive">Destructive</Button>
          <Badge>Badge</Badge>
          <Badge variant="secondary">Secondary</Badge>
        </div>
      </ComponentPreview>

      <h3>theme.radius</h3>

      <p>
        A CSS length string or an object. The string sets{" "}
        <code>--radius</code>, from which <code>--radius-sm</code> through{" "}
        <code>--radius-xl</code> derive in <code>globals.css</code>. Each kind
        of component takes its corner from one of those sizes through its own
        token, so the string still rounds every component.
      </p>

      <CodeBlock language="json" code={`"radius": "0.5rem"`} />

      <p>
        The object sets <code>base</code>, the length the string sets, and any
        kind directly, each a CSS length string; <code>9999px</code> makes a
        pill, and a percentage is refused. A kind left out follows <code>base</code>. The kinds, their
        tokens and the size each takes by default:
      </p>

      <ul>
        <li>
          <code>control</code> (<code>--radius-control</code>, default{" "}
          <code>--radius-md</code>): buttons, inputs, selects, toggles,
          segmented radio groups, tab triggers and sidebar menu buttons
        </li>
        <li>
          <code>item</code> (<code>--radius-item</code>, default{" "}
          <code>--radius-sm</code>): menu and list rows, and the small buttons, chips and key caps inside another component
        </li>
        <li>
          <code>overlay</code> (<code>--radius-overlay</code>, default{" "}
          <code>--radius-md</code>): popovers, menus, tooltips, hover cards, listboxes and the command palette
        </li>
        <li>
          <code>dialog</code> (<code>--radius-dialog</code>, default{" "}
          <code>--radius-lg</code>): dialogs and drawers
        </li>
        <li>
          <code>surface</code> (<code>--radius-surface</code>, default{" "}
          <code>--radius-xl</code>): cards and the inset sidebar
        </li>
        <li>
          <code>panel</code> (<code>--radius-panel</code>, default{" "}
          <code>--radius-lg</code>): alerts, toasts, attachments, chat bubbles, item groups, chart tooltips and the floating sidebar
        </li>
        <li>
          <code>badge</code> (<code>--radius-badge</code>, default{" "}
          <code>--radius-md</code>): badges
        </li>
        <li>
          <code>indicator</code> (<code>--radius-indicator</code>, default{" "}
          <code>--radius-sm</code>): checkboxes
        </li>
      </ul>

      <CodeBlock language="json" code={`"radius": { "base": "0.5rem", "control": "9999px", "surface": "1rem" }`} />

      <p>
        Circles and pills, such as avatars, radio buttons, switches, sliders
        and progress bars, keep their shape whatever the kinds. A few corners
        follow only <code>base</code>: the tucked corner where grouped chat
        bubbles meet, the small attachment size and attachment thumbnails,
        item rows and their media, and table rows stacked in a narrow table.
      </p>

      <h3>theme.density</h3>

      <p>
        A preset name or a number. Presets resolve to scale factors:
      </p>

      <ul>
        <li><code>"compact"</code>: 0.875</li>
        <li><code>"comfortable"</code>: 1 (default)</li>
        <li><code>"spacious"</code>: 1.25</li>
      </ul>

      <p>
        Numeric values are clamped to 0.75–1.5. The scale
        factor drives <code>--density-scale</code>, which multiplies
        every <code>--space-*</code> token. Density never scales font size;
        text size has its own key, <code>theme.text</code>.
      </p>

      <CodeBlock language="json" code={`"density": "compact"
// or a raw number
"density": 0.9`} />

      <p>
        Density is scoped via <code>data-density</code> on any element,
        so different regions of a page can use different scales:
      </p>

      <ComponentPreview code={`<div data-density="compact">
  <Input placeholder="Compact" />
</div>
<Input placeholder="Comfortable (default)" />
<div data-density="spacious">
  <Input placeholder="Spacious" />
</div>`}>
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem", maxWidth: "20rem" }}>
          <div data-density="compact">
            <Input placeholder="Compact" />
          </div>
          <Input placeholder="Comfortable (default)" />
          <div data-density="spacious">
            <Input placeholder="Spacious" />
          </div>
        </div>
      </ComponentPreview>

      <h3>theme.motion</h3>

      <p>Two keys:</p>

      <ul>
        <li>
          <code>scale</code>: number (0–3). Multiplies{" "}
          <code>--motion-scale</code>, which drives{" "}
          <code>--motion-fast</code> and <code>--motion-medium</code>.
          Set to 0 to disable all animation.
        </li>
        <li>
          <code>ease</code>: a CSS easing string, sets{" "}
          <code>--motion-ease</code>.
        </li>
      </ul>

      <CodeBlock language="json" code={`"motion": {
  "scale": 1,
  "ease": "ease-out"
}`} />

      <h3>theme.shadow</h3>

      <p>
        Sets every shadow in the kit at once. Either a preset name,{" "}
        <code>none</code>, <code>subtle</code>, <code>default</code> or{" "}
        <code>strong</code>, or an object with two keys:
      </p>

      <ul>
        <li>
          <code>strength</code>: number (0–3). Multiplies the opacity of every
          shadow layer through <code>--shadow-strength</code>. 0 removes
          shadows, 2 doubles them. The presets are 0, 0.6, 1 and 1.8.
        </li>
        <li>
          <code>color</code>: an <code>oklch()</code> colour the shadows are
          tinted with, in both light and dark mode. Sets{" "}
          <code>--shadow-color</code>; a{" "}
          <code>theme.dark["shadow-color"]</code> replaces it for dark mode
          only.
        </li>
      </ul>

      <CodeBlock language="json" code={`"shadow": "subtle"

"shadow": {
  "color": "oklch(0.3 0.05 265)",
  "strength": 1.5
}`} />

      <p>
        The three sizes, <code>--shadow-sm</code>, <code>--shadow-md</code>{" "}
        and <code>--shadow-lg</code>, keep their offsets and blur and take
        their colour and opacity from these two values, so they move
        together. To change one size&apos;s shape, set it in your own CSS.
      </p>

      <h3>theme.border</h3>

      <p>
        An object with one key, <code>width</code>: a CSS length with a unit,
        such as <code>&quot;2px&quot;</code> or <code>&quot;0.125rem&quot;</code>,
        or <code>&quot;0&quot;</code>. It sets <code>--border-width</code>,
        which every component outline, divider and separator line is drawn
        with, the inner parts of a component included. The default is{" "}
        <code>1px</code>. A number without a unit or a percentage is refused.
      </p>

      <CodeBlock language="json" code={`"border": {
  "width": "2px"
}`} />

      <p>
        Focus rings have their own key, <code>theme.ring</code>. The lines
        that are part of a component&apos;s shape, such as a slider track or
        chart gridlines, keep their own widths.
      </p>

      <h3>theme.ring</h3>

      <p>
        An object with up to two keys, each a length in <code>px</code> or{" "}
        <code>rem</code>. <code>width</code> sets <code>--ring-width</code>,
        the thickness of the components&apos; box-shadow focus rings, the
        destructive and invalid rings included; the default is <code>3px</code>, and
        anything under <code>2px</code> (<code>0.125rem</code>) is refused,
        because WCAG 2.4.13 asks for a focus indicator at least 2px thick.{" "}
        <code>offset</code> sets <code>--ring-offset</code>, a gap in the page
        background between the control and its ring; the default is{" "}
        <code>0px</code>, and anything over <code>4px</code> is clamped to it.
      </p>

      <CodeBlock language="json" code={`"ring": {
  "width": "2px",
  "offset": "2px"
}`} />

      <p>
        The ring&apos;s colour is <code>ring</code> in{" "}
        <code>theme.light</code> and <code>theme.dark</code>. The slider thumb
        and the components that draw focus with an outline keep their own
        widths.
      </p>

      <h3>theme.text</h3>

      <p>
        An object with one key, <code>scale</code>: a preset name or a number.
        It sets <code>--text-scale</code>, which multiplies every component
        font size and the fixed line heights beside them. Presets resolve to
        scale factors:
      </p>

      <ul>
        <li><code>"compact"</code>: 0.9375</li>
        <li><code>"comfortable"</code>: 1 (default)</li>
        <li><code>"large"</code>: 1.125</li>
      </ul>

      <p>
        Numeric values are clamped to 0.75–1.5. Body text follows the scale
        too, so a component that inherits its text size moves with it. Prose
        inside <code>.typeset</code> keeps <code>theme.typeset.size</code>.
      </p>

      <CodeBlock language="json" code={`"text": { "scale": "large" }
// or a raw number
"text": { "scale": 1.1 }`} />

      <p>
        See <a href="#theming">Theming</a> for the seven text steps the
        scale multiplies.
      </p>

      <h3>theme.weight</h3>

      <p>
        An object with up to three keys, <code>normal</code>,{" "}
        <code>medium</code> and <code>semibold</code>, each a number clamped
        to 100–900. They set <code>--weight-normal</code>,{" "}
        <code>--weight-medium</code> and <code>--weight-semibold</code>, the
        three weights components draw from; body text is{" "}
        <code>normal</code>, and the typography h1 keeps its 800. The
        defaults are 400, 500 and 600.
      </p>

      <CodeBlock language="json" code={`"weight": { "medium": 450, "semibold": 650 }`} />

      <p>
        The same number looks heavier in one font than another, so retune
        these after changing <code>theme.font.sans</code>. A variable font
        renders values between its named weights, such as 450. Each key is
        independent of the others.
      </p>

      <h3>theme.disabled</h3>

      <p>
        An object with one key, <code>opacity</code>: a number clamped to
        0.3–1. It sets <code>--disabled-opacity</code>, the opacity a
        disabled control fades to. The default is 0.5. Disabled menu, list
        and select items dim their text instead.
      </p>

      <CodeBlock language="json" code={`"disabled": { "opacity": 0.65 }`} />

      <p>
        WCAG 1.4.3 sets no contrast minimum for an inactive control, so any
        value in the range passes; raise it when disabled controls must stay
        readable.
      </p>

      <h3>theme.layers</h3>

      <p>
        An object with up to three keys, <code>sidebar</code>,{" "}
        <code>toast</code> and <code>navigation</code>, each an integer
        clamped to 0–2147483646, so the navigation menu&apos;s arrow can sit
        one above its panel. <code>navigation</code> starts at 1: at 0 its
        open panel would tie with a second menu&apos;s triggers further down
        the page, and those would draw through it. They set <code>--layer-sidebar</code>,{" "}
        <code>--layer-toast</code> and <code>--layer-navigation</code>, the
        z-index of the sidebar, the toaster and the navigation menu&apos;s
        dropdown panel. The defaults are 10, 9999 and 50. The skip link sits
        one above the toaster, so <code>toast</code> moves it too. Raise one above
        your app&apos;s own fixed header or sticky toolbar to draw that
        component over it, or lower it to draw the component under.
      </p>

      <CodeBlock language="json" code={`"layers": { "sidebar": 110, "navigation": 120 }`} />

      <p>
        Dialogs, sheets, popovers, menus, tooltips and hover cards open in
        the browser&apos;s top layer, above every z-index on the page, so
        they take no layer value.
      </p>

      <h3>theme.control</h3>

      <p>
        An object with one key, <code>scale</code>: a preset name or a number.
        It sets <code>--control-scale</code>, which multiplies the height of
        buttons, inputs, selects, toggles, tabs and most other controls.
        Presets
        resolve to scale factors:
      </p>

      <ul>
        <li><code>"dense"</code>: 0.778, a 28px button</li>
        <li><code>"compact"</code>: 0.889, a 32px button</li>
        <li><code>"comfortable"</code>: 1 (default), a 36px button</li>
      </ul>

      <p>
        Numeric values are clamped to 0.75–1.25. Density scales the padding
        inside a control and leaves its height alone; this key scales the
        height and leaves the padding alone, so set both for a tighter layout.
        No control this key scales goes below 24px, the WCAG 2.5.8 minimum
        target size: at low scales the buttons inside fields, small sidebar
        rows and tab triggers stop there while larger controls keep scaling.
      </p>

      <CodeBlock language="json" code={`"control": { "scale": "compact" }
// or a raw number
"control": { "scale": 0.9 }`} />

      <p>
        See <a href="#theming">Theming</a> for the five height steps the
        scale multiplies.
      </p>

      <h3>theme.font</h3>

      <p>
        Font stacks for <code>--font-sans</code>, <code>--font-mono</code>{" "}
        and <code>--font-serif</code>. No component reads{" "}
        <code>--font-serif</code>; point{" "}
        <code>theme.typeset.font.heading</code> at it for serif headings, or
        use it in your own CSS.
      </p>

      <CodeBlock language="json" code={`"font": {
  "sans": "Inter, ui-sans-serif, system-ui, sans-serif",
  "mono": "JetBrains Mono, ui-monospace, monospace",
  "serif": "Source Serif 4, ui-serif, Georgia, serif"
}`} />

      <h3>theme.typeset</h3>

      <p>
        Typography defaults: base size, line-height multiplier, block
        spacing, per-role font stacks, and named presets.
      </p>

      <ul>
        <li><code>size</code>: base font-size string (e.g. <code>"1rem"</code>)</li>
        <li><code>leading</code>: line-height multiplier, clamped 1–3</li>
        <li><code>flow</code>: block spacing string (e.g. <code>"1.5rem"</code>)</li>
        <li>
          <code>font</code>: object with <code>body</code>,{" "}
          <code>heading</code>, <code>mono</code> keys
        </li>
        <li>
          <code>presets</code>: named bundles of <code>size</code>,{" "}
          <code>leading</code>, <code>flow</code>
        </li>
      </ul>

      <CodeBlock language="json" code={`"typeset": {
  "size": "1rem",
  "leading": 1.75,
  "flow": "1.5rem",
  "font": {
    "body": "var(--font-sans)",
    "heading": "var(--font-serif)",
    "mono": "var(--font-mono)"
  },
  "presets": {
    "docs": { "size": "1rem", "leading": 1.8, "flow": "1.75rem" },
    "chat": { "size": "0.875rem", "leading": 1.5, "flow": "0.75rem" }
  }
}`} />

      <h3>theme.light / theme.dark</h3>

      <p>
        Per-mode colour token overrides. Keys are token names
        (matching <code>@property</code> registrations
        in <code>globals.css</code>), values are CSS colour strings.
        These are literal overrides: they win over any derived value
        from <code>brand</code>.
      </p>

      <CodeBlock language="json" code={`"light": {
  "accent": "oklch(0.93 0.05 265)"
},
"dark": {
  "accent": "oklch(0.3 0.05 265)"
}`} />

      <h3>components</h3>

      <p>
        Per-component customisation. Each key is a component slug; each
        value is an object with three optional sections:{" "}
        <code>tokens</code>, <code>variants</code>, and{" "}
        <code>sizes</code>. All values are CSS property maps: keys are
        CSS property names (with shorthands <code>bg</code>,{" "}
        <code>fg</code>, <code>radius</code> expanded automatically),
        values are CSS strings.
      </p>

      <h4>tokens</h4>

      <p>
        Base property overrides applied to the component root.
      </p>

      <CodeBlock language="json" code={`"components": {
  "button": {
    "tokens": {
      "border-radius": "9999px",
      "font-weight": "600"
    }
  }
}`} />

      <h4>variants</h4>

      <p>
        Named variant definitions. Each variant is a property map
        applied when the variant is active.
      </p>

      <CodeBlock language="json" code={`"components": {
  "button": {
    "variants": {
      "brand": {
        "bg": "color-mix(in oklab, var(--primary) 15%, var(--background))",
        "fg": "var(--primary)",
        "border-radius": "9999px"
      }
    }
  }
}`} />

      <h4>sizes</h4>

      <p>
        Named size definitions. Like variants, but keyed by size name.
      </p>

      <CodeBlock language="json" code={`"components": {
  "button": {
    "sizes": {
      "xs": {
        "height": "1.75rem",
        "padding-inline": "0.5rem",
        "font-size": "0.75rem"
      }
    }
  }
}`} />

      <h3>paths</h3>

      <p>
        Where the CLI reads and writes files. Set
        by <code>van init</code> based on your project layout. All
        values are project-relative; absolute paths and <code>..</code>{" "}
        segments are rejected.
      </p>

      <ul>
        <li><code>ui</code>: component directory (default: <code>"ui"</code>)</li>
        <li><code>lib</code>: primitives directory (default: <code>"lib"</code>). It must sit beside <code>ui</code>: components import <code>../../lib/</code>, and <code>add</code> refuses any other place</li>
        <li><code>styles</code>: stylesheet directory (default: <code>"styles"</code>)</li>
        <li><code>css</code>: generated theme output (default: <code>"styles/van.css"</code>). Give it a file of its own: <code>build</code> replaces the whole file, and refuses one that does not start with the line <code>van</code> writes at the top</li>
      </ul>

      <CodeBlock language="json" code={`"paths": {
  "ui": "src/components/ui",
  "lib": "src/components/lib",
  "styles": "src/styles",
  "css": "src/styles/van.css"
}`} />

      <h3>Validation</h3>

      <p>
        The config is validated
        by <code>scripts/config-schema.mjs</code> at build time. CSS
        injection is guarded: values containing <code>;</code>,{" "}
        <code>{"{"}</code>, <code>{"}"}</code>,{" "}
        <code>{"<"}</code>, <code>@</code>, or <code>url()</code>{" "}
        are rejected. So is a value that would break the CSS after it: one with
        unbalanced <code>()</code> or <code>[]</code>, an unclosed quote, a line
        break inside quotes, or a backslash at the end. A value of only spaces is
        rejected, and so is <code>""</code> for a radius, color or component
        value; for a font, <code>motion.ease</code> or a typeset
        value, <code>""</code> leaves the default in place. The error names the
        problem. Brand colours must use simple <code>oklch(L C H)</code>{" "}
        form. Unknown keys at any level are errors, not warnings.
      </p>

      <p>
        After editing the config, regenerate
        with <code>van build</code> (or <code>npm run theme</code> in
        the kit checkout).
        See <a href="#theming">Theming</a> for how tokens cascade.
      </p>
    </>
  )
}

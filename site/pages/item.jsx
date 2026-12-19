import {
  Item,
  ItemMedia,
  ItemControl,
  ItemContent,
  ItemTitle,
  ItemDescription,
  ItemActions,
  ItemGroup,
  ItemSeparator,
  ItemHeader,
  ItemFooter,
} from "../../ui/item/item.jsx"
import "../../ui/item/item.css"
import { Button } from "../../ui/button/button.jsx"
import "../../ui/button/button.css"
import { Checkbox } from "../../ui/checkbox/checkbox.jsx"
import "../../ui/checkbox/checkbox.css"
import { RadioGroup, RadioGroupItem } from "../../ui/radio-group/radio-group.jsx"
import "../../ui/radio-group/radio-group.css"
import { Switch } from "../../ui/switch/switch.jsx"
import "../../ui/switch/switch.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

function FileIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
    </svg>
  )
}

function HomeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
      <path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </svg>
  )
}

function SettingsIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="3" />
      <path d="M12 1v4m0 14v4M4.2 4.2l2.8 2.8m10 10 2.8 2.8M1 12h4m14 0h4M4.2 19.8l2.8-2.8m10-10 2.8-2.8" />
    </svg>
  )
}

const stack = { display: "flex", flexDirection: "column", gap: "0.75rem" }

export default function ItemPage() {
  return (
    <>
      <h2>Item</h2>
      <p>A structured list row with media, title, description, and trailing actions: the building block for lists, nav menus, and settings panels.</p>

      <InstallSnippet slug="item" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`<Item>
  <ItemMedia variant="icon"><FileIcon /></ItemMedia>
  <ItemContent>
    <ItemTitle>Project Notes</ItemTitle>
    <ItemDescription>Last edited 2 hours ago</ItemDescription>
  </ItemContent>
</Item>`}>
          <div style={{ maxWidth: "28rem" }}>
            <Item>
              <ItemMedia variant="icon"><FileIcon /></ItemMedia>
              <ItemContent>
                <ItemTitle>Project Notes</ItemTitle>
                <ItemDescription>Last edited 2 hours ago</ItemDescription>
              </ItemContent>
            </Item>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { Item, ItemMedia, ItemContent, ItemTitle, ItemDescription } from "./ui/item/item"
import "./ui/item/item.css"

<Item>
  <ItemMedia variant="icon"><FileIcon /></ItemMedia>
  <ItemContent>
    <ItemTitle>Project Notes</ItemTitle>
    <ItemDescription>Last edited 2 hours ago</ItemDescription>
  </ItemContent>
</Item>`}>
          <div style={{ maxWidth: "28rem" }}>
            <Item>
              <ItemMedia variant="icon"><FileIcon /></ItemMedia>
              <ItemContent>
                <ItemTitle>Project Notes</ItemTitle>
                <ItemDescription>Last edited 2 hours ago</ItemDescription>
              </ItemContent>
            </Item>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>With Actions</h3>
        <ComponentPreview code={`<Item>
  <ItemMedia variant="icon"><FileIcon /></ItemMedia>
  <ItemContent>
    <ItemTitle>Project Notes</ItemTitle>
    <ItemDescription>Last edited 2 hours ago</ItemDescription>
  </ItemContent>
  <ItemActions>
    <Button variant="ghost" size="sm">Open</Button>
  </ItemActions>
</Item>`}>
          <div style={{ maxWidth: "28rem" }}>
            <Item>
              <ItemMedia variant="icon"><FileIcon /></ItemMedia>
              <ItemContent>
                <ItemTitle>Project Notes</ItemTitle>
                <ItemDescription>Last edited 2 hours ago</ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button variant="ghost" size="sm">Open</Button>
              </ItemActions>
            </Item>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Variants</h3>
        <ComponentPreview code={`<Item>
  <ItemMedia variant="icon"><FileIcon /></ItemMedia>
  <ItemContent>
    <ItemTitle>Default</ItemTitle>
    <ItemDescription>No border, transparent background</ItemDescription>
  </ItemContent>
</Item>
<Item variant="outline">
  <ItemMedia variant="icon"><FileIcon /></ItemMedia>
  <ItemContent>
    <ItemTitle>Outline</ItemTitle>
    <ItemDescription>Bordered container</ItemDescription>
  </ItemContent>
</Item>
<Item variant="muted">
  <ItemMedia variant="icon"><FileIcon /></ItemMedia>
  <ItemContent>
    <ItemTitle>Muted</ItemTitle>
    <ItemDescription>Muted background</ItemDescription>
  </ItemContent>
</Item>`}>
          <div style={{ maxWidth: "28rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <Item>
              <ItemMedia variant="icon"><FileIcon /></ItemMedia>
              <ItemContent>
                <ItemTitle>Default</ItemTitle>
                <ItemDescription>No border, transparent background</ItemDescription>
              </ItemContent>
            </Item>
            <Item variant="outline">
              <ItemMedia variant="icon"><FileIcon /></ItemMedia>
              <ItemContent>
                <ItemTitle>Outline</ItemTitle>
                <ItemDescription>Bordered container</ItemDescription>
              </ItemContent>
            </Item>
            <Item variant="muted">
              <ItemMedia variant="icon"><FileIcon /></ItemMedia>
              <ItemContent>
                <ItemTitle>Muted</ItemTitle>
                <ItemDescription>Muted background</ItemDescription>
              </ItemContent>
            </Item>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Sizes</h3>
        <ComponentPreview code={`<Item variant="outline">
  <ItemMedia variant="icon"><FileIcon /></ItemMedia>
  <ItemContent><ItemTitle>Default size</ItemTitle></ItemContent>
</Item>
<Item variant="outline" size="sm">
  <ItemMedia variant="icon"><FileIcon /></ItemMedia>
  <ItemContent><ItemTitle>Small size</ItemTitle></ItemContent>
</Item>
<Item variant="outline" size="xs">
  <ItemMedia variant="icon"><FileIcon /></ItemMedia>
  <ItemContent><ItemTitle>Extra small size</ItemTitle></ItemContent>
</Item>`}>
          <div style={{ maxWidth: "28rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <Item variant="outline">
              <ItemMedia variant="icon"><FileIcon /></ItemMedia>
              <ItemContent><ItemTitle>Default size</ItemTitle></ItemContent>
            </Item>
            <Item variant="outline" size="sm">
              <ItemMedia variant="icon"><FileIcon /></ItemMedia>
              <ItemContent><ItemTitle>Small size</ItemTitle></ItemContent>
            </Item>
            <Item variant="outline" size="xs">
              <ItemMedia variant="icon"><FileIcon /></ItemMedia>
              <ItemContent><ItemTitle>Extra small size</ItemTitle></ItemContent>
            </Item>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Grouped</h3>
        <ComponentPreview code={`<ItemGroup>
  <ItemHeader>Navigation</ItemHeader>
  <Item as="a" href="#item">
    <ItemMedia variant="icon"><HomeIcon /></ItemMedia>
    <ItemContent>
      <ItemTitle>Dashboard</ItemTitle>
      <ItemDescription>Overview and stats</ItemDescription>
    </ItemContent>
  </Item>
  <ItemSeparator />
  <Item as="a" href="#item">
    <ItemMedia variant="icon"><SettingsIcon /></ItemMedia>
    <ItemContent>
      <ItemTitle>Settings</ItemTitle>
      <ItemDescription>Manage preferences</ItemDescription>
    </ItemContent>
  </Item>
  <ItemFooter>2 items</ItemFooter>
</ItemGroup>`}>
          <div style={{ maxWidth: "28rem" }}>
            <ItemGroup>
              <ItemHeader>Navigation</ItemHeader>
              <Item as="a" href="#item">
                <ItemMedia variant="icon"><HomeIcon /></ItemMedia>
                <ItemContent>
                  <ItemTitle>Dashboard</ItemTitle>
                  <ItemDescription>Overview and stats</ItemDescription>
                </ItemContent>
              </Item>
              <ItemSeparator />
              <Item as="a" href="#item">
                <ItemMedia variant="icon"><SettingsIcon /></ItemMedia>
                <ItemContent>
                  <ItemTitle>Settings</ItemTitle>
                  <ItemDescription>Manage preferences</ItemDescription>
                </ItemContent>
              </Item>
              <ItemFooter>2 items</ItemFooter>
            </ItemGroup>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>As a control row</h3>
        <p>Render the item as a label and put a radio, switch or checkbox in <code>ItemControl</code>. A press anywhere on the row operates the control; a link inside the row still opens. Name the control with the title and describe it with the description, and render the content parts as spans, because a label holds only inline elements. If another button comes before the control, set <code>htmlFor</code> on the row to the control's id.</p>
        <ComponentPreview code={`import { Item, ItemControl, ItemContent, ItemTitle, ItemDescription } from "./ui/item/item"
import { RadioGroup, RadioGroupItem } from "./ui/radio-group/radio-group"
import { Switch } from "./ui/switch/switch"
import { Checkbox } from "./ui/checkbox/checkbox"
import "./ui/item/item.css"
import "./ui/radio-group/radio-group.css"
import "./ui/switch/switch.css"
import "./ui/checkbox/checkbox.css"

<RadioGroup defaultValue="daily" aria-label="Schedule">
  <Item as="label" variant="outline">
    <ItemControl>
      <RadioGroupItem value="daily" aria-labelledby="daily" aria-describedby="daily-about" />
    </ItemControl>
    <ItemContent as="span">
      <ItemTitle as="span" id="daily">Daily</ItemTitle>
      <ItemDescription as="span" id="daily-about">Runs every night at 02:00</ItemDescription>
    </ItemContent>
  </Item>
  <Item as="label" variant="outline">
    <ItemControl>
      <RadioGroupItem value="weekly" aria-labelledby="weekly" aria-describedby="weekly-about" />
    </ItemControl>
    <ItemContent as="span">
      <ItemTitle as="span" id="weekly">Weekly</ItemTitle>
      <ItemDescription as="span" id="weekly-about">Runs on Sunday at 02:00</ItemDescription>
    </ItemContent>
  </Item>
</RadioGroup>
<Item as="label" variant="outline">
  <ItemContent as="span">
    <ItemTitle as="span" id="encrypt">Encrypt backups</ItemTitle>
    <ItemDescription as="span" id="encrypt-about">Restoring one needs your key</ItemDescription>
  </ItemContent>
  <ItemControl>
    <Switch aria-labelledby="encrypt" aria-describedby="encrypt-about" />
  </ItemControl>
</Item>
<Item as="label" variant="outline">
  <ItemControl>
    <Checkbox aria-labelledby="terms" aria-describedby="terms-about" />
  </ItemControl>
  <ItemContent as="span">
    <ItemTitle as="span" id="terms">Accept the terms</ItemTitle>
    <ItemDescription as="span" id="terms-about">Covers storage and restores. <a href="#item">Read them</a></ItemDescription>
  </ItemContent>
</Item>
<Item as="label" variant="outline">
  <ItemControl>
    <Checkbox defaultChecked="indeterminate" aria-labelledby="volumes" />
  </ItemControl>
  <ItemContent as="span">
    <ItemTitle as="span" id="volumes">All volumes</ItemTitle>
  </ItemContent>
</Item>`}>
          <div data-pg="item-control" style={{ width: "100%", maxWidth: "28rem", ...stack }}>
            <RadioGroup defaultValue="daily" aria-label="Schedule">
              <Item as="label" variant="outline">
                <ItemControl>
                  <RadioGroupItem value="daily" aria-labelledby="item-daily" aria-describedby="item-daily-about" />
                </ItemControl>
                <ItemContent as="span">
                  <ItemTitle as="span" id="item-daily">Daily</ItemTitle>
                  <ItemDescription as="span" id="item-daily-about">Runs every night at 02:00</ItemDescription>
                </ItemContent>
              </Item>
              <Item as="label" variant="outline">
                <ItemControl>
                  <RadioGroupItem value="weekly" aria-labelledby="item-weekly" aria-describedby="item-weekly-about" />
                </ItemControl>
                <ItemContent as="span">
                  <ItemTitle as="span" id="item-weekly">Weekly</ItemTitle>
                  <ItemDescription as="span" id="item-weekly-about">Runs on Sunday at 02:00</ItemDescription>
                </ItemContent>
              </Item>
            </RadioGroup>
            <Item as="label" variant="outline">
              <ItemContent as="span">
                <ItemTitle as="span" id="item-encrypt">Encrypt backups</ItemTitle>
                <ItemDescription as="span" id="item-encrypt-about">Restoring one needs your key</ItemDescription>
              </ItemContent>
              <ItemControl>
                <Switch aria-labelledby="item-encrypt" aria-describedby="item-encrypt-about" />
              </ItemControl>
            </Item>
            <Item as="label" variant="outline">
              <ItemControl>
                <Checkbox aria-labelledby="item-terms" aria-describedby="item-terms-about" />
              </ItemControl>
              <ItemContent as="span">
                <ItemTitle as="span" id="item-terms">Accept the terms</ItemTitle>
                <ItemDescription as="span" id="item-terms-about">Covers storage and restores. <a href="#item">Read them</a></ItemDescription>
              </ItemContent>
            </Item>
            <Item as="label" variant="outline">
              <ItemControl>
                <Checkbox defaultChecked="indeterminate" aria-labelledby="item-volumes" />
              </ItemControl>
              <ItemContent as="span">
                <ItemTitle as="span" id="item-volumes">All volumes</ItemTitle>
              </ItemContent>
            </Item>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Disabled control row</h3>
        <p>When the control is disabled, by its own prop or by a <code>fieldset</code> around the row, the row has no hover fill and shows the not-allowed cursor.</p>
        <ComponentPreview code={`<RadioGroup aria-label="Plan">
  <Item as="label" variant="outline">
    <ItemControl><RadioGroupItem value="hourly" disabled aria-labelledby="hourly" /></ItemControl>
    <ItemContent as="span"><ItemTitle as="span" id="hourly">Hourly</ItemTitle></ItemContent>
  </Item>
</RadioGroup>
<Item as="label" variant="outline">
  <ItemContent as="span"><ItemTitle as="span" id="replicate">Replicate offsite</ItemTitle></ItemContent>
  <ItemControl><Switch disabled aria-labelledby="replicate" /></ItemControl>
</Item>
<fieldset disabled>
  <Item as="label" variant="outline">
    <ItemControl><Checkbox aria-labelledby="notify" /></ItemControl>
    <ItemContent as="span"><ItemTitle as="span" id="notify">Email me each report</ItemTitle></ItemContent>
  </Item>
</fieldset>`}>
          <div data-pg="item-control-disabled" style={{ width: "100%", maxWidth: "28rem", ...stack }}>
            <RadioGroup aria-label="Plan">
              <Item as="label" variant="outline">
                <ItemControl><RadioGroupItem value="hourly" disabled aria-labelledby="item-hourly" /></ItemControl>
                <ItemContent as="span"><ItemTitle as="span" id="item-hourly">Hourly</ItemTitle></ItemContent>
              </Item>
            </RadioGroup>
            <Item as="label" variant="outline">
              <ItemContent as="span"><ItemTitle as="span" id="item-replicate">Replicate offsite</ItemTitle></ItemContent>
              <ItemControl><Switch disabled aria-labelledby="item-replicate" /></ItemControl>
            </Item>
            <fieldset disabled style={{ margin: 0, padding: 0, border: "none" }}>
              <Item as="label" variant="outline">
                <ItemControl><Checkbox aria-labelledby="item-notify" /></ItemControl>
                <ItemContent as="span"><ItemTitle as="span" id="item-notify">Email me each report</ItemTitle></ItemContent>
              </Item>
            </fieldset>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Control row in a narrow column</h3>
        <p>The control keeps its size and stays beside the title, and a long title wraps. <code>ItemActions</code> at the same width moves to its own line.</p>
        <ComponentPreview code={`<Item as="label" variant="outline">
  <ItemContent as="span">
    <ItemTitle as="span" id="archive">archive_2026_12_nightly_full_us-central</ItemTitle>
  </ItemContent>
  <ItemControl><Switch aria-labelledby="archive" /></ItemControl>
</Item>
<Item variant="outline">
  <ItemContent><ItemTitle>Last archive</ItemTitle></ItemContent>
  <ItemActions><Button variant="ghost" size="sm">Open</Button></ItemActions>
</Item>`}>
          <div data-pg="item-control-narrow" style={{ width: "16rem", ...stack }}>
            <Item as="label" variant="outline">
              <ItemContent as="span">
                <ItemTitle as="span" id="item-archive">archive_2026_12_nightly_full_us-central</ItemTitle>
              </ItemContent>
              <ItemControl><Switch aria-labelledby="item-archive" /></ItemControl>
            </Item>
            <Item variant="outline">
              <ItemContent><ItemTitle>Last archive</ItemTitle></ItemContent>
              <ItemActions><Button variant="ghost" size="sm">Open</Button></ItemActions>
            </Item>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Control row, right to left</h3>
        <ComponentPreview code={`<div dir="rtl">
  <Item as="label" variant="outline">
    <ItemControl><Checkbox aria-labelledby="rtl-notify" /></ItemControl>
    <ItemContent as="span"><ItemTitle as="span" id="rtl-notify">إشعارات البريد</ItemTitle></ItemContent>
  </Item>
  <Item as="label" variant="outline">
    <ItemContent as="span"><ItemTitle as="span" id="rtl-backup">نسخ احتياطي ليلي</ItemTitle></ItemContent>
    <ItemControl><Switch aria-labelledby="rtl-backup" /></ItemControl>
  </Item>
</div>`}>
          <div dir="rtl" data-pg="item-control-rtl" style={{ width: "100%", maxWidth: "28rem", ...stack }}>
            <Item as="label" variant="outline">
              <ItemControl><Checkbox aria-labelledby="item-rtl-notify" /></ItemControl>
              <ItemContent as="span"><ItemTitle as="span" id="item-rtl-notify">إشعارات البريد</ItemTitle></ItemContent>
            </Item>
            <Item as="label" variant="outline">
              <ItemContent as="span"><ItemTitle as="span" id="item-rtl-backup">نسخ احتياطي ليلي</ItemTitle></ItemContent>
              <ItemControl><Switch aria-labelledby="item-rtl-backup" /></ItemControl>
            </Item>
          </div>
        </ComponentPreview>
      </section>

      <ApiReference props={[
        { name: "variant", type: '"default" | "outline" | "muted"', default: '"default"', description: "Visual style of the item" },
        { name: "size", type: '"default" | "sm" | "xs"', default: '"default"', description: "Padding and icon size" },
        { name: "as", type: "ElementType", default: '"div"', description: "Render as a different element or component; \"label\" makes the whole row operate the control in ItemControl" },
        { name: "ItemControl", type: "span props", description: "Slot for one radio, switch or checkbox, at either end of the row" },
        { name: "ItemContent, ItemTitle, ItemDescription: as", type: "ElementType", default: '"div"', description: "Render as a different element or component; use \"span\" inside a label" },
        { name: "ItemMedia: variant", type: '"default" | "icon" | "image"', default: '"default"', description: "Media slot style: icon renders a tinted circle, image renders a thumbnail (image variant not demoed above)" },
        { name: "className", type: "string", description: "Additional CSS classes" },
      ]} />
    </>
  )
}

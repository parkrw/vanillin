import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, test, eq, repoRoot }) {
  await page.goto(`${baseUrl}/#dialog`)

  const trigger = page.locator('button:has-text("Open dialog")')
  const dialog = page.locator(".dialog")

  // Safari does not focus a clicked button, so the dialog opens while <body>
  // holds focus. element.click() opens it the same way in Chrome.
  const clickWithBodyFocused = (button) =>
    button.evaluate((el) => {
      document.activeElement?.blur()
      const bodyHeld = document.activeElement === document.body
      let focused = false
      const onFocus = () => { focused = true }
      el.addEventListener("focus", onFocus)
      el.click()
      el.removeEventListener("focus", onFocus)
      return { bodyHeld, focused }
    })
  const focusNow = () =>
    page.evaluate(() => ({
      onBody: document.activeElement === document.body,
      text: document.activeElement?.textContent.trim() ?? null,
    }))

  await test("trigger opens a modal dialog", async () => {
    await trigger.click()
    await page.waitForSelector('.dialog[data-state="open"]')
    eq(await dialog.evaluate((el) => el.matches(":modal")), true, "modal")
    eq(
      await page.evaluate(() => getComputedStyle(document.body).overflow),
      "hidden",
      "body scroll locked"
    )
  })

  await test("Escape closes and returns focus to the trigger", async () => {
    await page.keyboard.press("Escape")
    await page.waitForSelector(".dialog", { state: "detached" })
    eq(
      await page.evaluate(() => getComputedStyle(document.body).overflow),
      "visible",
      "body scroll unlocked"
    )
    eq(
      await page.evaluate(() => document.activeElement.textContent),
      "Open dialog",
      "focus returned"
    )
  })

  await test("backdrop click closes", async () => {
    await trigger.click()
    await page.waitForSelector('.dialog[data-state="open"]')
    await page.mouse.click(5, 5)
    await page.waitForSelector(".dialog", { state: "detached" })
  })

  await test("click inside the content does not close", async () => {
    await trigger.click()
    await page.waitForSelector('.dialog[data-state="open"]')
    await dialog.locator('p:has-text("Update your display name")').click()
    eq(await dialog.getAttribute("data-state"), "open")
    await page.keyboard.press("Escape")
    await page.waitForSelector(".dialog", { state: "detached" })
  })

  await test("title and description are wired via aria", async () => {
    await trigger.click()
    await page.waitForSelector('.dialog[data-state="open"]')
    const [title, description] = await dialog.evaluate((el) => [
      document.getElementById(el.getAttribute("aria-labelledby"))?.textContent,
      document.getElementById(el.getAttribute("aria-describedby"))?.textContent,
    ])
    eq(title, "Edit profile", "labelledby")
    eq(
      description,
      "Make changes to your profile here. Click save when you're done.",
      "describedby"
    )
  })

  await test("the X button closes", async () => {
    await dialog.locator(".dialog-close").click()
    await page.waitForSelector(".dialog", { state: "detached" })
  })

  await test("DialogClose closes", async () => {
    await trigger.click()
    await page.waitForSelector('.dialog[data-state="open"]')
    await dialog.locator('button:has-text("Cancel")').click()
    await page.waitForSelector(".dialog", { state: "detached" })
  })

  await test("controlled mode reports state through onOpenChange", async () => {
    const readout = page.locator('[data-pg="controlled-state"]')
    eq(await readout.textContent(), "closed")
    await page.locator('button:has-text("Open controlled")').click()
    await page.waitForSelector('.dialog[data-state="open"]')
    eq(await readout.textContent(), "open")
    await page.keyboard.press("Escape")
    await page.waitForSelector(".dialog", { state: "detached" })
    eq(await readout.textContent(), "closed")
  })

  for (const [how, close] of [
    ["Escape", () => page.keyboard.press("Escape")],
    ["the X button", () => dialog.locator(".dialog-close").click()],
    ["DialogClose", () => dialog.locator('button:has-text("Cancel")').click()],
  ]) {
    await test(`${how} returns focus to the trigger when opening left focus on <body>`, async () => {
      const opened = await clickWithBodyFocused(trigger)
      await page.waitForSelector('.dialog[data-state="open"]')
      eq(opened.bodyHeld, true, "precondition: <body> held focus as it opened")
      eq(opened.focused, false, "precondition: the click did not focus the trigger")
      await close()
      await page.waitForSelector(".dialog", { state: "detached" })
      // Focus returns in an effect cleanup, which can run a task after the overlay leaves the page.
      await page.waitForFunction(() => document.activeElement !== document.body).catch(() => {})
      const after = await focusNow()
      eq(after.onBody, false, "focus did not drop to <body>")
      eq(after.text, "Open dialog", "focus returned to the trigger")
    })
  }

  await test("a dialog opened from page state leaves focus where the browser puts it", async () => {
    // The trigger opens it once first, so a trigger remembered past its close
    // would show up here as focus landing on it.
    const controlledTrigger = page.locator('button:has-text("Open controlled")')
    await clickWithBodyFocused(controlledTrigger)
    await page.waitForSelector('.dialog[data-state="open"]')
    await page.keyboard.press("Escape")
    await page.waitForSelector(".dialog", { state: "detached" })
    eq((await focusNow()).text, "Open controlled", "precondition: the trigger opener got focus back")

    const opened = await clickWithBodyFocused(page.locator('[data-pg="controlled-open"]'))
    await page.waitForSelector('.dialog[data-state="open"]')
    eq(opened.bodyHeld, true, "precondition: <body> held focus as it opened")
    await page.keyboard.press("Escape")
    await page.waitForSelector(".dialog", { state: "detached" })
    eq((await focusNow()).onBody, true, "focus stayed on <body>, not on the trigger")
  })

  await test("container query flips layout between wide and narrow", async () => {
    // Wide: default 1280px viewport → dialog 32rem → content > 24rem → query fires
    await trigger.click()
    await page.waitForSelector('.dialog[data-state="open"]')
    const wideAlign = await dialog.evaluate(
      (el) => getComputedStyle(el.querySelector(".dialog-header")).textAlign
    )
    const wideDir = await dialog.evaluate(
      (el) => getComputedStyle(el.querySelector(".dialog-footer")).flexDirection
    )
    await page.keyboard.press("Escape")
    await page.waitForSelector(".dialog", { state: "detached" })

    // Narrow: 320px viewport → dialog max-width calc(100% - 2rem) = 288px < 24rem
    await page.setViewportSize({ width: 320, height: 720 })
    await trigger.click()
    await page.waitForSelector('.dialog[data-state="open"]')
    const narrowAlign = await dialog.evaluate(
      (el) => getComputedStyle(el.querySelector(".dialog-header")).textAlign
    )
    const narrowDir = await dialog.evaluate(
      (el) => getComputedStyle(el.querySelector(".dialog-footer")).flexDirection
    )
    await page.keyboard.press("Escape")
    await page.waitForSelector(".dialog", { state: "detached" })
    await page.setViewportSize({ width: 1280, height: 720 })

    eq(wideAlign, "start", "wide: header text-align from container query")
    eq(wideDir, "row", "wide: footer flex-direction from container query")
    eq(narrowAlign, "center", "narrow: header falls back to center")
    eq(narrowDir, "column-reverse", "narrow: footer falls back to column-reverse")
  })

  // Mounted ad hoc rather than added to the docs page: an unnamed dialog is a
  // mistake to warn about, not a pattern to document. Every probe goes through
  // the same mount, so a broken fixture cannot pass the titleless case by
  // accident, and console.warn is patched inside the page so each probe's
  // warning count is attributable rather than a total.
  await test("aria references and the dev warning track the accessible name", async () => {
    const probes = await page.evaluate(async (dialogUrl) => {
      const reactModule = await import("/@id/react")
      const h = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } =
        await import(dialogUrl)

      const captured = []
      const originalWarn = console.warn
      console.warn = (...args) => {
        captured.push(String(args[0]))
        originalWarn(...args)
      }
      const warnCount = () => captured.filter((m) => m.includes("has no <DialogTitle>")).length

      const settle = () => new Promise((resolve) => setTimeout(resolve, 60))
      const probe = async (contentProps, children) => {
        const before = warnCount()
        const host = document.createElement("div")
        document.body.appendChild(host)
        // React scopes useId per root but does not namespace across roots, so an
        // ad-hoc root can mint an id the docs page already used — which would make
        // getElementById find a foreign title and silence the warning.
        const root = createRoot(host, { identifierPrefix: "dialog-probe-" })
        root.render(h(Dialog, { defaultOpen: true }, h(DialogContent, contentProps, children)))
        await settle()
        const el = host.querySelector("dialog")
        const labelledby = el.getAttribute("aria-labelledby")
        const out = {
          labelledby,
          hasLabelledby: el.hasAttribute("aria-labelledby"),
          hasDescribedby: el.hasAttribute("aria-describedby"),
          label: el.getAttribute("aria-label"),
          titleText: labelledby ? document.getElementById(labelledby)?.textContent : null,
          warned: warnCount() - before,
        }
        root.unmount()
        host.remove()
        await settle()
        return out
      }

      const external = document.createElement("h2")
      external.id = "probe-external-heading"
      external.textContent = "External heading"
      document.body.appendChild(external)

      try {
        const header = (title, description) =>
          h(DialogHeader, null, h(DialogTitle, null, title), h(DialogDescription, null, description))
        return {
          titleless: await probe({}),
          titled: await probe({}, header("Probe title", "Probe description")),
          emptyTitle: await probe({}, header(undefined, undefined)),
          iconTitle: await probe(
            {},
            header(h("img", { src: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", alt: "Delete" }), "Probe description")
          ),
          hiddenIconTitle: await probe(
            {},
            header(h("svg", { "aria-hidden": "true", viewBox: "0 0 24 24" }), "Probe description")
          ),
          ariaLabel: await probe({ "aria-label": "Probe label" }),
          blankAriaLabel: await probe({ "aria-label": "   " }),
          ariaLabelledby: await probe({ "aria-labelledby": "probe-external-heading" }),
          bodyOverflow: document.body.style.overflow,
        }
      } finally {
        console.warn = originalWarn
        external.remove()
      }
    }, `/@fs/${repoRoot.replace(/^\//, "")}ui/dialog/dialog.jsx`)

    eq(probes.titleless.hasLabelledby, false, "titleless: no aria-labelledby")
    eq(probes.titleless.hasDescribedby, false, "titleless: no aria-describedby")
    eq(probes.titleless.warned, 1, "titleless: warned once")

    eq(probes.titled.hasLabelledby, true, "titled: aria-labelledby emitted")
    eq(probes.titled.titleText, "Probe title", "titled: labelledby resolves to the title")
    eq(probes.titled.hasDescribedby, true, "titled: aria-describedby emitted")
    eq(probes.titled.warned, 0, "titled: silent")

    // An empty DialogTitle renders an <h2> whose id resolves but names nothing,
    // so an existence-only check would ship the same unnamed dialog silently.
    eq(probes.emptyTitle.hasLabelledby, false, "empty title: no aria-labelledby")
    eq(probes.emptyTitle.warned, 1, "empty title: warned once")

    // An icon- or image-only title has an accessible name that textContent
    // cannot see, so element content must count or a valid name is discarded.
    eq(probes.iconTitle.hasLabelledby, true, "icon title: aria-labelledby kept")
    eq(probes.iconTitle.warned, 0, "icon title: silent")

    // An aria-hidden icon is the one kind of element content that names nothing,
    // so it must not be mistaken for a title.
    eq(probes.hiddenIconTitle.hasLabelledby, false, "aria-hidden icon title: no aria-labelledby")
    eq(probes.hiddenIconTitle.warned, 1, "aria-hidden icon title: warned once")

    eq(probes.ariaLabel.label, "Probe label", "aria-label: consumer label kept")
    eq(probes.ariaLabel.hasLabelledby, false, "aria-label: no dangling aria-labelledby")
    eq(probes.ariaLabel.warned, 0, "aria-label: silent")

    eq(probes.blankAriaLabel.warned, 1, "blank aria-label: warned once")

    eq(
      probes.ariaLabelledby.labelledby,
      "probe-external-heading",
      "aria-labelledby: consumer id wins spread order"
    )
    eq(probes.ariaLabelledby.warned, 0, "aria-labelledby: silent")

    eq(probes.bodyOverflow, "", "probe mounts left the body scroll lock released")
  })

  // Mounted ad hoc: the docs page has no form, and the dialog renders inline,
  // so a trigger and a close button inside a form are its descendants.
  await test("as={Button} trigger and close do not submit an enclosing form", async () => {
    const out = await page.evaluate(async ([dialogUrl, buttonUrl]) => {
      const reactModule = await import("/@id/react")
      const h = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogClose } = await import(dialogUrl)
      const { Button } = await import(buttonUrl)

      const settle = () => new Promise((resolve) => setTimeout(resolve, 60))
      const waitFor = async (check) => {
        for (let i = 0; i < 50 && !check(); i++) await settle()
        return check()
      }
      let submits = 0
      const host = document.createElement("div")
      document.body.appendChild(host)
      const root = createRoot(host, { identifierPrefix: "dialog-form-probe-" })
      root.render(
        h(
          "form",
          { onSubmit: (event) => { event.preventDefault(); submits++ } },
          h(
            Dialog,
            null,
            h(DialogTrigger, { as: Button, id: "form-probe-open" }, "Open"),
            h(DialogTrigger, { as: "a", href: "#dialog", id: "form-probe-link" }, "Link"),
            h(DialogTrigger, { as: Button, type: "submit", id: "form-probe-submit-type" }, "Typed"),
            h(DialogContent, null, h(DialogTitle, null, "Probe"), h(DialogClose, { as: Button, id: "form-probe-close" }, "Close"))
          ),
          h(Button, { id: "form-probe-plain" }, "Plain")
        )
      )
      await settle()
      try {
        const open = host.querySelector("#form-probe-open")
        open.click()
        const opened = await waitFor(() => host.querySelector('dialog[data-state="open"]'))
        const close = host.querySelector("#form-probe-close")
        const closeInForm = close?.closest("form") === host.querySelector("form")
        close.click()
        const closed = await waitFor(() => !host.querySelector('dialog[data-state="open"]'))
        const afterDialog = submits
        host.querySelector("#form-probe-plain").click()
        await settle()
        return {
          opened: !!opened,
          closed,
          closeInForm,
          afterDialog,
          afterPlain: submits,
          openType: open.getAttribute("type"),
          closeType: close.getAttribute("type"),
          linkHasType: host.querySelector("#form-probe-link").hasAttribute("type"),
          consumerType: host.querySelector("#form-probe-submit-type").getAttribute("type"),
        }
      } finally {
        root.unmount()
        host.remove()
        await settle()
      }
    }, [
      `/@fs/${repoRoot.replace(/^\//, "")}ui/dialog/dialog.jsx`,
      `/@fs/${repoRoot.replace(/^\//, "")}ui/button/button.jsx`,
    ])

    eq(out.opened, true, "trigger opened the dialog")
    eq(out.closeInForm, true, "close button sits inside the form")
    eq(out.closed, true, "close button closed the dialog")
    eq(out.afterDialog, 0, "opening and closing submitted nothing")
    eq(out.afterPlain, 1, "a typeless Button in the same form does submit")
    eq(out.openType, "button", "as={Button} trigger renders type=button")
    eq(out.closeType, "button", "as={Button} close renders type=button")
    eq(out.linkHasType, false, "as=\"a\" trigger renders no type")
    eq(out.consumerType, "submit", "a consumer type wins")
  })


  await test("every kit trigger rendered as={Button} carries type=button", async () => {
    const types = await page.evaluate(async (root) => {
      const reactModule = await import("/@id/react")
      const h = reactModule.createElement ?? reactModule.default.createElement
      const domModule = await import("/@id/react-dom/client")
      const createRoot = domModule.createRoot ?? domModule.default.createRoot
      const load = (slug) => import(`/@fs/${root}ui/${slug}/${slug}.jsx`)
      const { Button } = await load("button")
      const popover = await load("popover")
      const tooltip = await load("tooltip")
      const dropdown = await load("dropdown-menu")
      const menubar = await load("menubar")
      const nav = await load("navigation-menu")
      const select = await load("select")
      const collapsible = await load("collapsible")
      const attachment = await load("attachment")
      const sidebar = await load("sidebar")
      const t = (Trigger) => h(Trigger, { as: Button, "data-probe": "" }, "T")
      const cases = {
        PopoverTrigger: h(popover.Popover, null, t(popover.PopoverTrigger)),
        TooltipTrigger: h(tooltip.TooltipProvider, null, h(tooltip.Tooltip, null, t(tooltip.TooltipTrigger))),
        DropdownMenuTrigger: h(dropdown.DropdownMenu, null, t(dropdown.DropdownMenuTrigger)),
        MenubarTrigger: h(menubar.Menubar, null, h(menubar.MenubarMenu, { value: "m" }, t(menubar.MenubarTrigger))),
        NavigationMenuTrigger: h(nav.NavigationMenu, null, h(nav.NavigationMenuList, null, h(nav.NavigationMenuItem, { value: "n" }, t(nav.NavigationMenuTrigger)))),
        SelectTrigger: h(select.Select, null, t(select.SelectTrigger)),
        CollapsibleTrigger: h(collapsible.Collapsible, null, t(collapsible.CollapsibleTrigger)),
        AttachmentTrigger: t(attachment.AttachmentTrigger),
        SidebarTrigger: h(sidebar.SidebarProvider, null, t(sidebar.SidebarTrigger)),
        SidebarGroupAction: h(sidebar.SidebarProvider, null, t(sidebar.SidebarGroupAction)),
        SidebarMenuButton: h(sidebar.SidebarProvider, null, t(sidebar.SidebarMenuButton)),
        SidebarMenuAction: h(sidebar.SidebarProvider, null, t(sidebar.SidebarMenuAction)),
      }
      const settle = () => new Promise((resolve) => setTimeout(resolve, 60))
      const out = {}
      for (const [name, element] of Object.entries(cases)) {
        const host = document.createElement("div")
        document.body.appendChild(host)
        const reactRoot = createRoot(host, { identifierPrefix: `trigger-type-${name}-` })
        reactRoot.render(h("form", null, element))
        await settle()
        const probe = host.querySelector("[data-probe]")
        out[name] = probe ? `${probe.tagName.toLowerCase()} ${probe.getAttribute("type")}` : "not rendered"
        reactRoot.unmount()
        host.remove()
      }
      await settle()
      return out
    }, repoRoot.replace(/^\//, ""))

    for (const [name, type] of Object.entries(types)) eq(type, "button button", name)
  })

  await openRoute(page, baseUrl, "dialog")
  const mount = mounter({ page, repoRoot })

  for (const [slug, Outer, Content] of [["dialog", "Dialog", "DialogContent"], ["drawer", "Drawer", "DrawerContent"]]) {
    await test(`a press on a nested dialog's backdrop leaves the ${slug} around it open`, async () => {
      const define = `({ React, h, kit, log }) => () => {
        const [inner, setInner] = React.useState(false)
        return h(kit.${Outer}, { defaultOpen: true, onOpenChange: (open) => log.push(open) },
          h(kit.${Content}, { id: "outer", "aria-label": "Outer" },
            h("button", { id: "ask", onClick: () => setInner(true) }, "Ask"),
            h(kit.Dialog, { open: inner, onOpenChange: setInner },
              h(kit.DialogContent, { id: "inner", "aria-label": "Inner" }, "Discard?"))))
      }`
      await mount([`ui/${slug}/${slug}.jsx`, "ui/dialog/dialog.jsx"], { toString: () => define }, async ({ log }) => {
        await page.locator("#ask").click()
        await page.waitForSelector("#inner[open]")
        eq(await page.locator("dialog[open]").count(), 2, "precondition: both are open")
        await page.mouse.click(4, 4)
        await page.waitForFunction(() => !document.querySelector("#inner[open]"))
        eq(await page.locator("#outer[open]").getAttribute("data-state"), "open", "the outer one stays")
        eq(await log(), "[]", "and never asked to close")
        await page.mouse.click(4, 4)
        await page.waitForFunction(() => !document.querySelector("#outer[open]"))
        eq(await log(), "[false]", "its own backdrop still closes it")
      })
    })
  }

  await test("a file picker canceled inside a dialog leaves the dialog open", async () => {
    await mount(["ui/dialog/dialog.jsx"], ({ h, kit, log }) => () =>
      h(kit.Dialog, { defaultOpen: true, onOpenChange: (open) => log.push(open) },
        h(kit.DialogContent, { id: "outer", "aria-label": "Upload" }, h("input", { type: "file" }))),
    async ({ log }) => {
      await page.locator("#outer input").evaluate((input) => input.dispatchEvent(new Event("cancel", { bubbles: true })))
      eq(await log(), "[]", "the picker's cancel is not the dialog's")
      await page.keyboard.press("Escape")
      await page.waitForFunction(() => !document.querySelector("#outer"))
      eq((await log()).includes("false"), true, "the dialog's own cancel closes it")
    })
  })

  await test("onCancel keeps the dialog open by preventing the close", async () => {
    await mount(["ui/dialog/dialog.jsx"], ({ h, kit, log }) => () =>
      h(kit.Dialog, { defaultOpen: true, onOpenChange: (open) => log.push(open) },
        h(kit.DialogContent, { id: "outer", "aria-label": "Busy", onCancel: (event) => { event.preventDefault(); log.push("cancel") } })),
    async ({ log }) => {
      await page.keyboard.press("Escape")
      eq(await log(), '["cancel"]', "asked, and held")
      eq(await page.locator("#outer[open]").count(), 1, "still open")
    })
  })
}

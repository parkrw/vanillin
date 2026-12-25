import { mounter } from "./helpers/mount.mjs"
import { openRoute } from "./route.mjs"

export default async function run({ page, baseUrl, test, eq, repoRoot, engine }) {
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

  // The owner refuses every close until probe.accept is set.
  const held = (Outer, Content) => ({
    toString: () => `({ React, h, kit, log, probe }) => () => {
      const [open, setOpen] = React.useState(false)
      probe.setOpen = setOpen
      return h("div", null,
        h("button", { id: "go", onClick: () => setOpen(true) }, "Go"),
        h(kit.${Outer}, { open, onOpenChange: (next) => { log.push(next); if (probe.accept) setOpen(next) } },
          h(kit.${Content}, { id: "held", "aria-label": "Saving" }, "Saving")))
    }`,
  })
  const look = () =>
    page.evaluate(() => {
      const el = document.querySelector("#held")
      const go = document.querySelector("#go").getBoundingClientRect()
      return {
        open: el.open,
        modal: el.matches(":modal"),
        state: el.dataset.state,
        backdrop: getComputedStyle(el, "::backdrop").backgroundColor,
        behind: document.elementFromPoint(go.x + go.width / 2, go.y + go.height / 2)?.id,
        lock: `${document.body.style.position} ${document.body.style.overflow}`,
      }
    })
  const bodyLock = () => page.evaluate(() => `${document.body.style.position}${document.body.style.overflow}`)
  const forceClose = (selector) =>
    page.evaluate((selector) => new Promise((resolve) => {
      const el = document.querySelector(selector)
      el.addEventListener("close", () => setTimeout(resolve), { once: true })
      el.close()
    }), selector)

  // Chrome lets a repeated Escape past a prevented cancel, and counts the
  // presses per page, so the page is loaded afresh.
  await page.goto("about:blank")
  await openRoute(page, baseUrl, "dialog")
  await test("a dialog whose owner refuses to close stays modal through five Escapes", async () => {
    await mount(["ui/dialog/dialog.jsx"], held("Dialog", "DialogContent"), async ({ log }) => {
      // Safari does not focus a clicked button, so the keyboard opens it.
      await page.locator("#go").focus()
      await page.keyboard.press("Enter")
      await page.waitForSelector("#held:modal")
      const before = await look()
      eq(before.behind, "held", "precondition: the backdrop covers the page")
      await page.evaluate(() => {
        window.__probe.closes = 0
        document.querySelector("#held").addEventListener("close", () => window.__probe.closes++)
      })
      for (let i = 0; i < 5; i++) {
        await page.keyboard.press("Escape")
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve))))
      }
      if (engine === "chrome") eq(await page.evaluate(() => window.__probe.closes > 0), true, "precondition: the browser forced a close")
      eq(JSON.parse(await log()).length >= 5, true, "each Escape asked the owner")
      eq(JSON.stringify(await look()), JSON.stringify(before), "still modal, over an inert page")
      await page.mouse.click(4, 4)
      eq(JSON.stringify(await look()), JSON.stringify(before), "a refused backdrop press leaves it too")

      await page.evaluate(() => window.__probe.setOpen(false))
      await page.waitForSelector("#held", { state: "detached" })
      eq(await bodyLock(), "", "the owner's close releases the scroll lock")
      eq(await page.evaluate(() => document.activeElement.id), "go", "and returns focus")
    })
  })

  for (const [slug, Outer] of [["dialog", "Dialog"], ["alert-dialog", "AlertDialog"], ["sheet", "Sheet"], ["drawer", "Drawer"]]) {
    await test(`${slug}: a native close is undone while the owner refuses it, and stands once the owner accepts`, async () => {
      await mount([`ui/${slug}/${slug}.jsx`], held(Outer, `${Outer}Content`), async ({ log }) => {
        await page.locator("#go").click()
        await page.waitForSelector("#held:modal")
        const before = await look()
        await forceClose("#held")
        eq(await log(), "[false]", "the owner was asked")
        eq(JSON.stringify(await look()), JSON.stringify(before), "refused: modal again")
        await page.evaluate(() => { window.__probe.accept = true })
        await forceClose("#held")
        await page.waitForSelector("#held", { state: "detached" })
        eq(await log(), "[false,false]", "asked once more")
        eq(await bodyLock(), "", "accepted: the scroll lock is released")
      })
    })
  }

  await test("onClose keeps the dialog open by preventing the close", async () => {
    await mount(["ui/dialog/dialog.jsx"], ({ h, kit, log }) => () =>
      h(kit.Dialog, { defaultOpen: true, onOpenChange: (open) => log.push(open) },
        h(kit.DialogContent, { id: "outer", "aria-label": "Busy", onClose: (event) => { event.preventDefault(); log.push("close") } })),
    async ({ log }) => {
      await forceClose("#outer")
      eq(await log(), '["close"]', "asked, and held")
      eq(await page.locator("#outer:modal").count(), 1, "shown again")
    })
  })

  await test("a dialog reopened while a native close is still unmounting it is modal again", async () => {
    await mount(["ui/dialog/dialog.jsx"], held("Dialog", "DialogContent"), async () => {
      await page.locator("#go").click()
      await page.waitForSelector("#held:modal")
      const state = await page.evaluate(() => new Promise((resolve) => {
        const el = document.querySelector("#held")
        window.__probe.accept = true
        new MutationObserver((_, observer) => {
          observer.disconnect()
          const closing = `${el.dataset.state} ${el.open}`
          window.__probe.setOpen(true)
          setTimeout(() => resolve(`${closing}, ${el.isConnected} ${el.dataset.state} ${el.matches(":modal")}`), 60)
        }).observe(el, { attributeFilter: ["data-state"] })
        el.close()
      }))
      eq(state, "closed false, true open true")
    })
  })

  await test("content of the consumer's own under the class name dialog is left alone", async () => {
    await mount(["ui/dialog/dialog.jsx"], ({ h, kit }) => () =>
      h("div", { className: "dialog", "data-state": "open" },
        h(kit.Dialog, { defaultOpen: true },
          h(kit.DialogContent, { id: "outer", "aria-label": "Outer" },
            h("div", { id: "own", className: "dialog", "data-state": "open" }, "Own")))),
    async () => {
      eq(await page.locator("#outer:modal").count(), 1, "the dialog inside one is modal")
      eq(await page.locator("#own").evaluate((el) => getComputedStyle(el).display), "flex", "and one inside it still shows")
    })
  })

  await test("nested dialogs that mount open stack the inner one on top", async () => {
    await mount(["ui/dialog/dialog.jsx"], ({ h, kit }) => () =>
      h(kit.Dialog, { defaultOpen: true },
        h(kit.DialogContent, { id: "outer", "aria-label": "Outer", style: { height: 400 } },
          h(kit.Dialog, { defaultOpen: true }, h(kit.DialogContent, { id: "inner", "aria-label": "Inner" }, "Discard?")))),
    async () => {
      eq(await page.evaluate(() => {
        const rect = document.querySelector("#inner").getBoundingClientRect()
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
        return [document.querySelectorAll("#probe dialog:modal").length, hit?.closest("dialog")?.id].join(" ")
      }), "2 inner")
    })
  })

  await test("a nested dialog closed along with the one around it comes back on top of it", async () => {
    await mount(["ui/dialog/dialog.jsx"], ({ React, h, kit }) => () => {
      const [inner, setInner] = React.useState(false)
      return h(kit.Dialog, { open: true },
        h(kit.DialogContent, { id: "outer", "aria-label": "Outer", style: { height: 400 } },
          h("button", { id: "ask", onClick: () => setInner(true) }, "Ask"),
          h(kit.Dialog, { open: inner }, h(kit.DialogContent, { id: "inner", "aria-label": "Inner" }, "Discard?"))))
    }, async () => {
      await page.locator("#ask").click()
      await page.waitForSelector("#inner:modal")
      const top = () =>
        page.evaluate(() => {
          const rect = document.querySelector("#inner").getBoundingClientRect()
          const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
          return [document.querySelectorAll("#probe dialog:modal").length, hit?.closest("dialog")?.id].join(" ")
        })
      eq(await top(), "2 inner", "precondition: the inner one is on top")
      await page.evaluate(() => new Promise((resolve) => {
        const outer = document.querySelector("#outer")
        outer.addEventListener("close", () => setTimeout(resolve), { once: true })
        document.querySelector("#inner").close()
        outer.close()
      }))
      eq(await top(), "2 inner", "both are modal again, in the same order")
    })
  })

  for (const [where, first] of [["after", false], ["before", true]]) {
    await test(`a dialog rendered ${where} the one it covers comes back on top when both are closed`, async () => {
      const define = `({ React, h, kit }) => () => {
        const [over, setOver] = React.useState(false)
        const dialogs = [
          h(kit.Dialog, { key: "under", open: true },
            h(kit.DialogContent, { id: "under", "aria-label": "Under", style: { height: 400 } },
              h("button", { id: "ask", onClick: () => setOver(true) }, "Ask"))),
          h(kit.Dialog, { key: "over", open: over }, h(kit.DialogContent, { id: "over", "aria-label": "Over" }, "Discard?")),
        ]
        return h("div", null, ${first} ? dialogs.reverse() : dialogs)
      }`
      await mount(["ui/dialog/dialog.jsx"], { toString: () => define }, async () => {
        await page.locator("#ask").click()
        await page.waitForSelector("#over:modal")
        const top = () =>
          page.evaluate(() => {
            const rect = document.querySelector("#over").getBoundingClientRect()
            const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
            return [document.querySelectorAll("#probe dialog:modal").length, hit?.closest("dialog")?.id].join(" ")
          })
        eq(await top(), "2 over", "precondition: the second one is on top")
        await page.evaluate(() => new Promise((resolve) => {
          const under = document.querySelector("#under")
          under.addEventListener("close", () => setTimeout(resolve), { once: true })
          document.querySelector("#over").close()
          under.close()
        }))
        eq(await top(), "2 over", "same order after both are shown again")
      })
    })
  }

  await test("a refused close of a lower dialog leaves the upper one on top, unasked", async () => {
    for (const nested of [false, true]) {
      const define = `({ h, kit, log }) => () => {
        const over = h(kit.Dialog, { open: true, onOpenChange: (open) => log.push(open) }, h(kit.DialogContent, { id: "over", "aria-label": "Over", onClose: () => log.push("close") }, "Discard?"))
        return h("div", null,
          h(kit.Dialog, { open: true }, h(kit.DialogContent, { id: "under", "aria-label": "Under", style: { height: 400 } }, "Saving", ${nested} && over)),
          !${nested} && over)
      }`
      await mount(["ui/dialog/dialog.jsx"], { toString: () => define }, async ({ log }) => {
        const top = () =>
          page.evaluate(() => {
            const rect = document.querySelector("#over").getBoundingClientRect()
            const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
            return [document.querySelectorAll("#probe dialog:modal").length, hit?.closest("dialog")?.id].join(" ")
          })
        eq(await top(), "2 over", "precondition: the upper one is on top")
        await forceClose("#under")
        await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 60)))
        eq(await top(), "2 over", nested ? "nested" : "side by side")
        eq(await log(), "[]", "the upper dialog heard no close")
        await forceClose("#over")
        eq(await log(), '["close",false]', "and still hears its own")
      })
    }
  })

  for (const closed of ["under", "over"]) {
    await test(`focus stays put when the ${closed} dialog is shown again`, async () => {
      await mount(["ui/dialog/dialog.jsx"], ({ h, kit }) => () =>
        h("div", null,
          h(kit.Dialog, { open: true }, h(kit.DialogContent, { id: "under", "aria-label": "Under" }, "Saving")),
          h(kit.Dialog, { open: true }, h(kit.DialogContent, { id: "over", "aria-label": "Over" },
            h("input", { id: "first" }), h("input", { id: "second" })))),
      async () => {
        await page.locator("#second").focus()
        eq(await page.evaluate(() => document.activeElement.id), "second", "precondition: the second field holds focus")
        await forceClose(`#${closed}`)
        await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 60)))
        eq(await page.locator("#over:modal").count(), 1, "precondition: still modal")
        eq(await page.evaluate(() => document.activeElement.id), "second")
      })
    })
  }

  await test("focus stays put in a nested dialog when the one around it is shown again", async () => {
    await mount(["ui/dialog/dialog.jsx"], ({ h, kit }) => () =>
      h(kit.Dialog, { open: true },
        h(kit.DialogContent, { id: "outer", "aria-label": "Outer" },
          h(kit.Dialog, { open: true },
            h(kit.DialogContent, { id: "inner", "aria-label": "Inner" },
              h("input", { id: "first" }), h("input", { id: "second" }))))),
    async () => {
      await page.locator("#second").focus()
      eq(await page.evaluate(() => document.activeElement.id), "second", "precondition: the second field holds focus")
      await forceClose("#outer")
      await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 60)))
      eq(await page.locator("#probe dialog:modal").count(), 2, "precondition: both are modal")
      eq(await page.evaluate(() => document.activeElement.id), "second")
    })
  })

  await test("a dialog shown again keeps its scroll positions, and so does one lifted above it", async () => {
    await mount(["ui/dialog/dialog.jsx"], ({ h, kit }) => () => {
      const long = (id) => [
        h("button", { key: 1, id: `${id}-first` }, "First"),
        h("div", { key: 2, id: `${id}-list`, style: { height: 80, flexShrink: 0, overflow: "auto" } }, h("div", { style: { height: 900 } })),
        h("div", { key: 3, style: { height: 2000, flexShrink: 0 } }),
        h("button", { key: 4, id: `${id}-save` }, "Save"),
      ]
      const style = { height: 300, overflow: "auto" }
      return h("div", null,
        h(kit.Dialog, { open: true }, h(kit.DialogContent, { id: "under", "aria-label": "Under", style }, long("under"))),
        h(kit.Dialog, { open: true }, h(kit.DialogContent, { id: "over", "aria-label": "Over", style }, long("over"))))
    }, async () => {
      const frames = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve)))))
      const scrolls = () =>
        page.evaluate(() => ["under", "under-list", "over", "over-list"].map((id) => document.getElementById(id).scrollTop).join())
      await page.evaluate(() => {
        for (const id of ["under", "over"]) {
          document.getElementById(`${id}-list`).scrollTop = 120
          document.getElementById(id).scrollTop = 1500
        }
        document.querySelector("#over-save").focus({ preventScroll: true })
      })
      await frames()
      eq(await scrolls(), "1500,120,1500,120", "precondition: scrolled")
      for (const closed of ["over", "under"]) {
        await forceClose(`#${closed}`)
        await frames()
        eq(await page.locator("#probe dialog:modal").count(), 2, "precondition: both are modal")
        eq(await scrolls(), "1500,120,1500,120", `after ${closed} is closed`)
        eq(await page.evaluate(() => document.activeElement.id), "over-save", "focus comes back")
      }
    })
  })

  await test("a nested dialog's close is heard while a lower dialog is shown again", async () => {
    await mount(["ui/dialog/dialog.jsx"], ({ h, kit, log }) => () =>
      h("div", null,
        h(kit.Dialog, { open: true }, h(kit.DialogContent, { id: "under", "aria-label": "Under" })),
        h(kit.Dialog, { open: true, onOpenChange: (open) => log.push(`outer ${open}`) },
          h(kit.DialogContent, { id: "outer", "aria-label": "Outer" },
            h(kit.Dialog, { open: true, onOpenChange: (open) => log.push(`inner ${open}`) },
              h(kit.DialogContent, { id: "inner", "aria-label": "Inner" }))))),
    async ({ log }) => {
      eq(await page.locator("#probe dialog:modal").count(), 3, "precondition: all three are modal")
      await page.evaluate(() => new Promise((resolve) => {
        document.querySelector("#under").close()
        document.querySelector("#inner").close()
        setTimeout(resolve, 100)
      }))
      eq(await log(), '["inner false"]')
      eq(await page.locator("#probe dialog:modal").count(), 3, "all three are modal again")
    })
  })

  await test("a callout inside a dialog that is shown again still stacks above it", async () => {
    await mount(["ui/dialog/dialog.jsx", "ui/tour-callout/tour-callout.jsx"], ({ React, h, kit, probe }) => () => {
      const anchorRef = React.useRef(null)
      const [tour, setTour] = React.useState(false)
      probe.setTour = setTour
      return h(kit.Dialog, { open: true },
        h(kit.DialogContent, { id: "outer", "aria-label": "Saving", style: { height: 400 } },
          h("button", { ref: anchorRef }, "Name"),
          tour && h(kit.TourCallout, { anchorRef, title: "Name it" }, "Body")))
    }, async () => {
      await page.waitForSelector("#outer:modal")
      await page.evaluate(() => window.__probe.setTour(true))
      await page.waitForSelector("#outer .tour-callout:popover-open")
      const onTop = () =>
        page.evaluate(() => {
          const el = document.querySelector("#outer .tour-callout")
          const rect = el.getBoundingClientRect()
          return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
        })
      eq(await onTop(), true, "precondition: the callout is on top")
      const holdsFocus = () => page.evaluate(() => document.activeElement.matches(".tour-callout button:last-of-type"))
      await page.locator("#outer .tour-callout button:last-of-type").last().focus()
      eq(await holdsFocus(), true, "precondition: a button in the callout holds focus")
      await forceClose("#outer")
      eq(await page.locator("#outer:modal").count(), 1, "precondition: the dialog is shown again")
      eq(await onTop(), true, "the callout is still on top")
      eq(await holdsFocus(), true, "and keeps focus")
    })
  })

  await test("a dialog reopened during its exit stays below the one opened over it", async () => {
    await mount(["ui/dialog/dialog.jsx"], ({ React, h, kit, probe }) => () => {
      const [under, setUnder] = React.useState(true)
      const [over, setOver] = React.useState(false)
      Object.assign(probe, { setUnder, setOver })
      return h("div", { style: { "--motion-fast": "30s" } },
        h(kit.Dialog, { open: under }, h(kit.DialogContent, { id: "under", "aria-label": "Under", style: { height: 400 } }, "Saving")),
        h(kit.Dialog, { open: over }, h(kit.DialogContent, { id: "over", "aria-label": "Over" }, "Discard?")))
    }, async () => {
      const top = () =>
        page.evaluate(() => {
          const rect = document.querySelector("#over").getBoundingClientRect()
          const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
          return [document.querySelectorAll("#probe dialog:modal").length, hit?.closest("dialog")?.id].join(" ")
        })
      await page.evaluate(() => window.__probe.setOver(true))
      await page.waitForSelector("#over:modal")
      await page.evaluate(() => window.__probe.setUnder(false))
      await page.waitForSelector('#under[data-state="closed"]')
      await page.evaluate(() => window.__probe.setUnder(true))
      await page.waitForSelector('#under[data-state="open"]')
      eq(await top(), "2 over", "precondition: the second one is on top")
      await forceClose("#over")
      eq(await top(), "2 over", "same order after it is shown again")
    })
  })

  await test("a dialog opens after another root's open dialog left the document", async () => {
    await mount(["ui/dialog/dialog.jsx"], held("Dialog", "DialogContent"), async () => {
      await page.evaluate(async (url) => {
        const pick = (module) => (module.createElement || module.createRoot ? module : module.default)
        const React = pick(await import("/@id/react"))
        const { createRoot } = pick(await import("/@id/react-dom/client"))
        const kit = await import(url)
        const host = document.createElement("div")
        document.body.append(host)
        const root = createRoot(host, { identifierPrefix: "gone-" })
        root.render(React.createElement(kit.Dialog, { defaultOpen: true }, React.createElement(kit.DialogContent, { id: "gone", "aria-label": "Gone" })))
        while (!document.querySelector("#gone")?.matches(":modal")) await new Promise((resolve) => setTimeout(resolve, 10))
        host.remove()
        window.__probe.gone = root
      }, `/@fs/${repoRoot.replace(/^\//, "")}ui/dialog/dialog.jsx`)
      try {
        await page.locator("#go").evaluate((button) => button.click())
        await page.waitForFunction(() => document.querySelector("#held")?.matches(":modal"), null, { timeout: 3000 }).catch(() => {})
        eq(await page.locator("#held:modal").count(), 1)
      } finally {
        await page.evaluate(() => window.__probe.gone.unmount())
      }
    })
  })

  await test("a dialog inside the consumer's own non-modal dialog is modal", async () => {
    await mount(["ui/dialog/dialog.jsx"], ({ h, kit }) => () =>
      h("dialog", { open: true, className: "dialog", "data-state": "open" },
        h(kit.Dialog, { defaultOpen: true }, h(kit.DialogContent, { id: "outer", "aria-label": "Outer" }, "Body"))),
    async () => {
      eq(await page.locator("#outer:modal").count(), 1)
    })
  })

  await test("a dialog element that is not open is not rendered, and a closing one plays its exit", async () => {
    await mount(["ui/dialog/dialog.jsx"], held("Dialog", "DialogContent"), async () => {
      const display = await page.evaluate(() => {
        const el = document.createElement("dialog")
        el.className = "dialog"
        el.dataset.state = "open"
        document.querySelector("#probe").append(el)
        const closed = getComputedStyle(el).display
        el.setAttribute("open", "")
        const opened = getComputedStyle(el).display
        el.remove()
        return `${closed} ${opened}`
      })
      eq(display, "none flex")
      await page.locator("#go").click()
      await page.waitForSelector("#held:modal")
      const exit = await page.evaluate(() => new Promise((resolve) => {
        const el = document.querySelector("#held")
        new MutationObserver(() => {
          const { display, animationName } = getComputedStyle(el)
          resolve(`${el.dataset.state} ${display} ${animationName}`)
        }).observe(el, { attributeFilter: ["data-state"] })
        window.__probe.setOpen(false)
      }))
      eq(exit, "closed flex dialog-out")
      await page.waitForSelector("#held", { state: "detached" })
    })
  })

  await test("content that measures itself on mount has its size before the dialog is shown", async () => {
    await mount(["ui/dialog/dialog.jsx"], ({ React, h, kit, log }) => {
      const Child = () => {
        const ref = React.useRef(null)
        React.useLayoutEffect(() => { log.push(ref.current.offsetHeight) }, [])
        return h("div", { ref, style: { height: 40 } })
      }
      return () => h(kit.Dialog, { defaultOpen: true }, h(kit.DialogContent, { id: "outer", "aria-label": "Sized" }, h(Child)))
    }, async ({ log }) => {
      eq(await log(), "[40]")
      eq(await page.locator("#outer:modal").count(), 1, "and it is modal")
    })
  })
}

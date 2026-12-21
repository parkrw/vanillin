import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react"
import { TableOfContents } from "./toc.jsx"
import { ModeToggle } from "../ui/mode-toggle/mode-toggle.jsx"
import {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbSeparator,
  BreadcrumbPage,
} from "../ui/breadcrumb/breadcrumb.jsx"
import {
  NavigationMenu,
  NavigationMenuList,
  NavigationMenuItem,
  NavigationMenuTrigger,
  NavigationMenuContent,
  NavigationMenuLink,
  NavigationMenuViewport,
} from "../ui/navigation-menu/navigation-menu.jsx"
import {
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
} from "../ui/command/command.jsx"
import { Button } from "../ui/button/button.jsx"
import { ErrorBoundary } from "../ui/error-boundary/error-boundary.jsx"
import { setSiteDark, useSiteDark } from "./color-scheme.js"
import "./theme.js"
import "./theme-presets.css"
import { DemoVideoDialog, openDemoVideo } from "./demo-video.jsx"
import { NavSheet } from "./nav-sheet.jsx"
import { ThemeSheet } from "./theme-sheet.jsx"
import { docs, docsGroups, categories, registry } from "./registry.js"
import { isComponent } from "./kit.js"

import "../ui/mode-toggle/mode-toggle.css"
import "../ui/breadcrumb/breadcrumb.css"
import "../ui/navigation-menu/navigation-menu.css"
import "../ui/command/command.css"
import "../ui/button/button.css"
import "../ui/alert/alert.css"
import "../ui/error-boundary/error-boundary.css"

export const reloadPage = () => new Promise(() => window.location.reload())

function useHashRoute() {
  const [hash, setHash] = useState(() => window.location.hash.slice(1))
  useEffect(() => {
    const onChange = () => setHash(window.location.hash.slice(1))
    window.addEventListener("hashchange", onChange)
    return () => window.removeEventListener("hashchange", onChange)
  }, [])
  // `#order?o=…` carries a shared order; the route is the part before `?`.
  return hash.split("?")[0] || "home"
}

function categoryForSlug(slug) {
  for (const cat of categories) {
    if (slug in cat.entries) return cat.label
  }
  return null
}

function SearchTrigger({ onClick }) {
  return (
    <Button
      variant="outline"
      className="pg-search-trigger"
      onClick={onClick}
      data-pg="search-trigger"
    >
      <span className="pg-search-trigger-text">Search components...</span>
      <kbd className="pg-search-kbd">
        {/mac/i.test(navigator.userAgent) ? "⌘" : "Ctrl+"}K
      </kbd>
    </Button>
  )
}

function CommandPalette({ open, onOpenChange }) {
  const navigate = (slug) => {
    window.location.hash = slug
    onOpenChange(false)
  }
  const playVideo = () => {
    onOpenChange(false)
    openDemoVideo(document.querySelector('[data-pg="search-trigger"]'))
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} data-pg="cmd-palette">
      <CommandInput placeholder="Search components and docs..." data-pg="cmd-palette-input" />
      <CommandList data-pg="cmd-palette-list">
        <CommandEmpty>No results found.</CommandEmpty>
        {docsGroups.map(({ label, entries }) => (
          <CommandGroup key={label} heading={label}>
            {Object.entries(entries).map(([slug, { title, page, video }]) => (
              <CommandItem key={slug} value={title} disabled={!page && !video} onSelect={video ? playVideo : () => navigate(slug)}>
                {title}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
        {categories.map(({ label, entries }) => (
          <CommandGroup key={label} heading={label}>
            {Object.entries(entries).map(([slug, { title }]) => (
              <CommandItem key={slug} value={`${title} ${label}`} onSelect={() => navigate(slug)}>
                {title}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
    </CommandDialog>
  )
}

function useScrolled() {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => document.body.style.position !== "fixed" && setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    const unlock = new MutationObserver(onScroll)
    unlock.observe(document.body, { attributes: true, attributeFilter: ["style"] })
    return () => {
      window.removeEventListener("scroll", onScroll)
      unlock.disconnect()
    }
  }, [])
  return scrolled
}

// The panel opens on hover or ArrowDown only, never on click. A plain click
// navigates, or runs `onActivate` on a trigger with no page, and closes the
// menu; preventDefault stops the trigger's own click-to-toggle. A modified
// click on a link is left to the browser for a new tab, so its toggle runs,
// and the suppression drops the open it would cause.
function TopNavTrigger({ value, href, onActivate, menu, children, ...props }) {
  const onClick = (event) => {
    menu.suppress(value)
    if (href && (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return
    event.preventDefault()
    menu.close()
    if (onActivate) onActivate(event)
    else window.location.hash = href
  }
  return (
    <NavigationMenuTrigger
      as={href ? "a" : "button"}
      href={href}
      onClick={onClick}
      onPointerEnter={menu.release}
      onPointerLeave={menu.release}
      onKeyDown={menu.release}
      {...props}
    >
      {children}
    </NavigationMenuTrigger>
  )
}

// The panel hides as the video opens, and the dialog returns focus to
// whatever held it at open, so the item hands focus to its trigger first.
const openFromPanel = () => {
  const trigger = document.querySelector('[data-pg="demo-nav"]')
  trigger?.focus({ preventScroll: true })
  openDemoVideo(trigger)
}

function DocsGroupItem({ group: { label, entries }, menu }) {
  const [firstSlug, first] = Object.entries(entries)[0]
  const target = first.video
    ? { onActivate: (event) => openDemoVideo(event.currentTarget), "data-pg": "demo-nav" }
    : { href: `#${firstSlug}` }
  return (
    <NavigationMenuItem value={label}>
      <TopNavTrigger value={label} menu={menu} {...target}>
        {label}
      </TopNavTrigger>
      <NavigationMenuContent>
        <ul className="pg-menu-list">
          {Object.entries(entries).map(([slug, { title, desc, page, video }]) => (
            <li key={slug}>
              <NavigationMenuLink
                {...(video
                  ? { as: "button", type: "button", onClick: openFromPanel, "data-pg": "demo-menu-video" }
                  : { href: `#${slug}`, "data-todo": !page })}
                className="pg-menu-link"
              >
                <span className="pg-menu-link-title">{title}</span>
                <span className="pg-menu-link-desc">{desc}</span>
              </NavigationMenuLink>
            </li>
          ))}
        </ul>
      </NavigationMenuContent>
    </NavigationMenuItem>
  )
}

function TopNav({ route, dark, onPaletteOpen }) {
  const scrolled = useScrolled()
  const phone = usePhone()
  const [openMenu, setOpenMenu] = useState("")
  // A click inside the hover delay still has an open timer pending; without
  // this the panel would pop open over the page the click just navigated to.
  // The next pointer or key event on a trigger releases it, so hover and
  // ArrowDown open the panel again.
  const suppressedRef = useRef("")
  const onMenuChange = (next) => {
    if (next === "" || next !== suppressedRef.current) setOpenMenu(next)
  }
  const menu = {
    suppress: (value) => { suppressedRef.current = value },
    release: () => { suppressedRef.current = "" },
    close: () => setOpenMenu(""),
  }

  return (
    <header className="pg-topnav" data-scrolled={scrolled}>
      {phone && (
        <NavSheet>{(close) => <SidebarNav route={route} onNavigate={close} />}</NavSheet>
      )}
      <a href="#home" className="pg-logo" data-pg="logo">vanillin</a>

      <NavigationMenu className="pg-topnav-menu" value={openMenu} onValueChange={onMenuChange}>
        <NavigationMenuList>
          <DocsGroupItem group={docsGroups[0]} menu={menu} />
          <NavigationMenuItem value="components">
            <TopNavTrigger value="components" href={`#${Object.keys(categories[0].entries)[0]}`} menu={menu}>
              Components
            </TopNavTrigger>
            <NavigationMenuContent>
              <ul className="pg-menu-list pg-menu-list--grid">
                {categories.map(({ label, desc, entries }) => (
                  <li key={label}>
                    <NavigationMenuLink
                      href={`#${Object.keys(entries)[0]}`}
                      className="pg-menu-link"
                    >
                      <span className="pg-menu-link-title">
                        {label}
                        {Object.keys(entries).some(isComponent) && (
                          <span className="pg-menu-link-count">{Object.keys(entries).filter(isComponent).length}</span>
                        )}
                      </span>
                      <span className="pg-menu-link-desc">{desc}</span>
                    </NavigationMenuLink>
                  </li>
                ))}
              </ul>
            </NavigationMenuContent>
          </NavigationMenuItem>
          <DocsGroupItem group={docsGroups[1]} menu={menu} />
          <DocsGroupItem group={docsGroups[2]} menu={menu} />
        </NavigationMenuList>
        <NavigationMenuViewport />
      </NavigationMenu>

      <div className="pg-topnav-actions">
        <SearchTrigger onClick={onPaletteOpen} />
        <ThemeSheet onRetry={reloadPage} />
        <ModeToggle
          className="pg-theme-toggle"
          isDark={dark}
          onIsDarkChange={setSiteDark}
        />
      </div>
    </header>
  )
}

function NavLinkList({ entries, route, onNavigate }) {
  return (
    <ul className="pg-nav-list">
      {Object.entries(entries).map(([slug, { title, page, video }]) => (
        <li key={slug}>
          {video ? (
            <button
              type="button"
              className="pg-nav-link"
              onClick={(event) => {
                onNavigate?.()
                openDemoVideo(onNavigate ? document.querySelector('[data-pg="nav-trigger"]') : event.currentTarget)
              }}
              data-pg="demo-sidebar-video"
            >
              {title}
            </button>
          ) : (
            <a
              className="pg-nav-link"
              href={`#${slug}`}
              onClick={onNavigate}
              data-active={route === slug}
              data-todo={!page}
            >
              {title}
            </a>
          )}
        </li>
      ))}
    </ul>
  )
}

function SidebarNav({ route, onNavigate }) {
  const [openCats, setOpenCats] = useState(() => {
    const initial = new Set()
    const cat = categoryForSlug(route)
    if (cat) initial.add(cat)
    return initial
  })

  useEffect(() => {
    const cat = categoryForSlug(route)
    if (cat) {
      setOpenCats(prev => {
        if (prev.has(cat)) return prev
        const next = new Set(prev)
        next.add(cat)
        return next
      })
    }
  }, [route])

  const toggleCat = (label) => {
    setOpenCats(prev => {
      const next = new Set(prev)
      if (next.has(label)) next.delete(label)
      else next.add(label)
      return next
    })
  }

  return (
    <nav className="pg-nav" aria-label="Docs navigation">
      <section className="pg-nav-group" aria-label="Get started">
        <div className="pg-nav-label">Get started</div>
        <NavLinkList entries={docsGroups[0].entries} route={route} onNavigate={onNavigate} />
      </section>

      <section className="pg-nav-group" aria-label="Components">
        <div className="pg-nav-label">Components</div>
        {categories.map(({ label, entries }) => {
          const isOpen = openCats.has(label)
          return (
            <div key={label} className="pg-nav-cat" data-open={isOpen}>
              <button
                className="pg-nav-cat-btn"
                onClick={() => toggleCat(label)}
                data-active={route in entries}
                aria-expanded={isOpen}
              >
                {label}
                <svg
                  className="pg-nav-cat-chevron"
                  viewBox="0 0 12 12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M3 4.5 6 7.5 9 4.5" />
                </svg>
              </button>
              <div className="pg-nav-cat-items">
                <NavLinkList entries={entries} route={route} onNavigate={onNavigate} />
              </div>
            </div>
          )
        })}
      </section>

      <section className="pg-nav-group" aria-label="Docs">
        <div className="pg-nav-label">Docs</div>
        <NavLinkList entries={docsGroups[1].entries} route={route} onNavigate={onNavigate} />
      </section>

      <section className="pg-nav-group" aria-label="Demo">
        <div className="pg-nav-label">Demo</div>
        <NavLinkList entries={docsGroups[2].entries} route={route} onNavigate={onNavigate} />
      </section>
    </nav>
  )
}

// The width where site.css hides the sidebar.
const phoneQuery = window.matchMedia("(max-width: 45rem)")

function usePhone() {
  return useSyncExternalStore(
    (listener) => {
      phoneQuery.addEventListener("change", listener)
      return () => phoneQuery.removeEventListener("change", listener)
    },
    () => phoneQuery.matches,
  )
}

const SIDEBAR_MIN = 180
const SIDEBAR_MAX = 400
const SIDEBAR_DEFAULT = 230

function Sidebar({ route }) {
  const [width, setWidth] = useState(() => {
    const stored = Number(localStorage.getItem("pg-sidebar-width"))
    return stored >= SIDEBAR_MIN && stored <= SIDEBAR_MAX ? stored : SIDEBAR_DEFAULT
  })
  const widthRef = useRef(width)

  const startResize = (e) => {
    e.preventDefault()
    const startX = e.clientX
    const startWidth = widthRef.current
    const onMove = (ev) => {
      const next = Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, startWidth + ev.clientX - startX))
      widthRef.current = next
      setWidth(next)
    }
    const onUp = () => {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      document.body.style.removeProperty("cursor")
      document.body.style.removeProperty("user-select")
      localStorage.setItem("pg-sidebar-width", String(widthRef.current))
    }
    document.body.style.cursor = "col-resize"
    document.body.style.userSelect = "none"
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
  }

  return (
    <aside className="pg-sidebar" style={{ width }}>
      <SidebarNav route={route} />
      <div
        className="pg-sidebar-handle"
        onPointerDown={startResize}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize sidebar"
        data-pg="sidebar-handle"
      />
    </aside>
  )
}

function PageBreadcrumb({ route }) {
  if (route === "home" || route === "console" || route === "order") return null

  const inDocs = route in docs
  const category = !inDocs ? categoryForSlug(route) : null
  const entry = docs[route] ?? registry[route]

  return (
    <Breadcrumb className="pg-breadcrumb">
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink href="#home">Home</BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        {inDocs ? (
          <BreadcrumbItem>
            <BreadcrumbPage>{entry?.title ?? route}</BreadcrumbPage>
          </BreadcrumbItem>
        ) : (
          <>
            <BreadcrumbItem>
              <BreadcrumbLink href={`#${Object.keys(registry)[0]}`}>Components</BreadcrumbLink>
            </BreadcrumbItem>
            {category && (
              <>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbLink href={`#${Object.keys(categories.find(c => c.label === category)?.entries ?? {})[0]}`}>
                    {category}
                  </BreadcrumbLink>
                </BreadcrumbItem>
              </>
            )}
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{entry?.title ?? route}</BreadcrumbPage>
            </BreadcrumbItem>
          </>
        )}
      </BreadcrumbList>
    </Breadcrumb>
  )
}

const PAGES = [docsGroups[0], ...categories, docsGroups[1]].flatMap(({ entries }) => Object.entries(entries))

function PageNav({ route }) {
  const index = PAGES.findIndex(([slug]) => slug === route)
  const [prev, next] = [PAGES[index - 1], PAGES[index + 1]]
  return (
    <nav className="pg-page-nav" aria-label="Previous and next page">
      {prev && (
        <Button as="a" variant="outline" href={`#${prev[0]}`} aria-label={`Previous: ${prev[1].title}`} data-pg="page-prev">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
          {prev[1].title}
        </Button>
      )}
      {next && (
        <Button as="a" variant="outline" href={`#${next[0]}`} aria-label={`Next: ${next[1].title}`} data-pg="page-next">
          {next[1].title}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
        </Button>
      )}
    </nav>
  )
}

export function App() {
  const route = useHashRoute()
  const dark = useSiteDark()
  const entry = docs[route] ?? registry[route]
  const [paletteOpen, setPaletteOpen] = useState(false)

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setPaletteOpen((v) => !v)
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [])

  // The window is the scroll container now (sticky topnav needs it) — hash
  // routing alone never resets it between pages. An overlay that navigates
  // still holds the scroll lock here, and puts the old offset back on release.
  useEffect(() => {
    window.scrollTo(0, 0)
    const { body } = document
    if (body.style.position !== "fixed") return
    const observer = new MutationObserver(() => {
      if (body.style.position === "fixed") return
      observer.disconnect()
      window.scrollTo(0, 0)
    })
    observer.observe(body, { attributes: true, attributeFilter: ["style"] })
    return () => observer.disconnect()
  }, [route])

  const isHome = route === "home"
  const isConsole = route === "console"
  const isOrder = route === "order"
  const fullBleed = isHome || isConsole || isOrder

  return (
    <div className="pg">
      <TopNav route={route} dark={dark} onPaletteOpen={() => setPaletteOpen(true)} />
      <div className="pg-body">
        {!fullBleed && <Sidebar route={route} />}
        <main
          className={
            isConsole ? "pg-main pg-main--console"
            : isOrder ? "pg-main pg-main--order"
            : isHome ? "pg-main pg-main--home"
            : "pg-main"
          }
        >
          <PageBreadcrumb route={route} />
          <ErrorBoundary resetKey={route} onRetry={reloadPage}>
            {isHome ? (
              <Suspense fallback={null}>
                <HomePage />
              </Suspense>
            ) : isConsole ? (
              <Suspense fallback={null}>
                <ConsolePage />
              </Suspense>
            ) : isOrder ? (
              <Suspense fallback={null}>
                <OrderPage />
              </Suspense>
            ) : entry?.page ? (
              <Suspense fallback={null}>
                <entry.page />
                <PageNav route={route} />
              </Suspense>
            ) : (
              <p>Not built yet.</p>
            )}
          </ErrorBoundary>
        </main>
        {!fullBleed && <TableOfContents route={route} />}
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      <DemoVideoDialog />
    </div>
  )
}

const HomePage = lazy(() => import("./pages/home.jsx"))
const ConsolePage = lazy(() => import("./showcase/console/index.jsx"))
const OrderPage = lazy(() => import("./showcase/order/index.jsx"))
fix(density): buttons stay as wide as their text

Inside `<Density>` or `data-density`, a full flex row no longer shrinks a button, tab, accordion trigger, menubar trigger, navigation menu trigger, select trigger, stepper step or data table sort button below its label. A density mode also leaves a component's own `min-width` in place, so a toggle keeps its full size. Checkboxes, radios and small icon buttons still get the 24px minimum width.

A `Sidebar` with `collapsible="none"` now fills the height of its `SidebarProvider`.

On the docs site, the sidebar page's feature previews show their sidebars, the density page's cards sit side by side with their rows inside them, the button, tabs, table and density pages' custom scale demos take effect, the progress and slider pages drop a density demo that never did anything, and the form page's Default and Schema Validation previews hold working forms.

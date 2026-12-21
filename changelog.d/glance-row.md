feat(glance-row): tabbed views that hold height

`ui/glance-row` shows one of several views under underline tabs. It keeps the tallest height drawn at the current width, remembers the tab under `storageKey`, offers a shared range group that falls back to the nearest wider range a view can draw, and puts each view's actions and `PanelTools` on the tab line. `ui/panel` now exports `PanelSlot`, the context `PanelTools` reads.

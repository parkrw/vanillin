docs: v1 covers only public exports

`docs/COMPAT.md` lists the exports that are internal to the kit, such as the chart's `useChart` and the dialog's `useDialog`, and any release may rename or remove those. Every other export name of `ui/` and `lib/` is now recorded in the inventory, so CI fails when one is renamed or removed without a recorded breaking change.

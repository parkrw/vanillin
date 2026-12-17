feat(error-boundary): catch render errors, retry

`ui/error-boundary` replaces a child that throws with a panel and a Try again button that can await a refetch first. The panel says only that an unexpected error occurred; pass `describe={(error) => error.message}` to show the thrown text. Under `rsc`, `van add` now gives a class component a `"use client"` directive.

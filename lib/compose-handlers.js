export function composeHandlers(theirs, ours, { always = false } = {}) {
  if (!theirs) return ours
  return (event) => {
    const before = event.defaultPrevented
    theirs(event)
    if (always || before || !event.defaultPrevented) ours(event)
  }
}

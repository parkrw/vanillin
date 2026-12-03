fix(toast): screen readers hear every toast

Live regions mount before the first toast, `toast.error()` announces assertively, the queue is capped, and timers no longer poll.

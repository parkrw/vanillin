fix(calendar): one tab stop across several months

With several months shown, an outside day whose date also appears in its own month drops `data-day-key` and is no longer a tab stop, so focus by key lands in that month.

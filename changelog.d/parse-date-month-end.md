fix(parse-date): months clamp to the last day

"in 1 month" from January 31 gives February 28 (or 29), and "1 month ago" from March 31 gives the last day of February, where both used to overflow into March.

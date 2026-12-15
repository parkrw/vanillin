fix(parse-date): th-TH years and en-GB Sep

In th-TH every typed form reads a four-digit year as Buddhist-era, so an impossible date such as 29 ก.พ. 2568 returns null where it used to read as Feb 29 2568. A month's three-letter stem reads when the locale writes a longer abbreviation and no other month shares it, so en-GB reads Sep as well as Sept.

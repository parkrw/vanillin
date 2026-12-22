fix(lib): costs use their currency's decimals

Breaking: `parseDate` returns `{ date }` or `null`, without the `confidence` field. It was always `"exact"`, so drop any check of it.

`Cost` and `formatCost` show as many decimals as the currency has, so yen shows none and Kuwaiti dinar three, where both showed two. An amount under the currency's smallest unit still gets extra digits.

A `SankeyChart` column with too many nodes for its height draws them all. The gaps between nodes now take at most half the height, where they could take all of it and leave nothing to draw.

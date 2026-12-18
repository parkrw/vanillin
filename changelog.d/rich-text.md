feat(rich-text): safe reader for formatted text

`ui/rich-text` renders a small Markdown dialect as React elements: bold, italic, underline, strike, code, links, lists, checklists and quotes. Text without `format="md"` shows exactly as stored. `lib/rich-text.js` holds `parseRichText`, `writeRichText`, `plainText` and `richTextHref`; only `http:`, `https:` and `mailto:` addresses become links.

import { Bubble, BubbleContent } from "../../ui/bubble/bubble.jsx"
import { RichText } from "../../ui/rich-text/rich-text.jsx"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ui/table/table.jsx"
import "../../ui/bubble/bubble.css"
import "../../ui/checkbox/checkbox.css"
import "../../ui/rich-text/rich-text.css"
import "../../ui/table/table.css"
import { ComponentPreview } from "../code-example.jsx"
import { InstallSnippet } from "../install-snippet.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../install-snippet.css"
import "../api-reference.css"

const fill = { inlineSize: "100%" }

const REPLY = `The **older** kernel is still *pinned*, so ++reboot++ rather than ~~reinstall~~.

Run \`dracut -f\` first, then read [the recovery guide](https://example.com/recovery).`

const BLOCKS = `Before the window:
- snapshot the volume
- warn the on-call
3. drain the node
4. patch it
- [x] backups verified
- [ ] failover tested
> Is Sunday still fine?
> Yes, after 22:00.`

const PLAIN = "**not bold**\n\n  - not a list   <b>not markup</b>"

const LINKS = `[guide](https://example.com/a) [mail](mailto:ops@example.com) [run](javascript:alert(1)) [mixed](JaVaScRiPt:alert) [data](data:text/html,x) [path](/settings)`

const RTL = `مرحبا **بالعالم**
- البند الأول
- البند الثاني
12. الخطوة
- [x] تم
> اقتباس`

const DIALECT = [
  ["**bold**", "Bold"],
  ["*italic*", "Italic"],
  ["++underline++", "Underline"],
  ["~~strike~~", "Strike"],
  ["`code`", "Code, with nothing inside it read as a mark"],
  ["[text](https://example.com)", "Link to an http:, https: or mailto: address"],
  ["- item", "Bullet"],
  ["3. item", "Numbered, keeping its own number"],
  ["- [ ] item, - [x] item", "Checklist"],
  ["> line", "Quote"],
  ["\\*", "A backslash keeps the marker after it as typed"],
]

export default function RichTextPage() {
  return (
    <>
      <h2>Rich Text</h2>
      <p>A reader for messages and notes stored in a small Markdown dialect. It renders React elements only, so markup in the text stays text.</p>

      <InstallSnippet slug="rich-text" />

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={`<RichText format="md" text={reply} />`}>
          <RichText data-pg="rt-default" style={fill} format="md" text={REPLY} />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { RichText } from "./ui/rich-text/rich-text"
import "./ui/checkbox/checkbox.css"
import "./ui/rich-text/rich-text.css"

<RichText format="md" text="See **the guide** first." />`}>
          <RichText style={fill} format="md" text="See **the guide** first." />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Lists, checklists and quotes</h3>
        <p>One line is one block. Neighboring lines of one kind join into one list or quote, and a checklist shows its boxes without letting a reader change them.</p>
        <ComponentPreview code={`<RichText format="md" text={\`Before the window:
- snapshot the volume
- warn the on-call
3. drain the node
4. patch it
- [x] backups verified
- [ ] failover tested
> Is Sunday still fine?
> Yes, after 22:00.\`} />`}>
          <RichText data-pg="rt-blocks" style={fill} format="md" text={BLOCKS} />
        </ComponentPreview>
        <ComponentPreview code={`<RichText format="md" text={"9. nine\\n123456789. a long number stays inside"} />`}>
          <RichText data-pg="rt-numbers" style={fill} format="md" text={"9. nine\n123456789. a long number stays inside"} />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Links</h3>
        <p>A web address opens in a new tab with no opener and no referrer. Any address that is not http:, https: or mailto: stays as it was typed.</p>
        <ComponentPreview code={`<RichText format="md" text="[guide](https://example.com/a) [run](javascript:alert(1))" />`}>
          <RichText data-pg="rt-links" style={fill} format="md" text={LINKS} />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Plain text</h3>
        <p>Without <code>format="md"</code> the text shows exactly as stored, with its line breaks and spaces.</p>
        <ComponentPreview code={`<RichText text={message.body} />`}>
          <RichText data-pg="rt-plain" style={fill} text={PLAIN} />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>In a bubble</h3>
        <p>Text, links, code and the quote bar take their color from the surface around them, and a long word breaks to fit.</p>
        <ComponentPreview code={`<Bubble>
  <BubbleContent>
    <RichText format="md" text={message.body} />
  </BubbleContent>
</Bubble>`}>
          <div data-pg="rt-bubble-frame" style={{ inlineSize: 240 }}>
            <Bubble>
              <BubbleContent>
                <RichText
                  data-pg="rt-bubble"
                  format="md"
                  text={"Logs: [bucket](https://example.com/logs) `s3://backups/2026/12/17/nightly-full-export.tar.zst`\n> quoted"}
                />
              </BubbleContent>
            </Bubble>
          </div>
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Right to left</h3>
        <p>Each body takes its direction from its own first letter, so an Arabic message mirrors inside an English page.</p>
        <ComponentPreview code={`<RichText format="md" text={arabic} />`}>
          <RichText data-pg="rt-rtl" style={fill} format="md" text={RTL} />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>The dialect</h3>
        <p>Marks nest. A mark that never closes, closes around nothing or sits between spaces stays as typed. So does an address with parentheses in it, unless they are written as %28 and %29.</p>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Written</TableHead>
              <TableHead>Read as</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {DIALECT.map(([written, read]) => (
              <TableRow key={written}>
                <TableCell><code>{written}</code></TableCell>
                <TableCell>{read}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      <section className="pg-section">
        <h3>Reading and writing without React</h3>
        <p>
          <code>lib/rich-text.js</code> is plain JavaScript, so a server can use it too. <code>writeRichText</code> escapes every marker in the text it is given, and what it writes reads back with the same text, links, code and marks. Spaces at the edge of a mark fall outside it, code that holds a backtick is written as text, and a line break inside a run becomes a space.
        </p>
        <ComponentPreview defaultTab="code" code={`import { parseRichText, plainText, richTextHref, writeRichText } from "./lib/rich-text"

writeRichText([
  { block: "text", runs: [{ text: "Read " }, { text: "this", bold: true, href: "https://example.com" }] },
  { block: "check", checked: true, runs: [{ text: "2 * 3" }] },
])
// Read **[this](https://example.com)**
// - [x] 2 \\* 3

parseRichText("3. ~~old~~")
// [{ block: "numbered", number: 3, children: [{ type: "strike", children: [{ type: "text", text: "old" }] }] }]

plainText("See [the guide](https://example.com)", "md") // See the guide (https://example.com)
richTextHref("javascript:alert(1)")                     // null`}>
          <span>{"parseRichText, plainText, richTextHref, writeRichText"}</span>
        </ComponentPreview>
      </section>

      <ApiReference props={[
        { name: "text", type: "string", description: "The stored body. Null and undefined render an empty box" },
        { name: "format", type: '"md"', description: "Reads the text as the dialect. With any other value, or none, the text shows as stored" },
        { name: "dir", type: "string", default: '"auto"', description: "Reading direction. Auto follows the first letter with a direction" },
        { name: "className", type: "string", description: "Additional CSS classes on the root" },
      ]} />

      <ApiReference title="lib/rich-text.js" props={[
        { name: "parseRichText", type: "(text) → Line[]", description: "One entry per line: block (text, bullet, numbered, check or quote), number or checked where it applies, and children, the inline nodes" },
        { name: "writeRichText", type: "(lines) → string", description: "Lines of { block, number?, checked?, runs }, each run { text, bold?, italic?, underline?, strike?, code?, href? }" },
        { name: "plainText", type: "(text, format) → string", description: "The words without their marks, with each line's list or quote prefix and each link's address unless its text already says it. With any format but md, the text as stored" },
        { name: "richTextHref", type: "(href) → string | null", description: "The address made safe to store and link, or null when it is malformed or not http:, https: or mailto:" },
        { name: "RICH_TEXT_FORMAT", type: "string", description: "The format name, md" },
      ]} />
    </>
  )
}

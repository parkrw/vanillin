import { CodeBlock } from "../../code-example.jsx"
import "../../code-example.css"

const RULES = `## UI components (vanillin)

- UI components are source files in this repo, under the \`paths.ui\` directory in \`van.config.json\` (\`ui\` when unset): \`<slug>/<slug>.jsx\` and \`<slug>/<slug>.css\`. Import both; a few components have only one of the two.
- Read a component's \`.jsx\` for its exports and props before using it.
- For a component the project lacks, run \`npx --no van list\`, then \`npx --no van add <slug>\`. Never write one from memory or add a UI package.
- Style with plain CSS: the tokens in \`globals.css\` (\`var(--primary)\`, \`var(--radius)\`), each part's class (\`.accordion-trigger\`) and its state attributes (\`data-state\`, \`data-disabled\`). A Tailwind utility on a kit component loses to the component's class.
- \`as\` replaces \`asChild\`: \`<CollapsibleTrigger as={Button}>\`.
- Editing a copied component is fine; \`npx --no van diff\` lists the edits.
- Theme changes go in \`van.config.json\`, then \`npx --no van build\`. Never edit \`van.css\` or any \`.van.json\`.`

export default function AgentsPage() {
  return (
    <>
      <h2>Agents</h2>

      <p>
        Vanillin's components are files in your project, so an AI agent reads
        and edits them like the rest of your code. This page covers
        what the agent can rely on and what to tell it.
      </p>

      <h3>What the agent can rely on</h3>

      <ul>
        <li>
          <strong>The implementation is local</strong>:{" "}
          <code>ui/button/button.jsx</code> and <code>button.css</code> are
          the whole component. Its props, parts and states are in those two
          files, at the version your project runs.
        </li>
        <li>
          <strong>The names are familiar</strong>: subcomponents are named
          as in shadcn/ui (<code>DialogTrigger</code>,{" "}
          <code>TabsContent</code>) and so are the tokens
          (<code>--primary</code>, <code>--radius</code>), so what a model
          knows of that API carries over. The <code>as</code> prop stands in
          for <code>asChild</code>.
        </li>
        <li>
          <strong>Styling is greppable</strong>: every part has a stable class
          (<code>.accordion-trigger</code>), and state sits in data
          attributes such as <code>data-state</code>. A search for the class lands in the
          component's CSS file, and in <code>forced-colors.css</code> when
          the part has a high-contrast rule.
        </li>
        <li>
          <strong>The CLI runs unattended</strong>: commands take names,
          never prompt, and exit 1 on a skipped component, a conflict or a
          failure.
          See <a href="#cli">CLI</a>.
        </li>
        <li>
          <strong>Its edits are tracked</strong>: a <code>.van.json</code>{" "}
          beside each component records a hash of every file as
          copied. <code>van add</code> skips a component with an edited
          file, and <code>van update</code> merges kit changes into it.
          See <a href="#contracts">Component contracts</a>.
        </li>
        <li>
          <strong>The theme is one validated file</strong>:{" "}
          <code>van.config.json</code> points at the{" "}
          <code>van.schema.json</code> that <code>van init</code> writes,
          and <code>van build</code> names every value it rejects:
        </li>
      </ul>

      <CodeBlock language="bash" code={`$ npx --no van build
error Config validation failed:
  - unknown theme key "bogus"
  - theme.radius must be a string or an object`} />

      <h3>Tell the agent</h3>

      <p>
        Paste this into the file your agent reads for project rules, such
        as <code>AGENTS.md</code> or <code>CLAUDE.md</code>. It can also
        live in your docs folder, as <code>docs/vanillin.md</code> say,
        with a line in <code>AGENTS.md</code> pointing to it. The kit's
        README carries the same block.
      </p>

      <CodeBlock language="markdown" code={RULES} />

      <p>
        <code>npx --no</code> runs the <code>van</code> your project
        installed and fails when there is none; plain{" "}
        <code>npx van</code> would download the unrelated <code>van</code>{" "}
        package from npm.
        The last rule covers two generated files:{" "}
        <code>van build</code> rewrites <code>van.css</code> from the
        config, and <code>.van.json</code> is the record that{" "}
        <code>add</code>, <code>diff</code> and <code>update</code> compare
        your files against.
      </p>

      <p>
        An install also puts the kit's README
        at <code>node_modules/vanillin/README.md</code>,
        and <code>npx --no van</code> with no command prints every
        command and flag, so the agent needs no network for either.
      </p>

      <h3>After a session</h3>

      <p>
        <code>van diff</code> lists every kit file the agent edited and
        exits 1 when any differs, in a terminal or as a CI check. Kit
        releases still reach those components: <code>van update</code>{" "}
        merges them, and leaves conflict markers where both sides changed
        the same lines.
      </p>

      <CodeBlock language="bash" code={`$ npx --no van diff
button (installed from v0.1.0)
  button.css — edited locally

1 file differs`} />
    </>
  )
}

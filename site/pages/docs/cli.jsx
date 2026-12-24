import { CodeBlock } from "../../code-example.jsx"
import "../../code-example.css"

export default function CliPage() {
  return (
    <>
      <h2>CLI</h2>

      <p>
        <code>van</code> copies components into your project. It resolves
        dependencies, writes files, and stops; nothing is imported from
        vanillin at runtime. Node 18.17 or newer, stdlib only, no dependencies.
      </p>

      <CodeBlock language="bash" code="van <command> [options]" />

      <p>
        <code>van</code> runs from a clone of the kit;{" "}
        <a href="#installation">Installation</a> has the one line that
        clones it and links the command. Without the link,{" "}
        <code>node ~/vanillin/bin/van.mjs &lt;command&gt;</code> works
        the same. A teammate or a CI job that runs <code>van</code> needs
        its own clone, with the same commit checked out.
      </p>

      <h3>init</h3>

      <p>
        Scaffold <code>van.config.json</code> and the base stylesheets.
        Detects your framework from <code>package.json</code> and
        resolves path aliases from <code>tsconfig.json</code> /{" "}
        <code>jsconfig.json</code>. Warns when <code>package.json</code>{" "}
        asks for React 18 or older, such as <code>^18.3.0</code>; a range
        with a <code>&lt;</code> or <code>&gt;</code> is not checked. An
        existing <code>components.json</code> from shadcn is honored: its{" "}
        <code>ui</code> alias, or <code>components</code> without one,
        places the components, and <code>lib/</code> always goes beside
        them. An alias that does not resolve is named in the output and
        skipped. A path outside the project, as in a monorepo app whose components live in another
        package, stops <code>init</code> before it writes anything.
      </p>

      <CodeBlock language="bash" code="van init" />

      <p>
        Writes <code>van.config.json</code> with detected{" "}
        <code>framework</code>, <code>rsc</code>, and{" "}
        <code>paths</code>. Copies <code>globals.css</code>,{" "}
        <code>defaults.css</code>, <code>forced-colors.css</code>, and{" "}
        <code>typeset.css</code> into your styles directory. Generates an
        initial <code>van.css</code> from the config.
      </p>

      <p>
        A <code>globals.css</code> of your own in that directory is never
        overwritten, not even with <code>--overwrite</code>: the kit's
        stylesheets and <code>van.css</code> go into a <code>van/</code>{" "}
        folder beside it. A <code>van.css</code> that <code>van</code> did
        not generate stops <code>init</code> before it writes anything.
      </p>

      <p>
        Under React Server Components (Next App Router), components
        that call hooks, handle events or are classes get
        a <code>"use client"</code> directive injected automatically. The kit's own files carry none, so
        bundlers that don't need the directive never see it.
      </p>

      <h3>add</h3>

      <p>
        Copy one or more components, or <code>lib/</code> files, and their
        transitive dependencies. Names are validated against the registry;
        unknown names fail immediately. <code>add</code> needs
        the <code>van.config.json</code> that <code>van init</code> writes, which
        says where files go and whether they get
        a <code>"use client"</code> directive.
      </p>

      <CodeBlock language="bash" code={`van add button dialog card
# every component not yet installed
van add --all
# print what would be written, write nothing
van add --dry-run`} />

      <p>
        Run bare <code>van add</code> in a terminal for an interactive
        picker: arrow keys to move, space to toggle, <code>a</code>{" "}
        to select all, enter to confirm, <code>q</code> to cancel.
      </p>

      <p>
        <code>--all</code> makes the same choice without the picker, so it
        also works in a script or a CI job with no terminal to draw one. It
        takes no slugs, and covers only what you are missing unless you add{" "}
        <code>--overwrite</code>, which brings installed components down
        again as well.
      </p>

      <p>
        A name with its extension is a <code>lib/</code> file, for one you
        import yourself. The <code>lib/</code> files it imports come with it,
        and one call can name both kinds. A name without an extension is
        always a component.
      </p>

      <CodeBlock language="bash" code="van add schema.js use-form.js" />

      <p>
        <code>lib/.van.json</code> lists these files
        under <code>added</code>, and <code>diff</code> and{" "}
        <code>update</code> with no names cover them and what they import. To
        drop one, delete it: <code>update</code> brings it back only when
        another installed file imports it. In a project with no component, they
        leave <code>styles/</code> out until <code>van init</code> has put the
        kit's stylesheets there.
      </p>

      <p>
        Each component gets a <code>.van.json</code> sidecar recording
        hashes of the files that were written. If a file has been edited
        since it was copied, <code>add</code> refuses to overwrite it:
        one edited file skips that entire component (a partial update
        would straddle two kit versions), while the rest of the batch
        still lands. Use <code>--overwrite</code> to force. Line endings
        are not edits: a file git checked out with CRLF still matches.
      </p>

      <p>
        <code>add</code> stops before writing anything when{" "}
        <code>paths.lib</code> is not beside <code>paths.ui</code>, since
        copied components import <code>../../lib/</code>. When a write
        fails, a new component it had not finished is removed, so running
        the same command again completes the job.
      </p>

      <p>
        If a sidecar cannot be read, for example because a git merge left
        conflict markers in it, every command stops before writing
        anything and names the file.
      </p>

      <h3>diff</h3>

      <p>
        Compare installed components, and <code>lib/</code> files added by
        name, against the kit. Reports which files you edited, which the
        kit changed since you copied them, and which are both. Exits
        non-zero when anything differs, so it works as a CI drift check.
      </p>

      <CodeBlock language="bash" code={`# everything installed
van diff
# one component and its dependencies
van diff button
# include unchanged files in output
van diff --all`} />

      <p>
        File states: <strong>edited locally</strong> (your file
        differs from the recorded hash, line endings aside), <strong>upstream changed</strong> (kit moved
        on, you haven't touched it), <strong>diverged</strong> (both
        sides changed), <strong>removed upstream</strong> (the kit no
        longer ships the file), <strong>new upstream file</strong> (the
        kit added it), <strong>current</strong> (matches the kit). A
        component that an installed one newly requires is listed as
        missing. A component the kit no longer ships is reported by name
        and left as is; a deprecated one is reported with its note.
      </p>

      <h3>update</h3>

      <p>
        Merge upstream changes into installed components. Unmodified
        files are overwritten directly and new kit files are added. A
        file the kit removed is deleted if you never edited it, and kept
        if you did. Files where both sides changed go through a 3-way
        merge using <code>git merge-file</code>: clean merges land
        automatically, conflicts get markers for you to resolve.
      </p>

      <p>
        A <code>lib/</code> file is never merged. One you never edited is
        replaced when the kit changes it. One that both sides changed is
        reported as a conflict and kept until you
        pass <code>--overwrite</code>, which does not save your side. One the
        kit removed stays where it is.
      </p>

      <p>
        A component that an installed one newly requires is installed
        first, with its own dependencies. Naming a component also updates
        the dependencies <code>van</code> installed for it. If an install fails, the component that
        needs it is left as it was and the next run tries again. Their{" "}
        <code>lib/</code> files follow: naming a component covers the{" "}
        <code>lib/</code> files its installed dependencies need, here and
        in <code>diff</code>. A dependency you deleted stays deleted,
        and a folder of the same name with no <code>.van.json</code> is
        yours, so it is left alone.
      </p>

      <p>
        When files a run would write came from a newer kit than the one you
        are running, by their <code>.van.json</code>, <code>add</code> and{" "}
        <code>update</code> stop before writing anything. Update the kit
        first. To go back to the older kit instead, pass{" "}
        <code>--overwrite</code>, which can also replace files you edited.{" "}
        <code>lib/</code> keeps one version for all its files: after you go
        back for one component only, a kit that is still older than the rest
        of <code>lib/</code> stops too.
      </p>

      <p>
        A merge needs the copy you were given as its base, and{" "}
        <code>.van.json</code> records its hash. <code>van update</code>{" "}
        looks for that copy in your clone first, in every commit that
        changed the file. When none matches, for diverged files only it then fetches
        the release's copy from <code>raw.githubusercontent.com</code>, in
        the repo the sidecar's <code>source</code> names, with a 10 second
        timeout and one retry. A copy that does not match the recorded
        hash is never used. When no copy matches, or GitHub cannot be
        reached, the file is left as it is and reported with the cause;
        run again later, or pass <code>--overwrite</code> to take the
        kit's copy.
      </p>

      <p>
        Before writing a conflicted file, <code>van update</code> saves
        your copy beside it as <code>.orig</code> (then <code>.orig.1</code>,
        and so on; a backup is never overwritten). While a file still holds
        markers next to its backup, every run reports it as an unresolved
        conflict and leaves it alone. Resolve the markers, then delete the
        backup. A failure on one file is reported and the rest still land;
        the command exits 1 when any file failed or is left in conflict.
      </p>

      <CodeBlock language="bash" code={`# everything installed
van update
# one component and its dependencies
van update button
# take the kit copy where both sides changed
van update --overwrite`} />

      <p>
        <code>--overwrite</code> replaces a file that both you and the kit
        changed instead of merging it, and your side is not saved. A file
        left in conflict is replaced too, and its <code>.orig</code> stays. It
        also replaces a <code>lib/</code> or <code>styles/</code> file that
        differs from the kit's with no recorded hash. A file only you edited
        is kept. To reset a component you edited, run{" "}
        <code>van add &lt;slug&gt; --overwrite</code>, which also resets the
        components and <code>lib/</code> files it depends on.
      </p>

      <h3>build</h3>

      <p>
        Regenerate <code>van.css</code>{" "}
        from <code>van.config.json</code>. Run this after editing the
        config. The whole file is replaced, so <code>build</code> refuses
        when <code>paths.css</code> names a file that does not start with the
        line <code>van</code> writes at the top. Rules you add below that
        line are lost.
      </p>

      <CodeBlock language="bash" code="van build" />

      <p>
        See <a href="#configuration">Configuration</a> for the full
        config reference.
      </p>

      <h3>list</h3>

      <p>
        Print every component in the registry, marking installed ones
        with a checkmark. Shows dependency information for each.
      </p>

      <CodeBlock language="bash" code="van list" />

      <h3>Without a terminal</h3>

      <p>
        Every command runs unattended: in a script, a CI job or an agent's
        shell. Nothing prompts. Bare <code>van add</code> draws its
        picker only in a terminal, and fails anywhere else.
      </p>

      <ul>
        <li>
          A command exits 1 on an unknown command, flag or component, a
          flag or name the command does not use, a{" "}
          <code>--cwd</code> directory that does not exist, an
          invalid <code>van.config.json</code>, an <code>add</code> or{" "}
          <code>build</code> without one, an <code>add</code> that
          skipped a file you edited, an <code>add</code> or{" "}
          <code>update</code> over files from a newer kit, an{" "}
          <code>update</code> that left a conflict or a failure, and a{" "}
          <code>diff</code> that found a difference. <code>update</code> still exits 0 past a component
          file it leaves alone, one you deleted or one its{" "}
          <code>.van.json</code> does not record. It names each on stdout and
          counts them at the end.
          A <code>lib/</code> or <code>styles/</code> file that differs with
          no record counts as a conflict.
        </li>
        <li>
          <code>--dry-run</code> prints the files <code>add</code> or{" "}
          <code>update</code> would write and writes none.
        </li>
        <li>
          A command that fails says why on stderr. Color is off when
          stdout is not a terminal or <code>NO_COLOR</code> is set.{" "}
          <code>--silent</code> drops stdout, where <code>update</code> lists
          each file it skipped or failed on, and keeps stderr.
        </li>
      </ul>

      <p>
        Run <code>van</code> in the directory that
        holds <code>van.config.json</code>, or point <code>--cwd</code> at it.
        Below that directory every command but <code>init</code> stops and
        names it.
      </p>

      <h3>Global flags</h3>

      <ul>
        <li><code>--cwd &lt;dir&gt;</code>: run against a different directory</li>
        <li><code>--all</code>: every component (add); include unchanged files (diff)</li>
        <li><code>--dry-run</code>: print what would be written, write nothing (add, update)</li>
        <li>
          <code>--overwrite</code>: replace files you have edited (add);
          replace files that both you and the kit changed, and{" "}
          <code>lib/</code> and <code>styles/</code> files that differ with no
          recorded hash (update); go on over files from a newer kit (add,
          update); replace <code>van.config.json</code> and the kit's
          stylesheets (init)
        </li>
        <li><code>--silent</code>: suppress non-error output</li>
        <li><code>--no-color</code>: disable ANSI colour</li>
        <li><code>--help</code>, <code>--version</code>: print the usage, or the kit's version</li>
      </ul>
    </>
  )
}

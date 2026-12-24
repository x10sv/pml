# Change Log

All notable changes to the "pml" extension will be documented in this file.

## [Unreleased]

- E3D `layout form` is recognised like `setup form` (PDMS, still valid): Outline, folding, indentation while typing and formatting now work in E3D forms, where the closing `exit` used to be treated as stray. The `pmlform` and `pmlformg` snippets now write `layout form`, without `VarChars` (the E3D default) (#51).
- Formatter: **Format Document** (Shift+Alt+F) and **Format Selection** re-indent PML by its blocks, using your tab or space settings. Only leading whitespace changes; `($ … $)` comment contents and `$P` lines are kept as written. Setting `pml.format.keywordCase` (`preserve`, `lower`, `upper`) can also change the case of keywords outside strings and comments (#11).
- Pasted PML is re-indented automatically (`editor.formatOnPaste` is on by default for PML files).
- Opening a PML file whose indentation doesn't follow its blocks offers to format it: **Format**, **Not now** or **Don't ask again** (setting `pml.format.offerOnOpen`). Nothing changes unless you choose Format.
- To format on every save, add `"[pml]": { "editor.formatOnSave": true }` to your settings.
- Indentation while typing: Enter after a line that opens a block (`define`, `setup form`, `frame`, `if`, `elseif`, `else`, `do`, `handle`, `elsehandle`) indents the next line, and typing `endmethod`, `endfunction`, `endobject`, `exit`, `endif`, `enddo`, `endhandle`, `else`, `elseif` or `elsehandle` moves the line back. Works in any case.
- Folding follows PML blocks instead of indentation: `define` … `endmethod`/`endfunction`/`endobject`, `setup form` and `frame` … `exit`, `if`, `do` and `handle` blocks (each `elseif`, `else` and `elsehandle` branch on its own), `($ … $)` comments, runs of `--` comment lines, and `-- #region` … `-- #endregion`. The closing line stays visible when folded.
- The Outline is now a tree: objects show their members and methods; forms show their frames, gadgets, members and methods, with frames nested. Names no longer include parameter text, which is shown as detail instead, and each entry covers its whole block (#30).
- A method picked after `!this.` inserts the call, such as `rename()` with the cursor between the brackets, instead of its parameter declarations (#30).
- No keyword, variable or method suggestions inside comments (`--`, `$*`, `($ ... $)`). Inside strings, only `!this.` methods are suggested, for callbacks such as `|!this.apply()|` (#29).
- Variable completions now come from the file being edited and follow your edits. Before, they were read once from whichever file was active at startup, and failed completely when none was (#26).
- Methods of the current object or form are suggested after `!this.` (any case), and no longer appear everywhere else (#27).
- Requires VS Code 1.85 or later.
- The extension is now bundled into a single file, so the installed package is smaller.
- Development: TypeScript 5, ESLint instead of tslint, esbuild bundling, extension tests with `@vscode/test-cli`, and GitHub Actions CI (#32).

## [0.2.0]

- Bump `eslint-utils` from 1.3.1 to 1.4.2
- Added `Go to symbol` functionality, to navigate between methods in an opened file.

## [0.1.14]

- Extended support for `.mac` file extension.
- Minor changes to syntax highlighting.

## [0.1.13]

- Updated dependency requirement for `tar` to `">=4.4.2"` in order to fix potential security issue described [here](https://nvd.nist.gov/vuln/detail/CVE-2018-20834).
- Updated dependency requirement for `lodash` to `4.17.14` from to `4.17.11` to address a potential security issue.
- Updated dependency requirement for `diff` to `"3.5.0"` in order to fix potential security issue.
- Updated dependency requirement for `querystringify` to `"2.1.1"` in order to fix potential security issue.

## [0.1.12]

- Updated vscode requirement to `"vscode": "^1.21.1"`

## [0.1.11]

- Syntax highlight updates.
- `!!alert` Snippet added

## [0.1.10]

- Extended support for `.pmlcmd` files.
- Minor syntax highlight adjustments.

## [0.1.9]

- Quick fix (semicolon removed)

## [0.1.8]

- Updated comments in snippets
- Fixed `Uglifier` to skip the `!this` variable

## [0.1.7]

- Minor changes

## [0.1.6]

- Fixed problems in syntax highlighter
- Added basic code completion logic

## [0.1.5]

- Added basic functionality to "uglify" and encrypt PML files using the "trivial encryption" (for testing purposes).

## [0.1.4]

- Several fixes in `pmlformg` snippet.
- Added new snippet `pmlbut` to add a button inside a pml form

## [0.1.3]

- Added new snippet `pmlobj` : used to create the scaffolding for a new pml object

## [0.1.2]

- Minor Changes

## [0.1.1]

- Added new snippet `pmlformg` : used to create a new pml form which uses a .NetControl Grid
- Minor changes to syntax highlighter

## [0.1.0]

- Initial release of the `pml` VSCode extension

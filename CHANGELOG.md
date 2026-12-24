# Change Log

All notable changes to the "pml" extension will be documented in this file.

## [Unreleased]

- New PML files start filled in: creating an empty `.pmlfrm`, `.pmlobj` or `.pmlfnc` file adds a header and the skeleton named after the file (`layout form !!name … exit` with its constructor, `define object` with its constructor, `define function`). Other PML files get the header. Tab moves through the description and the placeholders; Ctrl+Z removes it all. Setting `pml.newFile.template` turns this off (#53).
- File header in the style of AVEVA's PMLLIB files: copyright, file, type, author, date and description. Settings `pml.header.company` and `pml.header.author` (default: your Windows user name). A team can use its own header with `.vscode/pml-header.txt` in the workspace folder and the fields `${author}`, `${company}`, `${file}`, `${type}`, `${date}`, `${year}`, `${description}`. Type `header` or run **PML: Insert Header** to add it to an existing file; **PML: Insert File Template** fills an empty one.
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

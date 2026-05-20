# Smart Folder Export

An Eagle plugin for exporting Smart Folders into regular system folders while preserving the Smart Folder hierarchy.

## What it does

- Loads Smart Folders from the current Eagle library.
- Lets you choose which Smart Folder hierarchy to export.
- Recreates the selected hierarchy as standard folders on macOS or Windows.
- Exports each Eagle item once, choosing the deepest matching Smart Folder when filters overlap.
- Handles duplicate filenames and filesystem-unsafe characters.

## Requirements

- Eagle 4.0 build22 or later.
- A local export destination on macOS or Windows.

## Development

Open this folder as an Eagle plugin during development. The plugin entrypoint is `index.html`; the export logic lives in `js/plugin.js`.

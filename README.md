# Mind Map Builder

A custom page module for Notes that lets you build and organise mind maps alongside your notes.

## Features

- Multiple mind maps, saved to your Notes module storage
- Add child and sibling ideas
- Drag nodes to arrange the canvas
- Create cross-links between any two nodes
- Edit titles, notes and node colours
- Undo and redo
- Pan and zoom, with fit-to-map
- Export as PNG or copy an editable JSON backup
- Responsive layout for desktop and mobile

## Install

1. Clone or download this repository.
2. From the Notes-frontend repository, run the module packer:

   `node module-sdk/pack.mjs /path/to/cloud-notepad-mindmap-builder`

3. In Notes, open **Admin → Features → Install module** and upload the generated ZIP.
4. Enable **Mind Map Builder** in **Settings → Features**.

The module uses the Notes module SDK provided by the host and requests only the `storage` permission. Maps are stored per user through the host's module storage API.

## Use

- Select a map in the left sidebar.
- Select a node, then use **＋ Child** or **＋ Sibling**.
- Double-click a node to edit its title and notes.
- Select two nodes while holding Shift, then choose **Link** to add a cross-link.
- Drag the background to pan and use the mouse wheel or zoom controls to zoom.
- Use **Export** to save a PNG snapshot or JSON backup.

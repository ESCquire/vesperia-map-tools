# Vesperia Map Tools

See what is still missing in your save of **Tales of Vesperia: Definitive Edition** (PC).

### ▶ [Dog Map Viewer](https://escquire.github.io/vesperia-map-tools/dogmap-viewer.html)

Which of the 75 field areas belong to Repede, which to Little Wolf, which are still unmarked, and where the quest goes on. Also shows places, the
party, Myorzo and the parts of the map you have not explored yet.

### ▶ [Save Point Viewer](https://escquire.github.io/vesperia-map-tools/savepoint-viewer.html)

Which of the 89 save points for the achievement "Back Up Plan" you have used, where the others are, and which of them can
be missed. What can still be missed comes first, what is gone is marked. No spoilers: whatever comes later stays hidden
until you ask for it.

### ▶ [Monster Book Viewer](https://escquire.github.io/vesperia-map-tools/monsterbook-viewer.html)

Which of the 481 monsters for the achievement "Monster Nerd" you still have to examine with a Magic Lens, and where they
live. What can still be missed comes first, what is gone
is marked, and so is what Nam Cobanda Isle offers again. Weather and time
of day are marked where a monster needs them, and can be used as a filter. Select a
monster to see what it drops, or search for an item to find everyone who has it. Click a place to see only its monsters, or limit everything to the 11 Giganto Monsters. Places you have not
discovered and fights that would give away the story stay hidden until you ask for them.

All of them run directly in the browser and are available in the 11 languages of the game. There is also a
[guide on Steam](https://steamcommunity.com/sharedfiles/filedetails/?id=3867430264) with screenshots, where you can leave comments.

## How to use them

1. Open one of the tools in a current Edge, Chrome or Firefox on your PC.
2. Drop one or more save files on the page. You find them in your Steam folder under
   `userdata\<your Steam ID>\738540\remote`. The files are numbered from 0, the game counts from 1: `TLSaveData0_00` is
   save 1.
3. If you like, add the illustrated world map and the monster portraits from your own copy of the game: in Steam, right-click the game, then
   *Manage* and *Browse local files*, and choose `Data64\UI.svo` on the page. The browser reads only a small part of
   this large file and remembers the pictures for your next visit.

**Your files stay on your computer.** Nothing is uploaded, and the pages are not even allowed to connect to other
servers. To use them offline, save a page with Ctrl+S.

## Known limits

- Only saves of the PC version can be read.
- Which monsters can be missed is worked out from the game files and guides.
- The Heracles is not shown while it is under way in the story.

## Development

You need Node.js 22 or newer, there is nothing to install.

```
npm run build          # writes the finished pages to dist/
npm test               # parser, data and texts
npm run test:browser   # all pages in a headless Edge or Chrome
```

| Folder | Content |
|---|---|
| `src/shared/` | save parser, map import, map view, page frame, styles |
| `src/dogmap/`, `src/savepoints/`, `src/monsters/` | what is specific to each tool |
| `src/i18n/` | texts, one file per language |
| `data/` | areas, places, names, save points and monsters |
| `docs/` | [what is known about the save format](docs/save-format.md) |
| `test/` | tests, including a generator for fake save files |

The sources are ES modules. `build.mjs` joins them into one HTML file per tool; it only supports named imports and needs
top-level names to be unique across all modules. Every push to `main` is tested and, if the repository is public,
published with GitHub Pages.

With `VESPERIA_SAVES` (a folder with save files) and `VESPERIA_DIR` (the game folder) the tests also use real files.
`BROWSER_PATH` selects another Chromium browser.

Corrections are welcome, especially from native speakers: the interface texts were translated by an AI.

## License

The project's own work is available under the [MIT License](LICENSE). This is an unofficial fan project, not affiliated
with or endorsed by Bandai Namco; see the [notice](NOTICE.md) for what comes from the game.

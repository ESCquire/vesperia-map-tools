# Save format

PC version, all numbers little endian. "Certainty" says how well a meaning is supported. The basic structure and the
block names come from
[HyoutaTools](https://github.com/AdmiralCurtiss/HyoutaTools/tree/master/HyoutaToolsLib/Tales/Vesperia/SaveData).

## Header

Offsets from the start of the file.

| Offset | Type | Meaning |
|---|---|---|
| 0x14 | uint32 | play time in frames, 60 per second |
| 0x18 | uint32 | time of saving, Unix time |
| 0x20 | uint32 | Gald |
| 0x24 | uint32 | highest combo so far, also in `PARTY_DATA` 0x3A80. **Not** the level |
| 0x29 | text | string ID of the location name: 70xxx for single maps, 330xxx for places and field areas with 8 IDs each |
| 0x228 | text | `TO8SAVE`, start of the actual save |

## Block table

Offsets from 0x228, all uint32.

| Offset | Meaning |
|---|---|
| 0x20 | start of the table |
| 0x24 | number of blocks |
| 0x28 | start of the data |
| 0x2C | start of the block names |

Each table entry has 0x20 bytes and begins with name offset, data offset and size.

## Blocks

| Block | Offset | Meaning | Certainty |
|---|---|---|---|
| `FIELD_SAVE` | 0x000 | explored parts of the world map, 32 x 32 bytes, 1 = explored, rows from north to south, columns from west to east | high |
| `FIELD_SAVE` | 0x404 | Dog Map, 76 x uint16 | high |
| `SavePoint` | 0x000 | used save points, one byte each, 89 in total | high |
| `PC_STATUS1` | 0x048 | level of Yuri, uint32. `PC_STATUS2` to `PC_STATUS9` hold the other characters | high |
| `PARTY_DATA` | 0x038 | item counts, uint32 per item ID | high |
| `PARTY_DATA` | 0x3038 | items ever owned, one bit per item ID | high |
| `PARTY_DATA` | 0x4588 | monsters examined with a Magic Lens, one bit per monster ID, 0x48 bytes | high |
| `PARTY_DATA` | 0x4738 | monsters met, same layout | high |
| `PARTY_DATA` | 0x47BC | discovered locations, one bit per location ID | high |
| `Scenario` | 0x004 | position of the party on the current map, 3 floats. World coordinates if the game was saved on the field, the map is then called `field` | high |
| `Scenario` | 0x040 | name of the current map, text | high |
| `Scenario` | 0x11E0 | bit 7: Aurnion is finished | high |
| `Scenario` | 0x11D8 | scenes of the Dog Map quest, bits 3 to 7, see below | high |
| `Scenario` | 0x100 | progress of the story, uint32 | high |
| `FieldCar` | 0x004 | where the ship or Ba'ul is parked, 3 floats. x and z are -400 as long as there is no ship | high |
| `FieldGadget` | 0x000 | position of the ghost ship Atherum, 3 floats | high |
| `FieldGadget` | 0x00C | position of Myorzo, 3 floats | high |

### Dog Map

The low byte is 0 for unmarked, 1 for Repede and 2 for Little Wolf. Index 0 is unused. Index 1 to 75 is the location ID
minus 41, which is **not** the order of the Field list in the game; `data/areas.json` has both.

The quest has these scenes. Each one sets a bit in `Scenario` 0x11D8, except for the second, which is known from the item
Friendship Fur Ball (ID 1529).

| Bit | Place | Marked areas |
|---|---|---|
| 3 | Capua Torim, start | none |
| | Zaphias, Public Quarter | none, seen with 4 % |
| 4 | world map, starts by itself | 50 % |
| 5 | Dahngrest | after the one before |
| 6 | Aurnion | 85 % |
| 7 | Zaphias, Public Quarter | 95 % |

The bits, their order and the places come from the saves and the map scripts, 50 % and 85 % from the debug menu of the
game. The last scene in Zaphias needs 95 % of the areas. This was confirmed in a playthrough: two
more areas brought the scene, the saves show 70 of 75 before and 73 after it.

### Monster Book

`data/monsters.json` lists the 481 entries in the order of the book. `at` is the location ID the game gives for the monster:
a place, a field area (index in the Dog Map plus 41) or one of `sites`, which belong to other places on the map. According
to guides, the achievement needs every entry examined, meeting the monsters is not enough.

| Field | Meaning |
|---|---|
| `also` | further locations with encounters that include the monster |
| `weather` | weather or time of day the book names for the monster |
| `drops`, `steal` | pairs of item and chance in percent; the item is a position in `items` and `itemNames`. Drops can have the bonus for a Fatal Strike as a third number |
| `fatal` | color of the Fatal Strike that gives this bonus |
| `secret` | reward of the secret mission, as a pair like `steal` |
| `icon` | number of the portrait, see below |
| `giganto` | one of the 11 Giganto Monsters, listed by hand because the game has no flag for them |
| `story` | the name would give away the story, hidden until progress 3000000 |
| `until` | last moment. After that the monster is missed |
| `once` | a single fight: met without examining it means missed |
| `chest` | a monster in a chest, very likely missed once it was met. Only guides say so |
| `rematch` | the fight is offered again on Nam Cobanda Isle, the entry can still be filled there |
| `boss` | a boss with a rematch that is not met anywhere else, its loot is gone after the fight |
| `from` | first moment, for monsters that are not there yet when their location is discovered |

`until` is an estimate from the names of the encounters, the course of the story and guides. It marks the end of a part of the
story, so a monster can be gone earlier. The bosses in the Labyrinth of Memories are entries of their own.

`from` is only given where the game files show it: for the second visit to Zaphias, for Brutal, Griffin and Bloody Beak on the
field, and for monsters that need a certain weather. The weather only changes when resting from progress 3000000 on, before that
the story sets it. Monsters that were met earlier in real saves have no such limit. Other monsters may also come later than their location, they are shown right away. Some fights have several entries with the same name, such as Zagi in Zaphias (IDs 270 and 353). Each entry
is examined on its own.

### Moving places

Myorzo and the ghost ship never stop, the save holds where they are. The Heracles has fixed positions that depend on the
progress of the story (`Scenario` 0x100), they are listed in `data/places.json`.

### Save points

The order is given in `data/savepoints.json`. Guides count 91 save points, because two flags stand for two spots each:
the cabin of the Fiertia (2) and Baction B2F (38).

The rules when a point can be used are in the same file. Numbers are the progress of the story (`Scenario` 0x100).

| Field | Meaning |
|---|---|
| `from`, `closed`, `area` | first moment, a pause in between, a further location that has to be discovered |
| `until` | last moment, from the map scripts or the entrances on the field. After that the point is missed |
| `built` | needs the finished Aurnion (true) or is gone with it (false) |
| `cleared` | needs the save made after the final battle, see the open questions |
| `maybe` | after this moment or place it is very likely missed. The game has no limit for these |

"Missed" can come late: the way back may be closed before the game removes the point. How far the party got inside a dungeon
is not known. The rules could not be checked with saves between Deidon Hold and Zaude.

## World coordinates

The world has 100000 x 80000 units with the origin in the centre, x to the east and z to the north. The map texture
covers exactly this rectangle: `u = (x + 50000) / 100000`, `v = (40000 - z) / 80000`.

## Map artwork

`UI.svo` contains `WORLDMAP.TXV` uncompressed: 24 DDS textures in BC7. Texture 0 is the map with 2048 x 2048 pixels, the
others lie on top of it. Positions are in pixels of that map.

| Texture | Position | Content |
|---|---|---|
| 1 | 1248, 784 | Laulyse Island, nearly identical to the map |
| 2 | 1632, 400 | mountains near Tarqaron, nearly identical to the map |
| 3 | 1088, 1728 | dried-up lake on an island south of Hypionia |
| 4 | 240, 528 | mountains around the Labyrinth of Memories with open paths |
| 5 | 336, 816 | dried-up Niffel Lake |
| 6, 7, 8 | 1536, 48 | drift ice near Zopheir, three states |
| 9 to 14 | 1264, 0 | Erealumen crystals, growing |
| 15 | 896, 896 | Zaude |
| 16 | 32, 48 | Nam Cobanda Isle |

The tools use 0, 4, 8, 14, 15 and 16.

## Monster portraits

`UI.svo` contains `ICONMONS.TXV`: 4 bytes, then one DDS texture in BC1 (DXT1) with 2048 x 2048 pixels. It holds 372
portraits of 88 x 88 pixels in a grid of 100 pixels, 20 per row, with a margin of 4. The number is counted row by row from 0.

## Open questions

- **Finished game:** the save made after the final battle has a star in the menu and opens the lower four strata of the
  Necropolis. Where it is stored is unknown. The tools only notice it once a save point down there has been used.
- **Dog Map:** the high byte of an entry is sometimes 1, the meaning is unknown.
- **Drift ice and lakes:** it is unknown how a save tells which state the game shows.

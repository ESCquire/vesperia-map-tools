// Reads a save file of the PC version (little endian). All offsets are documented in docs/save-format.md.
export const AREA_COUNT = 75;
export const SAVE_POINT_COUNT = 89;
const MONSTER_BYTES = 0x48; // one bit per monster ID

export function parseSave(buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const BODY = 0x228; // everything before this is the short header for the save menu

  const text = (offset, max = 32) => {
    let s = '';
    for (let i = 0; i < max && offset + i < bytes.length && bytes[offset + i]; i++) s += String.fromCharCode(bytes[offset + i]);
    return s;
  };
  const u16 = (o) => view.getUint16(o, true);
  const u32 = (o) => view.getUint32(o, true);
  const f32 = (o) => view.getFloat32(o, true);

  if (bytes.length < 0x2000 || text(BODY) !== 'TO8SAVE') throw Error('eSave');

  // Block table: 0x20 bytes per entry, starting with name offset, data offset and size.
  const table = BODY + u32(BODY + 0x20);
  const count = u32(BODY + 0x24);
  const data = BODY + u32(BODY + 0x28);
  const names = BODY + u32(BODY + 0x2c);
  if (count > 200) throw Error('eFormat');
  const blocks = {};
  for (let i = 0; i < count; i++) {
    const entry = table + i * 0x20;
    blocks[text(names + u32(entry))] = { at: data + u32(entry + 4), size: u32(entry + 8) };
  }
  const need = (name, size) => {
    const block = blocks[name];
    if (!block || block.size < size) throw Error('eFormat');
    return block.at;
  };

  const field = need('FIELD_SAVE', 0x49c);
  const fog = []; // 32 x 32 explored flags, rows from north, columns from west
  for (let i = 0; i < 1024; i++) if (!bytes[field + i]) fog.push(i);
  const areas = []; // index 0 is unused; 0 = unmarked, 1 = Repede, 2 = Little Wolf
  for (let i = 0; i <= AREA_COUNT; i++) areas.push(u16(field + 0x404 + i * 2) & 0xff);
  if (areas.some((state) => state > 2)) throw Error('eFormat');

  const savePoint = need('SavePoint', SAVE_POINT_COUNT);
  const savePoints = [];
  for (let i = 0; i < SAVE_POINT_COUNT; i++) savePoints.push(bytes[savePoint + i] ? 1 : 0);

  const discovered = new Set(); // location IDs
  const party = blocks.PARTY_DATA;
  if (party && party.size >= 0x47cc) {
    for (let id = 1; id < 128; id++) if ((bytes[party.at + 0x47bc + (id >> 3)] >> (id & 7)) & 1) discovered.add(id);
  }

  const idsAt = (offset, length) => {
    const ids = new Set();
    if (!party || party.size < offset + length) return ids;
    for (let id = 0; id < length * 8; id++) if ((bytes[party.at + offset + (id >> 3)] >> (id & 7)) & 1) ids.add(id);
    return ids;
  };

  const scenario = blocks.Scenario;
  const map = scenario ? text(scenario.at + 0x40, 16) : '';
  // The lower strata of the Necropolis open after the final battle. It is unknown how the save marks that, being there proves it.
  const cleared = savePoints.slice(73).some(Boolean) || /^xtmd[2-5]/i.test(map);
  // Scenes of the Dog Map quest in their order, true = seen. The second one is known from its reward.
  const FUR_BALL = 1529;
  const seen = (bit) => !!scenario && scenario.size > 0x11d8 && !!((bytes[scenario.at + 0x11d8] >> bit) & 1);
  const furBall = !!party && party.size >= 0x47cc && !!((bytes[party.at + 0x3038 + (FUR_BALL >> 3)] >> (FUR_BALL & 7)) & 1);
  const dogScenes = [seen(3), furBall, seen(4), seen(5), seen(6), seen(7)];
  const vehicle = blocks.FieldCar;
  const gadget = blocks.FieldGadget;
  const ship = vehicle ? [f32(vehicle.at + 4), f32(vehicle.at + 12)] : null;
  const NO_SHIP = -400; // both coordinates, as long as the party has no ship
  const story = scenario ? u32(scenario.at + 0x100) : 0;
  return {
    areas,
    fog,
    savePoints,
    cleared,
    aurnionBuilt: !!scenario && scenario.size > 0x11e0 && bytes[scenario.at + 0x11e0] >> 7 === 1,
    dogScenes,
    discovered,
    owned: idsAt(0x3038, 0x180), // items that were in the inventory at least once
    scanned: idsAt(0x4588, MONSTER_BYTES), // monsters examined with a Magic Lens
    seen: idsAt(0x4738, MONSTER_BYTES), // monsters met in battle
    seconds: u32(0x14) / 60,
    time: u32(0x18),
    level: u32(need('PC_STATUS1', 0x4c) + 0x48), // Yuri
    location: text(0x29, 12), // string ID of the name shown in the save menu
    map,
    position: scenario ? [f32(scenario.at + 4), f32(scenario.at + 12)] : null,
    ship: ship?.every((v) => v === NO_SHIP) ? null : ship,
    story,
    ghostShip: gadget ? [f32(gadget.at), f32(gadget.at + 8)] : null,
    myorzo: gadget ? [f32(gadget.at + 12), f32(gadget.at + 20)] : null,
  };
}

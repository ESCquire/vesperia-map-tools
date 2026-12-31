// Builds a minimal save file, so that the tests run without anybody's real saves.
export function fakeSave({ areas = {}, savePoints = [], discovered = [], unexplored = [], map = 'guii02', ship = [-6000, 25500], story = 0, ghostShip = [0, 0], myorzo = [0, 0], dogScenes = [], aurnionBuilt = false, scanned = [], seen = scanned, owned = [], time = 1700000000 } = {}) {
  const blocks = { Scenario: 0x1300, FieldCar: 0x100, FIELD_SAVE: 0x4dc, SavePoint: 0x400, PARTY_DATA: 0x49d8, FieldGadget: 0x200, PC_STATUS1: 0x4010 };
  const names = Object.keys(blocks);
  const tableAt = 0x80;
  const namesAt = tableAt + names.length * 0x20;
  const dataAt = namesAt + names.length * 0x20;
  const size = 0x228 + dataAt + Object.values(blocks).reduce((a, b) => a + b, 0);
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  const u32 = (o, v) => view.setUint32(o, v, true);
  const text = (o, s) => [...s].forEach((c, i) => { bytes[o + i] = c.charCodeAt(0); });

  u32(0x14, 3600 * 60 * 2 + 60 * 60 * 5); // 2:05 h at 60 frames per second
  u32(0x18, time);
  u32(0x24, 2232); // not the level
  bytes[0x28] = 0x0b;
  text(0x29, '70176');

  const body = 0x228;
  text(body, 'TO8SAVE');
  u32(body + 0x20, tableAt);
  u32(body + 0x24, names.length);
  u32(body + 0x28, dataAt);
  u32(body + 0x2c, namesAt);
  const at = {};
  let offset = 0;
  names.forEach((name, i) => {
    const entry = body + tableAt + i * 0x20;
    u32(entry, i * 0x20);
    u32(entry + 4, offset);
    u32(entry + 8, blocks[name]);
    text(body + namesAt + i * 0x20, name);
    at[name] = body + dataAt + offset;
    offset += blocks[name];
  });

  bytes.fill(1, at.FIELD_SAVE, at.FIELD_SAVE + 1024);
  for (const cell of unexplored) bytes[at.FIELD_SAVE + cell] = 0;
  for (const [index, state] of Object.entries(areas)) view.setUint16(at.FIELD_SAVE + 0x404 + index * 2, state, true);
  for (const index of savePoints) bytes[at.SavePoint + index] = 1;
  for (const id of discovered) bytes[at.PARTY_DATA + 0x47bc + (id >> 3)] |= 1 << (id & 7);
  for (const id of scanned) bytes[at.PARTY_DATA + 0x4588 + (id >> 3)] |= 1 << (id & 7);
  for (const id of owned) bytes[at.PARTY_DATA + 0x3038 + (id >> 3)] |= 1 << (id & 7);
  for (const id of seen) bytes[at.PARTY_DATA + 0x4738 + (id >> 3)] |= 1 << (id & 7);
  u32(at.PC_STATUS1 + 0x48, 42);
  text(at.Scenario + 0x40, map);
  view.setFloat32(at.FieldCar + 4, ship[0], true);
  view.setFloat32(at.FieldCar + 12, ship[1], true);
  u32(at.Scenario + 0x100, story);
  if (aurnionBuilt) bytes[at.Scenario + 0x11e0] = 0x80;
  dogScenes.forEach((seen, i) => {
    if (seen && i === 1) bytes[at.PARTY_DATA + 0x3038 + (1529 >> 3)] |= 1 << (1529 & 7);
    else if (seen) bytes[at.Scenario + 0x11d8] |= 1 << [3, 0, 4, 5, 6, 7][i];
  });
  [...ghostShip, ...myorzo].forEach((v, i) => view.setFloat32(at.FieldGadget + [0, 8, 12, 20][i], v, true));
  return bytes;
}

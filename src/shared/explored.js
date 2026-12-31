// Which field areas are explored. The save only has a grid of 32 x 32 cells, 31.25 x 25 map units each.
const inside = (loops, x, y) => {
  let odd = false;
  for (const loop of loops) {
    loop.forEach(([ax, ay], i) => {
      const [bx, by] = loop.at(i - 1);
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
    });
  }
  return odd;
};
// Cells whose centre lies in the outline. Areas that are too small for that get the cell in their middle.
export function cellsOf(path) {
  const loops = path.split('M').slice(1).map((loop) => loop.replace('Z', '').split('L').map((p) => p.split(',').map(Number)));
  const cells = [];
  for (let i = 0; i < 1024; i++) if (inside(loops, ((i % 32) + 0.5) * 31.25, ((i >> 5) + 0.5) * 25)) cells.push(i);
  if (cells.length) return cells;
  const points = loops.flat();
  const middle = (k) => points.reduce((sum, p) => sum + p[k], 0) / points.length;
  return [Math.floor(middle(1) / 25) * 32 + Math.floor(middle(0) / 31.25)];
}
// Without a save nothing counts as explored.
export const isExplored = (cells, save) => !!save && cells.some((i) => !save.fog.includes(i));

// What can be said about a save point: 'used', 'open', 'later', 'missed' or 'maybe' (very likely missed).
// The rules are part of data/savepoints.json and explained in docs/save-format.md.
export function statusOf(point, save, idOf) {
  if (save.savePoints[point.index]) return 'used';
  const { story, discovered, aurnionBuilt, cleared } = save;
  if (story > point.until || (point.built === false && aurnionBuilt)) return 'missed';
  const known = !point.places.length || point.places.some((key) => discovered.has(idOf(key)));
  const paused = point.closed && story >= point.closed[0] && story <= point.closed[1];
  if (!known || story < point.from || paused || (point.built && !aurnionBuilt) || (point.cleared && !cleared) || (point.area && !discovered.has(point.area))) return 'later';
  const { after, place } = point.maybe ?? {};
  return story > after || (place && discovered.has(idOf(place))) ? 'maybe' : 'open';
}

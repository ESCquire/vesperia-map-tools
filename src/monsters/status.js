// What can be said about a monster: 'scanned', 'missed', 'maybe' (very likely missed), 'seen' or 'unseen'. The achievement
// needs all of them scanned. The rules are part of data/monsters.json and explained in docs/save-format.md.
export function statusOf(monster, save) {
  if (save.scanned.has(monster.id)) return 'scanned';
  const met = save.seen.has(monster.id);
  if (save.story > monster.until || (monster.once && met)) return 'missed';
  if (monster.chest && met) return 'maybe';
  return met ? 'seen' : 'unseen';
}
// Nobody can fight it for its loot any more. A rematch does not count, it leaves nothing behind according to guides.
export const isGone = (monster, save) => save.story > monster.until || (!!(monster.once || monster.boss) && save.seen.has(monster.id));
export const isMissable = (monster) => !!(monster.until || monster.once || monster.chest);

// Some monsters at known places still lie ahead. Until the third part of the story: characters whose fight
// would be a spoiler. Others only appear on a later visit or once
// the weather changes, `from` is the first moment. Where that is not known, the
// monster is shown.
export const THIRD_PART = 3000000;
const isAhead = (monster, save) => (!!monster.story && save.story < THIRD_PART) || save.story < monster.from;
export const isSecret = (monster, save, isKnown) => !save.seen.has(monster.id) && !save.scanned.has(monster.id) && (!isKnown || isAhead(monster, save));

// What can be said about a monster: 'scanned', 'seen' or 'unseen'. The achievement needs all of them scanned.
export const statusOf = (monster, save) => (save.scanned.has(monster.id) ? 'scanned' : save.seen.has(monster.id) ? 'seen' : 'unseen');

// Until the third part of the story has begun, some monsters at known places still lie ahead: characters whose fight
// would be a spoiler, and those that only appear on a later visit, like the ones of level 47 in Zaphias. The game does
// not list when they appear, but they are far stronger than the party.
export const THIRD_PART = 3000000;
export const FAR_STRONGER = 10; // levels above Yuri; in real saves new monsters were at most 7 above
const isAhead = (monster, save) => save.story < THIRD_PART && (!!monster.story || monster.level > save.level + FAR_STRONGER);
export const isSecret = (monster, save, isKnown) => statusOf(monster, save) === 'unseen' && (!isKnown || isAhead(monster, save));

// What can be said about a monster: 'scanned', 'seen' or 'unseen'. The achievement needs all of them scanned.
export const statusOf = (monster, save) => (save.scanned.has(monster.id) ? 'scanned' : save.seen.has(monster.id) ? 'seen' : 'unseen');

// Fights against characters of the story would give it away until its third part has begun.
export const THIRD_PART = 3000000;
export const isSecret = (monster, save, isKnown) => statusOf(monster, save) === 'unseen' && (!isKnown || (!!monster.story && save.story < THIRD_PART));

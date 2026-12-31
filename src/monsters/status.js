// What can be said about a monster: 'scanned', 'seen' or 'unseen'. The achievement needs all of them scanned.
export const statusOf = (monster, save) => (save.scanned.has(monster.id) ? 'scanned' : save.seen.has(monster.id) ? 'seen' : 'unseen');

// Some monsters at known places still lie ahead. Until the third part of the story: characters whose fight
// would be a spoiler. Others only appear on a later visit, `from` is the first moment. Where that is not known, the
// monster is shown.
export const THIRD_PART = 3000000;
const isAhead = (monster, save) => (!!monster.story && save.story < THIRD_PART) || save.story < monster.from;
export const isSecret = (monster, save, isKnown) => statusOf(monster, save) === 'unseen' && (!isKnown || isAhead(monster, save));

// Display names and animal icons for other players. The server gives each player a slot that is unique
// within its room; the slot maps to a name and an animal here, so no two players in a room share a name.

import { getSharedState } from './shared-state.js';

const ADJECTIVES = [
    'Crazy', 'Tall', 'Sleepy', 'Grumpy', 'Sneaky', 'Dizzy', 'Fluffy', 'Wobbly', 'Giggly', 'Bouncy',
    'Cosmic', 'Sneezy', 'Jolly', 'Lazy', 'Mighty', 'Noisy', 'Silly', 'Snazzy', 'Sparkly', 'Tiny',
    'Wacky', 'Zany', 'Chunky', 'Dapper', 'Goofy', 'Hungry', 'Jazzy', 'Moody', 'Nutty', 'Peppy',
    'Quirky', 'Rowdy', 'Soggy', 'Thrifty', 'Turbo', 'Wiggly', 'Yodeling'
];

// Icon keys in room.html. Each slot pairs one adjective with one animal, so the pair repeats only after
// ADJECTIVES.length * ANIMALS.length slots: that is the most players a room can hold with unique names.
export const ANIMALS = ['cat', 'dog', 'fish', 'horse', 'pig', 'snail', 'mouse', 'deer', 'bat', 'butterfly', 'owl', 'penguin'];
export const MAX_NAMED_PLAYERS = ADJECTIVES.length * ANIMALS.length;

export function hashId(id) {
    let hash = 0;
    for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return hash;
}

export function animalForSlot(slot) {
    return ANIMALS[Math.floor(slot / ADJECTIVES.length) % ANIMALS.length];
}

export function nameForSlot(slot) {
    const animal = animalForSlot(slot);
    return `${ADJECTIVES[slot % ADJECTIVES.length]} ${animal[0].toUpperCase()}${animal.slice(1)}`;
}

export function nameOf(id) {
    const slot = getSharedState().playerSlots[id];
    return slot === undefined ? 'Someone' : nameForSlot(slot);
}

export function animalOf(id) {
    const slot = getSharedState().playerSlots[id];
    return slot === undefined ? null : animalForSlot(slot);
}

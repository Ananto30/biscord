import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { MAX_ROOM_SIZE_LIMIT } from '../src/config.js';

const { ANIMALS, MAX_NAMED_PLAYERS, nameForSlot, animalForSlot, nameOf, animalOf } = await import(
    '../public/player-names.js'
);
const { getSharedState } = await import('../public/shared-state.js');

describe('nameForSlot', () => {
    it('matches the largest room the server allows', () => {
        assert.equal(MAX_NAMED_PLAYERS, MAX_ROOM_SIZE_LIMIT);
    });

    it('gives the same name every time for the same slot', () => {
        assert.equal(nameForSlot(7), nameForSlot(7));
    });

    it('is two capitalised words such as "Crazy Cat"', () => {
        assert.equal(nameForSlot(0), 'Crazy Cat');
        for (let slot = 0; slot < MAX_NAMED_PLAYERS; slot++) {
            assert.match(nameForSlot(slot), /^[A-Z][a-z]+ [A-Z][a-z]+$/);
        }
    });

    it('never repeats a name for any slot the room can hold', () => {
        const names = Array.from({ length: MAX_NAMED_PLAYERS }, (_, slot) => nameForSlot(slot));

        assert.equal(new Set(names).size, MAX_NAMED_PLAYERS);
    });
});

describe('animals', () => {
    it('has exactly 12 animals', () => {
        assert.equal(ANIMALS.length, 12);
    });

    it('has an icon in room.html for every animal', () => {
        const html = readFileSync(new URL('../public/room.html', import.meta.url), 'utf8');

        for (const animal of ANIMALS) {
            assert.ok(html.includes(`<symbol id="i-${animal}"`), `missing icon for ${animal}`);
        }
    });

    it('matches the animal in the name', () => {
        for (let slot = 0; slot < MAX_NAMED_PLAYERS; slot++) {
            const animal = animalForSlot(slot);
            assert.ok(ANIMALS.includes(animal));
            assert.ok(nameForSlot(slot).endsWith(animal[0].toUpperCase() + animal.slice(1)));
        }
    });
});

describe('nameOf and animalOf', () => {
    it('use the slot the server gave the player', () => {
        getSharedState().playerSlots = { 'sock-a': 0, 'sock-b': 40 };

        assert.equal(nameOf('sock-b'), nameForSlot(40));
        assert.equal(animalOf('sock-b'), animalForSlot(40));
    });

    it('fall back to a generic label and no icon for an unknown player', () => {
        getSharedState().playerSlots = {};

        assert.equal(nameOf('nobody'), 'Someone');
        assert.equal(animalOf('nobody'), null);
    });
});

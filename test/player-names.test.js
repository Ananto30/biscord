import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const { playerName } = await import('../public/player-names.js');

describe('playerName', () => {
    it('gives the same funny name every time for the same socket id', () => {
        assert.equal(playerName('aaaaaaaa11'), playerName('aaaaaaaa11'));
    });

    it('is two capitalised words such as "Crazy Rabbit"', () => {
        for (const id of ['aaaaaaaa11', 'bbbbbbbb22', 'Zx9_qLm-0pWe', 'socket-7']) {
            assert.match(playerName(id), /^[A-Z][a-z]+ [A-Z][a-z]+$/);
        }
    });

    it('spreads different socket ids across different names', () => {
        const ids = Array.from({ length: 40 }, (_, i) => `socket-${i}`);
        const names = new Set(ids.map(playerName));

        assert.ok(names.size >= 30, `only ${names.size} distinct names for 40 ids`);
    });
});

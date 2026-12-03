import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { animalForSlot } from '../public/player-names.js';

// Minimal stand-in for the page: every element id resolves to a plain object
const elements = {};
globalThis.document = {
    getElementById: (id) => (elements[id] ??= { id, textContent: '', innerHTML: '', hidden: false })
};

const { getSharedState, setState } = await import('../public/shared-state.js');
const { updateParticipantsList, youLabel } = await import('../public/ui.js');

const PEER_A = 'aaaaaaaa11';
const PEER_B = 'bbbbbbbb22';
const SELF = 'cccccccc33';

// The roster rows as separate HTML strings, in order: You, then each peer
const rows = () => elements['participants-list'].innerHTML.split('<div class="person"').slice(1);

beforeEach(() => {
    const state = getSharedState();
    setState('isConnected', true);
    setState('isMuted', false);
    state.peerConnections = { [PEER_A]: { connectionState: 'connected' }, [PEER_B]: { connectionState: 'connected' } };
    state.speakingUsers = {};
    state.failedPeers = {};
    state.mutedUsers = {};
    state.socket = { id: SELF };
    state.playerSlots = { [PEER_A]: 0, [PEER_B]: 1, [SELF]: 2 };
});

describe('participants roster', () => {
    it('shows a muted icon beside a muted peer and nobody else', () => {
        getSharedState().mutedUsers[PEER_A] = true;

        updateParticipantsList();
        const [you, peerA, peerB] = rows();

        assert.match(peerA, /#i-mic-off/);
        assert.doesNotMatch(you, /#i-mic-off/);
        assert.doesNotMatch(peerB, /#i-mic-off/);
    });

    it('shows a muted icon beside "You" when you are muted', () => {
        setState('isMuted', true);

        updateParticipantsList();
        const [you, peerA, peerB] = rows();

        assert.match(you, /#i-mic-off/);
        assert.doesNotMatch(peerA, /#i-mic-off/);
        assert.doesNotMatch(peerB, /#i-mic-off/);
    });

    it('labels you with your own funny name in brackets', () => {
        updateParticipantsList();
        const [you] = rows();

        assert.match(you, /<span>You \([A-Z][a-z]+ [A-Z][a-z]+\)<\/span>/);
    });

    it('falls back to plain "You" when there is no socket id yet', () => {
        assert.equal(youLabel(undefined), 'You');
        assert.match(youLabel(SELF), /^You \([A-Z][a-z]+ [A-Z][a-z]+\)$/);
    });

    it('labels each peer with a funny name instead of a socket id', () => {
        updateParticipantsList();
        const [, peerA, peerB] = rows();

        assert.match(peerA, /<span>[A-Z][a-z]+ [A-Z][a-z]+<\/span>/);
        assert.match(peerB, /<span>[A-Z][a-z]+ [A-Z][a-z]+<\/span>/);
        assert.doesNotMatch(peerA, /User /);
    });

    it("shows each player's animal icon as their avatar", () => {
        updateParticipantsList();
        const [you, peerA, peerB] = rows();

        assert.match(peerA, new RegExp(`#i-${animalForSlot(0)}"`));
        assert.match(peerB, new RegExp(`#i-${animalForSlot(1)}"`));
        assert.match(you, new RegExp(`#i-${animalForSlot(2)}"`));
    });

    it('announces a muted participant to screen readers', () => {
        getSharedState().mutedUsers[PEER_B] = true;

        updateParticipantsList();

        assert.match(rows()[2], /\(muted\)/);
    });
});

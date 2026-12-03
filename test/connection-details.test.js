import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const { describeWebrtcDetails } = await import('../public/connection-details.js');

const details = {
    userId: 'AbC123xy',
    stunServers: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'],
    micSampleRate: 48000,
    peers: [
        { name: 'Calm Fox', connectionState: 'connected', iceCandidateType: 'host' },
        { name: 'Tidy Owl', connectionState: 'connecting', iceCandidateType: null }
    ]
};

const valueOf = (rows, label) => rows.find((row) => row.label === label)?.value;

describe('WebRTC details', () => {
    it('shows your user ID', () => {
        assert.equal(valueOf(describeWebrtcDetails(details), 'Your ID'), 'AbC123xy');
    });

    it('lists the STUN servers used to find your public address', () => {
        assert.equal(
            valueOf(describeWebrtcDetails(details), 'STUN'),
            'stun:stun.l.google.com:19302, stun:stun1.l.google.com:19302'
        );
    });

    it('shows the mic sample rate in kHz', () => {
        assert.equal(valueOf(describeWebrtcDetails(details), 'Mic sample rate'), '48 kHz');
    });

    it('shows no mic rate until you join voice', () => {
        const rows = describeWebrtcDetails({ ...details, micSampleRate: null });

        assert.equal(valueOf(rows, 'Mic sample rate'), 'no mic yet');
    });

    it('shows each peer with its connection state and how the path was found', () => {
        const rows = describeWebrtcDetails(details);

        assert.equal(valueOf(rows, 'Calm Fox'), 'connected · host');
        assert.equal(valueOf(rows, 'Tidy Owl'), 'connecting · no path yet');
    });

    it('shows no peer rows when alone in the room', () => {
        const rows = describeWebrtcDetails({ ...details, peers: [] });

        assert.equal(rows.length, 3);
    });
});

# TODO

## Mesh topology

Every participant keeps one `RTCPeerConnection` to every other participant and encodes its audio once per
peer. With rooms under 10 people this is fine: at 64 kbps that is about 0.5 Mbps upload for the largest room.
Nothing to do now. Revisit only if rooms grow past ~10 people.

Moving to an SFU (e.g. LiveKit or mediasoup) would put a media server between participants, which goes against
the direct-only rule in the README ("Why no TURN or relay server"). Decide that trade-off first.

- [ ] Consider rejecting joins beyond a max room size server-side (`join-room` in `src/socket-handlers.js`)

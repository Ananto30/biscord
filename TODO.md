# TODO

## TURN server

Coturn runs from `../turnserver` (podman, 512 MB). biscord serves short-lived credentials at
`/api/ice-servers` when `TURN_URLS` and `TURN_SECRET` are set (`src/turn.js`).

- [x] Run a TURN server (coturn)
- [x] Add its URL to `iceServers` (fetched from `/api/ice-servers` in `public/webrtc.js`)
- [x] Serve short-lived credentials from the server instead of hardcoding them in client code
- [ ] Point `turn.azizul.online` (DNS-only, not proxied) at the public IP and forward 3478 and 49160-49200 on the router
- [ ] TLS on 443/5349 for networks that block everything except HTTPS
- [ ] Confirm relayed calls work by forcing `iceTransportPolicy: 'relay'` in a test session

## Mesh topology

Every participant keeps one `RTCPeerConnection` to every other participant and encodes its audio once per
peer. With rooms under 10 people this is fine: at 64 kbps that is about 0.5 Mbps upload for the largest room.
Nothing to do now. Revisit only if rooms grow past ~10 people, or if relaying through a server is needed for
privacy or recording.

- [ ] If needed, move to an SFU (e.g. LiveKit or mediasoup) so each client uploads one stream
- [ ] Until then, consider rejecting joins beyond a max room size server-side (`join-room` in `src/socket-handlers.js`)

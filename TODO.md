# TODO

## TURN server

Only public STUN servers are configured (`public/webrtc.js`). Peers behind symmetric NATs or strict
corporate/mobile networks can't connect directly, and today they just fail or drop in and out.

- [ ] Run a TURN server (e.g. [coturn](https://github.com/coturn/coturn)) with TLS on 443/5349
- [ ] Add its URL to `iceServers` in `public/webrtc.js`
- [ ] Serve short-lived credentials from the server (coturn `use-auth-secret` / REST API) instead of hardcoding them in client code
- [ ] Confirm relayed calls work by forcing `iceTransportPolicy: 'relay'` in a test session

## Mesh topology

Every participant keeps one `RTCPeerConnection` to every other participant and encodes its audio once per
peer. With rooms under 10 people this is fine: at 64 kbps that is about 0.5 Mbps upload for the largest room.
Nothing to do now. Revisit only if rooms grow past ~10 people, or if relaying through a server is needed for
privacy or recording.

- [ ] If needed, move to an SFU (e.g. LiveKit or mediasoup) so each client uploads one stream
- [ ] Until then, consider rejecting joins beyond a max room size server-side (`join-room` in `src/socket-handlers.js`)

# TODO

## TURN server

Cloudflare TURN (`turn.cloudflare.com`, free tier). biscord exchanges the TURN key for 24h credentials
at `/api/ice-servers` (`src/turn.js`) and caches them for an hour. Set `TURN_KEY_ID` and
`TURN_KEY_API_TOKEN` in `.env`.

- [x] Add TURN URLs to `iceServers` (fetched from `/api/ice-servers` in `public/webrtc.js`)
- [x] Serve short-lived credentials from the server instead of hardcoding them in client code
- [ ] Create the TURN key in the Cloudflare dashboard and put it in `.env`
- [ ] Confirm relayed calls work by forcing `iceTransportPolicy: 'relay'` in a test session
- [ ] Rate-limit `/api/ice-servers` if abuse of the TURN quota becomes a concern

## Mesh topology

Every participant keeps one `RTCPeerConnection` to every other participant and encodes its audio once per
peer. With rooms under 10 people this is fine: at 64 kbps that is about 0.5 Mbps upload for the largest room.
Nothing to do now. Revisit only if rooms grow past ~10 people, or if relaying through a server is needed for
privacy or recording.

- [ ] If needed, move to an SFU (e.g. LiveKit or mediasoup) so each client uploads one stream
- [ ] Until then, consider rejecting joins beyond a max room size server-side (`join-room` in `src/socket-handlers.js`)

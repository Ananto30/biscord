// Tells the app when the connection to the server drops and when it is back.
// Kept free of DOM code so it can be tested with a real Socket.IO client.

/**
 * @param socket a Socket.IO client socket
 * @param onLost called once each time the server becomes unreachable, including when it never was reachable
 * @param onRestored called each time the connection is back after a loss (not on the very first connect)
 * @param retryDelayMs wait before reconnecting after the server itself closed the connection
 */
export function watchConnection(socket, { onLost, onRestored, retryDelayMs = 1000 }) {
    let lost = false;

    const markLost = () => {
        if (lost) return;
        lost = true;
        onLost();
    };

    socket.on('disconnect', (reason) => {
        markLost();

        // Socket.IO reconnects by itself after a network drop, but never after the server closed the
        // connection, which is what a server restart does. Reconnect by hand, with a pause so a server that is
        // still shutting down isn't hammered.
        if (reason === 'io server disconnect') {
            setTimeout(() => socket.connect(), retryDelayMs);
        }
    });

    // A failed attempt: the server is down, including when the page was opened while it already was
    socket.on('connect_error', markLost);

    socket.on('connect', () => {
        if (!lost) return;
        lost = false;
        onRestored();
    });
}

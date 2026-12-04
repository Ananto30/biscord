// Options for @fastify/static: let browsers keep files but check with the server on every load (cheap 304 via ETag).
// Without this the default `max-age=0` gets rewritten by Cloudflare to its 4 hour Browser Cache TTL, so a deploy
// would not reach users for hours.
export const revalidateAlways = {
    cacheControl: false,
    setHeaders(reply) {
        reply.header('Cache-Control', 'no-cache');
    }
};

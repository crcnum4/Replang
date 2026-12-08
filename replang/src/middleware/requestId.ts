import { createMiddleware } from "hono/factory";
import { nanoid } from "nanoid";

export const requestId = createMiddleware(async (c, next) => {
    const id = nanoid(21);
    c.set("requestId", id);
    c.header("X-Request-Id", id);
    await next();
})
import { createMiddleware } from "hono/factory";
import { forbidden } from "../lib/errors";
 
export const requirePlatformAdmin = createMiddleware(async (c, next) => {
    const user = c.get("user");

    if (!user || user.isPlatformAdmin !== true) {
        throw forbidden()
    }

    await next();
})
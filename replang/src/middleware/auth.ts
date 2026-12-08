import { createMiddleware } from "hono/factory";
import { unauthorized } from "../lib/errors";
import { invalidateSession, validateSession } from "../auth/zercia";

export const requireAuth = createMiddleware( async (c, next) => {
    const header = c.req.header("Authorization")
    
    if (!header || !header.startsWith("Bearer ")) {
        throw unauthorized("AUTH_UNAUTHORIZED", "Missing or malformed authorization token");
    }

    const token = header.slice("Bearer ".length);

    if (!token) {
        throw unauthorized("AUTH_UNAUTHORIZED", "Missing or malformed authorization token");
    }

    const result = await validateSession(token)

    if (!result) {
        throw unauthorized("AUTH_SESSION_EXPIRED", "Session is invalid or expired");
    }

    if (result.user.deletedAt) {
        await invalidateSession(result.session._id)
        throw unauthorized("ACCOUNT_DELETED", "This account has been deleted")
    }

    c.set("user", result.user)
    c.set("session", result.session)

    await next();
})


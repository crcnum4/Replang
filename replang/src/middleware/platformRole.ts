import { createMiddleware } from "hono/factory"
import { badRequest, forbidden } from "../lib/errors";
import { PlatformRoles } from "../models/User";

export const requirePlatformRole = (role: PlatformRoles) => {
    return createMiddleware(async (c, next) => {
        const user = c.get("user");

        if (!user || !user.isPlatformAdmin) {
            throw forbidden("AUTH_FORBIDDEN", "Platform Admin access Required")
        }

        if (user.platformRole !== role) {
            throw badRequest("ROLE_FORBIDDEN", "User does not have the correct platform role.")
        }

        await next();
    })
}

export const requireOnePlatformRole = (roles: PlatformRoles[]) => {
    return createMiddleware( async (c, next) => {
        const user = c.get("user");

        if (!user || !user.isPlatformAdmin) {
            throw forbidden("AUTH_FORBIDDEN", "Platform Admin access Required")
        }

        if (!roles.includes(user.platformRole)) {
            throw badRequest("ROLE_FORBIDDEN", "User does not have the correct platform role.")
        }

        await next();
    })
}
//TODO when needed require one of and require all rolls.

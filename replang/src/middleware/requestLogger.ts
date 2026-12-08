import { createMiddleware } from "hono/factory";

export const requestLogger = createMiddleware(async (c, next) => {
    const start = Date.now()
    await next();
    const duration = Date.now() - start;
    const logLevel = process.env.PROCESS_LEVEL ?? null

    if (logLevel && (logLevel === "full" || logLevel === "debug")) {
        console.log(`[${c.req.method}] ${c.req.path} | ${c.res.status} | ${duration}ms`)
    }
})
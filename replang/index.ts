import {Hono} from 'hono'
import { requestId } from './src/middleware/requestId';
import { requestLogger } from './src/middleware/requestLogger';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { errorHandler } from './src/middleware/errorHandler';
import { connectDB } from './src/lib/db';
import { apiV1 } from './src/api/v1';

const app = new Hono()

app.use("*", requestId)
app.use("*", requestLogger);
app.use("*", cors())
app.use("*", secureHeaders())

app.onError(errorHandler)

// health check
app.get('/', (ctx) => {
    return ctx.json({ success: true, data: {status: "ok" }})
})

app.route('/api/v1', apiV1)

connectDB().catch((err)=> {
    console.error("DB startup failed:", err)
})

export { app }

export default {
    fetch: app.fetch,
    port: Number(process.env.PORT) || 3000,
    idleTimeout: 120
}
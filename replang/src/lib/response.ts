import type {Context} from 'hono'

export type Response<T = any> = {
    success: true,
    data: T,
    meta?: {
        cursor?: string | null,
        hasMore?: boolean;
        [key: string]: unknown
    }
} | {
    success: false,
    error: {
        code: string,
        message: string,
        details?: Record<string, unknown>
    },
    requestId: any
}

export function success<T>(
    c: Context,
    data: T,
    status: number = 200,
    meta?: { cursor?: string | null; hasMore?: boolean; [key: string]: unknown}
) {
    return c.json<Response<T>>(
        {success: true, data, ...(meta ? {meta} : {})},
        status as Parameters<typeof c.json>[1]
    )
}

export function error(
    c: Context,
    statusCode: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
) {
    const requestId = c.get("requestId") ?? null;
    return c.json<Response>(
        {
            success: false,
            error: {code, message, ...(details ? {details} : {})},
            requestId
        },
        statusCode as Parameters<typeof c.json>[1]
    )
}
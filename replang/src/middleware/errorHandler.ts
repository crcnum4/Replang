import type { ErrorHandler } from "hono";
import { AppError } from "../lib/errors";
import { Response } from "../lib/response";

export const errorHandler: ErrorHandler = (err, c) => {
    const requestId = c.get("requestId") ?? null;

    if (err instanceof AppError) {
        return c.json<Response>(
            {
                success: false,
                error: {
                    code: err.code,
                    message: err.message,
                    ...(err.details ? {details: err.details} : {})
                },
                requestId
            },
            err.statusCode as Parameters<typeof c.json>[1]
        )
    }

    // Handle Mongoose Validation error
    if (err.name === "ValidationError" && "errors" in err) {
        const mongooseErr = err as {
            errors: Record<string, {message: string, path: string }> ;
        }
        const details: Record<string, string> = {};
        for (const [field, error] of Object.entries(mongooseErr.errors)) {
            details[field] = error.message;
        }
        return c.json<Response>(
            {
                success: false,
                error: {
                    code: "VALIDATION_ERROR",
                    message: "Validation failed",
                    details
                },
                requestId
            },
            400
        )
    }

    // Handld mongoose duplicate key error 11000
    if ("code" in err && (err as {code: number}).code === 11000 && "keyValue" in err) {
        const keyValue = (err as {keyValue: Record<string, unknown>}).keyValue;

        return c.json<Response>(
            {
                success: false,
                error: {
                    code: "DUPLICATE_KEY",
                    message: "Resource already exists",
                    details: keyValue
                },
                requestId
            },
            409
        )
    }

    //fall back uknown error
    console.error("Unhandled Error:", err);
    return c.json<Response>(
        {
            success: false,
            error: {
                code: "INTERNAL_ERROR",
                message: "An unexpected error has occured, retry or contact support."
            },
            requestId
        },
        500
    )
}
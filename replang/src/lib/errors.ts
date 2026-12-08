
export class AppError extends Error {
    constructor(
        public statusCode: number,
        public code: string,
        message: string,
        public details?: Record<string, unknown>
    ) {
        super(message);
        this.name = "AppError"
    }
}

export const notFound = (message = "Resource not found") =>
    new AppError(404, "NOT_FOUND", message);

export const unauthorized = (code = "AUTH_UNAUTHORIZED", message = "Unauthorized") =>
    new AppError(401, code, message);

export const forbidden = (code = "FORBIDDEN", message = "Forbidden") => 
    new AppError(403, code, message);

export const badRequest = (code: string, message: string, details?: Record<string, unknown>) => 
    new AppError(400, code, message, details);

export const conflict = (code: string, message: string) => 
    new AppError(409, code, message);
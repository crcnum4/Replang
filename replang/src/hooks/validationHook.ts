import {error as errorResponse} from "../lib/response"

const validationHook = (result: {success: boolean, error?: any}, ctx: any) => {
    if (!result.success) {
        return errorResponse(
            ctx,
            400,
            "INVALID_BODY",
            "Request body is invalid",
            {
                issues: result.error.issues
            }
        )
    }
}
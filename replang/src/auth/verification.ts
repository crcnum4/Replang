import crypto from 'crypto'
import { VerificationTokenModel } from '../models/VerificationToken';
import { AUTH_CONFIG } from './config';
import { badRequest, notFound } from '../lib/errors';
import { UserModel } from '../models/User';
import { exportString } from 'node:ffi';
import { invalidateAllUserSessions, updateKeyPassword } from './zercia';


//token utilities

// generate a valid token and it's hash.
// user gets raw and the hashed version is stored in the db security
export const generateVerificationToken = (): {raw: string, hashed: string} => {
    const raw = crypto.randomBytes(32).toString('hex');
    const hashed = hashToken(raw);
    return {raw, hashed}
}

export const hashToken = (token: string): string => {
    return crypto.createHash("sha256").update(token).digest("hex");
}

// email verification
/**
 * create an email verification token for user
 * deletes any existing email tokens first
 * returns raw token
 */
export const createEmailVerification = async (userId: string): Promise<string> => {
    await VerificationTokenModel.deleteMany({
        userId,
        type: "email_verification"
    });

    const {raw, hashed} = generateVerificationToken();
    await VerificationTokenModel.create({
        userId,
        token: hashed,
        type: "email_verification",
        expiresAt: new Date(Date.now() + AUTH_CONFIG.EMAIL_VERIFICATION_EXPIRES_MS)
    })

    return raw;
}

export const verifyEmailToken = async (rawToken: string): Promise<void> => {
    const hashed = hashToken(rawToken);

    const tokenDoc = await VerificationTokenModel.findOne({
        token: hashed,
        type: "email_verification",
        expiresAt: { $gt: new Date() },
    })

    if (!tokenDoc) {
        throw badRequest(
            "INVALID_TOKEN",
            "Verification token is invalid or expired"
        )
    }
    const user = await UserModel.findOneAndUpdate({_id: tokenDoc.userId}, {emailVerifiedAt: new Date()})
    if (!user) {
        // clean up token
        await VerificationTokenModel.deleteOne({_id: tokenDoc._id})
        throw notFound("User not found")
    }

    await VerificationTokenModel.deleteOne({_id: tokenDoc._id})
    
}

export const resendEmailVerification = async (userId: string): Promise<string> => {
    return createEmailVerification(userId);
}

export const createPasswordReset = async (userId: string): Promise<string> => {
    await VerificationTokenModel.deleteMany({
        userId,
        type: "password_reset",
    })

    const {raw, hashed} = generateVerificationToken();

    await VerificationTokenModel.create({
        userId,
        token: hashed,
        type: "password_reset",
        expiresAt: new Date(Date.now() + AUTH_CONFIG.PASSWORD_RESET_EXPIRES_MS)
    })

    return raw;
}

export const resetPassword = async (rawToken: string, newPassword: string): Promise<void> => {
    const hashed = hashToken(rawToken);

    const tokenDoc = await VerificationTokenModel.findOne({
        token: hashed,
        type: "password_reset",
        expiresAt: { $gt: new Date()}
    })

    if (!tokenDoc) {
        throw badRequest(
            "INVALID_TOKEN",
            "Verification token is invalid or expired"
        )
    }

    const user = await UserModel.findById(tokenDoc.userId);
    if (!user) {
        await VerificationTokenModel.deleteOne({_id: tokenDoc._id})
        throw notFound("User not found")
    }

    const keyId = `email:${user.email}`

    await updateKeyPassword(keyId, newPassword);

    await invalidateAllUserSessions(user._id)

    await VerificationTokenModel.deleteOne({_id: tokenDoc._id})
}

import crypto from 'crypto'
import { AUTH_CONFIG } from './config';
import { Key, KeyModel } from '../models/Key';
import { Session, SessionModel } from '../models/Session';
import { User, UserModel } from '../models/User';
import { badRequest, conflict, unauthorized } from '../lib/errors';

export const hashPassword = async (password: string): Promise<string> => {
    return Bun.password.hash(password, {algorithm: "argon2id"})
}

export const verifyPassword = async (password: string, hash: string): Promise<boolean> => {
    return Bun.password.verify(password, hash);
}

export const generateSessionId = (): string => {
    return crypto.randomBytes(AUTH_CONFIG.SESSION_ID_LENGTH/2).toString("hex");
}

export const generateUserId = (): string => {
    return crypto.randomUUID()
}

// Key Management //

export const createKey = async (
    userId: string,
    providerId: string,
    identifier: string,
    password?: string
): Promise<Key> => {
    const keyId = `${providerId}:${identifier}`
    const hashedPassword = password ? await hashPassword(password) : null;

    const key = await KeyModel.create({
        _id: keyId,
        userId,
        hashedPassword
    })

    return key
}

export const getKeyByProviderAndIdentifier = async (
    providerId: string,
    identifier: string
): Promise<Key | null> => {
    const keyId = `${providerId}:${identifier}`
    const key = await KeyModel.findById(keyId)
    return key as Key | null
}

export const updateKeyPassword = async (
    keyId: string,
    newPassword: string
): Promise<void> => {
    const hashedPassword = await hashPassword(newPassword)
    await KeyModel.updateOne({_id: keyId}, {hashedPassword})
}

// Session Management

export const createSession = async (
    userId: string,
    device?: {ua?: string; ip?: string; name?: string; platform?: string}
): Promise<Session> => {
    const sessionId = generateSessionId();
    const now = Date.now();

    const session = await SessionModel.create({
        _id: sessionId,
        userId,
        activeExpires: now + AUTH_CONFIG.SESSION_ACTIVE_EXPIRES_MS,
        idleExpires: now + AUTH_CONFIG.SESSION_IDLE_EXPIRES_MS,
        device: device ?? {},
    })

    return session;
}

export const validateSession = async (
    sessionId: string
): Promise<{
    session: Session,
    user: User
} | null> => {
    const session = await SessionModel.findById(sessionId)
    if (!session) return null;

    const now = Date.now();

    //check for expirey
    if (session.activeExpires <= now || session.idleExpires <= now ) {
        await SessionModel.deleteOne({_id: sessionId})
        return null
    }

    //find user
    const user = await UserModel.findById(session.userId)
    if (!user) {
        await SessionModel.deleteOne({_id: sessionId})
        return null
    }

    //Auto renew idle if remaining < threshold * total idle duration
    const remaining = session.idleExpires - now
    const totalIdle = AUTH_CONFIG.SESSION_IDLE_EXPIRES_MS
    if (remaining < AUTH_CONFIG.SESSION_IDLE_RENEWAL_THRESHOLD * totalIdle) {
        session.idleExpires = now + totalIdle
        await session.save()
    }

    return {
        session,
        user
    }
}

export const invalidateSession = async (sessionId: string): Promise<void> => {
    await SessionModel.deleteOne({_id: sessionId})
}

export const invalidateAllUserSessions = async (userId: string): Promise<void> => {
    await SessionModel.deleteMany({userId})
}

export const refreshSession = async (sessionId: string): Promise<Session | null> => {
    const session = await SessionModel.findById(sessionId);
    if (!session) return null;

    const now = Date.now()
    session.idleExpires = now + AUTH_CONFIG.SESSION_IDLE_EXPIRES_MS
    session.activeExpires = now + AUTH_CONFIG.SESSION_ACTIVE_EXPIRES_MS
    
    await session.save();

    return session;
}

// user creation (signup)

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/ 
const PASSWORD_REGEX = /^(?=.*[0-9])(?=.*[A-Z])(?=.*[!@#$%^&*])/ 

export const createUserByEmail = async (
    email: string,
    password: string,
    firstName: string,
    lastName: string,
    device?: {ua?: string; ip?: string; name?: string; platform?: string},
): Promise<{
    user: User,
    session: Session
}> => {
    if (!EMAIL_REGEX.test(email)) {
        throw badRequest(
            "INVALID_EMAIL",
            "invalid email format"
        )
    }

    if (password.length < AUTH_CONFIG.MIN_PASSWORD_LENGTH) {
        throw badRequest(
            "PASSWORD_TOO_SHORT",
            `Password must be at least ${AUTH_CONFIG.MIN_PASSWORD_LENGTH} characters`
        )
    }

    //TODO: uncomment for public testing. for internal keep passwords simple
    // if (!PASSWORD_REGEX.test(password)) {
    //     throw badRequest(
    //         "INVALID_PASSWORD",
    //         "Weak password, Must have at least 1 each of a capital letter, a number and a special character"
    //     )
    // }

    const userId = generateUserId();
    const normalizedEmail = email.toLowerCase().trim();

    try {
        const user = await UserModel.create({
            _id: userId,
            firstName,
            lastName,
            email: normalizedEmail,
        })

        await createKey(userId, "email", normalizedEmail, password);

        const session = await createSession(userId, device);

        return {
            user,
            session
        }
    } catch (error: unknown) {
        // handle duplicate email
        if (
            error instanceof Error &&
            "code" in error &&
            (error as { code: number }).code === 11000
        ) {
            throw conflict("EMAIL_EXISTS", "An account with this email already exists")
        }
        throw error
    }
}

// authentication signin

export const authenticateWithPassword = async (
    email: string,
    password: string,
    device?: {ua?: string; ip?: string; name?: string; platform?: string},
): Promise<{
    user: User,
    session: Session
}> => {
    const normalizeEmail = email.toLowerCase().trim()

    //find key
    const key = await getKeyByProviderAndIdentifier("email", normalizeEmail)
    if (!key || !key.hashedPassword) {
        throw unauthorized("INVALID_CREDENTIALS", "Invalid email or password")
    }

    //verify password
    const valid = await verifyPassword(password, key.hashedPassword)
    if (!valid) {
        throw unauthorized("INVALID_CREDENTIALS", "Invalid email or password")
    }

    //find user
    const user = await UserModel.findById(key.userId);
    if (!user) {
        //key invalid (orphaned)
        await KeyModel.deleteOne({_id: key._id})
        throw unauthorized("INVALID_CREDENTIALS", "Invalid email or password")
    }

    const session = await createSession(user._id, device);
    
    return {
        user,
        session
    }
}
import { Hono } from 'hono';
import { z } from 'zod';

export type AuthRouteEnv = {
  Variables: {
    user: User;
    session: Session;
  };
};
import {
  authenticateWithPassword,
  createUserByEmail,
  hashPassword,
  invalidateAllUserSessions,
  invalidateSession,
  refreshSession,
  verifyPassword,
} from '../../auth/zercia';
import {
  createPasswordReset,
  resendEmailVerification,
  resetPassword,
  verifyEmailToken,
} from '../../auth/verification';
import { requireAuth } from '../../middleware/auth';
import { badRequest, unauthorized } from '../../lib/errors';
import { success } from '../../lib/response';
import { KeyModel } from '../../models/Key';
import { PLATFORM_ROLES, SafeUser, toSafeUser, User, UserModel } from '../../models/User';
import { Session } from '../../models/Session'
import { requirePlatformRole } from '../../middleware/platformRole';

export const authRoutes = new Hono<AuthRouteEnv>();

const registerSchema = z.object({
  email: z.email(),
  password: z.string().min(8),
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
});

const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
});

const verifyEmailSchema = z.object({
  token: z.string().min(1),
});

const forgotPasswordSchema = z.object({
  email: z.email(),
});

const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(8),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
});

const changeRoleSchema = z.object({
    action: z.enum(["adjust", "demote"]),
    newRole: z.enum(PLATFORM_ROLES).optional()
})

authRoutes.post('/sign-up', async (ctx) => {
  const parsed = registerSchema.safeParse(await ctx.req.json().catch(() => null));

  if (!parsed.success) {
    throw badRequest('INVALID_BODY', 'Request body is invalid', {
      issues: parsed.error.issues,
    });
  }

  const { email, password, firstName, lastName } = parsed.data;

  const { user, session } = await createUserByEmail(email, password, firstName, lastName, {
    ua: ctx.req.header('user-agent') ?? undefined,
    ip: ctx.req.header('x-forwarded-for') ?? undefined,
    name: undefined,
    platform: undefined,
  });

  return success<{user: SafeUser, session: Session, }>(ctx, {
    user: toSafeUser(user),
    session,
  }, 201);
});

authRoutes.post('/sign-in', async (ctx) => {
  const parsed = loginSchema.safeParse(await ctx.req.json().catch(() => null));

  if (!parsed.success) {
    throw badRequest('INVALID_BODY', 'Request body is invalid', {
      issues: parsed.error.issues,
    });
  }

  const { email, password } = parsed.data;

  const { user, session } = await authenticateWithPassword(email, password, {
    ua: ctx.req.header('user-agent') ?? undefined,
    ip: ctx.req.header('x-forwarded-for') ?? undefined,
    name: undefined,
    platform: undefined,
  });

  return success<{user: SafeUser, session: Session}>(ctx, {
    user: toSafeUser(user),
    session,
  });
});

authRoutes.post('/sign-out', requireAuth, async (ctx) => {
  const session = ctx.get('session');
  await invalidateSession(session._id);

  return success<{}>(ctx, {});
});

authRoutes.post('/refresh', requireAuth, async (ctx) => {
  const session = ctx.get('session');
  const refreshed:Session | null = await refreshSession(session._id);

  if (!refreshed) {
    throw unauthorized('AUTH_SESSION_EXPIRED', 'Session is invalid or expired');
  }

  return success<Session>(ctx, refreshed);
});

authRoutes.get('/me', requireAuth, async (ctx) => {
  const user = ctx.get('user');
  return success<SafeUser>(ctx, toSafeUser(user));
});

authRoutes.post('/verify-email', async (ctx) => {
  const parsed = verifyEmailSchema.safeParse(await ctx.req.json().catch(() => null));

  if (!parsed.success) {
    throw badRequest('INVALID_BODY', 'Request body is invalid', {
      issues: parsed.error.issues,
    });
  }

  await verifyEmailToken(parsed.data.token);

  return success<{}>(ctx, {});
});

authRoutes.post('/resend-verification', requireAuth, async (ctx) => {
  const user = ctx.get('user');
  const rawToken = await resendEmailVerification(user._id);

  return success<string>(ctx, rawToken);
});

authRoutes.post('/forgot-password', async (ctx) => {
  const parsed = forgotPasswordSchema.safeParse(await ctx.req.json().catch(() => null));

  if (!parsed.success) {
    throw badRequest('INVALID_BODY', 'Request body is invalid', {
      issues: parsed.error.issues,
    });
  }

  const normalizedEmail = parsed.data.email.toLowerCase().trim();
  const user = await UserModel.findOne({ email: normalizedEmail });

  if (!user) {
    return success<{message: string}>(ctx, {
      message: 'If an account exists for that email, a reset token has been generated',
    });
  }

  const rawToken = await createPasswordReset(user._id);

  return success<string>(ctx, rawToken);
  //TODO: this should NOT send the rawToken to the front end. In the furture we send this token to the email account on file.
});

authRoutes.post('/reset-password', async (ctx) => {
  const parsed = resetPasswordSchema.safeParse(await ctx.req.json().catch(() => null));

  if (!parsed.success) {
    throw badRequest('INVALID_BODY', 'Request body is invalid', {
      issues: parsed.error.issues,
    });
  }

  await resetPassword(parsed.data.token, parsed.data.password);

  return success<{}>(ctx, {});
});

authRoutes.post('/change-password', requireAuth, async (ctx) => {
  const parsed = changePasswordSchema.safeParse(await ctx.req.json().catch(() => null));

  if (!parsed.success) {
    throw badRequest('INVALID_BODY', 'Request body is invalid', {
      issues: parsed.error.issues,
    });
  }

  const user = ctx.get('user');
  const key = await KeyModel.findOne({ userId: user._id, _id: /^email:/ });

  if (!key || !key.hashedPassword) {
    throw unauthorized('INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const valid = await verifyPassword(parsed.data.currentPassword, key.hashedPassword);
  if (!valid) {
    throw unauthorized('INVALID_CREDENTIALS', 'Current password is incorrect');
  }

  const newHashedPassword = await hashPassword(parsed.data.newPassword);
  await KeyModel.updateOne({ _id: key._id }, { hashedPassword: newHashedPassword });
  await invalidateAllUserSessions(user._id);

  return success<{}>(ctx, {});
});

authRoutes.patch('/change-role/:id', requireAuth, requirePlatformRole('RELANG_ADMIN'), async (ctx) => {
    const parsed = changeRoleSchema.safeParse(await ctx.req.json().catch(() => null));

    if (!parsed.success) {
        throw badRequest('INVALID_BODY', 'Request body is invalid', {
            issues: parsed.error.issues,
        });
    }

    const { action, newRole } = parsed.data;
    const userId = ctx.req.param('id');

    if (action === 'adjust') {
        if (!newRole) {
            throw badRequest('INVALID_BODY', 'Request body is invalid', {
                issues: 'New role missing on action adjust',
            });
        }

        await UserModel.findOneAndUpdate({ _id: userId }, { platformRole: newRole });
        return success<{}>(ctx, {});
    }

    await UserModel.findOneAndUpdate({ _id: userId }, { platformRole: 'NONE' });
    return success<{}>(ctx, {});
});

export default authRoutes;

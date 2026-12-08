import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { app } from '../../index';
import { Response } from '../lib/response';
import mongoose, { connectDB, clearDatabase } from '../lib/db';
import { bootstrapRootAdmin } from '../scripts/bootstrapRootAdmin';
import type { Session } from '../models/Session';
import { UserModel, type SafeUser } from '../models/User';
import {expectFailure, expectSuccess} from './helpers'

const baseUrl = 'http://localhost';

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  await connectDB();
});

beforeEach(async () => {
  await clearDatabase();
});

afterAll(async () => {
  await clearDatabase();
  await mongoose.connection.close();
});

describe('auth routes', () => {
  test('GET / returns ok', async () => {
    const res = await app.request(new Request(`${baseUrl}/`));
    expect(res.status).toBe(200);

    const json = expectSuccess((await res.json()) as Response<{ status: string }>);
    expect(json.data.status).toBe('ok');
  });

  test('POST /api/v1/auth/sign-up creates a user and session', async () => {
    const res = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-up`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'hello@example.com',
        password: 'Password123!',
        firstName: 'Test',
        lastName: 'User',
      }),
    }));

    expect(res.status).toBe(201);
    const json = expectSuccess((await res.json()) as Response<{
      user: SafeUser;
      session: Session;
    }>);
    expect(json.data.user.email).toBe('hello@example.com');
    expect(json.data.session._id).toBeString();
  });

  test('POST /api/v1/auth/sign-in logs a user in', async () => {
    await app.request(new Request(`${baseUrl}/api/v1/auth/sign-up`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'login@example.com',
        password: 'Password123!',
        firstName: 'Test',
        lastName: 'User',
      }),
    }));

    const res = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'login@example.com',
        password: 'Password123!',
      }),
    }));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<{
      user: SafeUser;
      session: Session;
    }>);
    expect(json.data.user.email).toBe('login@example.com');
  });

  test('POST /api/v1/auth/sign-out invalidates session', async () => {
    const signUpRes = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-up`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'logout@example.com',
        password: 'Password123!',
        firstName: 'Log',
        lastName: 'Out',
      }),
    }));

    const signUpJson = expectSuccess((await signUpRes.json()) as Response<{
      user: SafeUser;
      session: Session;
    }>);
    const sessionId = signUpJson.data.session._id;

    const res = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-out`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sessionId}`,
      },
    }));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<{}>);
    expect(json.data).toEqual({});
  });

  test('GET /api/v1/auth/me returns current user with auth middleware', async () => {
    const signUpRes = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-up`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'me@example.com',
        password: 'Password123!',
        firstName: 'Current',
        lastName: 'User',
      }),
    }));

    const signUpJson = expectSuccess((await signUpRes.json()) as Response<{
      user: SafeUser;
      session: Session;
    }>);
    const sessionId = signUpJson.data.session._id;

    const res = await app.request(new Request(`${baseUrl}/api/v1/auth/me`, {
      headers: {
        Authorization: `Bearer ${sessionId}`,
      },
    }));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<SafeUser>);
    expect(json.data.email).toBe('me@example.com');
    expect((json.data as SafeUser & { stripeCustomerId?: string }).stripeCustomerId).toBeUndefined();
  });

  test('POST /api/v1/auth/forgot-password returns success when user exists', async () => {
    await app.request(new Request(`${baseUrl}/api/v1/auth/sign-up`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'reset@example.com',
        password: 'Password123!',
        firstName: 'Reset',
        lastName: 'User',
      }),
    }));

    const res = await app.request(new Request(`${baseUrl}/api/v1/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'reset@example.com',
      }),
    }));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<string>);
    expect(typeof json.data).toBe('string');
    expect(json.data.length).toBeGreaterThan(0);
  });

  test('POST /api/v1/auth/sign-in rejects an incorrect password', async () => {
    await app.request(new Request(`${baseUrl}/api/v1/auth/sign-up`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'badpass@example.com',
        password: 'Password123!',
        firstName: 'Bad',
        lastName: 'Password',
      }),
    }));

    const res = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'badpass@example.com',
        password: 'WrongPassword123!',
      }),
    }));

    expect(res.status).toBe(401);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('INVALID_CREDENTIALS');
  });

  test('POST /api/v1/auth/verify-email rejects an invalid token', async () => {
    const res = await app.request(new Request(`${baseUrl}/api/v1/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: 'definitely-not-a-valid-token',
      }),
    }));

    expect(res.status).toBe(400);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('INVALID_TOKEN');
  });

  test('POST /api/v1/auth/reset-password rejects an invalid token', async () => {
    const res = await app.request(new Request(`${baseUrl}/api/v1/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: 'definitely-not-a-valid-token',
        password: 'NewPassword123!',
      }),
    }));

    expect(res.status).toBe(400);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('INVALID_TOKEN');
  });

  test('PATCH /api/v1/auth/change-role/:id promotes a normal user when root admin is bootstrapped', async () => {
    process.env.REPLANG_ROOT_PASSWORD = 'RootAdmin123!';
    await bootstrapRootAdmin();

    const adminLogin = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'crcnum4@gmail.com',
        password: 'RootAdmin123!',
      }),
    }));

    expect(adminLogin.status).toBe(200);
    const adminJson = expectSuccess((await adminLogin.json()) as Response<{
      user: SafeUser;
      session: Session;
    }>);

    const normalUser = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-up`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'member@example.com',
        password: 'Password123!',
        firstName: 'Member',
        lastName: 'User',
      }),
    }));

    const memberJson = expectSuccess((await normalUser.json()) as Response<{
      user: SafeUser;
      session: Session;
    }>);

    const roleRes = await app.request(new Request(`${baseUrl}/api/v1/auth/change-role/${memberJson.data.user._id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.data.session._id}`,
      },
      body: JSON.stringify({
        action: 'adjust',
        newRole: 'RELANG_SUPPORT',
      }),
    }));

    expect(roleRes.status).toBe(200);
    const roleJson = expectSuccess((await roleRes.json()) as Response<{}>);
    expect(roleJson.success).toBe(true);

    const updatedUser = await UserModel.findById(memberJson.data.user._id);
    expect(updatedUser?.platformRole).toBe('RELANG_SUPPORT');
  });

  test('PATCH /api/v1/auth/change-role/:id rejects a non-root admin attempting to escalate another user', async () => {
    process.env.REPLANG_ROOT_PASSWORD = 'RootAdmin123!';
    await bootstrapRootAdmin();

    const rootAdmin = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'crcnum4@gmail.com',
        password: 'RootAdmin123!',
      }),
    }));

    const rootAdminJson = expectSuccess((await rootAdmin.json()) as Response<{
      user: SafeUser;
      session: Session;
    }>);

    const firstUser = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-up`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'usera@example.com',
        password: 'Password123!',
        firstName: 'User',
        lastName: 'A',
      }),
    }));

    const firstUserJson = expectSuccess((await firstUser.json()) as Response<{
      user: SafeUser;
      session: Session;
    }>);

    const secondUser = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-up`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'userb@example.com',
        password: 'Password123!',
        firstName: 'User',
        lastName: 'B',
      }),
    }));

    const secondUserJson = expectSuccess((await secondUser.json()) as Response<{
      user: SafeUser;
      session: Session;
    }>);

    await UserModel.findByIdAndUpdate(firstUserJson.data.user._id, {
      platformRole: 'RELANG_SUPPORT',
    });

    const userALogin = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'usera@example.com',
        password: 'Password123!',
      }),
    }));

    const adminRoleJson = expectSuccess((await userALogin.json()) as Response<{
      user: SafeUser;
      session: Session;
    }>);

    const forbiddenRes = await app.request(new Request(`${baseUrl}/api/v1/auth/change-role/${secondUserJson.data.user._id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminRoleJson.data.session._id}`,
      },
      body: JSON.stringify({
        action: 'adjust',
        newRole: 'RELANG_ADMIN',
      }),
    }));

    expect(forbiddenRes.status).toBe(400);
    const forbiddenJson = expectFailure((await forbiddenRes.json()) as Response<unknown>);
    expect(forbiddenJson.error.code).toBe('ROLE_FORBIDDEN');

    const targetUser = await UserModel.findById(secondUserJson.data.user._id);
    expect(targetUser?.platformRole).toBe('NONE');

    const rootAdminUser = await UserModel.findById(rootAdminJson.data.user._id);
    expect(rootAdminUser?.platformRole).toBe('RELANG_ADMIN');
  });
});

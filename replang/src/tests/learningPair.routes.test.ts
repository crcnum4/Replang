import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { app } from '../../index';
import { Response } from '../lib/response';
import mongoose, { connectDB, clearDatabase } from '../lib/db';
import { bootstrapRootAdmin } from '../scripts/bootstrapRootAdmin';
import type { Session } from '../models/Session';
import type { SafeUser } from '../models/User';
import {expectFailure, expectSuccess} from './helpers'

const baseUrl = 'http://localhost';

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  await connectDB();
});

beforeEach(async () => {
  await clearDatabase();
  process.env.REPLANG_ROOT_PASSWORD = 'RootAdmin123!';
  await bootstrapRootAdmin();
});

afterAll(async () => {
  await clearDatabase();
  await mongoose.connection.close();
});

describe('learning pair routes', () => {
  test('POST /api/v1/learning-pairs creates a pair when platform admin is authenticated', async () => {
    const adminLogin = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'crcnum4@gmail.com',
        password: 'RootAdmin123!',
      }),
    }));

    const adminJson = expectSuccess((await adminLogin.json()) as Response<{
      user: SafeUser;
      session: Session;
    }>);

    const res = await app.request(new Request(`${baseUrl}/api/v1/learning-pairs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.data.session._id}`,
      },
      body: JSON.stringify({
        sourceLang: 'en-US',
        targetLang: 'es-ES',
        name: 'English to Spanish',
        maxStructuredLevel: 3,
      }),
    }));

    expect(res.status).toBe(201);
    const json = expectSuccess((await res.json()) as Response<{ sourceLang: string; targetLang: string; name: string; maxStructuredLevel: number; }>);
    expect(json.data.sourceLang).toBe('en-US');
    expect(json.data.targetLang).toBe('es-ES');
    expect(json.data.name).toBe('English to Spanish');
    expect(json.data.maxStructuredLevel).toBe(3);
  });

  test('PATCH /api/v1/learning-pairs/:id updates an existing learning pair', async () => {
    const adminLogin = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'crcnum4@gmail.com',
        password: 'RootAdmin123!',
      }),
    }));

    const adminJson = expectSuccess((await adminLogin.json()) as Response<{
      user: SafeUser;
      session: Session;
    }>);

    const createRes = await app.request(new Request(`${baseUrl}/api/v1/learning-pairs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.data.session._id}`,
      },
      body: JSON.stringify({
        sourceLang: 'fr-FR',
        targetLang: 'en-US',
        name: 'French to English',
        maxStructuredLevel: 2,
      }),
    }));

    const createdPair = expectSuccess((await createRes.json()) as Response<{ _id: string; sourceLang: string; targetLang: string; name: string; isActive: boolean; maxStructuredLevel: number; }>);

    const res = await app.request(new Request(`${baseUrl}/api/v1/learning-pairs/${createdPair.data._id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.data.session._id}`,
      },
      body: JSON.stringify({
        name: 'French to English updated',
        isActive: true,
        maxStructuredLevel: 5,
      }),
    }));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<{ _id: string; name: string; isActive: boolean; maxStructuredLevel: number; }>);
    expect(json.data.name).toBe('French to English updated');
    expect(json.data.isActive).toBe(true);
    expect(json.data.maxStructuredLevel).toBe(5);
  });

  test('GET /api/v1/learning-pairs returns only active pairs', async () => {
    const adminLogin = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'crcnum4@gmail.com',
        password: 'RootAdmin123!',
      }),
    }));

    const adminJson = expectSuccess((await adminLogin.json()) as Response<{
      user: SafeUser;
      session: Session;
    }>);

    await app.request(new Request(`${baseUrl}/api/v1/learning-pairs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.data.session._id}`,
      },
      body: JSON.stringify({
        sourceLang: 'en-US',
        targetLang: 'ja-JP',
        name: 'English to Japanese',
        maxStructuredLevel: 2,
      }),
    }));

    const activeCreate = await app.request(new Request(`${baseUrl}/api/v1/learning-pairs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.data.session._id}`,
      },
      body: JSON.stringify({
        sourceLang: 'de-DE',
        targetLang: 'en-US',
        name: 'German to English',
        maxStructuredLevel: 2,
      }),
    }));

    const activePair = expectSuccess((await activeCreate.json()) as Response<{ _id: string; isActive: boolean }>);

    await app.request(new Request(`${baseUrl}/api/v1/learning-pairs/${activePair.data._id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.data.session._id}`,
      },
      body: JSON.stringify({
        isActive: true,
      }),
    }));

    const res = await app.request(new Request(`${baseUrl}/api/v1/learning-pairs`));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<Array<{ _id: string; isActive: boolean; sourceLang: string; targetLang: string; }> >);
    expect(json.data.every((pair) => pair.isActive === true)).toBe(true);
    expect(json.data.some((pair) => pair.sourceLang === 'de-DE' && pair.targetLang === 'en-US')).toBe(true);
  });

  test('POST /api/v1/learning-pairs rejects an invalid locale', async () => {
    const adminLogin = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'crcnum4@gmail.com',
        password: 'RootAdmin123!',
      }),
    }));

    const adminJson = expectSuccess((await adminLogin.json()) as Response<{
      user: SafeUser;
      session: Session;
    }>);

    const res = await app.request(new Request(`${baseUrl}/api/v1/learning-pairs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.data.session._id}`,
      },
      body: JSON.stringify({
        sourceLang: 'en',
        targetLang: 'es-ES',
        maxStructuredLevel: 2,
      }),
    }));

    expect(res.status).toBe(400);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('INVALID_LOCALE');
  });

  test('POST /api/v1/learning-pairs rejects a duplicate language pair', async () => {
    const adminLogin = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'crcnum4@gmail.com',
        password: 'RootAdmin123!',
      }),
    }));

    const adminJson = expectSuccess((await adminLogin.json()) as Response<{
      user: SafeUser;
      session: Session;
    }>);

    await app.request(new Request(`${baseUrl}/api/v1/learning-pairs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.data.session._id}`,
      },
      body: JSON.stringify({
        sourceLang: 'es-ES',
        targetLang: 'en-US',
        name: 'Spanish to English',
        maxStructuredLevel: 3,
      }),
    }));

    const res = await app.request(new Request(`${baseUrl}/api/v1/learning-pairs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.data.session._id}`,
      },
      body: JSON.stringify({
        sourceLang: 'es-ES',
        targetLang: 'en-US',
        name: 'Spanish to English duplicate',
        maxStructuredLevel: 4,
      }),
    }));

    expect(res.status).toBe(409);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('LEARNING_PAIR_EXISTS');
  });

  test('POST /api/v1/learning-pairs rejects a non-admin user', async () => {
    const userSignUp = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-up`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'regular@example.com',
        password: 'Password123!',
        firstName: 'Regular',
        lastName: 'User',
      }),
    }));

    const userJson = expectSuccess((await userSignUp.json()) as Response<{
      user: SafeUser;
      session: Session;
    }>);

    const res = await app.request(new Request(`${baseUrl}/api/v1/learning-pairs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userJson.data.session._id}`,
      },
      body: JSON.stringify({
        sourceLang: 'it-IT',
        targetLang: 'en-US',
        name: 'Italian to English',
        maxStructuredLevel: 2,
      }),
    }));

    expect(res.status).toBe(403);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('FORBIDDEN');
  });
});

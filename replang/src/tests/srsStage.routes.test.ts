import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { app } from '../../index';
import { Response } from '../lib/response';
import mongoose, { connectDB, clearDatabase } from '../lib/db';
import { bootstrapRootAdmin } from '../scripts/bootstrapRootAdmin';
import { UserModel, type SafeUser } from '../models/User';
import type { Session } from '../models/Session';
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

describe('srs stage routes', () => {
  test('GET /api/v1/srs-stages returns the canonical SRS band list', async () => {
    const res = await app.request(new Request(`${baseUrl}/api/v1/srs-stages`));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<string[]>);
    expect(json.data).toEqual(['fledgling', 'gliding', 'flying', 'soaring']);
  });

  test('QUERY /api/v1/srs-stages/modes returns review modes for the requested stages', async () => {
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

    await app.request(new Request(`${baseUrl}/api/v1/srs-stages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.data.session._id}`,
      },
      body: JSON.stringify({
        stage: 1,
        band: 'fledgling',
        intervalMinutes: 10,
        reviewModes: ['t2s', 's2t'],
        loadValue: 0,
      }),
    }));

    await app.request(new Request(`${baseUrl}/api/v1/srs-stages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.data.session._id}`,
      },
      body: JSON.stringify({
        stage: 3,
        band: 'flying',
        intervalMinutes: 45,
        reviewModes: ['a2t', 'i2t'],
        loadValue: 2,
      }),
    }));

    const res = await app.request(new Request(`${baseUrl}/api/v1/srs-stages/modes`, {
      method: 'QUERY',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.data.session._id}`,
      },
      body: JSON.stringify({
        levels: [1, 3],
      }),
    }));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<Array<{
      _id: string;
      stage: number;
      reviewModes: string[];
    }>>);

    expect(json.data).toHaveLength(2);
    expect(json.data.some((stage) => stage.stage === 1 && stage.reviewModes.includes('t2s') && stage.reviewModes.includes('s2t'))).toBe(true);
    expect(json.data.some((stage) => stage.stage === 3 && stage.reviewModes.includes('a2t') && stage.reviewModes.includes('i2t'))).toBe(true);
  });

  test('POST /api/v1/srs-stages creates a stage when platform admin is authenticated', async () => {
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

    const res = await app.request(new Request(`${baseUrl}/api/v1/srs-stages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.data.session._id}`,
      },
      body: JSON.stringify({
        stage: 1,
        band: 'fledgling',
        intervalMinutes: 10,
        reviewModes: ['t2s', 's2t'],
        loadValue: 0,
      }),
    }));

    expect(res.status).toBe(201);
    const json = expectSuccess((await res.json()) as Response<unknown>);
    expect(json.success).toBe(true);
  });

  test('PATCH /api/v1/srs-stages/:stage updates an existing stage', async () => {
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

    await app.request(new Request(`${baseUrl}/api/v1/srs-stages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.data.session._id}`,
      },
      body: JSON.stringify({
        stage: 2,
        band: 'gliding',
        intervalMinutes: 30,
        reviewModes: ['s2t', 't2s', 'a2t'],
        loadValue: 5,
      }),
    }));

    const res = await app.request(new Request(`${baseUrl}/api/v1/srs-stages/2`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.data.session._id}`,
      },
      body: JSON.stringify({
        band: 'flying',
        loadValue: 0,
        addReviewMode: 'i2t',
      }),
    }));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<unknown>);
    expect(json.success).toBe(true);
  });

  test('POST /api/v1/srs-stages rejects invalid review modes', async () => {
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

    const res = await app.request(new Request(`${baseUrl}/api/v1/srs-stages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.data.session._id}`,
      },
      body: JSON.stringify({
        stage: 1,
        band: 'fledgling',
        intervalMinutes: 10,
        reviewModes: ['totally-invalid'],
        loadValue: 0,
      }),
    }));

    expect(res.status).toBe(400);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('INVALID_BODY');
  });

  test('POST /api/v1/srs-stages rejects duplicate stage numbers', async () => {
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

    await app.request(new Request(`${baseUrl}/api/v1/srs-stages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.data.session._id}`,
      },
      body: JSON.stringify({
        stage: 2,
        band: 'gliding',
        intervalMinutes: 30,
        reviewModes: ['s2t', 't2s'],
        loadValue: 5,
      }),
    }));

    const res = await app.request(new Request(`${baseUrl}/api/v1/srs-stages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.data.session._id}`,
      },
      body: JSON.stringify({
        stage: 2,
        band: 'flying',
        intervalMinutes: 45,
        reviewModes: ['a2t'],
        loadValue: 1,
      }),
    }));

    expect(res.status).toBe(409);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('STAGE_EXISTS');
  });

  test('POST /api/v1/srs-stages rejects a non-admin user', async () => {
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

    const res = await app.request(new Request(`${baseUrl}/api/v1/srs-stages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userJson.data.session._id}`,
      },
      body: JSON.stringify({
        stage: 3,
        band: 'flying',
        intervalMinutes: 45,
        reviewModes: ['a2t'],
        loadValue: 0,
      }),
    }));

    expect(res.status).toBe(403);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('FORBIDDEN');
  });
});

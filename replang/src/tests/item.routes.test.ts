import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { app } from '../../index';
import { Response } from '../lib/response';
import mongoose, { connectDB, clearDatabase } from '../lib/db';
import { bootstrapRootAdmin } from '../scripts/bootstrapRootAdmin';
import type { Session } from '../models/Session';
import type { SafeUser } from '../models/User';
import { expectFailure, expectSuccess } from './helpers';
import { createEachItemType, createItem, createLanguagePair, createNewUser, loginUser } from './propagations';

const baseUrl = 'http://localhost';

async function signInAdmin() {
  const res = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-in`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'crcnum4@gmail.com',
      password: 'RootAdmin123!',
    }),
  }));

  return expectSuccess((await res.json()) as Response<{ user: SafeUser; session: Session; }>).data.session._id;
}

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

describe('item routes', () => {
  test('GET /api/v1/items/starter/:langPairId returns only level 0 base and word items', async () => {
    const adminSessionId = await signInAdmin();
    const pair = await createLanguagePair(adminSessionId, {
      sourceLang: 'en-US',
      targetLang: 'es-ES',
      name: 'English to Spanish',
    });

    const first = await createItem(adminSessionId, pair._id, {
      type: 'word',
      source: 'I',
      target: 'yo',
      level: 0,
    });

    const second = await createItem(adminSessionId, pair._id, {
      type: 'base',
      source: 'am',
      target: 'soy',
      level: 0,
    });

    const third = await createItem(adminSessionId, pair._id, {
      type: 'phrase',
      source: 'I am',
      target: 'yo soy',
      level: 1,
      preReqIds: [first._id, second._id],
    });

    const res = await app.request(new Request(`${baseUrl}/api/v1/items/starter/${pair._id}`, {
      headers: {
        Accept: 'application/json',
      },
    }));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<Array<{
      _id: string;
      source: string;
      target: string;
    }>>);

    expect(json.data).toHaveLength(2);
    expect(json.data.some((item) => item._id === first._id)).toBe(true);
    expect(json.data.some((item) => item._id === second._id)).toBe(true);
    expect(json.data.some((item) => item._id === third._id)).toBe(false);
  });

  test('GET /api/v1/items/guest/:itemId returns a level 0 item without auth', async () => {
    const adminSessionId = await signInAdmin();
    const pair = await createLanguagePair(adminSessionId, {
      sourceLang: 'en-US',
      targetLang: 'es-ES',
      name: 'English to Spanish',
    });

    const item = await createItem(adminSessionId, pair._id, {
      type: 'word',
      source: 'I',
      target: 'yo',
      level: 0,
    });

    const res = await app.request(new Request(`${baseUrl}/api/v1/items/guest/${item._id}`));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<{ _id: string; source: string; target: string; level: number; }>);
    expect(json.data._id).toBe(item._id);
    expect(json.data.level).toBe(0);
  });

  test('GET /api/v1/items/guest/:itemId rejects a non-zero item for guests', async () => {
    const adminSessionId = await signInAdmin();
    const pair = await createLanguagePair(adminSessionId, {
      sourceLang: 'en-US',
      targetLang: 'es-ES',
      name: 'English to Spanish',
    });

    const item = await createItem(adminSessionId, pair._id, {
      type: 'word',
      source: 'hello',
      target: 'hola',
      level: 1,
    });

    const res = await app.request(new Request(`${baseUrl}/api/v1/items/guest/${item._id}`));

    expect(res.status).toBe(401);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('UNAUTHORIZED');
  });

  test('GET /api/v1/items/:itemId returns the item for an authenticated user', async () => {
    const adminSessionId = await signInAdmin();
    const pair = await createLanguagePair(adminSessionId, {
      sourceLang: 'en-US',
      targetLang: 'es-ES',
      name: 'English to Spanish',
    });

    const item = await createItem(adminSessionId, pair._id, {
      type: 'word',
      source: 'hello',
      target: 'hola',
      level: 0,
    });

    const normalUser = await createNewUser('guest-item@example.com', 'Guest');

    const res = await app.request(new Request(`${baseUrl}/api/v1/items/${item._id}`, {
      headers: {
        Authorization: `Bearer ${normalUser.session._id}`,
      },
    }));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<{ _id: string; source: string; target: string; }>);
    expect(json.data._id).toBe(item._id);
    expect(json.data.source).toBe('hello');
    expect(json.data.target).toBe('hola');
  });

  test('POST /api/v1/items/review returns the requested items for the authenticated user', async () => {
    const adminSessionId = await signInAdmin();
    const pair = await createLanguagePair(adminSessionId, {
      sourceLang: 'en-US',
      targetLang: 'es-ES',
      name: 'English to Spanish',
    });

    const first = await createItem(adminSessionId, pair._id, {
      type: 'word',
      source: 'I',
      target: 'yo',
      level: 0,
    });

    const second = await createItem(adminSessionId, pair._id, {
      type: 'base',
      source: 'am',
      target: 'soy',
      level: 0,
    });

    const user = await createNewUser('review-item@example.com', 'Review');

    const res = await app.request(new Request(`${baseUrl}/api/v1/items/review`, {
      method: 'QUERY',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.session._id}`,
      },
      body: JSON.stringify({
        itemIds: [first._id, second._id],
      }),
    }));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<Array<{ _id: string; source: string; target: string; }>>);
    expect(json.data).toHaveLength(2);
    expect(json.data.some((item) => item._id === first._id)).toBe(true);
    expect(json.data.some((item) => item._id === second._id)).toBe(true);
  });

  test('POST /api/v1/items/:langPairId creates an item for a platform admin', async () => {
    const adminSessionId = await signInAdmin();
    const pair = await createLanguagePair(adminSessionId, {
      sourceLang: 'en-US',
      targetLang: 'es-ES',
      name: 'English to Spanish',
    });

    const res = await app.request(new Request(`${baseUrl}/api/v1/items/${pair._id}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminSessionId}`,
      },
      body: JSON.stringify({
        type: 'word',
        level: 0,
        source: 'hello',
        target: 'hola',
        preReqIds: [],
        preReqLevelNeed: 0,
        acceptedVariations: {
          target: ['hola'],
          source: ['hello'],
        },
        forms: [],
        examples: [],
        reviewModes: ['s2t', 't2s'],
        audio: [],
        images: [],
        clozes: [],
      }),
    }));

    expect(res.status).toBe(201);
    const json = expectSuccess((await res.json()) as Response<{ _id: string; source: string; target: string; type: string; }>);
    expect(json.data.source).toBe('hello');
    expect(json.data.target).toBe('hola');
    expect(json.data.type).toBe('word');
  });

  test('POST /api/v1/items/:langPairId rejects a non-admin user', async () => {
    const adminSessionId = await signInAdmin();
    const pair = await createLanguagePair(adminSessionId, {
      sourceLang: 'en-US',
      targetLang: 'es-ES',
      name: 'English to Spanish',
    });

    const user = await createNewUser('non-admin-item@example.com', 'NoAdmin');

    const res = await app.request(new Request(`${baseUrl}/api/v1/items/${pair._id}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.session._id}`,
      },
      body: JSON.stringify({
        type: 'word',
        level: 0,
        source: 'hello',
        target: 'hola',
      }),
    }));

    expect(res.status).toBe(403);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('FORBIDDEN');
  });

  test('PATCH /api/v1/items/:itemId updates an item for a platform admin', async () => {
    const adminSessionId = await signInAdmin();
    const pair = await createLanguagePair(adminSessionId, {
      sourceLang: 'en-US',
      targetLang: 'es-ES',
      name: 'English to Spanish',
    });

    const item = await createItem(adminSessionId, pair._id, {
      type: 'word',
      source: 'hello',
      target: 'hola',
      level: 0,
    });

    const res = await app.request(new Request(`${baseUrl}/api/v1/items/${item._id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminSessionId}`,
      },
      body: JSON.stringify({
        source: 'goodbye',
        target: 'adios',
        reviewModes: ['s2t', 't2s'],
      }),
    }));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<{ _id: string; source: string; target: string; }>);
    expect(json.data.source).toBe('goodbye');
    expect(json.data.target).toBe('adios');
  });

  test('PATCH /api/v1/items/:itemId rejects a non-admin user', async () => {
    const adminSessionId = await signInAdmin();
    const pair = await createLanguagePair(adminSessionId, {
      sourceLang: 'en-US',
      targetLang: 'es-ES',
      name: 'English to Spanish',
    });

    const item = await createItem(adminSessionId, pair._id, {
      type: 'word',
      source: 'hello',
      target: 'hola',
      level: 0,
    });

    const user = await createNewUser('patch-non-admin@example.com', 'Patch');

    const res = await app.request(new Request(`${baseUrl}/api/v1/items/${item._id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.session._id}`,
      },
      body: JSON.stringify({
        source: 'goodbye',
      }),
    }));

    expect(res.status).toBe(403);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('FORBIDDEN');
  });

  test('POST /api/v1/items/:langPairId rejects an invalid body', async () => {
    const adminSessionId = await signInAdmin();
    const pair = await createLanguagePair(adminSessionId, {
      sourceLang: 'en-US',
      targetLang: 'es-ES',
      name: 'English to Spanish',
    });

    const res = await app.request(new Request(`${baseUrl}/api/v1/items/${pair._id}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminSessionId}`,
      },
      body: JSON.stringify({
        type: 'word',
        source: '',
        target: '',
      }),
    }));

    expect(res.status).toBe(400);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('INVALID_BODY');
  });

  test('GET /api/v1/items/starter/:langPairId rejects an invalid language pair id', async () => {
    const res = await app.request(new Request(`${baseUrl}/api/v1/items/starter/507f1f77bcf86cd799439011`));

    expect(res.status).toBe(404);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('NOT_FOUND');
  });

  test('GET /api/v1/items/guest/:itemId rejects a missing item', async () => {
    const res = await app.request(new Request(`${baseUrl}/api/v1/items/guest/507f1f77bcf86cd799439011`));

    expect(res.status).toBe(404);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('NOT_FOUND');
  });

  test('POST /api/v1/items/review rejects an invalid body', async () => {
    const user = await createNewUser('review-invalid@example.com', 'Review');

    const res = await app.request(new Request(`${baseUrl}/api/v1/items/review`, {
      method: 'QUERY',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.session._id}`,
      },
      body: JSON.stringify({
        itemIds: 'not-an-array',
      }),
    }));

    expect(res.status).toBe(400);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('INVALID_BODY');
  });

  test('createEachItemType seeds a realistic prerequisite chain for phrase and sentence unlocks', async () => {
    const adminSessionId = await signInAdmin();
    const seed = await createEachItemType(adminSessionId, {
      sourceLang: 'en-US',
      targetLang: 'es-ES',
      name: 'English to Spanish',
    });

    expect(seed.languagePair).toBeTruthy();
    expect(seed.items).toHaveLength(5);
    expect(seed.items[0]?.source).toBe('I');
    expect(seed.items[1]?.source).toBe('am');
    expect(seed.items[2]?.source).toBe('tall');
    expect(seed.items[3]?.source).toBe('I am');
    expect(seed.items[4]?.source).toBe('I am tall');
  });
});

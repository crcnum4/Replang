import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { app } from '../../index';
import { Response } from '../lib/response';
import mongoose, { connectDB, clearDatabase } from '../lib/db';
import { bootstrapRootAdmin } from '../scripts/bootstrapRootAdmin';
import type { Session } from '../models/Session';
import type { SafeUser } from '../models/User';
import { expectFailure, expectSuccess } from './helpers';
import { LEARNING_PACES, pace_thresholds } from '../models/UserLearningProgress';
import { createNewUser, createLanguagePair } from './propagations'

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

describe('user language progress routes', () => {
  test('POST /api/v1/language-progress creates a progress record for the current user', async () => {
    const adminSessionId = await signInAdmin();
    const pair = await createLanguagePair(adminSessionId, {
      sourceLang: 'en-US',
      targetLang: 'fr-FR',
      name: 'English to French',
    });

    const user = await createNewUser('progress@example.com', 'progress');

    const res = await app.request(new Request(`${baseUrl}/api/v1/language-progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.session._id}`,
      },
      body: JSON.stringify({
        languagePairId: pair._id,
        learningPace: LEARNING_PACES[1],
      }),
    }));

    expect(res.status).toBe(201);
    const json = expectSuccess((await res.json()) as Response<{
      _id: string;
      userId: string;
      languagePairId: string;
      learningPace: string;
      loadLimit: number;
      currentLevel: number;
    }>);

    expect(json.data.userId).toBe(user.user._id);
    expect(json.data.languagePairId).toBe(pair._id);
    expect(json.data.learningPace).toBe(LEARNING_PACES[1]);
    expect(json.data.currentLevel).toBe(0);
    expect(json.data.loadLimit).toBe(pace_thresholds[LEARNING_PACES[1]]);
  });

  test('GET /api/v1/language-progress returns the current user progress list', async () => {
    const adminSessionId = await signInAdmin();
    const pair = await createLanguagePair(adminSessionId, {
      sourceLang: 'en-US',
      targetLang: 'de-DE',
      name: 'English to German',
    });

    const user = await createNewUser('list-user@example.com', "List");

    const createRes = await app.request(new Request(`${baseUrl}/api/v1/language-progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.session._id}`,
      },
      body: JSON.stringify({
        languagePairId: pair._id,
        learningPace: LEARNING_PACES[0],
      }),
    }));

    expectSuccess((await createRes.json()) as Response<unknown>);

    const res = await app.request(new Request(`${baseUrl}/api/v1/language-progress`, {
      headers: {
        Authorization: `Bearer ${user.session._id}`,
      },
    }));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<Array<{
      _id: string;
      userId: string;
      learningPace: string;
      languagePairId: { _id: string; name: string };
    }>>);

    expect(json.data).toHaveLength(1);
    expect(json.data[0]?.userId).toBe(user.user._id);
    expect(json.data[0]?.learningPace).toBe(LEARNING_PACES[0]);
    expect(json.data[0]?.languagePairId.name).toBe('English to German');
  });

  test('GET /api/v1/language-progress/:id returns a single progress record', async () => {
    const adminSessionId = await signInAdmin();
    const pair = await createLanguagePair(adminSessionId, {
      sourceLang: 'en-US',
      targetLang: 'it-IT',
      name: 'English to Italian',
    });

    const user = await createNewUser('single-user@example.com', 'Single');

    const createRes = await app.request(new Request(`${baseUrl}/api/v1/language-progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.session._id}`,
      },
      body: JSON.stringify({
        languagePairId: pair._id,
        learningPace: LEARNING_PACES[2],
      }),
    }));

    const created = expectSuccess((await createRes.json()) as Response<{ _id: string; userId: string; languagePairId: string; }>);

    const res = await app.request(new Request(`${baseUrl}/api/v1/language-progress/${created.data._id}`, {
      headers: {
        Authorization: `Bearer ${user.session._id}`,
      },
    }));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<{
      _id: string;
      userId: string;
      learningPace: string;
      languagePairId: { _id: string; name: string };
    }>);

    expect(json.data._id).toBe(created.data._id);
    expect(json.data.userId).toBe(user.user._id);
    expect(json.data.learningPace).toBe(LEARNING_PACES[2]);
    expect(json.data.languagePairId.name).toBe('English to Italian');
  });

  test('PATCH /api/v1/language-progress/:id updates the learning pace for the user', async () => {
    const adminSessionId = await signInAdmin();
    const pair = await createLanguagePair(adminSessionId, {
      sourceLang: 'en-US',
      targetLang: 'pt-BR',
      name: 'English to Portuguese',
    });

    const user = await createNewUser('patch-user@example.com', "Patch");

    const createRes = await app.request(new Request(`${baseUrl}/api/v1/language-progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.session._id}`,
      },
      body: JSON.stringify({
        languagePairId: pair._id,
        learningPace: LEARNING_PACES[0],
      }),
    }));

    const created = expectSuccess((await createRes.json()) as Response<{ _id: string; }>);

    const res = await app.request(new Request(`${baseUrl}/api/v1/language-progress/${created.data._id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.session._id}`,
      },
      body: JSON.stringify({
        learningPace: LEARNING_PACES[2],
      }),
    }));

    expect(res.status).toBe(204);
    const getRes = await app.request(new Request(`${baseUrl}/api/v1/language-progress/${created.data._id}`, {
      headers: {
        Authorization: `Bearer ${user.session._id}`,
      },
    }));

    const getJson = expectSuccess((await getRes.json()) as Response<{ learningPace: string; }>);
    expect(getJson.data.learningPace).toBe(LEARNING_PACES[2]);
  });

  test('POST /api/v1/language-progress rejects an invalid learning pace', async () => {
    const adminSessionId = await signInAdmin();
    const pair = await createLanguagePair(adminSessionId, {
      sourceLang: 'en-US',
      targetLang: 'ja-JP',
      name: 'English to Japanese',
    });

    const user = await createNewUser('invalid-pace@example.com', 'Invalid');

    const res = await app.request(new Request(`${baseUrl}/api/v1/language-progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.session._id}`,
      },
      body: JSON.stringify({
        languagePairId: pair._id,
        learningPace: 'turbo',
      }),
    }));

    expect(res.status).toBe(400);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('INVALID_BODY');
  });

  test('POST /api/v1/language-progress rejects a missing language pair id', async () => {
    const user = await createNewUser('missing-pair@example.com', 'Missing');

    const res = await app.request(new Request(`${baseUrl}/api/v1/language-progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.session._id}`,
      },
      body: JSON.stringify({
        languagePairId: '507f1f77bcf86cd799439011',
        learningPace: LEARNING_PACES[1],
      }),
    }));

    expect(res.status).toBe(404);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('NOT_FOUND');
  });
});

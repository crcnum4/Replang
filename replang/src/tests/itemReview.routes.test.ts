import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { app } from '../../index';
import { Response } from '../lib/response';
import mongoose, { connectDB, clearDatabase } from '../lib/db';
import { bootstrapRootAdmin } from '../scripts/bootstrapRootAdmin';
import { bootstrapSrsStage } from '../scripts/bootstrapSrsStages';
import type { Session } from '../models/Session';
import type { SafeUser } from '../models/User';
import { expectFailure, expectSuccess } from './helpers';
import { createItem, createLanguagePair, createNewUser } from './propagations';
import { UserItemProgressModel } from '../models/UserItemProgress';
import { UserLearningProgressModel } from '../models/UserLearningProgress';
import { ItemReviewEventModel } from '../models/ItemReviewEvent';
import { LandingStageModel } from '../models/LandingStage';

const baseUrl = 'http://localhost';
const GLIDING_STAGE = 6;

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
  await bootstrapSrsStage();
  await LandingStageModel.create({
    star: 1,
    intervalMinutes: 24 * 60,
    reviewModes: ['s2t', 't2s'],
  });
});

afterAll(async () => {
  await clearDatabase();
  await mongoose.connection.close();
});

type ReviewModePayload = {
  mode: 's2t' | 't2s' | 'a2t' | 't2i' | 'i2t' | 'c';
  correct: boolean;
  attempts: number;
  failures: number;
};

async function seedReviewContext(params?: {
  initialStage?: number;
  preReqLevelNeed?: number;
}) {
  const adminSessionId = await signInAdmin();
  const pair = await createLanguagePair(adminSessionId, {
    sourceLang: 'en-US',
    targetLang: 'es-ES',
    name: 'English to Spanish',
  });

  const reviewUser = await createNewUser(
    `review-user-${new mongoose.Types.ObjectId().toString()}@example.com`,
    'Review',
  );

  const baseA = await createItem(adminSessionId, pair._id, {
    type: 'base',
    level: 0,
    source: 'am',
    target: 'soy',
    preReqLevelNeed: 0,
    reviewModes: ['s2t', 't2s'],
  });

  const wordB = await createItem(adminSessionId, pair._id, {
    type: 'word',
    level: 0,
    source: 'book',
    target: 'libro',
    preReqLevelNeed: params?.preReqLevelNeed ?? 1,
    reviewModes: ['s2t', 't2s', 'a2t'],
  });

  const phrase = await createItem(adminSessionId, pair._id, {
    type: 'phrase',
    level: 0,
    source: 'I am',
    target: 'yo soy',
    preReqIds: [baseA._id, wordB._id],
    reviewModes: ['s2t', 't2s'],
  });

  const sentence = await createItem(adminSessionId, pair._id, {
    type: 'sentence',
    level: 0,
    source: 'I am learning',
    target: 'estoy aprendiendo',
    preReqIds: [baseA._id],
    reviewModes: ['s2t', 't2s', 'a2t'],
  });

  await UserLearningProgressModel.create({
    userId: reviewUser.user._id,
    languagePairId: pair._id,
    currentLevel: 0,
    learningPace: 'standard',
  });

  await UserItemProgressModel.create({
    userId: reviewUser.user._id,
    item: baseA._id,
    languagePair: pair._id,
    state: 'learning',
    srsStage: params?.initialStage ?? 3,
    nextReviewAt: new Date(Date.now() - 60_000),
  });

  return {
    adminSessionId,
    pair,
    reviewUser,
    items: {
      baseA,
      wordB,
      phrase,
      sentence,
    },
  };
}

async function submitReview(params: {
  langPairId: string;
  bearer: string;
  itemId: string;
  srsStage: number;
  modes: ReviewModePayload[];
}) {
  return app.request(new Request(`${baseUrl}/api/v1/item-review/review/${params.langPairId}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.bearer}`,
    },
    body: JSON.stringify({
      reviewResult: [
        {
          itemId: params.itemId,
          srsStage: params.srsStage,
          modes: params.modes,
        },
      ],
    }),
  }));
}

describe('item review routes', () => {
  test('POST /api/v1/item-review/review/:langPairId processes a valid review payload', async () => {
    const seeded = await seedReviewContext({ initialStage: 3 });

    const res = await submitReview({
      langPairId: seeded.pair._id,
      bearer: seeded.reviewUser.session._id,
      itemId: seeded.items.baseA._id,
      srsStage: 3,
      modes: [
        { mode: 's2t', correct: true, attempts: 1, failures: 0 },
        { mode: 't2s', correct: true, attempts: 1, failures: 0 },
      ],
    });

    expect(res.status).toBe(204);

    const updated = await UserItemProgressModel.findOne({
      userId: seeded.reviewUser.user._id,
      item: seeded.items.baseA._id,
      languagePair: seeded.pair._id,
    });

    expect(updated).toBeTruthy();
    expect(updated?.srsStage).toBe(4);

    const events = await ItemReviewEventModel.find({
      userId: seeded.reviewUser.user._id,
      itemId: seeded.items.baseA._id,
      languagePairId: seeded.pair._id,
    });

    expect(events).toHaveLength(1);
    expect(events[0]?.srsBefore).toBe(3);
    expect(events[0]?.srsAfter).toBe(4);
  });

  test('POST /api/v1/item-review/review/:langPairId rejects an invalid body', async () => {
    const seeded = await seedReviewContext();

    const res = await app.request(new Request(`${baseUrl}/api/v1/item-review/review/${seeded.pair._id}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${seeded.reviewUser.session._id}`,
      },
      body: JSON.stringify({
        reviewResult: [],
      }),
    }));

    expect(res.status).toBe(400);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('INVALID_BODY');
  });

  test('POST /api/v1/item-review/review/:langPairId rejects missing auth', async () => {
    const adminSessionId = await signInAdmin();
    const pair = await createLanguagePair(adminSessionId);

    const res = await app.request(new Request(`${baseUrl}/api/v1/item-review/review/${pair._id}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        reviewResult: [
          {
            itemId: '507f1f77bcf86cd799439011',
            srsStage: 3,
            modes: [{ mode: 's2t', correct: true, attempts: 1, failures: 0 }],
          },
        ],
      }),
    }));

    expect(res.status).toBe(401);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('AUTH_UNAUTHORIZED');
  });

  test('POST /api/v1/item-review/review/:langPairId rejects unknown language pair', async () => {
    const user = await createNewUser('missing-lang-review@example.com', 'Missing');

    const res = await app.request(new Request(`${baseUrl}/api/v1/item-review/review/507f1f77bcf86cd799439011`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.session._id}`,
      },
      body: JSON.stringify({
        reviewResult: [
          {
            itemId: '507f1f77bcf86cd799439011',
            srsStage: 3,
            modes: [{ mode: 's2t', correct: true, attempts: 1, failures: 0 }],
          },
        ],
      }),
    }));

    expect(res.status).toBe(404);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('NOT_FOUND');
  });

  test('review transition: clean pass increments stage and updates counters', async () => {
    const seeded = await seedReviewContext({ initialStage: 3 });

    const res = await submitReview({
      langPairId: seeded.pair._id,
      bearer: seeded.reviewUser.session._id,
      itemId: seeded.items.baseA._id,
      srsStage: 3,
      modes: [{ mode: 's2t', correct: true, attempts: 1, failures: 0 }],
    });

    expect(res.status).toBe(204);

    const updated = await UserItemProgressModel.findOne({
      userId: seeded.reviewUser.user._id,
      item: seeded.items.baseA._id,
      languagePair: seeded.pair._id,
    }).lean();

    expect(updated?.srsStage).toBe(4);
    expect(updated?.lastReviewResult).toBe(true);
    expect(updated?.correctCount).toBe(1);
    expect(updated?.incorrectCount).toBe(0);
    expect(updated?.incorrectChain).toBe(0);
    expect(updated?.maxIncorrectChain).toBe(0);
  });

  test('review transition: one failure drops stage by one', async () => {
    const seeded = await seedReviewContext({ initialStage: 3 });

    const res = await submitReview({
      langPairId: seeded.pair._id,
      bearer: seeded.reviewUser.session._id,
      itemId: seeded.items.baseA._id,
      srsStage: 3,
      modes: [{ mode: 's2t', correct: false, attempts: 1, failures: 1 }],
    });

    expect(res.status).toBe(204);

    const updated = await UserItemProgressModel.findOne({
      userId: seeded.reviewUser.user._id,
      item: seeded.items.baseA._id,
      languagePair: seeded.pair._id,
    }).lean();

    expect(updated?.srsStage).toBe(2);
    expect(updated?.lastReviewResult).toBe(false);
    expect(updated?.correctCount).toBe(0);
    expect(updated?.incorrectCount).toBe(1);
    expect(updated?.incorrectChain).toBe(1);
    expect(updated?.maxIncorrectChain).toBe(1);
  });

  test('review transition: two failures drops stage by two with floor at one', async () => {
    const seeded = await seedReviewContext({ initialStage: 1 });

    const res = await submitReview({
      langPairId: seeded.pair._id,
      bearer: seeded.reviewUser.session._id,
      itemId: seeded.items.baseA._id,
      srsStage: 1,
      modes: [{ mode: 's2t', correct: false, attempts: 1, failures: 2 }],
    });

    expect(res.status).toBe(204);

    const updated = await UserItemProgressModel.findOne({
      userId: seeded.reviewUser.user._id,
      item: seeded.items.baseA._id,
      languagePair: seeded.pair._id,
    }).lean();

    expect(updated?.srsStage).toBe(1);
    expect(updated?.lastReviewResult).toBe(false);
    expect(updated?.incorrectCount).toBe(2);
    expect(updated?.incorrectChain).toBe(2);
    expect(updated?.maxIncorrectChain).toBe(2);
  });

  test('e2e unlock propagation: gliding one WB item should unlock preReqLevelNeed=1 WB and dependent sentence', async () => {
    const seeded = await seedReviewContext({
      initialStage: GLIDING_STAGE - 1,
      preReqLevelNeed: 1,
    });

    let rowsBefore = await UserItemProgressModel.find({
      userId: seeded.reviewUser.user._id,
      languagePair: seeded.pair._id,
    }).lean();

    expect(rowsBefore.some((row) => row.item.toString() === seeded.items.wordB._id)).toBe(false);
    expect(rowsBefore.some((row) => row.item.toString() === seeded.items.sentence._id)).toBe(false);

    const res = await submitReview({
      langPairId: seeded.pair._id,
      bearer: seeded.reviewUser.session._id,
      itemId: seeded.items.baseA._id,
      srsStage: GLIDING_STAGE - 1,
      modes: [{ mode: 's2t', correct: true, attempts: 1, failures: 0 }],
    });

    expect(res.status).toBe(204);

    const updatedBase = await UserItemProgressModel.findOne({
      userId: seeded.reviewUser.user._id,
      item: seeded.items.baseA._id,
      languagePair: seeded.pair._id,
    }).lean();

    expect(updatedBase?.srsStage).toBe(GLIDING_STAGE);
    expect(updatedBase?.reachedGliding).toBe(true);

    const rowsAfter = await UserItemProgressModel.find({
      userId: seeded.reviewUser.user._id,
      languagePair: seeded.pair._id,
    }).lean();

    expect(rowsAfter.some((row) => row.item.toString() === seeded.items.wordB._id.toString())).toBe(true);
    expect(rowsAfter.some((row) => row.item.toString() === seeded.items.sentence._id.toString())).toBe(true);
  });

  test('GET /api/v1/item-review/:langPairId/:userId returns review history for platform admin', async () => {
    const seeded = await seedReviewContext({ initialStage: 3 });

    await submitReview({
      langPairId: seeded.pair._id,
      bearer: seeded.reviewUser.session._id,
      itemId: seeded.items.baseA._id,
      srsStage: 3,
      modes: [{ mode: 's2t', correct: true, attempts: 1, failures: 0 }],
    });

    const adminSessionId = await signInAdmin();
    const res = await app.request(new Request(`${baseUrl}/api/v1/item-review/${seeded.pair._id}/${seeded.reviewUser.user._id}`, {
      headers: {
        Authorization: `Bearer ${adminSessionId}`,
      },
    }));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<Array<{ userId: string; languagePairId: string }>>);
    expect(json.data.length).toBeGreaterThan(0);
    expect(json.data.every((event) => event.userId === seeded.reviewUser.user._id)).toBe(true);
  });

  test('GET /api/v1/item-review/:langPairId/:userId rejects a non-admin user', async () => {
    const seeded = await seedReviewContext({ initialStage: 3 });

    const res = await app.request(new Request(`${baseUrl}/api/v1/item-review/${seeded.pair._id}/${seeded.reviewUser.user._id}`, {
      headers: {
        Authorization: `Bearer ${seeded.reviewUser.session._id}`,
      },
    }));

    expect(res.status).toBe(403);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('FORBIDDEN');
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { app } from '../../index';
import mongoose, { connectDB, clearDatabase } from '../lib/db';
import { Response } from '../lib/response';
import { UserModel, type User } from '../models/User';
import { ItemModel } from '../models/Item';
import { LanguagePairModel } from '../models/LanguagePair';
import { UserLearningProgressModel } from '../models/UserLearningProgress';
import { UserItemProgressModel } from '../models/UserItemProgress';
import { unlockWBItems } from '../api/v1/userItemProg.routes';
import { expectFailure, expectSuccess } from './helpers';
import { createNewUser } from './propagations';

const baseUrl = 'http://localhost';

async function createUser(email: string) {
  return UserModel.create({
    _id: `user_${new mongoose.Types.ObjectId().toString()}`,
    email,
    firstName: 'Test',
    lastName: 'User',
  });
}

async function createLanguagePair(params: {
  sourceLang: string;
  targetLang: string;
  name: string;
}) {
  return LanguagePairModel.create({
    sourceLang: params.sourceLang,
    targetLang: params.targetLang,
    name: params.name,
    maxStructuredLevel: 3,
  });
}

async function createItem(params: {
  languagePairId: mongoose.Types.ObjectId;
  type: 'base' | 'word' | 'phrase' | 'sentence';
  level: number;
  source: string;
  target: string;
  preReqIds?: mongoose.Types.ObjectId[];
  preReqLevelNeed?: number;
}) {
  return ItemModel.create({
    languagePairId: params.languagePairId,
    type: params.type,
    level: params.level,
    source: params.source,
    target: params.target,
    preReqIds: params.preReqIds ?? [],
    preReqLevelNeed: params.preReqLevelNeed ?? 0,
    acceptedVariations: {
      target: [],
      source: [],
    },
    forms: [],
    examples: [],
    reviewModes: [],
    audio: [],
    images: [],
    clozes: [],
  });
}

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

describe('user item progression unlocks (partial suite)', () => {
  test('unlockWBItems creates user item progress rows for level 0 base/word items in the selected language pair', async () => {
    const targetPair = await createLanguagePair({
      sourceLang: 'en-US',
      targetLang: 'fr-FR',
      name: 'English to French',
    });

    const otherPair = await createLanguagePair({
      sourceLang: 'en-US',
      targetLang: 'de-DE',
      name: 'English to German',
    });

    const baseL0 = await createItem({
      languagePairId: targetPair._id,
      type: 'base',
      level: 0,
      source: 'am',
      target: 'suis',
      preReqLevelNeed: 0,
    });

    const wordL0 = await createItem({
      languagePairId: targetPair._id,
      type: 'word',
      level: 0,
      source: 'hello',
      target: 'bonjour',
      preReqLevelNeed: 0,
    });

    const wordL1 = await createItem({
      languagePairId: targetPair._id,
      type: 'word',
      level: 1,
      source: 'book',
      target: 'livre',
      preReqLevelNeed: 0,
    });

    const phraseL0 = await createItem({
      languagePairId: targetPair._id,
      type: 'phrase',
      level: 0,
      source: 'hello friend',
      target: 'bonjour ami',
      preReqIds: [wordL0._id as mongoose.Types.ObjectId],
    });

    const otherPairWordL0 = await createItem({
      languagePairId: otherPair._id,
      type: 'word',
      level: 0,
      source: 'hello',
      target: 'hallo',
      preReqLevelNeed: 0,
    });

    const createdUser = await createUser('unlock-wb@example.com');

    const progress = await UserLearningProgressModel.create({
      userId: createdUser._id,
      languagePairId: targetPair._id as mongoose.Types.ObjectId,
      currentLevel: 0,
      learningPace: 'standard',
    });

    await unlockWBItems({ _id: createdUser._id } as User, targetPair._id);

    const rows = await UserItemProgressModel.find({
      userId: createdUser._id,
      languagePair: targetPair._id,
    }).lean();

    const unlockedIds = rows.map((row) => row.item.toString());

    expect(rows).toHaveLength(2);
    expect(unlockedIds).toContain(baseL0._id.toString());
    expect(unlockedIds).toContain(wordL0._id.toString());
    expect(unlockedIds).not.toContain(wordL1._id.toString());
    expect(unlockedIds).not.toContain(phraseL0._id.toString());
    expect(unlockedIds).not.toContain(otherPairWordL0._id.toString());

    for (const row of rows) {
      expect(row.state).toBe('lesson');
      expect(row.unlockedAt).toBeTruthy();
      expect(row.languagePair.toString()).toBe(targetPair._id.toString());
      expect(row.userId).toBe(createdUser._id);
    }
  });

  test('unlockWBItems is idempotent for the same user and learning progress', async () => {
    const pair = await createLanguagePair({
      sourceLang: 'en-US',
      targetLang: 'es-ES',
      name: 'English to Spanish',
    });

    await createItem({
      languagePairId: pair._id,
      type: 'base',
      level: 0,
      source: 'am',
      target: 'soy',
      preReqLevelNeed: 0,
    });

    await createItem({
      languagePairId: pair._id,
      type: 'word',
      level: 0,
      source: 'you',
      target: 'tu',
      preReqLevelNeed: 0,
    });

    const createdUser = await createUser('unlock-repeat@example.com');

    const progress = await UserLearningProgressModel.create({
      userId: createdUser._id,
      languagePairId: pair._id as mongoose.Types.ObjectId,
      currentLevel: 0,
      learningPace: 'standard',
    });

    await unlockWBItems({ _id: createdUser._id } as User, pair._id);
    const firstCount = await UserItemProgressModel.countDocuments({
      userId: createdUser._id,
      languagePair: pair._id,
    });

    await unlockWBItems({ _id: createdUser._id } as User, pair._id);
    const secondCount = await UserItemProgressModel.countDocuments({
      userId: createdUser._id,
      languagePair: pair._id,
    });

    expect(firstCount).toBe(2);
    expect(secondCount).toBe(2);
  });

  test('unlockWBItems throws not found when the learning progress does not exist', async () => {
    const createdUser = await createUser('unlock-missing-progress@example.com');

    await expect(
      unlockWBItems({ _id: createdUser._id } as User, new mongoose.Types.ObjectId()),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'NOT_FOUND',
    });
  });
});

describe('user item progression routes', () => {
  const userItemProgBasePath = '/api/v1/item-progress';

  test('GET /learn/:langPairId returns only lesson items for the current user and language pair', async () => {
    const user = await createNewUser('learn-route@example.com', 'Learn');
    const pair = await createLanguagePair({
      sourceLang: 'en-US',
      targetLang: 'fr-FR',
      name: 'English to French',
    });
    const otherPair = await createLanguagePair({
      sourceLang: 'en-US',
      targetLang: 'de-DE',
      name: 'English to German',
    });

    const learnItem = await createItem({
      languagePairId: pair._id,
      type: 'word',
      level: 0,
      source: 'hello',
      target: 'bonjour',
      preReqLevelNeed: 0,
    });

    const reviewItem = await createItem({
      languagePairId: pair._id,
      type: 'word',
      level: 0,
      source: 'friend',
      target: 'ami',
      preReqLevelNeed: 0,
    });

    const otherPairItem = await createItem({
      languagePairId: otherPair._id,
      type: 'word',
      level: 0,
      source: 'house',
      target: 'haus',
      preReqLevelNeed: 0,
    });

    await UserItemProgressModel.create([
      {
        userId: user.user._id,
        item: learnItem._id,
        languagePair: pair._id,
        state: 'lesson',
      },
      {
        userId: user.user._id,
        item: reviewItem._id,
        languagePair: pair._id,
        state: 'learning',
        nextReviewAt: new Date(Date.now() - 60_000),
      },
      {
        userId: user.user._id,
        item: otherPairItem._id,
        languagePair: otherPair._id,
        state: 'lesson',
      },
    ]);

    const res = await app.request(new Request(`${baseUrl}${userItemProgBasePath}/learn/${pair._id}`, {
      headers: {
        Authorization: `Bearer ${user.session._id}`,
      },
    }));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<Array<{
      _id: string;
      item: { _id: string; target: string };
      state: string;
    }>>);

    expect(json.data).toHaveLength(1);
    expect(json.data[0]?.state).toBe('lesson');
    expect(json.data[0]?.item._id).toBe(learnItem._id.toString());
    expect(json.data[0]?.item.target).toBe('bonjour');
  });

  test('GET /review/:langPairId returns only learning items due for review for the current user and pair', async () => {
    const user = await createNewUser('review-route@example.com', 'Review');
    const pair = await createLanguagePair({
      sourceLang: 'en-US',
      targetLang: 'es-ES',
      name: 'English to Spanish',
    });

    const dueItem = await createItem({
      languagePairId: pair._id,
      type: 'word',
      level: 0,
      source: 'good',
      target: 'bueno',
      preReqLevelNeed: 0,
    });

    const futureItem = await createItem({
      languagePairId: pair._id,
      type: 'word',
      level: 0,
      source: 'bad',
      target: 'malo',
      preReqLevelNeed: 0,
    });

    const lessonItem = await createItem({
      languagePairId: pair._id,
      type: 'base',
      level: 0,
      source: 'am',
      target: 'soy',
      preReqLevelNeed: 0,
    });

    await UserItemProgressModel.create([
      {
        userId: user.user._id,
        item: dueItem._id,
        languagePair: pair._id,
        state: 'learning',
        nextReviewAt: new Date(Date.now() - 60_000),
      },
      {
        userId: user.user._id,
        item: futureItem._id,
        languagePair: pair._id,
        state: 'learning',
        nextReviewAt: new Date(Date.now() + 60_000),
      },
      {
        userId: user.user._id,
        item: lessonItem._id,
        languagePair: pair._id,
        state: 'lesson',
      },
    ]);

    const res = await app.request(new Request(`${baseUrl}${userItemProgBasePath}/review/${pair._id}`, {
      headers: {
        Authorization: `Bearer ${user.session._id}`,
      },
    }));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<Array<{
      _id: string;
      item: { _id: string; target: string };
      state: string;
      nextReviewAt: string;
    }>>);

    expect(json.data).toHaveLength(1);
    expect(json.data[0]?.state).toBe('learning');
    expect(json.data[0]?.item._id).toBe(dueItem._id.toString());
    expect(json.data[0]?.item.target).toBe('bueno');
    expect(new Date(json.data[0]?.nextReviewAt ?? '').getTime()).toBeLessThanOrEqual(Date.now());
  });

  test('GET /me/:langPairId returns progression rows for the current user and pair', async () => {
    const user = await createNewUser('me-route@example.com', 'Me');
    const pair = await createLanguagePair({
      sourceLang: 'en-US',
      targetLang: 'it-IT',
      name: 'English to Italian',
    });
    const otherPair = await createLanguagePair({
      sourceLang: 'en-US',
      targetLang: 'pt-PT',
      name: 'English to Portuguese',
    });

    const lessonItem = await createItem({
      languagePairId: pair._id,
      type: 'word',
      level: 0,
      source: 'book',
      target: 'libro',
      preReqLevelNeed: 0,
    });

    const learningItem = await createItem({
      languagePairId: pair._id,
      type: 'base',
      level: 0,
      source: 'am',
      target: 'sono',
      preReqLevelNeed: 0,
    });

    const otherPairItem = await createItem({
      languagePairId: otherPair._id,
      type: 'word',
      level: 0,
      source: 'tree',
      target: 'arvore',
      preReqLevelNeed: 0,
    });

    await UserItemProgressModel.create([
      {
        userId: user.user._id,
        item: lessonItem._id,
        languagePair: pair._id,
        state: 'lesson',
      },
      {
        userId: user.user._id,
        item: learningItem._id,
        languagePair: pair._id,
        state: 'learning',
        nextReviewAt: new Date(Date.now() - 30_000),
      },
      {
        userId: user.user._id,
        item: otherPairItem._id,
        languagePair: otherPair._id,
        state: 'lesson',
      },
    ]);

    const res = await app.request(new Request(`${baseUrl}${userItemProgBasePath}/me/${pair._id}`, {
      headers: {
        Authorization: `Bearer ${user.session._id}`,
      },
    }));

    expect(res.status).toBe(200);
    const json = expectSuccess((await res.json()) as Response<Array<{
      _id: string;
      item: { _id: string; target: string };
      state: string;
      nextReviewAt?: string;
      landingStars: number;
      lastReviewResult: boolean;
    }>>);

    expect(json.data).toHaveLength(2);
    expect(json.data.some((row) => row.item._id === lessonItem._id.toString())).toBe(true);
    expect(json.data.some((row) => row.item._id === learningItem._id.toString())).toBe(true);
    expect(json.data.some((row) => row.item._id === otherPairItem._id.toString())).toBe(false);
    expect(json.data.every((row) => row.landingStars === 0)).toBe(true);
    expect(json.data.every((row) => typeof row.lastReviewResult === 'boolean')).toBe(true);
  });

  test('GET routes reject missing auth tokens', async () => {
    const pair = await createLanguagePair({
      sourceLang: 'en-US',
      targetLang: 'ja-JP',
      name: 'English to Japanese',
    });

    const res = await app.request(new Request(`${baseUrl}${userItemProgBasePath}/learn/${pair._id}`));

    expect(res.status).toBe(401);
    const json = expectFailure((await res.json()) as Response<unknown>);
    expect(json.error.code).toBe('AUTH_UNAUTHORIZED');
  });
});

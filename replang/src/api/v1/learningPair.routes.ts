import { Hono } from 'hono';
import { z } from 'zod';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { success } from '../../lib/response';
import { requireAuth } from '../../middleware/auth';
import { requirePlatformAdmin } from '../../middleware/platformAdmin';
import { LanguagePairModel, type LanguagePair } from '../../models/LanguagePair';

export const lpRoutes = new Hono();

export const normalizeLocale = (value: string): string => {
  const trimmed = value.trim();
  const [language, region] = trimmed.split('-');

  if (!language || !region) {
    throw badRequest('INVALID_LOCALE', 'Locale must use the format en-US or es-ES');
  }

  return `${language.toLowerCase()}-${region.toUpperCase()}`;
};

const learningPairSchema = z.object({
  sourceLang: z.string().trim().min(1),
  targetLang: z.string().trim().min(1),
  name: z.string().trim().min(1).optional(),
  maxStructuredLevel: z.number().int().min(1).optional().default(1),
});

const updateLPSchema = z.object({
  name: z.string().trim().min(1).optional(),
  isActive: z.boolean().optional(),
  maxStructuredLevel: z.number().int().min(1).optional(),
});

const buildDefaultName = (sourceLang: string, targetLang: string) => `${sourceLang} -> ${targetLang}`;

lpRoutes.get('/', async (ctx) => {
  const pairs = await LanguagePairModel.find({ isActive: true }).sort({ createdAt: -1 });
  return success<LanguagePair[]>(ctx, pairs);
});

lpRoutes.get('/:id', async (ctx) => {
  const pair = await LanguagePairModel.findOne({
    _id: ctx.req.param('id'),
    isActive: true,
  });

  if (!pair) {
    throw notFound('Learning pair not found');
  }

  return success<LanguagePair>(ctx, pair);
});

lpRoutes.post('/', requireAuth, requirePlatformAdmin, async (ctx) => {
  const parsed = learningPairSchema.safeParse(await ctx.req.json().catch(() => null));

  if (!parsed.success) {
    throw badRequest('INVALID_BODY', 'Request body is invalid', {
      issues: parsed.error.issues,
    });
  }

  const { sourceLang, targetLang, name, maxStructuredLevel } = parsed.data;

  const sourceLocale = normalizeLocale(sourceLang);
  const targetLocale = normalizeLocale(targetLang);
  const normalizedName = name?.trim() || buildDefaultName(sourceLocale, targetLocale);

  if (sourceLocale === targetLocale) {
    throw badRequest('INVALID_LANGUAGE_PAIR', 'Source and target languages must be different');
  }

  const existing = await LanguagePairModel.findOne({
    sourceLang: sourceLocale,
    targetLang: targetLocale,
  });

  if (existing) {
    throw conflict('LEARNING_PAIR_EXISTS', 'A learning pair for this source and target language already exists');
  }

  const pair = await LanguagePairModel.create({
    sourceLang: sourceLocale,
    targetLang: targetLocale,
    name: normalizedName,
    isActive: false,
    maxStructuredLevel,
  });

  return success<LanguagePair>(ctx, pair, 201);
});

lpRoutes.patch('/:id', requireAuth, requirePlatformAdmin, async (ctx) => {
  const parsed = updateLPSchema.safeParse(await ctx.req.json().catch(() => null));

  if (!parsed.success) {
    throw badRequest('INVALID_BODY', 'Request body is invalid', {
      issues: parsed.error.issues,
    });
  }

  const pair = await LanguagePairModel.findById(ctx.req.param('id'));
  if (!pair) {
    throw notFound('Learning pair not found');
  }

  const { name, isActive, maxStructuredLevel } = parsed.data;

  if (name) pair.name = name.trim();
  if (typeof isActive === 'boolean') pair.isActive = isActive;
  if (typeof maxStructuredLevel === 'number') pair.maxStructuredLevel = maxStructuredLevel;

  await pair.save();

  return success<LanguagePair>(ctx, pair);
});

// TODO add a delete route if and when needed. Make it Admin only.
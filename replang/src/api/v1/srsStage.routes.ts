import { Hono } from 'hono';
import { z } from 'zod';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { success } from '../../lib/response';
import { requireAuth } from '../../middleware/auth';
import { requirePlatformAdmin } from '../../middleware/platformAdmin';
import { REPLANG_SRS_BANDS, ReplangSRSBands, SRSStageModel, type SRSStage,  } from '../../models/SRSStage';
import { REVIEW_MODES } from '../../models/Item';

export const srsStageRoutes = new Hono();

const srsStageCreateSchema = z.object({
    stage: z.number().min(1),
    band: z.enum(REPLANG_SRS_BANDS),
    intervalMinutes: z.number().min(1),
    reviewModes: z.array(z.enum(REVIEW_MODES)),
    loadValue: z.number().min(0)
})

const srsStageUpdateSchema = z.object({
    band: z.enum(REPLANG_SRS_BANDS).optional(),
    intervalMinutes: z.number().min(1).optional(),
    addReviewMode: z.enum(REVIEW_MODES).optional(),
    removeReviewMode: z.enum(REVIEW_MODES).optional(),
    loadValue: z.number().min(0).optional(),
})

const srsModesQuery = z.object({
    levels: z.array(z.number().int().min(0))
})

//The get route here is just to get the bands. 
// Replang will ALWAYS use all REPLANG_SRS_BANDS so best option. just return the array
srsStageRoutes.get('/', (ctx) => {
    return success<ReplangSRSBands[]>(ctx, [...REPLANG_SRS_BANDS]);
})

//I'm not sure if this will ever be needed.
srsStageRoutes.get('/:stage', requireAuth, requirePlatformAdmin, async (ctx) => {
    const stageNumber = parseInt(ctx.req.param("stage"))
    if (Number.isNaN(stageNumber)) {
        throw badRequest("NOT_A_NUMBER", "Stages are numbers");
    }
    const stage = await SRSStageModel.findOne({stage: stageNumber})

    if (!stage) {
        throw notFound("Stage number not found.")
    }

    return success<SRSStage>(ctx, stage)
})

//return what modes are valid for the requested levels.
//used by review to know which modes an Item can do are actually used for
//  specific srsStages.
//why authed: 0 stage is always [t2s, s2t] only and every item has at least those
//  guests don't need to hit this route and lessons don't need this route either.
srsStageRoutes.query('/modes', requireAuth, async (ctx) => {
    const parsed = srsModesQuery.safeParse(await ctx.req.json().catch(() => null))

    if (!parsed.success) {
        throw badRequest('INVALID_BODY', 'Request body is invalid', {
            issues: parsed.error.issues,
        })
    }

    const modes = await SRSStageModel.find({
        stage: parsed.data.levels
    }).select({
        stage: 1,
        reviewModes: 1
    })

    return success(ctx, modes)
})

srsStageRoutes.post('/', requireAuth, requirePlatformAdmin, async (ctx) => {
    const parsed = srsStageCreateSchema.safeParse(await ctx.req.json().catch(() => null))

    if (!parsed.success) {
        throw badRequest('INVALID_BODY', 'Request body is invalid', {
            issues: parsed.error.issues,
        })
    }

    const {stage, band, intervalMinutes, reviewModes, loadValue} = parsed.data

    const existing = await SRSStageModel.findOne({
        stage,
    })

    if (existing) {
        throw conflict('STAGE_EXISTS', 'The given stage exists already.');
    }

    const newStage = await SRSStageModel.create({
        stage,
        band,
        intervalMinutes,
        reviewModes,
        loadValue
    })

    return success<SRSStage>(ctx, newStage, 201);
})

srsStageRoutes.patch('/:stage', requireAuth, requirePlatformAdmin, async (ctx) => {
    const parsed = srsStageUpdateSchema.safeParse(await ctx.req.json().catch(()=> null));

    if (!parsed.success) {
        throw badRequest('INVALID_BODY', 'Request body is invalid', {
            issues: parsed.error.issues
        })
    }

    const stageNumber: number = parseInt(ctx.req.param('stage'));
    if (Number.isNaN(stageNumber)) {
        throw badRequest("NOT_A_NUMBER", "Stages are numbers");
    }

    const stage = await SRSStageModel.findOne({stage: stageNumber})
    if (!stage) {
        throw notFound("Stage number not found.")
    }

    const {band, intervalMinutes, loadValue, removeReviewMode, addReviewMode} = parsed.data

    if (band) stage.band = band
    if (typeof intervalMinutes === 'number') stage.intervalMinutes = intervalMinutes
    if (typeof loadValue === 'number') stage.loadValue = loadValue
    if (removeReviewMode) stage.reviewModes = stage.reviewModes.filter((value) => value != removeReviewMode)
    if (addReviewMode && !stage.reviewModes.includes(addReviewMode)) stage.reviewModes.push(addReviewMode);

    await stage.save();

    return success<SRSStage>(ctx, stage, 200)

})
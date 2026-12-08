import { Hono } from 'hono';
import { z } from 'zod';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { success } from '../../lib/response';
import { requireAuth } from '../../middleware/auth';
import { UserLearningProgressModel, type UserLearningProgress, type SafeUserLearnProg, LEARNING_PACES, pace_thresholds } from '../../models/UserLearningProgress';
import { AuthRouteEnv } from './auth.routes';
import { LanguagePairModel } from '../../models/LanguagePair';

export const userLearnProgRoutes = new Hono<AuthRouteEnv>();

const createUserLearnProgSchema = z.object({
    languagePairId: z.string(),
    learningPace: z.enum(LEARNING_PACES).optional(),
})

const changeLearningPaceSchema = z.object({
    learningPace: z.enum(LEARNING_PACES)
})

userLearnProgRoutes.get('/', requireAuth, async (ctx) => {
    const user = ctx.get("user");
    const userLearnProgs = await UserLearningProgressModel.find(
        {
            userId: user._id
        }
    )
    .select({
        reinforcementTargetRatio: 0,
        progressionTargetRation: 0,
        loadLimit: 0
    })
    .populate("languagePairId", "name")
    .lean<SafeUserLearnProg>()

    return success<SafeUserLearnProg>(ctx, userLearnProgs)
})

userLearnProgRoutes.get('/:id', requireAuth, async (ctx) => {
    const user = ctx.get("user");
    const userLearnProg = await UserLearningProgressModel.findOne({
        _id: ctx.req.param("id"),
        userId: user._id
    })
    .select({
        reinforcementTargetRatio: 0,
        progressionTargetRation: 0,
        loadLimit: 0
    })
    .populate("languagePairId", "name")
    .lean<SafeUserLearnProg>()

    if (!userLearnProg)
        throw notFound()

    return success(ctx, userLearnProg)
})

userLearnProgRoutes.post('/', requireAuth, async (ctx) => {
    const parsed = createUserLearnProgSchema.safeParse(await ctx.req.json().catch(() => null))

    if (!parsed.success) {
        throw badRequest('INVALID_BODY', 'Request body is invalid', {
            issues: parsed.error.issues,
        });
    }
        
    let {languagePairId, learningPace} = parsed.data;
    const languagePair = await LanguagePairModel.findById(languagePairId);

    if (!languagePair) {
        throw notFound("Language pair not found.")
    }

    learningPace = learningPace ? learningPace : "standard"
    const newLearningProgress = await UserLearningProgressModel.create({
        userId: ctx.get("user")._id,
        languagePairId: languagePair._id,
        learningPace: learningPace ? learningPace : "standard",
        loadLimit: pace_thresholds[learningPace]
    })

    // TODO: 

    return success<UserLearningProgress>(ctx, newLearningProgress,201);
})

userLearnProgRoutes.patch('/:id', async (ctx) => {
    const parsed = changeLearningPaceSchema.safeParse(await ctx.req.json().catch(() => null))
    if (!parsed.success) {
        throw badRequest('INVALID_BODY', 'Request body is invalid', {
            issues: parsed.error.issues,
        });
    }

    const {learningPace} = parsed.data

    await UserLearningProgressModel.findOneAndUpdate(
        {_id: ctx.req.param("id")},
        {learningPace: learningPace}
    )

    return success<{}>(ctx, {}, 204)
})

// TODO: Later feature, allow the user to boost load temporarily,

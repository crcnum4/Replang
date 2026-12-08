import { Hono } from 'hono';
import { date, z } from 'zod';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { error, success } from '../../lib/response';
import { requireAuth } from '../../middleware/auth';
import { UserLearningProgressModel, type UserLearningProgress, type SafeUserLearnProg, LEARNING_PACES, pace_thresholds } from '../../models/UserLearningProgress';
import { AuthRouteEnv } from './auth.routes';
import { REVIEW_MODES } from '../../models/Item';
import { ItemReviewEvent, ItemReviewEventModel } from '../../models/ItemReviewEvent';
import { UserItemProgressModel } from '../../models/UserItemProgress';
import mongoose from 'mongoose';
import { LanguagePairModel } from '../../models/LanguagePair';
import { SRSStage, SRSStageModel } from '../../models/SRSStage';
import { LandingStageModel } from '../../models/LandingStage';
import { unlockPSItems, unlockWBItems } from './userItemProg.routes';
import { requirePlatformAdmin } from '../../middleware/platformAdmin';

export const itemReviewRoutes = new Hono<AuthRouteEnv>();

const modeReviewSchema = z.object({
    mode: z.enum(REVIEW_MODES),
    correct: z.boolean(),
    attempts: z.number().int().min(0),
    failures: z.number().int().min(0)
})

const createItemReviewEventSchema = z.object({
    itemId: z.string().trim(),
    srsStage: z.number().int().min(0),
    modes: z.array(modeReviewSchema),
})

const itemReviewEventBody = z.object({
    reviewResult: z.array(createItemReviewEventSchema).min(1)
})

type CreateItemReview = z.infer<typeof createItemReviewEventSchema>

const processReviewEvent = async (
    itemReview: CreateItemReview, 
    languagePairId: string | mongoose.Types.ObjectId,
    userId: string,
) =>{
    const itemProg = await UserItemProgressModel.findOne({
        userId,
        item: itemReview.itemId,
        languagePair: languagePairId,
    })

    if (!itemProg) return null;

    // okay so reviewing. we check the modes. we have total failures. 
    let totalFailures = 0
    let totalCorrect = 0
    // if failure is 1 srsStageAfter is -1
    // if failure is 2 or more srsStageAfter is -2 (max drop of 2 levels)
    // srsStage is max(1, srsStageAfter) as srsStage 1 is minimum.
    // also confirm that attempts is 1 or more for each mode.
    let allModesComplete = true //if any mode is attempt = 0 then false, total failure still applies but can't gain srsStage
    for (const mode of itemReview.modes) {
        if (mode.attempts == 0) {
            allModesComplete = false // did not attempt no SRS increase could still drop if fail on other mode.
        }
        if (!mode.correct) {
            allModesComplete = false // user did not get it correct before submitting
            totalFailures += mode.failures
            continue
        }
        totalFailures += mode.failures
        totalCorrect++
    }

    const newReviewEvent = {
        userId,
        itemId: itemProg.item,
        modes: itemReview.modes,
        allModesComplete,
        totalCorrect,
        totalFailures,
        srsBefore: itemProg.srsStage,
        srsAfter: itemProg.srsStage
    }
    let srsAfter = itemProg.srsStage

    if (allModesComplete && totalFailures === 0) {
        srsAfter += 1
    } else if (totalFailures === 1 ) {
        srsAfter -= 1
    } else if (totalFailures >= 2) {
        srsAfter -= 2
    }
    
    newReviewEvent.srsAfter = Math.max(1, srsAfter)
    return newReviewEvent
}

// TODO: add Landing review logic.

// currently system trusts front end to return all valid modes for the stage and item
// Replang does not certify user language knowledge yet
//   as such users fudging the request bodys modes array in order to force a pass
//   hurts the users only as they won't actualy know the language.
//   later version can add in stricter validations once Replang decides to issue certificates
//      and actually test the users.

itemReviewRoutes.post("/review/:langPairId", requireAuth, async(ctx) => {
    const parsed = itemReviewEventBody.safeParse(await ctx.req.json().catch(() => null))

    if (!parsed.success) {
        throw badRequest('INVALID_BODY', 'Request body is invalid', {
            issues: parsed.error.issues,
        })
    }

    const user = ctx.get('user');
    const langPair = await LanguagePairModel.findById(ctx.req.param('langPairId'))

    if (!langPair) {
        throw notFound("Language pairing not found.")
    }

    const srsStages = await SRSStageModel
        .find()
        .sort({stage: 1})
        .lean<SRSStage[]>()
    
    if (srsStages.length === 0) {
        throw error(ctx, 500, "NO_SRS", "No SRS stages configured")
    }
    const highestStage = srsStages[srsStages.length - 1]
    
    const glidingStage = srsStages.find(
        stage => stage.band === "gliding"
    )

    if (!glidingStage || !highestStage) {
        throw error(ctx, 500, "NO_SRS", "No SRS stages configured")
    }

    const srsStageMap: Record<number, SRSStage> = Object.fromEntries(
        srsStages.map(stage => [stage.stage, stage])
    )

    const firstStar = await LandingStageModel
        .findOne({star: 1})
        .select({intervalMinutes: 1})
        .lean<{intervalMinutes: number}>()
    if (!firstStar) throw error(ctx, 500, "NO_SRS", "No SRS stages configured")

    const results = [];
    const now = new Date()
    const newGlided: mongoose.Types.ObjectId[] = []

    for (const itemReview of parsed.data.reviewResult) {
        const res = await processReviewEvent(itemReview, langPair._id, user._id)
        if (!res) continue

        //two updates need to take place:
        //  1. Save the itemReviewEvent for auditability and historical details
        //  2. update the UserItemProgress, srsAfter, update total incorrect and total correct.
        const itemProg = await UserItemProgressModel.findOne({
            userId: user._id,
            item: res.itemId,
            languagePair: langPair._id
        })
        if (!itemProg) continue;
        const reviewPassedCleanly = res.allModesComplete && res.totalFailures === 0
        if (reviewPassedCleanly) { //stage up, correct, update incorrectChain
            itemProg.lastReviewResult = true
            itemProg.incorrectChain = 0
        } else {
            itemProg.lastReviewResult = false
        }
        const stars: {before: null, after: null | number} = {before: null, after: null}
        if(res.srsAfter > highestStage.stage) {
            itemProg.enteredLandingAt = now
            itemProg.state = "landing"
            itemProg.landingStars = 1
            stars.after = 1
            res.srsAfter = itemProg.srsStage // ensure we don't change the srsStage
            itemProg.nextReviewAt = new Date(now.getTime() + firstStar.intervalMinutes * 60_000)
        }
        if (itemProg.srsStage === 0 && res.srsAfter === 1) {
            itemProg.state = "learning";
            itemProg.learnedAt = now
        }

        if (res.srsAfter === glidingStage.stage && !itemProg.reachedGliding) {
            //user glided! add to new gliding for unlocks
            //yes this can add phrases and sentences but that is okay.
            // while v1 may not have any phrases or sentences that unlock by gliding those
            // future versions may do so if languages can have more complex versions of the same sentences or phrases
            newGlided.push(itemProg.item)
            itemProg.reachedGliding = true
        }
        
        itemProg.srsStage = res.srsAfter
        itemProg.correctCount += res.totalCorrect
        itemProg.incorrectCount += res.totalFailures
        itemProg.incorrectChain += res.totalFailures
        itemProg.maxIncorrectChain = Math.max(itemProg.maxIncorrectChain, itemProg.incorrectChain)
        if (itemProg.state === "learning") {
            const newStage = srsStageMap[itemProg.srsStage]
            if (!newStage) throw error(ctx, 500, "NO_SRS", "No SRS stages configured")
            itemProg.nextReviewAt = new Date(now.getTime() + newStage.intervalMinutes * 60_000) 
        }
        await itemProg.save()
        await ItemReviewEventModel.create({
            userId: user._id,
            itemId: itemProg.item,
            languagePairId: langPair._id,
            modes: res.modes,
            allModesComplete: res.allModesComplete,
            srsBefore: res.srsBefore,
            srsAfter: itemProg.srsStage,
            landingStarsBefore: stars.before,
            landingStarsAfter: stars.after
        })
    }
    await unlockWBItems(user, langPair._id)
    if (newGlided.length > 0) {
        await unlockPSItems(user, langPair._id, newGlided)
    }

    return success(ctx, {}, 204)
})

// currently no reason to view the events by the users.
// later if we add a dashboard for users to review past effort we can add one.
// for now admin only route.
itemReviewRoutes.get("/:langPairId/:userId", requireAuth, requirePlatformAdmin, async (ctx) => {
    const userId = ctx.req.param('userId')
    const langPairId = ctx.req.param('langPairId')
    const itemIdUnsafe = ctx.req.queries('itemid')
    let itemId: undefined | string = undefined
    
    if (itemIdUnsafe && itemIdUnsafe.length > 0) {
        itemId = itemIdUnsafe[0] // only allowing one itemId to start.
    }

    // TODO: Add user, langPair and item checks so an empty array can be explained if it's due to not found issues.

    const reviewEvents = await ItemReviewEventModel.find({
        userId,
        languagePairId: langPairId,
        ...(itemId ? {itemId} : {})
    })

    return success(ctx, reviewEvents)
})
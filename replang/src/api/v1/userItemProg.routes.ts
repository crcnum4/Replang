import { Context, Hono } from 'hono';
import { array, string, z } from 'zod';
import { badRequest, conflict, notFound, unauthorized } from '../../lib/errors';
import { success } from '../../lib/response';
import { requireAuth } from '../../middleware/auth';
import { requirePlatformAdmin } from '../../middleware/platformAdmin';
import { AuthRouteEnv } from './auth.routes';
import mongoose from 'mongoose';
import { User } from '../../models/User';
import { UserLearningProgressModel } from '../../models/UserLearningProgress';
import { ItemModel } from '../../models/Item';
import { UserItemProgressModel } from '../../models/UserItemProgress';

export const userItemProgRoutes = new Hono<AuthRouteEnv>();

// userItemProgressions are created at a few states:
// when the user signs up for a LangPair and have a userLearnPairProgress
// that will unlock the first set of 0 level base and word items.
// later, base and word items unlock:
//      * level up unlocks word and base items in that level with preReqLevelNeed: 0
//      * Base and word items reach Glided and bring BW_Glided >= prereqLevelNeed
// This will be the first function. Unlock base and word items.

// second function will unlock phrases and sentences.
// this will be called by the review process only while the base and word items
// are called on starting a new languagePair

export const unlockWBItems = async (user: User, langPairId: mongoose.Types.ObjectId | string) => {
    const userProgress = await UserLearningProgressModel.findOne({
        userId: user._id,
        languagePairId: langPairId
    });

    if (!userProgress) throw notFound("User not registered for this language pair.")

    const progressionLevel = userProgress.currentLevel;
    // level only increases after review and would trigger new unlocks.
    // user can only unlock next level after gliding all Base and Word items in current level
    // so not previous levels need to be checked.
    // pull count of existing glided levels
    // to do so first pull all items in langpair with progression level
    const itemIds = await ItemModel.distinct("_id", {
        languagePairId: userProgress.languagePairId,
        level: progressionLevel,
        type: {$in: ["base", "word"]}
    }).lean<mongoose.Types.ObjectId[]>()

    const totalGlided = await UserItemProgressModel.countDocuments({
        userId: user._id,
        item: {$in: itemIds},
        reachedGliding: true
    })

    // pull all base and word items from progressionLevel where reqLevelNeeds LTE totalGlided
    const newBWItems = await ItemModel.find({
        languagePairId: userProgress.languagePairId,
        level: progressionLevel,
        type: ["base", "word"],
        preReqLevelNeed: {$lte: totalGlided}
    })

    await UserItemProgressModel.bulkWrite(
        newBWItems.map(item => ({
            updateOne: {
                filter: {
                    userId: user._id,
                    item: item._id,
                    languagePair: userProgress.languagePairId
                },
                update: {
                    $setOnInsert: {
                        userId: user._id,
                        item: item._id,
                        languagePair: userProgress.languagePairId,
                        state: "lesson",
                        unlockedAt: new Date(),
                    }
                },
                upsert: true
            }
        }))
    )
}

export const unlockPSItems = async(
    user: User, 
    langPairId: mongoose.Types.ObjectId | string,
    newGlidedBWItems: mongoose.Types.ObjectId[],
) => {
    const userProgress = await UserLearningProgressModel.findOne({
        userId: user._id,
        languagePairId: langPairId
    });

    if (!userProgress) throw notFound("User not registered for this language pair.")

    const progressionLevel = userProgress.currentLevel;

    const possibleUnlocks = await ItemModel.find({
        languagePairId: userProgress.languagePairId,
        type: {$in: ["phrase", "sentence"]},
        preReqIds: {$in: newGlidedBWItems},
        level: {$lte: progressionLevel}
    })

    const allGlided = await UserItemProgressModel.distinct("item", {
        userId: user._id,
        languagePair: userProgress.languagePairId,
        reachedGliding: true
    })

    const glidedSet = new Set(allGlided.map(id => id.toString()))

    const newlyEligible = possibleUnlocks.filter(item => 
        item.preReqIds.every(id => 
            glidedSet.has(id.toString())
        )
    )

    await UserItemProgressModel.bulkWrite(
        newlyEligible.map(item => ({
            updateOne: {
                filter: {
                    userId: user._id,
                    item: item._id,
                    languagePair: userProgress.languagePairId
                },
                update: {
                    $setOnInsert: {
                        userId: user._id,
                        item: item._id,
                        languagePair: userProgress.languagePairId,
                        state: "lesson",
                        unlockedAt: new Date(),
                    }
                },
                upsert: true
            }
        }))
    )
}

userItemProgRoutes.get('/me/:langPairId', requireAuth, async (ctx) => {
    const user = ctx.get("user");
    //get all current progress.
    const userItemProg = await UserItemProgressModel.find({
        userId: user._id,
        languagePair: ctx.req.param("langPairId"),
    }).select({
        item: 1,
        srsStage: 1,
        nextReviewAt: 1,
        landingStars: 1,
        lastReviewResult: 1
    }).populate("item", "_id, target")

    return success(ctx, userItemProg);
})

userItemProgRoutes.get('/review/:langPairId', requireAuth, async (ctx) => {
    const user = ctx.get("user");
    const userItemProg = await UserItemProgressModel.find({
        userId: user._id,
        languagePair: ctx.req.param("langPairId"),
        nextReviewAt: {$lte: new Date()},
        state: "learning",
    }).select({
        _id: 1,
        item: 1,
        state: 1,
        srsStage: 1,
        nextReviewAt: 1,
    }).populate("item")

    return success(ctx, userItemProg)
})

userItemProgRoutes.get('/learn/:langPairId', requireAuth, async(ctx) => {
    const user = ctx.get('user')
    const learnItems = await UserItemProgressModel.find({
        userId: user._id,
        languagePair: ctx.req.param("langPairId"),
        state: "lesson",
    }).select({
        _id: 1,
        item: 1,
        state: 1,
        srsStage: 1,
        nextReviewAt: 1,
    }).populate("item")
    
    return success(ctx, learnItems);
})
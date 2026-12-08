import { Hono } from 'hono';
import { array, string, z } from 'zod';
import { badRequest, conflict, notFound, unauthorized } from '../../lib/errors';
import { success } from '../../lib/response';
import { requireAuth } from '../../middleware/auth';
import { requirePlatformAdmin } from '../../middleware/platformAdmin';
import { AuthRouteEnv } from './auth.routes';
import { Item, ITEM_TYPES, ItemModel, REVIEW_MODES, SafeItemList } from '../../models/Item';
import { LanguagePairModel } from '../../models/LanguagePair';
import { SourceMap } from 'module';
import mongoose from 'mongoose';

export const itemRoutes = new Hono<AuthRouteEnv>();

const formSchema = z.object({
    value: z.string().trim().min(1),
    kind: z.string().trim().min(1),
})

const variationsSchema = z.object({
    target: z.array(z.string().trim().min(1)).default([]),
    source: z.array(z.string().trim().min(1)).default([]),
}).default({target: [], source:[]})

const audioSchema = z.object({
    url: z.url(),
    speaker: z.string().trim().min(1),
    dialect: z.string().trim().min(1)
})

const imageSchema = z.object({
    url: z.url(),
    alt: z.string().trim(),
    valid: z.boolean()
})

const clozeSchema = z.object({
    text: z.string().trim().min(1),
    answer: z.string().trim().optional(),
    preReqIds: z.array(z.string().trim().min(1)).default([]),
})

const getReviewListSchema = z.object({
    itemIds: z.array(z.string().trim().min(1))
})

const createItemSchema = z.object({
    type: z.enum(ITEM_TYPES),
    level: z.number().int().nonnegative(),
    source: z.string().trim().min(1),
    target: z.string().trim().min(1),
    preReqIds: z.array(z.string().trim().min(1)).default([]),
    preReqLevelNeed: z.number().int().nonnegative().default(0),
    description: z.string().trim().min(1).optional(),
    mnemonic: z.string().trim().min(1).optional(),
    acceptedVariations: variationsSchema,
    forms: z.array(formSchema).default([]),
    examples: z.array(z.string().trim().min(1)).default([]),
    reviewModes: z.array(z.enum(REVIEW_MODES)).default([]),
    audio: z.array(audioSchema).default([]),
    images: z.array(imageSchema).default([]),
    clozes: z.array(clozeSchema).default([])
})

const updateItemSchema = z.object({
    level: z.number().int().nonnegative().optional(),
    source: z.string().trim().min(1).optional(),
    target: z.string().trim().min(1).optional(),
    preReqIds: z.array(z.string().trim().min(1)).optional(),
    preReqLevelNeed: z.number().int().nonnegative().optional(),
    description: z.string().trim().min(1).optional(),
    mnemonic: z.string().trim().min(1).optional(),
    addTargetVariation: z.string().trim().min(1).optional(),
    addSourceVariation: z.string().trim().min(1).lowercase().optional(),
    addForm: formSchema.optional(),
    addExample: z.string().trim().min(1).optional(),
    reviewModes: z.array(z.enum(REVIEW_MODES)).min(1).optional(),
    addAudio: audioSchema.optional(),
    addImage: imageSchema.optional(),
    addCloze: clozeSchema.optional(),
    removeTargetVariation: z.string().trim().min(1).optional(),
    removeSourceVariation: z.string().trim().min(1).optional(),
    removeFormId: z.string().trim().min(1).optional(),
    removeExample: z.string().trim().min(1).optional(),
    removeAudioId: z.string().trim().min(1).optional(),
    removeImageId: z.string().trim().min(1).optional(),
    removeClozeId: z.string().trim().min(1).optional()
})

itemRoutes.get('/lang/:langPairId', requireAuth, async (ctx) => {
    //verify the langpair is valid so the user can know error not empty
    const langPair = await LanguagePairModel.exists({_id: ctx.req.param('langPairId')})

    if (!langPair) {
        throw notFound("That language pair is not valid");
    }

    //this route is to show the user all the words in the given language.
    // for the words that they are learning use the userItemProgress routes
    // returns just the id target and source for the list. For more detail load a single item.
    const items = await ItemModel.find({languagePairId: langPair._id})
        .select<SafeItemList>({
            _id: 1,
            target: 1,
            source: 1,
        }).lean()
    
    return success<SafeItemList[]>(ctx, items);
})

//because users can start without logging in we need to be able to pull
// the 0 level bases and words.
// this would be for the dashboard so just the list of IDs would be enough
// however we'll use SafeItemList since it exists.
itemRoutes.get('/starter/:langPairId', async (ctx) => {
    const langPair = await LanguagePairModel.exists({_id: ctx.req.param('langPairId')})

    if (!langPair) {
        throw notFound("That language pair is not valid");
    }

    const items = await ItemModel.find({
        languagePairId: langPair._id,
        $or: [
            {type: "base"},
            {type: "word"},
        ],
        level: 0,
    }).select<SafeItemList>({
        _id: 1,
        target: 1,
        source: 1,
    }).lean()

    return success<SafeItemList[]>(ctx, items);
})


//unauthorized route to pull item data. Can only pull level 0 item data
itemRoutes.get('/guest/:itemId', async (ctx) => {
    const item = await ItemModel.findById(ctx.req.param('itemId'))

    if (!item) throw notFound("Item not found")
    
    if (item.level > 0)  throw unauthorized("UNAUTHORIZED", "Must log in to access.")
    
    return success<Item>(ctx, item)
})

itemRoutes.get("/:itemId", requireAuth, async (ctx) => {
    const item = await ItemModel.findById(ctx.req.param('itemId'))

    if (!item) throw notFound("Item not found")

    return success<Item>(ctx, item)
})

itemRoutes.query('/review', requireAuth, async (ctx) => {
    const parsed = getReviewListSchema.safeParse(await ctx.req.json().catch(() => null))
    
    if (!parsed.success) {
        throw badRequest('INVALID_BODY', 'Request body is invalid', {
            issues: parsed.error.issues,
        });
    }

    const {itemIds} = parsed.data

    const items = await ItemModel.find({_id: {$in: itemIds}})
        .select({
            preReqIds: 0,
            preReqLevelNeed: 0
        })
    
    return success(ctx, items);
})

itemRoutes.post('/:langPairId', requireAuth, requirePlatformAdmin, async (ctx) => {
    const parsed = createItemSchema.safeParse(await ctx.req.json().catch(() => null))

    if (!parsed.success) {
        throw badRequest('INVALID_BODY', 'Request body is invalid', {
            issues: parsed.error.issues,
        });
    }

    const langPair = await LanguagePairModel.findById(ctx.req.param('langPairId'))

    if (!langPair) {
        throw notFound("Language Pair not found")
    }

    const {
        type, level, source, target, preReqIds, preReqLevelNeed, description,
        mnemonic, acceptedVariations, forms, examples, reviewModes, audio, images, clozes
    } = parsed. data

    const newItem = await ItemModel.create({
        languagePairId: langPair._id,
        type,
        level,
        source,
        target,
        preReqIds,
        preReqLevelNeed,
        description: description ? description : null,
        mnemonic: mnemonic ? mnemonic : null,
        acceptedVariations,
        forms,
        examples,
        reviewModes,
        audio,
        images,
        clozes        
    })

    return success<Item>(ctx, newItem, 201)
})

// TODO: post.("/:langPairId/multi") upload multiple items to the same lang pair
itemRoutes.patch("/:itemId", requireAuth, requirePlatformAdmin, async (ctx) => {
    const parsed = updateItemSchema.safeParse(await ctx.req.json().catch(() => null))

    if (!parsed.success) {
        throw badRequest('INVALID_BODY', 'Request body is invalid', {
            issues: parsed.error.issues,
        }); 
    }

    const item = await ItemModel.findById(ctx.req.param("itemId"))

    if (!item) {
        throw notFound("Item not found");
    }

    const {data} = parsed;

    if (typeof data.level === "number") item.level = data.level;
    if (data.source) item.source = data.source;
    if (data.target) item.target = data.target;
    if (data.preReqIds) item.preReqIds = data.preReqIds.map(p => new mongoose.Types.ObjectId(p));
    if (typeof data.preReqLevelNeed === "number") item.preReqLevelNeed = data.preReqLevelNeed
    if (data.description) item.description = data.description;
    if (data.mnemonic) item.mnemonic = data.mnemonic;
    if (data.addTargetVariation) item.acceptedVariations.target.push(data.addTargetVariation);
    if (data.removeTargetVariation) item.acceptedVariations.target.filter(i => i !== data.removeTargetVariation)
    if (data.addSourceVariation) item.acceptedVariations.source.push(data.addSourceVariation);
    if (data.removeSourceVariation) item.acceptedVariations.source.filter(i => i !== data.removeSourceVariation)
    if (data.addForm) item.forms.push(data.addForm);
    if (data.removeFormId) {
        const form = item.forms.id(data.removeFormId)
        if (form) form.deleteOne()
    }
    if (data.addExample) item.examples.push(data.addExample)
    if (data.removeExample) item.examples.filter(i => i !== data.removeExample);
    if (data.reviewModes) item.reviewModes = data.reviewModes;
    if (data.addAudio) item.audio.push(data.addAudio);
    if (data.removeAudioId) {
        const audio = item.audio.id(data.removeAudioId)
        if (audio) audio.deleteOne()
    }
    if (data.addImage) item.images.push(data.addImage);
    if (data.removeImageId) {
        const image = item.images.id(data.removeImageId);
        if (image) image.deleteOne();
    }
    if (data.addCloze) item.clozes.push(data.addCloze)
    if (data.removeClozeId) {
        const cloze = item.clozes.id(data.removeClozeId)
        if (cloze) cloze.deleteOne()
    }

    await item.save()

    return success<Item>(ctx, item);
})


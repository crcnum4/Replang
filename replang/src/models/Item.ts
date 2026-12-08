import mongoose, { Schema, InferSchemaType, Model } from "mongoose";

export const ITEM_TYPES = ["base", "word", "phrase", "sentence"] as const
export type ItemTypes = typeof ITEM_TYPES[number]
/*
Review modes: ways this item can be reviewed. If text present then available.
s2t: Source to Target - user translates original language to learning language
t2s: Target to Source - user translates learning language to original language
a2s: Audio to Target - user hears the item in learning language and must type it
i2t: Image to Target - user is shown an image and must type the learning language
t2i: Target to Image - user sees learning langauge text and must match it to one of four images.
c: Cloze: TLDR; fill in the blank. _, como esta? enter "hola"
*/
export const REVIEW_MODES = ["s2t", "t2s", "a2t", "i2t", "t2i", "c"] as const
export type ReviewModes = typeof REVIEW_MODES[number]

const FormSchema = new Schema({
    value: {
        type: String,
        required: true
    },
    kind: {
        type: String,
        // feminine
        // plural
        // formal
        // conjugation
        // etc.
    },
    note: String
})

const ItemSchema = new Schema({
    languagePairId: {
        type: Schema.Types.ObjectId,
        ref: "LanguagePair",
        required: true,
        index: true,
    },
    type: {
        type: String,
        enum: ITEM_TYPES,
        required: true,
        index: true,
    },
    level: {
        type: Number,
        required: true,
        index: true,
        default: 0
    },
    source: {
        type: String,
        required: true
    },
    target: {
        type: String,
        required: true
    },
    preReqIds: [{
        type: Schema.Types.ObjectId,
        ref: "Item"
    }],
    preReqLevelNeed: {
        type: Number,
        default: 0,
        min: 0
    },
    description: String,
    mnemonic:String,
    acceptedVariations: {
        type: {
            target: [String],
            source: [String],
        },
        default: {target: [], source: []},
        required: true
    },
    forms: [FormSchema],
    examples: [String],
    reviewModes: [
        {   
            type: String,
            enum: REVIEW_MODES
        }
    ],
    audio: [{
        url: String,
        speaker: String,
        dialect: String
    }],
    images: [{
        url: String,
        alt: String,
        valid: Boolean
    }],
    clozes: [{
        text: String,
        answer: String,
        preReqIds: [{
            type: Schema.Types.ObjectId,
            ref: "Item"
        }]
    }]
},{
    timestamps: true,
    versionKey: false,
    toJSON: {virtuals: true},
    toObject: {virtuals: true}
})

ItemSchema.virtual("isProgressItem").get(function() {
    return this.type === "base" || this.type === "word"
})

export type Item = InferSchemaType<typeof ItemSchema>
export const ItemModel: Model<Item> =
    mongoose.models.Item || mongoose.model<Item>("Item", ItemSchema);

export type SafeItemList = {
    _id: mongoose.Types.ObjectId,
    target: string,
    source: string,
}
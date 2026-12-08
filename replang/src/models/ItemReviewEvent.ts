import mongoose, { Schema, InferSchemaType, Model } from "mongoose";
import { REVIEW_MODES } from "./Item";
import { boolean } from "zod";

const ItemReviewEventSchema = new Schema({
    userId: {
        type: String,
        ref: "User",
        required: true,
        index: true
    },
    itemId: {
        type: mongoose.Types.ObjectId,
        ref: "Item",
        required: true,
        index: true,
    },
    languagePairId: {
        type: mongoose.Types.ObjectId,
        ref: "LanguagePair",
        required: true,
        index: true,
    },
    modes: [{
        mode: {
            type: String,
            enum: REVIEW_MODES,
            required: true
        },
        correct: {
            type: boolean,
            required: true,
        },
        attempts: {
            type: Number,
            required: true,
        },
        failures: {
            type: Number,
            required: true,
        },
    }],
    allModesComplete: Boolean,
    srsBefore: Number,
    srsAfter: Number,
    landingStarsBefore: Number,
    landingStarsAfter: Number,
}, {
    timestamps: true,
    versionKey: false
})

export type ItemReviewEvent = InferSchemaType<typeof ItemReviewEventSchema>
export const ItemReviewEventModel: Model<ItemReviewEvent> =
    mongoose.models.ItemReviewEvent || mongoose.model<ItemReviewEvent>("ItemReviewEvent", ItemReviewEventSchema)
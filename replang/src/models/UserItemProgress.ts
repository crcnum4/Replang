import mongoose, { Schema, InferSchemaType, Model } from "mongoose";
import { boolean, date, number } from "zod";

export const LEARNING_STATES = [
    "eligable", 
    "lesson", 
    "learning", 
    "landing", 
    "landed"
] as const
export type LearningStates = typeof LEARNING_STATES[number]

const UserItemProgressSchema = new Schema({
    userId: {
        type: String,
        ref: "User",
        required: true,
        index: true
    },
    item: {
        type: Schema.Types.ObjectId,
        ref: "Item",
        required: true,
        index: true
    },
    languagePair: {
        type: Schema.Types.ObjectId,
        ref: "LanguagePair",
        required: true,
        index: true
    },
    state: {
        type: String,
        enum: LEARNING_STATES,
        required: true
    },
    srsStage: {
        type: Number,
        required: true,
        default: 0,
    },
    nextReviewAt: {
        type: Date,
        index: true
    },
    landingStars: {
        type: number,
        min: 0,
        max: 3,
        default: 0
    },
    reachedGliding: {
        type: Boolean,
        default: false,
    },
    reachedFlying: {
        type: Boolean,
        default: false
    },
    reachedSoaring: {
        type: Boolean,
        default: false
    },
    unlockedAt: Date,
    learnedAt: Date,
    enteredLandingAt: Date,
    landedAt: Date,
    correctCount: {
        type: Number,
        default: 0
    },
    incorrectCount: {
        type: Number,
        default: 0
    },
    incorrectChain: {
        type: Number,
        default: 0
    },
    maxIncorrectChain: {
        type: Number,
        default: 0
    },
    lastReviewResult: {
        type: boolean,
        default: true,
        index: true
    }
}, {
    timestamps: true,
    versionKey: false
})

UserItemProgressSchema.index(
    {userId: 1, item: 1, languagePair: 1},
    {unique: true},
)

export type UserItemProgress = InferSchemaType<typeof UserItemProgressSchema>
export const UserItemProgressModel: Model<UserItemProgress> = 
    mongoose.models.UserItemProgress || mongoose.model<UserItemProgress>("UserItemProgress", UserItemProgressSchema)

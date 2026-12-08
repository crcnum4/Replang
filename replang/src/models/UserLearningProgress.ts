import mongoose, { Schema, InferSchemaType, Model, Document, HydratedDocFromModel, HydratedDocument } from "mongoose";

export const LEARNING_PACES = ["relaxed", "standard", "ambitious"] as const
export type LearningPaces = typeof LEARNING_PACES[number]
export const pace_thresholds: Record<LearningPaces, number> = {
    "ambitious": 1000,
    "standard": 700,
    "relaxed": 450
}

const UserLearningProgressSchema = new Schema({
    userId: {
        type: String,
        ref: "User",
        required: true,
        index: true
    },
    languagePairId: {
        type: Schema.Types.ObjectId,
        ref: "LanguagePair",
        required: true,
        index: true
    },
    currentLevel: {
        type: Number,
        default: 0,
        required: true
    },
    learningPace: {
        type: String,
        enum: LEARNING_PACES,
        default: "standard",
    },
    loadLimit: {
        type: Number,
        default: pace_thresholds.standard,
    },
    loadJumpExpireAt: {
        type: Date
    },
    progressionTargetRation: {
        type: Number,
        default: 0.4
    },
    reinforcementTargetRatio: {
        type: Number,
        default: 0.6
    }
}, {
    timestamps: true,
    versionKey: false
})

UserLearningProgressSchema.index({userId: 1, languagePairId: 1}, {unique: true})

export type UserLearningProgress = InferSchemaType<typeof UserLearningProgressSchema>
export const UserLearningProgressModel: Model<UserLearningProgress> =
    mongoose.models.UserLearningProgress || mongoose.model<UserLearningProgress>('UserLearningProgress', UserLearningProgressSchema);

type PopulatedLanguagePair = {
    _id: mongoose.Types.ObjectId,
    name: string
}

export type SafeUserLearnProg = Omit<UserLearningProgress,
    | "reinforcementTargetRatio"
    | "progressionTargetRatio"
    | "loadLimit"
    | "languagePairId"
> & {_id: mongoose.Types.ObjectId, languagePairId: PopulatedLanguagePair}

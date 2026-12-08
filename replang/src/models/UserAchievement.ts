import { truncate } from "fs";
import mongoose, { Schema, InferSchemaType, Model } from "mongoose";

const UserAchievementSchema = new Schema({
    userId: {
        type: String,
        ref: "User",
        required: true,
        index: true
    },
    languagePairId: {
        type: mongoose.Types.ObjectId,
        ref: "LanguagePair",
        required: true,
        index: true
    },
    achievementId: {
        type: mongoose.Types.ObjectId,
        ref: "Achievement",
        required: true,
        index: true
    },
    earnedAt: Date

}, {
    timestamps: true,
    versionKey: false
})

UserAchievementSchema.index(
    {userId: 1, languagePairId: 1, AchievementId: 1},
    {unique: true}
)

export type UserAchievement = InferSchemaType<typeof UserAchievementSchema>
export const UserAchievementModel: Model<UserAchievement> =
    mongoose.models.UserAchievement || mongoose.model<UserAchievement>("UserAchievement", UserAchievementSchema)
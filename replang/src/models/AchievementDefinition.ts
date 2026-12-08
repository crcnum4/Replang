import mongoose, { Schema, InferSchemaType, Model } from "mongoose";
import { setSyntheticLeadingComments } from "typescript";
import { stringbool } from "zod";
import { required } from "zod/mini";

export const ACHIEVEMENT_TYPES = [
    "level-type-landed", 
    "level-landed", 
    "item-count-landed", 
    "special"
] as const
export type AchievementTypes = InferSchemaType<typeof ACHIEVEMENT_TYPES[number]>

const AchievementSchema = new Schema({
    key: {
        type: String,
        unique: true
    },
    name: String,
    description: String,
    type: {
        type: String,
        enum: ACHIEVEMENT_TYPES
    },
    requirements: Schema.Types.Mixed
})

export type Achievement = InferSchemaType<typeof AchievementSchema>
export const AchievementModel: Model<Achievement> = 
    mongoose.models.Achievement || mongoose.model<Achievement>("Achievement", AchievementSchema)
import mongoose, { Schema, InferSchemaType, Model } from "mongoose";
import { REVIEW_MODES } from "./Item";

const LandingStageSchema = new Schema({
    star: {
        type: Number,
        min: 1,
        max: 3,
        required: true,
    },
    intervalMinutes: {
        type: Number,
        required: true
    },
    reviewModes: [{
        type: String,
        enum: REVIEW_MODES
    }]
})

export type LandingStage = InferSchemaType<typeof LandingStageSchema>
export const LandingStageModel: Model<LandingStage> = 
    mongoose.models.LandingStage || mongoose.model<LandingStage>("LandingStage", LandingStageSchema)
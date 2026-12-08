import mongoose, { Schema, InferSchemaType, Model } from "mongoose";
import { number } from "zod";
import { REVIEW_MODES } from "./Item";

export const REPLANG_SRS_BANDS = ["fledgling", "gliding", "flying", "soaring"] as const
export type ReplangSRSBands = typeof REPLANG_SRS_BANDS[number]

const SRSStageSchema = new Schema({
    stage: {
        type: Number,
        required: true,
        unique: true,
        index: true,
    },
    band: {
        type: String,
        enum: REPLANG_SRS_BANDS,
        required: true
    },
    intervalMinutes: {
        type: Number,
        required: true
    },
    reviewModes: [{
        type: String,
        enum: REVIEW_MODES
    }],
    loadValue: {
        type: Number,
        required: true
    },
}, {
    timestamps: true,
    versionKey: false
})

export type SRSStage = InferSchemaType<typeof SRSStageSchema>
export const SRSStageModel: Model<SRSStage> =
    mongoose.models.SRSStage || mongoose.model<SRSStage>("SRSStage", SRSStageSchema)

export type SafeSrsStage = Pick<
    SRSStage, 
    | "stage" 
    | "band"
>

export const toSafeSrsStage = (srsStage: SRSStage): SafeSrsStage => ({
    stage: srsStage.stage,
    band: srsStage.band
})
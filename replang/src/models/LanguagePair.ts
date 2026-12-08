import mongoose, { Schema, InferSchemaType, Model } from "mongoose";


const LanguagePairSchema = new Schema({
    // Origin language
    sourceLang: {
        type: String,
        required: true,
        //examples en-US, es-ES
    },
    // learning language
    targetLang: {
        type: String,
        required: true,
        // same as source
    },
    name: {
        type: String,
        required: true,
        // "English to Spanish"
    },
    isActive: {
        type: Boolean,
        default: false
    },
    maxStructuredLevel: {
        type: Number,
        //updates as levels are added.
    },
}, {
    timestamps: true,
    versionKey: false
})

LanguagePairSchema.index({sourceLang: 1, targetLang: 1}, {unique: true})

export type LanguagePair = InferSchemaType<typeof LanguagePairSchema>
export const LanguagePairModel: Model<LanguagePair> =
    mongoose.models.LanguagePair || mongoose.model<LanguagePair>("LanguagePair", LanguagePairSchema)
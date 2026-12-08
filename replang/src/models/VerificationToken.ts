import mongoose, { InferSchemaType, Model, Schema } from "mongoose";
import { required } from "zod/mini";


const VerificationTokenSchema = new Schema(
    {
        userId: {type: String, required: true},
        token: {type: String, required: true},
        type: {
            type: String,
            required: true,
            enum: ['email_verification', 'password_reset']
        },
        expiresAt: {
            type: Date,
            required: true
        }
    },
    {
        timestamps: true,
        versionKey: false
    }
);

VerificationTokenSchema.index({expiresAt: 1}, {expireAfterSeconds: 0})

VerificationTokenSchema.index({userId: 1, type: 1})

export type VerificationToken = InferSchemaType<typeof VerificationTokenSchema>
export const VerificationTokenModel: Model<VerificationToken> = 
    mongoose.models.VerificationToken ||
    mongoose.model<VerificationToken>("VerificationToken", VerificationTokenSchema);
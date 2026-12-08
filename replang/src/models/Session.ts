import mongoose, {InferSchemaType, Schema, Model} from 'mongoose'
import { required } from 'zod/mini'

const SessionSchema = new Schema({
    _id: {
        type: String,
        required: true
    },
    userId: {
        type: String,
        ref: "User",
        required: true,
        index: true
    },
    activeExpires: {
        type: Number,
        required: true
    },
    idleExpires: {
        type: Number,
        required: true
    },
    device: {
        ua: String,
        ip: String,
        name: String,
        platform: String
    }
}, {
    timestamps: true,
    versionKey: false,
    _id: false
})

export type Session = InferSchemaType<typeof SessionSchema>
export const SessionModel: Model<Session> = mongoose.models.Session || mongoose.model<Session>('Session', SessionSchema);
import mongoose, { InferSchemaType, Model, Schema } from "mongoose";

const KeySchema = new Schema ({
    _id: {
        type: String,
        required: true
    },
    userId: {
        type: String,
        ref: "User",
        required: true
    },
    hashedPassword: {
        type: String,
        required: false
    }
}, {
    timestamps: true,
    versionKey: false,
    _id: false
})

export type Key = InferSchemaType<typeof KeySchema>
export const KeyModel: Model<Key> = mongoose.models.Key || mongoose.model<Key>('Key', KeySchema)

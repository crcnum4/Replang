import mongoose, { InferSchemaType, Model, Schema } from "mongoose";
import { required } from "zod/mini";


const AdminAuditLogSchema = new Schema(
    {
        adminId: {
            type: String,
            ref: "User",
            required: true,
        },
        action: {type: String, required: true},
        targetType: {
            type: String,
            enum: ['User', 'Organization', 'ServiceRequest', "Offer", "Transaction", "Verification"],
            required: true
        },
        targetId: {type: String, required: true},
        details: { type: Schema.Types.Mixed, default: null},
        note: {type: String, default: null}
    },
    {
        timestamps: true,
        versionKey: false
    }
)

AdminAuditLogSchema.index({admin: 1, createdAt: -1});
AdminAuditLogSchema.index({action: 1, createdAt: -1});
AdminAuditLogSchema.index({targetType: 1, targetId: 1});
AdminAuditLogSchema.index({createdAt: -1})

export type AdminAuditLog = InferSchemaType<typeof AdminAuditLogSchema>
export const AdminAuditLogModel: Model<AdminAuditLog> =  
    mongoose.models.AdminAuditLog || mongoose.model<AdminAuditLog>('AdminAuditLog', AdminAuditLogSchema)
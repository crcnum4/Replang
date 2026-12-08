import mongoose, { Schema, InferSchemaType, Model } from "mongoose";

export const PLATFORM_ROLES = ["RELANG_ADMIN", "RELANG_SUPPORT", "NONE"] as const
export type PlatformRoles = typeof PLATFORM_ROLES[number]

const UserSchema = new Schema({
    _id: {
        type: String,
        required: true
    },
    firstName: {
        type: String,
        trim: true
    },
    lastName: {
        type: String,
        trim: true
    },
    email: {
        type: String,
        trim: true,
        lowercase: true,
        required: true,
    },
    emailVerifiedAt: {
        type: Date,
        default: null
    },
    tokenVersion: {
        type: Number,
        required: true,
        default: 0,
    },
    platformRole: {
        type: String,
        enum: PLATFORM_ROLES,
        default: "NONE"
    },
    banned: {
        type: Boolean,
        default: false
    },
    banReason: {
        type: String,
        default: null,
    },
    settings: {

    },
    requirePasswordReset: {
        type: Boolean,
        default: false
    },
    createdByAdmin: {
        type: "String",
        ref: "User",
        default: null
    },
    stripeCustomerId: {
        type: String,
        default: null
    },
    subscriptionExpiresAt: {
        type: Date,
        default: null
    }, //TODO: Make sure to create webhook to catch subscription payments
    deletedAt: {
        type: Date,
        default: null
    },
    schedulePurgeAt: {
        type: Date,
        default: null,
    },
    deletionReason: {
        type: String,
        default: null
    }
}, {
    timestamps: true,
    _id: false,
    versionKey: false,
    toJSON: {virtuals: true},
    toObject: {virtuals: true}
})

UserSchema.virtual("Fullname").get(function() {
    if (this.firstName && this.lastName) return `${this.firstName} ${this.lastName}`
    if (this.firstName) return this.firstName
    if (this.lastName) return this.lastName
    return null
})

UserSchema.virtual("isPlatformAdmin").get(function() {
    return this.platformRole === "RELANG_ADMIN" || this.platformRole === "RELANG_SUPPORT" 
})

UserSchema.index({ email: 1 }, {unique: true})
UserSchema.index({ updatedAt: -1 })
UserSchema.index({ deletedAt: 1}, {sparse: true})
UserSchema.index({ stripeCustomerId: 1}, {unique: true, sparse: true})

export type User = InferSchemaType<typeof UserSchema>
export const UserModel: Model<User> =
    mongoose.models.User || mongoose.model<User>('User', UserSchema)

export type SafeUser = Omit<
  User,
  | "stripeCustomerId"
  | "tokenVersion"
  | "createdByAdmin"
  | "deletedAt"
  | "schedulePurgeAt"
  | "deletionReason"
  | "banReason"
>;

export const toSafeUser = (user: User): SafeUser => ({
  _id: user._id,
  firstName: user.firstName,
  lastName: user.lastName,
  email: user.email,
  emailVerifiedAt: user.emailVerifiedAt,
  platformRole: user.platformRole,
  banned: user.banned,
  requirePasswordReset: user.requirePasswordReset,
  subscriptionExpiresAt: user.subscriptionExpiresAt,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});
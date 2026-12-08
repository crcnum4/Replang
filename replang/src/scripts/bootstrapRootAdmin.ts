import crypto from 'node:crypto';
import mongoose, { connectDB } from '../lib/db';
import { hashPassword } from '../auth/zercia';
import { KeyModel } from '../models/Key';
import { UserModel } from '../models/User';

const ROOT_ADMIN_EMAIL = 'crcnum4@gmail.com';

export async function bootstrapRootAdmin() {
  const rootPassword = process.env.REPLANG_ROOT_PASSWORD;
  if (!rootPassword) {
    throw new Error('REPLANG_ROOT_PASSWORD is required to bootstrap the root admin account.');
  }

  await connectDB();

  const email = ROOT_ADMIN_EMAIL.toLowerCase().trim();
  const existing = await UserModel.findOne({ email });

  if (existing) {
    existing.platformRole = 'RELANG_ADMIN';
    existing.emailVerifiedAt ??= new Date();
    await existing.save();

    const keyId = `email:${email}`;
    const hashedPassword = await hashPassword(rootPassword);

    await KeyModel.updateOne(
      { _id: keyId },
      {
        $set: {
          userId: existing._id,
          hashedPassword,
        },
      },
      { upsert: true },
    );

    console.log(`Root admin ensured for ${email}`);
    return;
  }

  const user = await UserModel.create({
    _id: crypto.randomUUID(),
    firstName: 'Replang',
    lastName: 'Admin',
    email,
    platformRole: 'RELANG_ADMIN',
    emailVerifiedAt: new Date(),
  });

  const keyId = `email:${email}`;
  await KeyModel.create({
    _id: keyId,
    userId: user._id,
    hashedPassword: await hashPassword(rootPassword),
  });

  console.log(`Root admin created for ${email}`);
}

if (import.meta.main) {
  bootstrapRootAdmin().catch((error) => {
    console.error('Bootstrap root admin failed:', error);
    process.exit(1);
  }).finally(async () => {
    await mongoose.connection.close()
  });
}
import mongoose from 'mongoose';

export const getMongoUri = (): string => {
    if (process.env.MONGODB_URI) {
        return process.env.MONGODB_URI;
    }

    const databaseName = process.env.NODE_ENV === 'test' ? 'test_replang' : 'mm_replang';
    return `mongodb://localhost:27017/${databaseName}`;
};

export const clearDatabase = async (): Promise<void> => {
    if (!mongoose.connection.db) return;
    await mongoose.connection.db.dropDatabase();
};

export const connectDB = async(): Promise<void> => {
    const uri = getMongoUri();
    const masked = uri.includes('@') ? uri.replace(/:\/\/[^@]+@/, '://*****@') : uri;
    console.log(`[DATABASE] - Connecting to mongoDB ${masked}`)

    try{
        await mongoose.connect(uri)
        console.log("MongoDB connected successfully")
    } catch (error) {
        console.error('MongoDB connection error:', error)
        process.exit(1);
    }
}

mongoose.connection.on('connected', () => {
    console.log(`[MONGOOSE] - connected to MongoDB`)
})

mongoose.connection.on('error', (err) => {
    console.error("[MONGOOSE] - connection error:", err)
})

mongoose.connection.on('disconnected', () => {
    console.log('[MONGOOSE] - disconnected')
})

process.on('SIGINT', async () => {
    await mongoose.connection.close();
    console.log("[DATABASE] - MongoDB connection closed through app termination.")
    process.exit(0)
})

export default mongoose;
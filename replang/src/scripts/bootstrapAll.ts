import mongoose from "mongoose";
import { bootstrapRootAdmin } from "./bootstrapRootAdmin";
import { bootstrapSrsStage } from "./bootstrapSrsStages";

const bootstrapAll = async () => {
    console.log("Bootstraping admin...")
    await bootstrapRootAdmin()
    console.log("Bootstraping SRS Stages...")
    await bootstrapSrsStage()
}

if (import.meta.main) {
  bootstrapAll().catch((error) => {
    console.error('Bootstrap srs stage failed:', error);
    process.exit(1);
  }).finally(async () => {
    await mongoose.connection.close()
  });
}
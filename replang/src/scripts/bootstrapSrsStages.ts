import mongoose, { connectDB } from '../lib/db';
import { ReviewModes } from '../models/Item';
import {REPLANG_SRS_BANDS, ReplangSRSBands, SRSStageModel} from '../models/SRSStage'
import { UserModel } from '../models/User';
import { bootstrapRootAdmin } from './bootstrapRootAdmin';
const srsStages: {
    stage: number, 
    band: ReplangSRSBands, 
    intervalMinutes: number,
    reviewModes: ReviewModes[],
    loadValue: number
}[] = [
    {
        stage: 1,
        band: "fledgling",
        intervalMinutes: 4 * 60,
        reviewModes: ["s2t", 't2s'],
        loadValue: 7,
    },{
        stage: 2,
        band: "fledgling",
        intervalMinutes: 6 * 60,
        reviewModes: ["s2t", 't2s'],
        loadValue: 7,
    }, {
        stage: 3,
        band: "fledgling",
        intervalMinutes: 12 * 60,
        reviewModes: ["s2t", 't2s'],
        loadValue: 6,
    },{
        stage: 4,
        band: "fledgling",
        intervalMinutes: 1 * 24 * 60,
        reviewModes: ["s2t", 't2s'],
        loadValue: 6,
    }, {
        stage: 5,
        band: "fledgling",
        intervalMinutes: 2 * 24 * 60,
        reviewModes: ["s2t", 't2s', 'a2t'],
        loadValue: 6,
    }, {
        stage: 6,
        band: "gliding",
        intervalMinutes: 5 * 24 * 60,
        reviewModes: ["s2t", 't2s', 'a2t'],
        loadValue: 5,
    }, {
        stage: 7,
        band: "gliding",
        intervalMinutes: 10 * 24 * 60,
        reviewModes: ["s2t", 'a2t'],
        loadValue: 5,
    }, {
        stage: 8,
        band: "gliding",
        intervalMinutes: 2 * 7 * 24 * 60,
        reviewModes: ["s2t", 'a2t', 't2i'],
        loadValue: 4,
    }, {
        stage: 9,
        band: "flying",
        intervalMinutes: 10 * 24 * 60,
        reviewModes: ["s2t", 'a2t', 't2i', 'i2t', "c"],
        loadValue: 4,
    }, {
        stage: 10,
        band: "flying",
        intervalMinutes: 2 * 7 * 24 * 60,
        reviewModes: ["s2t", 'a2t', 't2i', 'i2t', 'c'],
        loadValue: 3,
    }, {
        stage: 11,
        band: "flying",
        intervalMinutes: 4 * 7 * 24 * 60,
        reviewModes: ['a2t', 't2i', 'i2t', 'c'],
        loadValue: 2,
    },{
        stage: 12,
        band: "soaring",
        intervalMinutes: 2 * 4 * 7 * 24 * 60,
        reviewModes: ['a2t', 't2i', 'i2t', 'c'],
        loadValue: 1,
    }
]

export const bootstrapSrsStage = async () => {

    for (const srsStage of srsStages) {
        await SRSStageModel.create({
            stage: srsStage.stage,
            band: srsStage.band,
            intervalMinutes: srsStage.intervalMinutes,
            reviewModes: srsStage.reviewModes,
            loadValue: srsStage.loadValue
        })
    }
    console.log("SRS Stages added")
    return
}

if (import.meta.main) {
  bootstrapSrsStage().catch((error) => {
    console.error('Bootstrap srs stage failed:', error);
    process.exit(1);
  }).finally(async () => {
    await mongoose.connection.close()
  });
}
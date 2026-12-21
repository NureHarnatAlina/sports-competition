import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { RaceParticipant } from './race-participant';
import { Checkpoint } from './checkpoint';

export type CheckpointResultDocument = HydratedDocument<CheckpointResult>;

@Schema({
  collection: 'checkpoint_results',
  timestamps: false,
  versionKey: false,
  autoIndex: false,
  autoCreate: false,
})
export class CheckpointResult {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: RaceParticipant.name,
    required: true,
  })
  raceParticipantId!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: Checkpoint.name,
    required: true,
  })
  checkpointId!: Types.ObjectId;

  @Prop({ required: true })
  passedAt!: Date;

  // These derived metrics may be missing or null until fully computed for an unfinished result.
  @Prop()
  elapsedTimeMs?: number;

  @Prop()
  segmentSpeedKmh?: number;

  @Prop()
  position?: number;

  @Prop()
  gapToLeaderMs?: number;
}

export const CheckpointResultSchema =
  SchemaFactory.createForClass(CheckpointResult);

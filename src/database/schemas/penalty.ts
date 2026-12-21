import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { RaceParticipant } from './race-participant';

export type PenaltyDocument = HydratedDocument<Penalty>;

@Schema({
  collection: 'penalties',
  timestamps: false,
  versionKey: false,
  autoIndex: false,
  autoCreate: false,
})
export class Penalty {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: RaceParticipant.name,
    required: true,
  })
  raceParticipantId!: Types.ObjectId;

  @Prop({ required: true })
  reason!: string;

  @Prop({ type: Number, required: true })
  penaltyTimeMs!: number;

  @Prop({ type: Date, required: true })
  issuedAt!: Date;
}

export const PenaltySchema = SchemaFactory.createForClass(Penalty);

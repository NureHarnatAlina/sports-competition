import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { Race } from './race';
import { Athlete } from './athlete';

export type RaceParticipantDocument = HydratedDocument<RaceParticipant>;

@Schema({
  collection: 'race_participants',
  timestamps: false,
  versionKey: false,
  autoIndex: false,
  autoCreate: false,
})
export class RaceParticipant {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: Race.name,
    required: true,
  })
  raceId!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: Athlete.name,
    required: true,
  })
  athleteId!: Types.ObjectId;

  @Prop({ type: Number, required: true })
  bibNumber!: number;

  @Prop({ type: Date, required: true })
  startTime!: Date;

  @Prop({ type: Date })
  finishTime?: Date | null;

  @Prop({ type: Number })
  totalTimeMs?: number | null;

  @Prop({ type: Number })
  finalRank?: number | null;

  @Prop({ required: true })
  status!: string;
}

export const RaceParticipantSchema =
  SchemaFactory.createForClass(RaceParticipant);

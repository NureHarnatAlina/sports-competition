import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { Competition } from './competition';

export type RaceDocument = HydratedDocument<Race>;

@Schema({
  collection: 'races',
  timestamps: false,
  versionKey: false,
  autoIndex: false,
  autoCreate: false,
})
export class Race {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: Competition.name,
    required: true,
  })
  competitionId!: Types.ObjectId;

  @Prop({ required: true })
  name!: string;

  @Prop({ required: true })
  distanceMeters!: number;

  @Prop({ required: true })
  startTime!: Date;

  @Prop({ required: true })
  startIntervalSeconds!: number;

  @Prop({ required: true })
  status!: string;
}

export const RaceSchema = SchemaFactory.createForClass(Race);

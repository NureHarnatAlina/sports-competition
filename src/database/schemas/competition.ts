import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type CompetitionDocument = HydratedDocument<Competition>;

@Schema({
  collection: 'competitions',
  timestamps: false,
  versionKey: false,
  autoIndex: false,
  autoCreate: false,
})
export class Competition {
  @Prop({ required: true })
  name!: string;

  @Prop({ required: true })
  sportType!: string;

  @Prop({ required: true })
  startDate!: Date;

  @Prop({ required: true })
  endDate!: Date;
}

export const CompetitionSchema = SchemaFactory.createForClass(Competition);

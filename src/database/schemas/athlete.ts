import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type AthleteDocument = HydratedDocument<Athlete>;

@Schema({
  collection: 'athletes',
  timestamps: false,
  versionKey: false,
  autoIndex: false,
  autoCreate: false,
})
export class Athlete {
  @Prop({ required: true })
  firstName!: string;

  @Prop({ required: true })
  lastName!: string;

  @Prop({ required: true })
  country!: string;

  @Prop()
  birthDate?: Date;
}

export const AthleteSchema = SchemaFactory.createForClass(Athlete);

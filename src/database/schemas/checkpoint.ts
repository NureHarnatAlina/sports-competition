import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { Race } from './race';

export type CheckpointDocument = HydratedDocument<Checkpoint>;

@Schema({
  collection: 'checkpoints',
  timestamps: false,
  versionKey: false,
  autoIndex: false,
  autoCreate: false,
})
export class Checkpoint {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: Race.name,
    required: true,
  })
  raceId!: Types.ObjectId;

  @Prop({ required: true })
  sequenceNumber!: number;

  @Prop({ required: true })
  distanceFromStartMeters!: number;
}

export const CheckpointSchema = SchemaFactory.createForClass(Checkpoint);

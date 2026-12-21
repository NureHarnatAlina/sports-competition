import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EnvModule } from '../env/env.module';
import { EnvService } from '../env/services';
import { EnvKey } from '../env/enums';
import { MigrationService } from './migration.service';
import {
  Athlete,
  AthleteSchema,
  Competition,
  CompetitionSchema,
  Race,
  RaceSchema,
  Checkpoint,
  CheckpointSchema,
  RaceParticipant,
  RaceParticipantSchema,
  CheckpointResult,
  CheckpointResultSchema,
  Penalty,
  PenaltySchema,
} from './schemas';

@Module({
  imports: [
    MongooseModule.forRootAsync({
      imports: [EnvModule],
      inject: [EnvService],
      useFactory: (envService: EnvService) => ({
        uri: envService.getValue(EnvKey.MongoDbUri),
      }),
    }),
    MongooseModule.forFeature([
      { name: Athlete.name, schema: AthleteSchema },
      { name: Competition.name, schema: CompetitionSchema },
      { name: Race.name, schema: RaceSchema },
      { name: Checkpoint.name, schema: CheckpointSchema },
      { name: RaceParticipant.name, schema: RaceParticipantSchema },
      { name: CheckpointResult.name, schema: CheckpointResultSchema },
      { name: Penalty.name, schema: PenaltySchema },
    ]),
  ],
  providers: [MigrationService],
  exports: [MongooseModule],
})
export class DatabaseModule {}

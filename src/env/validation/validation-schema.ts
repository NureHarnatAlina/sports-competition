import { IsNumber, IsString } from 'class-validator';
import { EnvKey } from '../enums';

export class EnvironmentVariables {
  @IsNumber()
  [EnvKey.Port]!: number;

  @IsString()
  [EnvKey.MongoDbUri]!: string;
}

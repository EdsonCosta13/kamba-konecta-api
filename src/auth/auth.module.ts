import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuth } from './jwt-auth.provider';
import { TypeOrmRefreshTokenStore } from './typeorm-refresh-token.store';

// O AuthenticationModule (global) é configurado no AppModule; aqui ficam o provider de JWT,
// o armazenamento dos refresh tokens e as rotas de registo e sessão.
@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [AuthService, JwtAuth, TypeOrmRefreshTokenStore],
})
export class AuthModule {}

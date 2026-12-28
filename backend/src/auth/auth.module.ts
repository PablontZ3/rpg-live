import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { OauthController } from './oauth.controller';
import { OauthService } from './oauth.service';
import { JwtStrategy } from './jwt.strategy';

@Module({
  imports: [
    PassportModule,
    // En una factoría: al cargar este archivo, backend/.env puede no haberse leído aún
    JwtModule.registerAsync({
      useFactory: () => ({ secret: process.env.JWT_SECRET, signOptions: { expiresIn: '7d' } }),
    }),
  ],
  providers: [AuthService, OauthService, JwtStrategy],
  controllers: [AuthController, OauthController],
  exports: [JwtModule, AuthService],
})
export class AuthModule {}

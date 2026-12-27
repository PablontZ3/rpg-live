import { BadRequestException, Injectable, UnauthorizedException, ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto, RecoverPasswordDto } from './dto/password.dto';
import { PROVIDERS } from './oauth.providers';
import { newRecoveryCode, normalizeEmail, plainRecoveryCode } from './credentials';

export interface JwtPayload {
  sub: string; // userId
  role: 'PLAYER' | 'MASTER';
  displayName: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async register(dto: RegisterDto) {
    const email = normalizeEmail(dto.email);
    if (await this.findByEmail(email)) throw new ConflictException('Ese email ya está registrado.');

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const recovery = await this.recoveryCode();
    const user = await this.prisma.user
      .create({ data: { email, passwordHash, recoveryCodeHash: recovery.hash, displayName: dto.displayName, role: 'PLAYER' } })
      .catch((error) => {
        // Un doble toque llega aquí dos veces antes de que exista el primero
        if (error?.code === 'P2002') throw new ConflictException('Ese email ya está registrado.');
        throw error;
      });
    return { ...this.buildToken(user.id, user.role as 'PLAYER' | 'MASTER', user.displayName), recoveryCode: recovery.code };
  }

  async login(dto: LoginDto) {
    return this.tokenFor(await this.checkCredentials(dto));
  }

  async checkCredentials(dto: LoginDto) {
    const user = await this.findByEmail(dto.email);
    if (!user) throw new UnauthorizedException('Credenciales inválidas.');
    if (!user.passwordHash) throw new UnauthorizedException('Esa cuenta no tiene contraseña: entra con el botón de la plataforma con la que la creaste.');
    if (!(await bcrypt.compare(dto.password, user.passwordHash))) throw new UnauthorizedException('Credenciales inválidas.');
    return user;
  }

  tokenFor(user: { id: string; role: string; displayName: string }) {
    return this.buildToken(user.id, user.role as 'PLAYER' | 'MASTER', user.displayName);
  }

  /**
   * Antes el correo distinguía mayúsculas, así que puede haber dos cuentas que
   * solo se diferencien en eso: gana la que coincide tal cual.
   */
  async findByEmail(email: string) {
    const exact = await this.prisma.user.findUnique({ where: { email } });
    if (exact) return exact;
    // Prisma lo compara con ILIKE, donde un "_" vale por cualquier letra: se comprueba otra vez aquí
    const wanted = normalizeEmail(email);
    const similar = await this.prisma.user.findMany({ where: { email: { equals: wanted, mode: 'insensitive' } }, orderBy: { createdAt: 'asc' } });
    return similar.find((user) => normalizeEmail(user.email!) === wanted) ?? null;
  }

  /** El código solo se enseña una vez: en la base queda cifrado, como la contraseña */
  private async recoveryCode() {
    const code = newRecoveryCode();
    return { code, hash: await bcrypt.hash(plainRecoveryCode(code), 10) };
  }

  async account(userId: string) {
    const { email, displayName, recoveryCodeHash, passwordHash, logins } = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { logins: { orderBy: { createdAt: 'asc' } } },
    });
    return {
      email,
      displayName,
      hasRecoveryCode: !!recoveryCodeHash,
      hasPassword: !!passwordHash,
      logins: logins.map(({ provider }) => ({ id: provider, name: PROVIDERS[provider]?.name ?? provider })),
    };
  }

  /** No es un 401: eso cerraría la sesión de quien solo se ha equivocado al escribirla */
  private async assertPassword(userId: string, password: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.passwordHash) throw new BadRequestException('Tu cuenta todavía no tiene contraseña. Créala primero.');
    if (!(await bcrypt.compare(password, user.passwordHash))) throw new BadRequestException('Tu contraseña actual no es esa.');
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    if (!dto.currentPassword) return this.createPassword(userId, dto.newPassword);
    await this.assertPassword(userId, dto.currentPassword);
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(dto.newPassword, 10) } });
    return { message: 'Contraseña cambiada.' };
  }

  /** La primera de una cuenta creada con otra plataforma. Sin correo no serviría: no habría con qué entrar */
  private async createPassword(userId: string, password: string) {
    const passwordHash = await bcrypt.hash(password, 10);
    const { count } = await this.prisma.user.updateMany({ where: { id: userId, passwordHash: null, email: { not: null } }, data: { passwordHash } });
    if (count === 0) throw new BadRequestException('Escribe tu contraseña actual.');
    return { message: 'Contraseña creada. Ya puedes entrar también con tu correo.' };
  }

  /** Crea un código nuevo; el anterior deja de valer */
  async createRecoveryCode(userId: string, password: string) {
    await this.assertPassword(userId, password);
    const { code, hash } = await this.recoveryCode();
    await this.prisma.user.update({ where: { id: userId }, data: { recoveryCodeHash: hash } });
    return { recoveryCode: code };
  }

  /** Cada código sirve una sola vez: al usarlo se entrega otro */
  async recover(dto: RecoverPasswordDto) {
    const user = await this.findByEmail(dto.email);
    const valid = !!user?.recoveryCodeHash && (await bcrypt.compare(plainRecoveryCode(dto.recoveryCode), user.recoveryCodeHash));
    if (!valid) throw new UnauthorizedException('El correo o el código de recuperación no son correctos.');

    const next = await this.recoveryCode();
    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    // Condicional: si llega dos veces, el mismo código no vale para las dos
    const { count } = await this.prisma.user.updateMany({
      where: { id: user.id, recoveryCodeHash: user.recoveryCodeHash },
      data: { passwordHash, recoveryCodeHash: next.hash },
    });
    if (count === 0) throw new UnauthorizedException('Ese código ya se ha usado.');
    return { ...this.buildToken(user.id, user.role as 'PLAYER' | 'MASTER', user.displayName), recoveryCode: next.code };
  }

  /** Token de un solo uso, sin usuario asociado, para la Pantalla General (solo lectura) */
  issueSpectatorToken(campaignCode: string) {
    return this.jwt.sign(
      { spectator: true, campaignCode },
      { expiresIn: '12h' },
    );
  }

  /** Genera un nuevo token JWT con el payload especificado (para auto-upgrade de role) */
  generateToken(userId: string, role: 'PLAYER' | 'MASTER', displayName: string): string {
    const payload: JwtPayload = { sub: userId, role, displayName };
    return this.jwt.sign(payload);
  }

  private buildToken(userId: string, role: 'PLAYER' | 'MASTER', displayName: string) {
    const payload: JwtPayload = { sub: userId, role, displayName };
    return { accessToken: this.jwt.sign(payload), user: payload };
  }
}

import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { QueryFailedError } from 'typeorm';
import { env } from '../../config/env';
import { AppDataSource } from '../../database/data-source';
import { User, USER_ROLES, type UserRole } from '../../entities/user.entity';
import type { AuthUser } from '../../types/express';
import { HttpError } from '../../utils/http-error';
import type { LoginInput, RegisterInput } from './auth.schemas';

const PG_UNIQUE_VIOLATION = '23505';

// Compared against when the email is unknown so that response time does not reveal
// whether an account exists.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('timing-attack-mitigation', env.BCRYPT_SALT_ROUNDS);

export interface UserDto {
  id: string;
  email: string;
  role: UserRole;
  created_at: string;
}

export interface AuthResult {
  token: string;
  token_type: 'Bearer';
  expires_in: string;
  user: UserDto;
}

interface TokenPayload {
  sub: string;
  role: UserRole;
}

export function toUserDto(user: User): UserDto {
  return { id: user.id, email: user.email, role: user.role, created_at: user.createdAt.toISOString() };
}

function signToken(user: User): string {
  return jwt.sign({ role: user.role }, env.JWT_SECRET, {
    subject: user.id,
    algorithm: 'HS256',
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

function toAuthResult(user: User): AuthResult {
  return { token: signToken(user), token_type: 'Bearer', expires_in: env.JWT_EXPIRES_IN, user: toUserDto(user) };
}

export async function register(input: RegisterInput): Promise<AuthResult> {
  const users = AppDataSource.getRepository(User);
  if (await users.existsBy({ email: input.email })) {
    throw HttpError.conflict('A user with this email already exists');
  }

  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_SALT_ROUNDS);
  try {
    // Public registration always creates customers; admins are provisioned by the seed.
    const user = await users.save(users.create({ email: input.email, passwordHash, role: 'customer' }));
    return toAuthResult(user);
  } catch (error) {
    // Two concurrent registrations with the same email.
    if (error instanceof QueryFailedError && (error.driverError as { code?: string })?.code === PG_UNIQUE_VIOLATION) {
      throw HttpError.conflict('A user with this email already exists');
    }
    throw error;
  }
}

export async function login(input: LoginInput): Promise<AuthResult> {
  const user = await AppDataSource.getRepository(User)
    .createQueryBuilder('user')
    .addSelect('user.passwordHash')
    .where('user.email = :email', { email: input.email })
    .getOne();

  const passwordMatches = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
  if (!user || !passwordMatches) {
    throw HttpError.unauthorized('Invalid email or password');
  }

  return toAuthResult(user);
}

/** Verifies a JWT and loads the current state of its user (role changes and deletions apply immediately). */
export async function resolveUserFromToken(token: string): Promise<AuthUser> {
  let payload: TokenPayload;
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof decoded === 'string' || typeof decoded.sub !== 'string') throw new Error('Malformed token');
    payload = { sub: decoded.sub, role: decoded.role as UserRole };
  } catch {
    throw HttpError.unauthorized('Invalid or expired token');
  }

  const user = await AppDataSource.getRepository(User).findOne({
    where: { id: payload.sub },
    select: { id: true, email: true, role: true },
  });
  if (!user || !USER_ROLES.includes(user.role)) {
    throw HttpError.unauthorized('Invalid or expired token');
  }

  return { id: user.id, email: user.email, role: user.role };
}

export async function getProfile(userId: string): Promise<UserDto> {
  const user = await AppDataSource.getRepository(User).findOneBy({ id: userId });
  if (!user) throw HttpError.unauthorized('Invalid or expired token');
  return toUserDto(user);
}

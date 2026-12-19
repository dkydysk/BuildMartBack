import bcrypt from 'bcryptjs';
import { env } from '../../config/env';

/**
 * Password hashing.
 *
 * Algorithm: bcrypt (the `bcryptjs` implementation). Every call generates a new random salt,
 * and the work factor is BCRYPT_SALT_ROUNDS (10 by default = 2^10 key expansion rounds).
 * The result, e.g. `$2b$10$<22-char salt><31-char hash>`, contains the algorithm version, cost
 * and salt, and is the only thing stored in the database (users.password_hash).
 */
export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, env.BCRYPT_SALT_ROUNDS);
}

/** Re-hashes the password with the salt and cost taken from `hash` and compares the results. */
export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/**
 * Valid bcrypt hash of a throw-away password. Login compares against it when the email is
 * unknown, so the response time does not reveal whether an account exists.
 */
export const DUMMY_PASSWORD_HASH = bcrypt.hashSync('timing-attack-mitigation', env.BCRYPT_SALT_ROUNDS);

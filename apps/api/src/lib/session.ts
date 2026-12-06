import { SignJWT, jwtVerify } from 'jose';
import type { AdminProfile } from '@agrixore/shared';

const ISSUER = 'agrixore-api';
const AUDIENCE = 'agrixore-admin';

export interface Sessions {
  issue(admin: AdminProfile): Promise<string>;
  /** Returns the admin id for a valid, unexpired token, otherwise null. */
  verify(token: string): Promise<string | null>;
}

export function createSessions(secret: string, hours: number): Sessions {
  const key = new TextEncoder().encode(secret);
  return {
    issue: (admin) =>
      new SignJWT({ role: admin.role })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(admin.id)
        .setIssuer(ISSUER)
        .setAudience(AUDIENCE)
        .setIssuedAt()
        .setExpirationTime(`${hours}h`)
        .sign(key),
    async verify(token) {
      try {
        const { payload } = await jwtVerify(token, key, { issuer: ISSUER, audience: AUDIENCE, algorithms: ['HS256'] });
        return typeof payload.sub === 'string' ? payload.sub : null;
      } catch {
        return null;
      }
    },
  };
}

const FARMER_AUDIENCE = 'agrixore-farmer';

export interface FarmerSessions {
  issue(farmerId: string, version: number): Promise<string>;
  /** The farmer id and session version of a valid, unexpired token, otherwise null. */
  verify(token: string): Promise<{ id: string; version: number } | null>;
}

/**
 * Marketplace sign-ins. Same secret as the admin, but a different audience, so a farmer token is never accepted as an
 * admin token (and the other way round). The version lets a password reset or a block end every old sign-in.
 */
export function createFarmerSessions(secret: string, days = 60): FarmerSessions {
  const key = new TextEncoder().encode(secret);
  return {
    issue: (id, version) =>
      new SignJWT({ sv: version }).setProtectedHeader({ alg: 'HS256' }).setSubject(id).setIssuer(ISSUER).setAudience(FARMER_AUDIENCE).setIssuedAt().setExpirationTime(`${days}d`).sign(key),
    async verify(token) {
      try {
        const { payload } = await jwtVerify(token, key, { issuer: ISSUER, audience: FARMER_AUDIENCE, algorithms: ['HS256'] });
        return typeof payload.sub === 'string' && typeof payload.sv === 'number' ? { id: payload.sub, version: payload.sv } : null;
      } catch {
        return null;
      }
    },
  };
}

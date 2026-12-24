import { Request, Response, NextFunction } from 'express';
import * as jose from 'jose';

export interface AuthUser {
  uid: string;
  email?: string;
  name?: string;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

let jwks: ReturnType<typeof jose.createRemoteJWKSet> | null = null;
let jwksUrl: string | null = null;

/** The JWKS is created lazily so tests and deploys can set env vars before first use. */
function getJwks() {
  const url =
    process.env.AUTH_HUB_JWKS_URL || 'http://localhost:3000/api/v1/oidc/.well-known/jwks.json';
  if (!jwks || jwksUrl !== url) {
    jwks = jose.createRemoteJWKSet(new URL(url));
    jwksUrl = url;
  }
  return jwks;
}

/**
 * Verifies the AuthHub access token (RS256 JWT) sent as `Authorization: Bearer <token>`.
 */
export const verifyToken = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ status: 'error', message: 'Unauthorized: No token provided' });
  }

  const token = authHeader.slice('Bearer '.length).trim();

  try {
    const { payload } = await jose.jwtVerify(token, getJwks(), {
      issuer: process.env.AUTH_HUB_URL || 'http://localhost:3000',
      algorithms: ['RS256'],
    });

    if (!payload.sub) {
      return res.status(401).json({ status: 'error', message: 'Unauthorized: Token has no subject' });
    }

    req.user = {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      name: typeof payload.name === 'string' ? payload.name : undefined,
    };
    next();
  } catch (error: any) {
    if (process.env.NODE_ENV !== 'test') {
      console.error('Error verifying AuthHub JWT:', error?.code || error?.message);
    }
    return res.status(401).json({ status: 'error', message: 'Unauthorized: Invalid token' });
  }
};

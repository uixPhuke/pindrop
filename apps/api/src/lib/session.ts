import { randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type { Request, Response } from 'express';
import { ApiError } from './errors.js';

const cookieName = 'pindrop_session';
const sessionSeconds = 7 * 24 * 60 * 60;

export async function signOwnerSession(ownerId: string, secret: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('pindrop')
    .setAudience('pindrop-owner')
    .setSubject(ownerId)
    .setIssuedAt()
    .setExpirationTime(`${sessionSeconds}s`)
    .setJti(randomUUID())
    .sign(new TextEncoder().encode(secret));
}

export async function verifyOwnerSession(token: string, secret: string): Promise<string> {
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
      algorithms: ['HS256'],
      issuer: 'pindrop',
      audience: 'pindrop-owner',
    });
    if (!payload.sub || !payload.jti || !payload.iat || !payload.exp || !/^[0-9a-f]{24}$/i.test(payload.sub)) {
      throw new Error('Incomplete owner session');
    }
    return payload.sub;
  } catch {
    throw new ApiError(401, 'unauthenticated', 'Sign in to continue.');
  }
}

export function readOwnerCookie(request: Request): string | null {
  const header = request.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${cookieName}=`)) {
      const value = trimmed.slice(cookieName.length + 1);
      return value.length > 0 && value.length <= 4096 ? value : null;
    }
  }
  return null;
}

export function setOwnerCookie(response: Response, token: string, production: boolean): void {
  response.cookie(cookieName, token, {
    httpOnly: true,
    secure: production,
    sameSite: 'lax',
    path: '/api/v1',
    maxAge: sessionSeconds * 1000,
  });
}

export function clearOwnerCookie(response: Response, production: boolean): void {
  response.clearCookie(cookieName, {
    httpOnly: true,
    secure: production,
    sameSite: 'lax',
    path: '/api/v1',
  });
}

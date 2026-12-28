import type { RequestHandler } from 'express';
import { loginBodySchema, registerBodySchema, userViewSchema } from '@pindrop/shared';
import type { ApiEnvironment } from '../config/env.js';
import { clearOwnerCookie, setOwnerCookie, signOwnerSession } from '../lib/session.js';
import { loginOwner, registerOwner } from '../services/authService.js';

interface AuthController {
  register: RequestHandler;
  login: RequestHandler;
  logout: RequestHandler;
  me: RequestHandler;
}

export function authController(env: ApiEnvironment): AuthController {
  const production = env.nodeEnv === 'production';

  const register: RequestHandler = async (request, response) => {
    const user = await registerOwner(registerBodySchema.parse(request.body));
    setOwnerCookie(response, await signOwnerSession(user.id, env.jwtSecret), production);
    response.status(201).json({ user });
  };

  const login: RequestHandler = async (request, response) => {
    const user = await loginOwner(loginBodySchema.parse(request.body));
    setOwnerCookie(response, await signOwnerSession(user.id, env.jwtSecret), production);
    response.json({ user });
  };

  const logout: RequestHandler = (_request, response) => {
    clearOwnerCookie(response, production);
    response.status(204).end();
  };

  const me: RequestHandler = (_request, response) => {
    response.json({ user: userViewSchema.parse(response.locals.owner) });
  };

  return { register, login, logout, me };
}

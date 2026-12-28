import type { RequestHandler } from 'express';
import {
  ownerPinsListQuerySchema,
  pinIdParamsSchema,
  pinStatusPatchBodySchema,
  projectIdParamsSchema,
  userViewSchema,
} from '@pindrop/shared';
import { getOwnerPin, listOwnerPins, setOwnerPinStatus } from '../services/pinService.js';

export const ownerPinController: {
  list: RequestHandler;
  get: RequestHandler;
  patch: RequestHandler;
} = {
  list: async (request, response) => {
    const owner = userViewSchema.parse(response.locals.owner);
    const { projectId } = projectIdParamsSchema.parse(request.params);
    response.json(await listOwnerPins(owner.id, projectId, ownerPinsListQuerySchema.parse(request.query)));
  },
  get: async (request, response) => {
    const owner = userViewSchema.parse(response.locals.owner);
    const { projectId, pinId } = pinIdParamsSchema.parse(request.params);
    response.json(await getOwnerPin(owner.id, projectId, pinId));
  },
  patch: async (request, response) => {
    const owner = userViewSchema.parse(response.locals.owner);
    const { projectId, pinId } = pinIdParamsSchema.parse(request.params);
    const { status } = pinStatusPatchBodySchema.parse(request.body);
    response.json({ pin: await setOwnerPinStatus(owner.id, projectId, pinId, status) });
  },
};

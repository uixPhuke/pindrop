import type { RequestHandler } from 'express';
import {
  ownerPinsListQuerySchema,
  ownerReplyBodySchema,
  pinIdParamsSchema,
  pinStatusPatchBodySchema,
  projectIdParamsSchema,
  userViewSchema,
} from '@pindrop/shared';
import { getOwnerPin, listOwnerPins, setOwnerPinStatus } from '../services/pinService.js';
import { createOwnerReply } from '../services/replyService.js';

export const ownerPinController: {
  list: RequestHandler;
  get: RequestHandler;
  patch: RequestHandler;
  reply: RequestHandler;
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
  reply: async (request, response) => {
    const owner = userViewSchema.parse(response.locals.owner);
    const { projectId, pinId } = pinIdParamsSchema.parse(request.params);
    const { body } = ownerReplyBodySchema.parse(request.body);
    response.status(201).json({ reply: await createOwnerReply(owner.id, projectId, pinId, body) });
  },
};

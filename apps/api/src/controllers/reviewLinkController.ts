import type { RequestHandler } from 'express';
import {
  projectIdParamsSchema,
  reviewLinkCreateBodySchema,
  reviewLinkIdParamsSchema,
  userViewSchema,
} from '@pindrop/shared';
import { createReviewLink, listReviewLinks, revokeReviewLink } from '../services/reviewLinkService.js';

export const reviewLinkController: {
  list: RequestHandler;
  create: RequestHandler;
  revoke: RequestHandler;
} = {
  list: async (request, response) => {
    const owner = userViewSchema.parse(response.locals.owner);
    const { projectId } = projectIdParamsSchema.parse(request.params);
    response.json(await listReviewLinks(owner.id, projectId));
  },
  create: async (request, response) => {
    const owner = userViewSchema.parse(response.locals.owner);
    const { projectId } = projectIdParamsSchema.parse(request.params);
    response.status(201).json(await createReviewLink(owner.id, projectId, reviewLinkCreateBodySchema.parse(request.body)));
  },
  revoke: async (request, response) => {
    const owner = userViewSchema.parse(response.locals.owner);
    const { projectId, linkId } = reviewLinkIdParamsSchema.parse(request.params);
    await revokeReviewLink(owner.id, projectId, linkId);
    response.status(204).end();
  },
};

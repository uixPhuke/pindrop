import type { RequestHandler } from 'express';
import {
  projectCreateBodySchema,
  projectIdParamsSchema,
  projectPatchBodySchema,
  projectsListQuerySchema,
  userViewSchema,
} from '@pindrop/shared';
import { createProject, getProject, listProjects, patchProject } from '../services/projectService.js';

export const projectController: {
  list: RequestHandler;
  create: RequestHandler;
  get: RequestHandler;
  patch: RequestHandler;
} = {
  list: async (request, response) => {
    const owner = userViewSchema.parse(response.locals.owner);
    const query = projectsListQuerySchema.parse(request.query);
    response.json(await listProjects(owner.id, query));
  },
  create: async (request, response) => {
    const owner = userViewSchema.parse(response.locals.owner);
    response.status(201).json({ project: await createProject(owner.id, projectCreateBodySchema.parse(request.body)) });
  },
  get: async (request, response) => {
    const owner = userViewSchema.parse(response.locals.owner);
    const { projectId } = projectIdParamsSchema.parse(request.params);
    response.json({ project: await getProject(owner.id, projectId) });
  },
  patch: async (request, response) => {
    const owner = userViewSchema.parse(response.locals.owner);
    const { projectId } = projectIdParamsSchema.parse(request.params);
    response.json({ project: await patchProject(owner.id, projectId, projectPatchBodySchema.parse(request.body)) });
  },
};

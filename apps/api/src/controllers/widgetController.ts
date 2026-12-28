import type { RequestHandler } from 'express';
import {
  guestReplyBodySchema,
  pinCreateBodySchema,
  widgetPinDetailQuerySchema,
  widgetPinIdParamsSchema,
  widgetPinsListQuerySchema,
} from '@pindrop/shared';
import { guestContext } from '../middleware/guestAuth.js';
import { bootstrapWidget, createWidgetPin, createWidgetReply, getWidgetPin, listWidgetPins } from '../services/widgetService.js';

export const widgetController: {
  bootstrap: RequestHandler;
  listPins: RequestHandler;
  createPin: RequestHandler;
  getPin: RequestHandler;
  createReply: RequestHandler;
} = {
  bootstrap: async (_request, response) => {
    response.json(await bootstrapWidget(guestContext(response.locals.guest)));
  },
  listPins: async (request, response) => {
    response.json(await listWidgetPins(guestContext(response.locals.guest), widgetPinsListQuerySchema.parse(request.query)));
  },
  createPin: async (request, response) => {
    response.status(201).json(await createWidgetPin(guestContext(response.locals.guest), pinCreateBodySchema.parse(request.body)));
  },
  getPin: async (request, response) => {
    const { pinId } = widgetPinIdParamsSchema.parse(request.params);
    const { pageUrl } = widgetPinDetailQuerySchema.parse(request.query);
    response.json(await getWidgetPin(guestContext(response.locals.guest), pinId, pageUrl));
  },
  createReply: async (request, response) => {
    const { pinId } = widgetPinIdParamsSchema.parse(request.params);
    response.status(201).json({ reply: await createWidgetReply(guestContext(response.locals.guest), pinId, guestReplyBodySchema.parse(request.body)) });
  },
};

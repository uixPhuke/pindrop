import { apiErrorResponseSchema, authResponseSchema, loginBodySchema, objectIdSchema, ownerPinsListResponseSchema, ownerReplyBodySchema, pinDetailResponseSchema, pinResponseSchema, pinStatusPatchBodySchema, projectCreateBodySchema, projectPatchBodySchema, projectResponseSchema, projectsListResponseSchema, registerBodySchema, registrationStatusResponseSchema, replyCreateResponseSchema, reviewLinkCreateBodySchema, reviewLinkCreateResponseSchema, reviewLinksListResponseSchema, type ApiErrorCode, type DeviceClass, type LoginBody, type PinStatus, type ProjectCreateBody, type ProjectPatchBody, type RegisterBody, type ReviewLinkCreateBody } from '@pindrop/shared';

export class ApiRequestError extends Error {
  constructor(public readonly code: ApiErrorCode | 'network_error', message: string, public readonly status: number) { super(message); }
}

async function request(path: string, init: RequestInit = {}): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, { ...init, credentials: 'same-origin', cache: 'no-store' });
  } catch { throw new ApiRequestError('network_error', 'Could not reach PinDrop. Try again.', 0); }
  if (response.status === 204) return undefined;
  let payload: unknown;
  try { payload = await response.json(); } catch { throw new ApiRequestError('network_error', 'PinDrop returned an unreadable response.', response.status); }
  if (!response.ok) {
    const parsed = apiErrorResponseSchema.safeParse(payload);
    if (parsed.success) throw new ApiRequestError(parsed.data.error.code, parsed.data.error.message, response.status);
    throw new ApiRequestError('network_error', 'PinDrop could not complete the request.', response.status);
  }
  return payload;
}

function post(path: string, body: unknown): Promise<unknown> {
  return request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

export async function register(input: RegisterBody) {
  return authResponseSchema.parse(await post('/auth/register', registerBodySchema.parse(input)));
}

export async function login(input: LoginBody) {
  return authResponseSchema.parse(await post('/auth/login', loginBodySchema.parse(input)));
}

export async function me() { return authResponseSchema.parse(await request('/auth/me')); }
export async function registrationStatus() { return registrationStatusResponseSchema.parse(await request('/auth/registration-status')); }
export async function logout() { await post('/auth/logout', {}); }

export async function listProjects(input: { includeArchived: boolean; cursor?: string; signal?: AbortSignal }) {
  const query = new URLSearchParams({ limit: '12', includeArchived: String(input.includeArchived) });
  if (input.cursor) query.set('cursor', input.cursor);
  return projectsListResponseSchema.parse(await request(`/projects?${query}`, input.signal ? { signal: input.signal } : {}));
}

export async function createProject(input: ProjectCreateBody) {
  return projectResponseSchema.parse(await post('/projects', projectCreateBodySchema.parse(input)));
}

export async function getProject(projectId: string) {
  return projectResponseSchema.parse(await request(`/projects/${objectIdSchema.parse(projectId)}`));
}

export async function patchProject(projectId: string, input: ProjectPatchBody) {
  return projectResponseSchema.parse(await request(`/projects/${objectIdSchema.parse(projectId)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(projectPatchBodySchema.parse(input)),
  }));
}

export async function listReviewLinks(projectId: string) {
  return reviewLinksListResponseSchema.parse(await request(`/projects/${objectIdSchema.parse(projectId)}/review-links`));
}

export async function createReviewLink(projectId: string, input: ReviewLinkCreateBody) {
  return reviewLinkCreateResponseSchema.parse(await post(`/projects/${objectIdSchema.parse(projectId)}/review-links`, reviewLinkCreateBodySchema.parse(input)));
}

export async function revokeReviewLink(projectId: string, linkId: string) {
  await request(`/projects/${objectIdSchema.parse(projectId)}/review-links/${objectIdSchema.parse(linkId)}`, { method: 'DELETE' });
}

export interface FeedbackQuery { status?: PinStatus | undefined; pagePath?: string | undefined; device?: DeviceClass | undefined; cursor?: string; signal?: AbortSignal }

export async function listFeedback(projectId: string, input: FeedbackQuery) {
  const query = new URLSearchParams({ limit: '30' });
  if (input.status) query.set('status', input.status);
  if (input.pagePath) query.set('pagePath', input.pagePath);
  if (input.device) query.set('device', input.device);
  if (input.cursor) query.set('cursor', input.cursor);
  return ownerPinsListResponseSchema.parse(await request(`/projects/${objectIdSchema.parse(projectId)}/pins?${query}`, input.signal ? { signal: input.signal } : {}));
}

function pinPath(projectId: string, pinId: string): string {
  return `/projects/${objectIdSchema.parse(projectId)}/pins/${objectIdSchema.parse(pinId)}`;
}

export async function getPinDetail(projectId: string, pinId: string) {
  return pinDetailResponseSchema.parse(await request(pinPath(projectId, pinId)));
}

export async function updatePinStatus(projectId: string, pinId: string, status: PinStatus) {
  const body = pinStatusPatchBodySchema.parse({ status });
  return pinResponseSchema.parse(await request(pinPath(projectId, pinId), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
}

export async function createOwnerReply(projectId: string, pinId: string, body: string) {
  const input = ownerReplyBodySchema.parse({ body });
  return replyCreateResponseSchema.parse(await post(`${pinPath(projectId, pinId)}/replies`, input));
}

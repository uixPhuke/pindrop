import { z } from 'zod';

const environmentSchema = z.strictObject({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  APP_ORIGIN: z.url().default('http://localhost:3000'),
  MONGODB_URI: z.string().startsWith('mongodb://').min(20),
  JWT_SECRET: z.string().min(32),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
}).superRefine((value, context) => {
  const origin = new URL(value.APP_ORIGIN);
  if (origin.origin !== value.APP_ORIGIN || (value.NODE_ENV === 'production' && origin.protocol !== 'https:')) {
    context.addIssue({ code: 'custom', path: ['APP_ORIGIN'], message: 'Use an exact HTTPS origin in production' });
  }
  if (!['http:', 'https:'].includes(origin.protocol)) {
    context.addIssue({ code: 'custom', path: ['APP_ORIGIN'], message: 'Use an HTTP or HTTPS origin' });
  }
  if (value.NODE_ENV === 'production' && /^(.)(\1){31,}$/.test(value.JWT_SECRET)) {
    context.addIssue({ code: 'custom', path: ['JWT_SECRET'], message: 'Use a random secret' });
  }
});

export interface ApiEnvironment {
  nodeEnv: 'development' | 'production' | 'test';
  appOrigin: string;
  mongodbUri: string;
  jwtSecret: string;
  port: number;
  trustProxy: number;
}

export function readEnv(source: NodeJS.ProcessEnv = process.env): ApiEnvironment {
  const parsed = environmentSchema.safeParse({
    NODE_ENV: source.NODE_ENV,
    APP_ORIGIN: source.APP_ORIGIN,
    MONGODB_URI: source.MONGODB_URI,
    JWT_SECRET: source.JWT_SECRET,
    PORT: source.PORT,
    TRUST_PROXY: source.TRUST_PROXY,
  });
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid API environment: ${fields}`);
  }
  return {
    nodeEnv: parsed.data.NODE_ENV,
    appOrigin: parsed.data.APP_ORIGIN,
    mongodbUri: parsed.data.MONGODB_URI,
    jwtSecret: parsed.data.JWT_SECRET,
    port: parsed.data.PORT,
    trustProxy: parsed.data.TRUST_PROXY,
  };
}

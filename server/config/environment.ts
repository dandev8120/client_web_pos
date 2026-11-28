import dotenv from 'dotenv';

const environment = process.env.NODE_ENV || 'production';
if (environment !== 'development' && environment !== 'production') {
  throw new Error('NODE_ENV must be development or production.');
}

export const appEnv = environment;

dotenv.config({ path: `.env.${appEnv}`, quiet: true });

export const allowSelfSignedLocalApi =
  String(process.env.POS_CENTER_API_ALLOW_SELF_SIGNED || '').toLowerCase() === 'true';

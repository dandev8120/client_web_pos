
import dotenv from 'dotenv';

export const appEnv = process.env.NODE_ENV || "production";

dotenv.config({
  path: [`.env.${appEnv}.local`, `.env.${appEnv}`, '.env.local', '.env'],
  quiet: true,
});

export const allowSelfSignedLocalApi =
  String(process.env.POS_CENTER_API_ALLOW_SELF_SIGNED || "").toLowerCase() === "true";

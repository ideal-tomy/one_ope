import type { JobMessage } from './lib/jobs';

export type AppEnv = {
  Bindings: {
    DB: D1Database;
    ASSETS: Fetcher;
    BUCKET: R2Bucket;
    JOBS: Queue<JobMessage>;
    AI: Ai;
    APP_ENV: string;
    COMPANY_NAME: string;
    ALLOWED_USER_IDS?: string;
    SESSION_SECRET?: string;
    GOOGLE_CLIENT_ID?: string;
    GOOGLE_CLIENT_SECRET?: string;
    GOOGLE_REDIRECT_URI?: string;
    GMAIL_TOKEN_KEY?: string;
  };
  Variables: {
    userId?: string;
  };
};

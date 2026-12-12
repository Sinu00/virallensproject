import { HttpError } from '../errors.js';

/** Turn a provider failure into a message a reviewer can act on. Never echoes the key. */
export async function providerError(res: Response, provider: string, keyName: string): Promise<HttpError> {
  const body = (await res.text().catch(() => '')).slice(0, 300);
  console.error(`${provider} error ${res.status}: ${body}`);
  if (res.status === 401 || res.status === 403) {
    return new HttpError(502, 'AI_KEY_REJECTED', `${provider} rejected ${keyName} (HTTP ${res.status}). Check the key in .env and restart.`);
  }
  if (res.status === 429) {
    return new HttpError(503, 'AI_RATE_LIMITED', `${provider} rate limit or quota reached. Wait a minute and try again.`);
  }
  return new HttpError(502, 'AI_PROVIDER_ERROR', `${provider} returned HTTP ${res.status}. Try again; if it persists, check the server log.`);
}

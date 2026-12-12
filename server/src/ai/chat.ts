import { config } from '../config.js';
import { providerError } from './providerError.js';

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

/** OpenAI-compatible chat completion that must return a JSON object. */
export async function completeJson(messages: ChatMessage[], attempt = 0): Promise<unknown> {
  const res = await fetch(`${config.chatBaseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${config.chatKey()}` },
    body: JSON.stringify({
      model: config.chatModel,
      messages,
      temperature: 0,
      response_format: { type: 'json_object' },
    }),
  });
  if ((res.status === 429 || res.status >= 500) && attempt < 3) {
    await new Promise((r) => setTimeout(r, 1500 * 2 ** attempt));
    return completeJson(messages, attempt + 1);
  }
  if (!res.ok) throw await providerError(res, `Chat model (${config.chatModel})`, 'CHAT_API_KEY');
  const json = (await res.json()) as { choices: { message: { content: string | null } }[] };
  const text = json.choices?.[0]?.message?.content ?? '';
  return parseJsonLoose(text);
}

export function parseJsonLoose(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try { return JSON.parse(trimmed.slice(start, end + 1)); } catch { /* fall through */ }
    }
    return null;
  }
}

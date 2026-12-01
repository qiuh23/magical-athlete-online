import type { ChatSend } from '../shared/types.js';

export function prepareChatSubmission({ draft, retry, composing, resend = false }: {
  draft: string;
  retry: ChatSend | null;
  composing: boolean;
  resend?: boolean;
}, createId: () => string): { request: ChatSend; draft: string } | null {
  if (composing) return null;
  if (resend) return retry ? { request: retry, draft } : null;
  const text = draft.trim();
  if (!text) return null;
  const request = retry?.text === text ? retry : { text, clientMessageId: createId() };
  return { request, draft: '' };
}

export function settleChatSubmission(draft: string, request: ChatSend, ok: boolean) {
  return { draft: ok || draft.trim() ? draft : request.text, retry: ok ? null : request };
}

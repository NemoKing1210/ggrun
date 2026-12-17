export const CHAT_LIMIT = 1000;

export type ChatDraft = { text: string; shortened?: boolean };
type Receiver = (draft: ChatDraft) => void;
const receivers = new Set<Receiver>();

/** Hand a suggestion to the mounted chat only. Do not retain it across sessions or send it. */
export function openChatDraft(text: string): void {
  const clean = text.trim();
  if (!clean) return;
  // Match the chat API's UTF-16 limit without leaving half an emoji on the boundary.
  const draft = clean.length > CHAT_LIMIT
    ? { text: clean.slice(0, CHAT_LIMIT).replace(/[\uD800-\uDBFF]$/, ""), shortened: true }
    : { text: clean };
  for (const receive of receivers) receive(draft);
}

export function onChatDraft(receive: Receiver) {
  receivers.add(receive);
  return () => { receivers.delete(receive); };
}

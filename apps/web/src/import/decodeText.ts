/** What reading one file gave: its text, or why it is not imported. */
export type ReadOutcome = { readonly ok: true; readonly text: string } | { readonly ok: false; readonly reason: 'binary' | 'unreadable' };

/**
 * Decodes a file as a note's text. Only valid UTF-8 without NUL bytes counts as text; anything
 * else is treated as binary. A byte order mark is dropped and line endings become `\n`, the way
 * the editor writes them.
 */
export function decodeText(bytes: Uint8Array): ReadOutcome {
  if (bytes.includes(0)) return { ok: false, reason: 'binary' };
  let text: string;
  try {
    // `ignoreBOM: false` (the default) already strips a leading UTF-8 BOM.
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, reason: 'binary' };
  }
  return { ok: true, text: text.replace(/\r\n?/g, '\n') };
}

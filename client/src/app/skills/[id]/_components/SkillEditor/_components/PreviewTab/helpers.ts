import { defaultUrlTransform } from "react-markdown";

const SAFE_PROTOCOLS = /^(https?:|mailto:)/i;

/** Keep only http(s)/mailto or relative/anchor URLs (drops javascript:, data:, …). */
export function safeUrl(url: string): string {
  const cleaned = defaultUrlTransform(url);
  if (!cleaned) return "";
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(cleaned);
  return !hasScheme || SAFE_PROTOCOLS.test(cleaned) ? cleaned : "";
}

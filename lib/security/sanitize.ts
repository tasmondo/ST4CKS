/**
 * Untrusted HTML → plain text. Source HTML is never rendered as HTML in
 * CR4TES; it is reduced to text (scripts/styles dropped) and displayed as
 * text nodes, so injected markup cannot execute.
 */
import * as cheerio from "cheerio";

export function htmlToText(html: string): string {
  const $ = cheerio.load(`<div id="__root">${html}</div>`, null, false);
  $("script,style,iframe,object,embed,noscript,template").remove();
  $("br").replaceWith("\n");
  $("p,div,li,h1,h2,h3,h4,tr").each((_, el) => {
    $(el).append("\n");
  });
  return $("#__root")
    .text()
    .replace(/ /g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Redact secrets from log lines (tokens, keys, bearer headers, query secrets). */
export function redactSecrets(s: string): string {
  return s
    .replace(/(authorization:\s*)(bearer|basic)\s+[^\s"']+/gi, "$1$2 [REDACTED]")
    .replace(/\b(access_token|refresh_token|client_secret|code_verifier|api_key|apikey|token|secret|password)=([^&\s"']+)/gi, "$1=[REDACTED]")
    .replace(/"(access_token|refresh_token|client_secret|code_verifier|password|secret)"\s*:\s*"[^"]*"/gi, '"$1":"[REDACTED]"')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\b/g, "[REDACTED_JWT]");
}

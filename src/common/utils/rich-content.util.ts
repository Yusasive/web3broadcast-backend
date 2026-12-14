import { JSDOM } from "jsdom";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const createDOMPurify = require("dompurify");
const purify = createDOMPurify(new JSDOM("").window as any);

/** Markdown links/images whose target is a script or data URL: `[x](javascript:...)`. */
const UNSAFE_MD_LINK = /(\]\(\s*)(?:javascript|vbscript|data):[^)]*/gi;

/**
 * Makes user-authored rich content (HTML or Markdown) safe to store and render.
 *
 * Harmless content is returned unchanged, so Markdown keeps its exact text (re-serialising would turn
 * `>` quotes into `&gt;`). Only when DOMPurify actually removes something (scripts, event handlers,
 * `javascript:` URLs, iframes...) is the sanitised version stored instead.
 */
export function sanitizeRichContent<T extends string | null | undefined>(
  input: T,
): T {
  if (typeof input !== "string" || !input) return input;
  const md = input.replace(UNSAFE_MD_LINK, "$1#");
  const clean: string = purify.sanitize(md, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ["style", "form", "input", "button", "textarea", "select"],
    FORBID_ATTR: ["style"],
    ADD_ATTR: ["target"],
  });
  return (purify.removed.length > 0 ? clean : md) as T;
}

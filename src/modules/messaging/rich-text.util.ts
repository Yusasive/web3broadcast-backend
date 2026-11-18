/**
 * Message formatting. People type a small markdown subset; the server turns it into safe HTML
 * so every client renders it the same way.
 *
 *   **bold**   _italic_ / *italic*   `code`   [label](https://link)   https://bare.link   line breaks
 *
 * Everything is HTML-escaped first, so there is no way to inject markup. Links must be http(s) or
 * mailto and are opened with rel="noopener noreferrer nofollow".
 */
const ESC: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);

const SAFE_URL = /^(https?:\/\/[^\s<>"']+|mailto:[^\s<>"']+)$/i;

function link(url: string, label: string) {
  if (!SAFE_URL.test(url)) return null;
  return `<a href="${url}" target="_blank" rel="noopener noreferrer nofollow">${label}</a>`;
}

export function renderMessageHtml(body: string): string {
  if (!body) return "";
  // Work on the escaped text; tokens are swapped for placeholders so formatting can't nest into code or links.
  const stash: string[] = [];
  const keep = (html: string) => `\u0000${stash.push(html) - 1}\u0000`;

  let t = escapeHtml(body);

  // `code`
  t = t.replace(/`([^`\n]+)`/g, (_m, c) => keep(`<code>${c}</code>`));

  // [label](url) — the url was escaped, so undo only what a URL legitimately contains.
  t = t.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (m, label, url) => {
    const raw = url.replace(/&amp;/g, "&");
    const html = link(raw.replace(/&/g, "&amp;"), label);
    return html ? keep(html) : m;
  });

  // bare links
  t = t.replace(/\bhttps?:\/\/[^\s<]+/gi, (url) => {
    const trail = /[.,;:!?)]+$/.exec(url)?.[0] ?? "";
    const clean = trail ? url.slice(0, -trail.length) : url;
    const html = link(clean, clean);
    return html ? keep(html) + trail : url;
  });

  t = t.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  t = t.replace(/(^|[^\w*])_([^_\n]+)_(?=$|[^\w*])/g, "$1<em>$2</em>");
  t = t.replace(/(^|[^\w*])\*([^*\n]+)\*(?=$|[^\w*])/g, "$1<em>$2</em>");
  t = t.replace(/\r?\n/g, "<br>");

  // eslint-disable-next-line no-control-regex
  return t.replace(/\u0000(\d+)\u0000/g, (_m, i) => stash[Number(i)]);
}

/** The text without formatting markers, for previews and notifications. */
export function plainText(body: string): string {
  return (body ?? "")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\[([^\]\n]+)\]\([^)\s]+\)/g, "$1")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/(^|[^\w*])_([^_\n]+)_(?=$|[^\w*])/g, "$1$2")
    .replace(/(^|[^\w*])\*([^*\n]+)\*(?=$|[^\w*])/g, "$1$2");
}

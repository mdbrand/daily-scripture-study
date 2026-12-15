// Cleaning a reader's emailed note down to only what they wrote. Pure (no database), so the email
// templates can use it too.

// Invisible characters mail apps add: Gmail's tracking mark "ᐧ" and zero-width characters.
const INVISIBLE = /[ᐧ​‌‍⁠﻿]/g;

// The "On <date>, <sender> wrote:" line above the quoted email. Gmail and Apple Mail wrap it onto two or
// three lines when it's long ("On Mon, Nov 16, 2026 at 8:00 PM Morning Lamp <study@…>\nwrote:"), so a
// one-line check misses it. It must start a line, contain a digit (the date) and stay short.
const QUOTE_HEADER = /(^|\n)[ \t]*On [^\n]{3,200}(?:\n[^\n]{0,200}){0,2}?wrote:[ \t]*(?=\n|$)/i;

// Keeps only what the reader wrote: drops quoted history ("> ..." and "On ... wrote:"), signatures and
// invisible tracking characters.
export function stripQuoted(text: string): string {
  let t = text.replace(/\r\n/g, '\n').replace(INVISIBLE, '');
  const m = t.match(QUOTE_HEADER);
  if (m && m.index !== undefined && /\d/.test(m[0])) t = t.slice(0, m.index);
  const out: string[] = [];
  for (const line of t.split('\n')) {
    const s = line.trim();
    if (/^On .+wrote:$/i.test(s) || /^-{2,}\s*Original Message/i.test(s) || /^From: .+/i.test(s) || s === '--' || /^Sent from my /i.test(s)) break;
    if (s.startsWith('>')) continue;
    out.push(line);
  }
  return out.join('\n').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
}

// Some mail apps (Apple Mail on iPhone, Dec 2026) send a reply as HTML only, with no plain-text part.
// Turns that HTML into the text the reader typed: everything from the first quoted block on is dropped
// (Apple Mail <blockquote type="cite">, Gmail <div class="gmail_quote">, Outlook's reply header), then
// tags become line breaks or nothing. stripQuoted still runs after this.
const QUOTED_HTML = /<blockquote\b|<div[^>]*class="[^"]*gmail_quote|<div[^>]*id="(?:divRplyFwdMsg|appendonsend)"|<hr\b/i;

export function htmlToText(html: string): string {
  let h = html;
  const cut = h.search(QUOTED_HTML);
  if (cut >= 0) h = h.slice(0, cut);
  h = h
    .replace(/<(head|style|script|title)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\b[^>]*>/gi, '\n')
    .replace(/<\/?(p|div|li|tr|h[1-6])\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
  return h.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// The reader's words from an inbound email: the plain-text part when there is one, else the HTML part.
export function replyBody(text: string | null | undefined, html: string | null | undefined): string {
  return text && text.trim() ? text : html ? htmlToText(html) : '';
}

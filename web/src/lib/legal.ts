// Renders the approved legal text exactly as written. Only the bracketed blanks are filled,
// from src/site.config.json. Blanks that are still empty stay visible and mark the page as a draft.
import { Marked } from 'marked';
import { site } from './site';

const files = import.meta.glob<string>('../content/legal/*.md', { query: '?raw', import: 'default', eager: true });
const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const blanks: [RegExp, string][] = [
  [/\[LEGAL\s+NAME\]/g, site.legalName],
  [/\[REGISTERED\s+ADDRESS\]/g, site.registeredAddress],
  [/\[GRIEVANCE\s+OFFICER\s+NAME\]/g, site.grievanceOfficer],
  [/\[EFFECTIVE\s+DATE\]/g, site.effectiveDate],
  [/\[CITY\]/g, site.city],
];

export function legal(name: string) {
  const file = files[`../content/legal/${name}.md`];
  if (!file) throw new Error(`No legal text called ${name}`);
  let source = file.replace(/\r\n/g, '\n');     // a Windows checkout may have changed the line endings
  let draft = false;
  for (const [blank, value] of blanks) {
    source = source.replace(blank, (text) => {
      if (value.trim()) return escape(value.trim());
      draft = true;
      return `<mark>${text.replace(/\s+/g, ' ')}</mark>`;
    });
  }
  return { source, draft };
}

export function render(source: string) {
  const toc: { id: string; text: string }[] = [];
  const md = new Marked({
    renderer: {
      heading({ tokens, depth, text }) {
        const id = text.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        if (depth === 2) toc.push({ id, text });
        return `<h${depth} id="${id}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
      },
    },
  });
  const html = (md.parse(source) as string)
    .replaceAll('href="https://trackxpense.co.in/', 'href="/')
    .replaceAll('<table>', '<div class="table" tabindex="0" role="region" aria-label="Table"><table>')
    .replaceAll('</table>', '</table></div>')
    .replace(/(?<![\w:.@>])support@thetrackpay\.com/g, '<a href="mailto:support@thetrackpay.com">support@thetrackpay.com</a>');
  return { html, toc };
}

// Served at /sitemap.xml. Every public page goes in once, at its final address.
// No <priority> or <changefreq>: Google ignores both.
import type { APIRoute } from 'astro';
import { homeUpdated, legalPages } from '../lib/site';

const pages = [{ href: '/', updated: homeUpdated }, ...legalPages];

export const GET: APIRoute = ({ site }) => {
  const urls = pages.map((p) => `  <url>\n    <loc>${new URL(p.href, site).href}</loc>\n    <lastmod>${p.updated}</lastmod>\n  </url>`);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};

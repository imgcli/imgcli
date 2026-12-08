import type { APIRoute } from "astro";
import { GUIDES } from "../data/guides";
import { MOTION_TEMPLATES } from "../data/motions";
import { ALL_RECIPES, GALLERY_RECIPES } from "../data/recipes";

const SITE = "https://imgcli.com";
const LASTMOD = "2026-12-07";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

interface SitemapVideo {
  thumbnailLoc: string;
  title: string;
  description: string;
  contentLoc: string;
  duration: number;
}

interface SitemapUrl {
  loc: string;
  images?: Array<{ loc: string; title: string; caption?: string }>;
  videos?: SitemapVideo[];
}

export const GET: APIRoute = () => {
  const heroMotion = MOTION_TEMPLATES[0];
  const urls: SitemapUrl[] = [
    {
      loc: `${SITE}/`,
      images: [
        {
          loc: `${SITE}/og.png`,
          title: "Imgcli - Premium Visual Assets for AI Agents",
        },
        ...GALLERY_RECIPES.slice(0, 6).map((r) => ({
          loc: `${SITE}${r.image}`,
          title: `${r.name} (${r.id})`,
          caption: r.alt,
        })),
      ],
      videos: heroMotion
        ? [
            {
              thumbnailLoc: `${SITE}${heroMotion.poster}`,
              title: heroMotion.name,
              description: heroMotion.seoDescription,
              contentLoc: `${SITE}${heroMotion.video}`,
              duration: Math.round(heroMotion.durationSec),
            },
          ]
        : undefined,
    },
    {
      loc: `${SITE}/motion`,
      videos: MOTION_TEMPLATES.map((m) => ({
        thumbnailLoc: `${SITE}${m.poster}`,
        title: `${m.name} (${m.id})`,
        description: m.seoDescription,
        contentLoc: `${SITE}${m.video}`,
        duration: Math.round(m.durationSec),
      })),
    },
    ...MOTION_TEMPLATES.map((m) => ({
      loc: `${SITE}/motion/${m.id}`,
      images: [
        {
          loc: `${SITE}${m.poster}`,
          title: `${m.name} poster`,
          caption: m.alt,
        },
      ],
      videos: [
        {
          thumbnailLoc: `${SITE}${m.poster}`,
          title: `${m.name} (${m.id})`,
          description: m.seoDescription,
          contentLoc: `${SITE}${m.video}`,
          duration: Math.round(m.durationSec),
        },
      ],
    })),
    {
      loc: `${SITE}/recipes`,
      images: GALLERY_RECIPES.map((r) => ({
        loc: `${SITE}${r.image}`,
        title: `${r.name} (${r.id})`,
        caption: r.alt,
      })),
    },
    ...ALL_RECIPES.map((r) => ({
      loc: `${SITE}/recipes/${r.id}`,
      images: r.image
        ? [
            {
              loc: `${SITE}${r.image}`,
              title: `${r.name} (${r.id})`,
              caption: r.alt,
            },
          ]
        : undefined,
    })),
    { loc: `${SITE}/guides` },
    ...GUIDES.map((g) => ({ loc: `${SITE}${g.href}` })),
    { loc: `${SITE}/docs` },
    { loc: `${SITE}/docs/motion` },
    { loc: `${SITE}/docs/make` },
    { loc: `${SITE}/docs/stock` },
    { loc: `${SITE}/docs/gen` },
    { loc: `${SITE}/docs/prep` },
    { loc: `${SITE}/docs/agents` },
  ];

  const entries = urls
    .map((u) => {
      const imgs = (u.images ?? [])
        .map(
          (img) =>
            `    <image:image>\n      <image:loc>${escapeXml(img.loc)}</image:loc>\n      <image:title>${escapeXml(img.title)}</image:title>${
              img.caption ? `\n      <image:caption>${escapeXml(img.caption)}</image:caption>` : ""
            }\n    </image:image>`,
        )
        .join("\n");
      const vids = (u.videos ?? [])
        .map(
          (v) =>
            `    <video:video>\n      <video:thumbnail_loc>${escapeXml(v.thumbnailLoc)}</video:thumbnail_loc>\n      <video:title>${escapeXml(v.title)}</video:title>\n      <video:description>${escapeXml(v.description)}</video:description>\n      <video:content_loc>${escapeXml(v.contentLoc)}</video:content_loc>\n      <video:duration>${v.duration}</video:duration>\n    </video:video>`,
        )
        .join("\n");
      const extra = [imgs, vids].filter(Boolean).join("\n");
      return `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${LASTMOD}</lastmod>${extra ? `\n${extra}` : ""}\n  </url>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"\n        xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">\n${entries}\n</urlset>\n`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
    },
  });
};

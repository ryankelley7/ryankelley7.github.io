import type { APIRoute } from 'astro';
import { site } from '../data/site';
import { tokens } from '../styles/tokens';

// The site's own icon: the first letter of the name on a neutral square, in the token colours.
// It follows the system theme like the page does.
const { light, dark } = tokens;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <style>
    rect { fill: ${light.text}; }
    text { fill: ${light.bg}; }
    @media (prefers-color-scheme: dark) {
      rect { fill: ${dark.text}; }
      text { fill: ${dark.bg}; }
    }
  </style>
  <rect width="32" height="32" rx="7"/>
  <text x="16" y="23" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="21">${site.name[0]}</text>
</svg>
`;

export const GET: APIRoute = () =>
  new Response(svg, { headers: { 'content-type': 'image/svg+xml' } });

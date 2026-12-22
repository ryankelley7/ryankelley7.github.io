import type { APIRoute } from 'astro';
import licence from 'shared/fonts/newsreader-OFL.txt?raw';

// The title font's licence, which asks to go with every copy of the font.
export const GET: APIRoute = () => new Response(licence, { headers: { 'content-type': 'text/plain; charset=utf-8' } });

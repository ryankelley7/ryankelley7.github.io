import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const webUrl = z
  .url({ protocol: /^https?$/, error: 'Must be a full http or https URL' })
  .optional();

// One markdown file per project in src/content/projects/. A file that breaks this schema
// fails the build with the file and field named.
const projects = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/projects' }),
  schema: ({ image }) =>
    z.strictObject({
      title: z.string().min(1),
      pitch: z.string().min(1),
      builtBecause: z.string().min(1),
      status: z.enum(['planned', 'in-progress', 'live', 'retired']),
      links: z.strictObject({ site: webUrl, repo: webUrl }).default({}),
      tech: z.array(z.string().min(1)),
      // Year and month, quoted in the file: "2026-10".
      started: z
        .string()
        .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Must be a year and month in quotes, like "2026-10"'),
      image: z.strictObject({ src: image(), alt: z.string().min(1) }).optional(),
    }),
});

export const collections = { projects };

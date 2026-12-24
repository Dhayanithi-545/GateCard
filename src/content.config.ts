import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { inventionSchema } from './lib/schema';

// Each editorial card is validated by the strict GateCard validator; any
// error fails `astro build` (see src/lib/schema.ts and tests/unit/schema.test.ts).
const inventions = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/inventions' }),
  schema: inventionSchema,
});

export const collections = { inventions };

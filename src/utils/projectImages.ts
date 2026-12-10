export interface CuratedProjectImage {
  id: string;
  label: string;
  category: string;
  url: string;
  keywords: string[];
}

export const CURATED_PROJECT_IMAGES: CuratedProjectImage[] = [
  {
    id: 'sales-dashboard',
    label: 'Sales & Power BI Dashboard',
    category: 'BI & Analytics',
    url: '/projects/sales-dashboard.png',
    keywords: ['sales', 'power bi', 'powerbi', 'dax', 'revenue', 'customer analytics', 'kpi', 'tableau', 'dashboard'],
  },
  {
    id: 'pg-rental',
    label: 'PG Rental & Cloud Platform',
    category: 'Web & Cloud App',
    url: '/projects/pg-rental.png',
    keywords: ['pg', 'rental', 'hostel', 'room', 'booking', 'housing', 'supabase', 'real estate', 'property'],
  },
  {
    id: 'ai-reasoning',
    label: 'AI Reasoning & SQL Copilot',
    category: 'Generative AI',
    url: '/projects/ai-reasoning.png',
    keywords: ['ai', 'deepseek', 'llm', 'gpt', 'gemini', 'chatbot', 'reasoning', 'neural', 'copilot', 'nlp', 'sarvam'],
  },
  {
    id: 'weather-app',
    label: 'Weather Forecast & API UI',
    category: 'REST APIs & Web',
    url: '/projects/weather-app.png',
    keywords: ['weather', 'forecast', 'climate', 'openweather', 'temperature', 'rain', 'wind', 'meteorological'],
  },
  {
    id: 'portfolio-suite',
    label: 'Full-Stack Analytics Suite',
    category: 'Full-Stack & CMS',
    url: '/projects/portfolio-suite.png',
    keywords: ['portfolio', 'suite', 'cms', 'admin', 'express', 'node', 'full-stack', 'fullstack', 'architecture'],
  },
  {
    id: 'financial-risk',
    label: 'Financial Risk & Scoring',
    category: 'Fintech & Excel',
    url: '/projects/financial-risk.png',
    keywords: ['finance', 'financial', 'risk', 'credit', 'bank', 'stock', 'trading', 'excel', 'margin', 'profit'],
  },
  {
    id: 'healthcare-analytics',
    label: 'Healthcare Operations BI',
    category: 'Healthcare BI',
    url: '/projects/healthcare-analytics.png',
    keywords: ['health', 'hospital', 'patient', 'medical', 'clinical', 'triage', 'care'],
  },
  {
    id: 'etl-pipeline',
    label: 'Python & SQL ETL Pipeline',
    category: 'Data Engineering',
    url: '/projects/etl-pipeline.png',
    keywords: ['etl', 'pipeline', 'python', 'pandas', 'numpy', 'sql', 'mysql', 'postgres', 'wrangling', 'cleaning', 'churn'],
  },
];

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/**
 * Matches a project to the most relevant curated image based on its title, category,
 * technologies, or description; falls back deterministically across the image pool
 * so distinct projects never collapse onto one single identical fallback image.
 */
export function getRelatedProjectImage(project?: {
  id?: string;
  title?: string;
  category?: string;
  shortDescription?: string;
  short_description?: string;
  technologies?: string[] | string;
} | null): string {
  if (!project) {
    return CURATED_PROJECT_IMAGES[0].url;
  }

  const techText = Array.isArray(project.technologies)
    ? project.technologies.join(' ')
    : (project.technologies || '');

  const combined = `${project.title || ''} ${project.category || ''} ${project.shortDescription || project.short_description || ''} ${techText}`.toLowerCase();

  let bestMatch: CuratedProjectImage | null = null;
  let bestScore = 0;

  for (const preset of CURATED_PROJECT_IMAGES) {
    let score = 0;
    for (const kw of preset.keywords) {
      if (combined.includes(kw)) {
        score += kw.includes(' ') ? 3 : 2;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestMatch = preset;
    }
  }

  if (bestMatch && bestScore > 0) {
    return bestMatch.url;
  }

  const seed = `${project.id || ''}-${project.title || ''}-${project.category || ''}`.trim() || String(Date.now());
  const index = hashString(seed) % CURATED_PROJECT_IMAGES.length;
  return CURATED_PROJECT_IMAGES[index].url;
}

/**
 * Returns a random curated project cover image different from `excludeUrl` when possible.
 */
export function getRandomProjectImage(excludeUrl?: string): string {
  const candidates = excludeUrl
    ? CURATED_PROJECT_IMAGES.filter((item) => item.url !== excludeUrl)
    : CURATED_PROJECT_IMAGES;
  const pool = candidates.length > 0 ? candidates : CURATED_PROJECT_IMAGES;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  return pick.url;
}

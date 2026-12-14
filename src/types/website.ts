export type SitePlanTier = 'basic' | 'pro' | 'enterprise';

export type SiteTemplateId = 'classic' | 'urban_dark' | 'arena_pro' | 'editorial_elite';

export type SiteSectionKey =
  | 'hero'
  | 'about'
  | 'modalities'
  | 'schedule'
  | 'instructors'
  | 'plans'
  | 'gallery'
  | 'testimonials'
  | 'faq'
  | 'contact';

export type SiteFontPair = 'athletic' | 'modern' | 'editorial';

export interface SiteModality {
  id: string;
  title: string;
  audience: string;
  level: string;
  description: string;
}

export interface SiteScheduleItem {
  id: string;
  day: string;
  time: string;
  className: string;
  instructor: string;
  category: string;
}

export interface SiteInstructorItem {
  id: string;
  name: string;
  belt: string;
  role: string;
  bio: string;
  photoUrl?: string;
}

export interface SitePlanItem {
  id: string;
  name: string;
  priceLabel: string;
  cadence: string;
  summary: string;
  features: string[];
  highlighted?: boolean;
}

export interface SiteGalleryItem {
  id: string;
  url: string;
  caption: string;
}

export interface SiteTestimonialItem {
  id: string;
  authorName: string;
  role: string;
  quote: string;
}

export interface SiteFaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface AcademySiteConfig {
  slug: string;
  tenantId: string;
  plan: SitePlanTier;
  published: boolean;
  templateId: SiteTemplateId;
  theme: {
    primaryColor: string;
    secondaryColor?: string;
    tertiaryColor?: string;
    palettePreset?: 'gfteam' | 'custom';
    surfaceMode: 'auto' | 'light' | 'dark';
    fontPair: SiteFontPair;
  };
  identity: {
    academyName: string;
    tagline: string;
    logoUrl?: string;
    cityState: string;
    address: string;
    whatsapp: string;
    email: string;
    instagram?: string;
    mapsUrl?: string;
    customDomain?: string;
    analyticsId?: string;
    hidePlatformBadge?: boolean;
  };
  hero: {
    eyebrow: string;
    headline: string;
    subheadline: string;
    ctaLabel: string;
    secondaryCtaLabel: string;
    imageUrl: string;
  };
  about: {
    title: string;
    story: string;
    highlights: string[];
    stats: Array<{ label: string; value: string }>;
  };
  sections: SiteSectionKey[];
  modalities: SiteModality[];
  schedulePreview: SiteScheduleItem[];
  instructors: SiteInstructorItem[];
  plans: SitePlanItem[];
  gallery: SiteGalleryItem[];
  testimonials: SiteTestimonialItem[];
  faqs: SiteFaqItem[];
  updatedAt?: any;
}

export interface WebsiteLead {
  id: string;
  siteSlug: string;
  tenantId: string;
  name: string;
  phone: string;
  email?: string;
  interest?: string;
  message?: string;
  status: 'new' | 'contacted' | 'scheduled' | 'archived';
  createdAt?: any;
  updatedAt?: any;
}

export interface PlanRuleSpec {
  id: SitePlanTier;
  label: string;
  badgeText: string;
  subtitle: string;
  allowedTemplates: SiteTemplateId[];
  allowedSections: SiteSectionKey[];
  maxSections: number;
  maxGalleryPhotos: number;
  allowReorderSections: boolean;
  allowSystemSync: boolean;
  allowLeadCaptureStorage: boolean;
  allowRemoveBranding: boolean;
  allowCustomTypography: boolean;
  allowSurfaceOverride: boolean;
  allowCustomDomainAndSeo: boolean;
}

export const PLAN_RULES: Record<SitePlanTier, PlanRuleSpec> = {
  basic: {
    id: 'basic',
    label: 'Basic',
    badgeText: 'Essencial',
    subtitle: 'Presença digital objetiva com página institucional clássica.',
    allowedTemplates: ['classic'],
    allowedSections: ['hero', 'about', 'modalities', 'schedule', 'contact'],
    maxSections: 4,
    maxGalleryPhotos: 2,
    allowReorderSections: false,
    allowSystemSync: false,
    allowLeadCaptureStorage: false,
    allowRemoveBranding: false,
    allowCustomTypography: false,
    allowSurfaceOverride: false,
    allowCustomDomainAndSeo: false
  },
  pro: {
    id: 'pro',
    label: 'Pro',
    badgeText: 'Crescimento',
    subtitle: 'Templates de alta conversão, equipe, planos, galeria e captação de leads.',
    allowedTemplates: ['classic', 'urban_dark', 'arena_pro'],
    allowedSections: [
      'hero',
      'about',
      'modalities',
      'schedule',
      'instructors',
      'plans',
      'gallery',
      'testimonials',
      'contact'
    ],
    maxSections: 7,
    maxGalleryPhotos: 6,
    allowReorderSections: false,
    allowSystemSync: true,
    allowLeadCaptureStorage: true,
    allowRemoveBranding: true,
    allowCustomTypography: false,
    allowSurfaceOverride: false,
    allowCustomDomainAndSeo: false
  },
  enterprise: {
    id: 'enterprise',
    label: 'Enterprise',
    badgeText: 'Completo & White-label',
    subtitle: 'Controle total de layout, reordenação, tipografia, SEO e zero marca externa.',
    allowedTemplates: ['classic', 'urban_dark', 'arena_pro', 'editorial_elite'],
    allowedSections: [
      'hero',
      'about',
      'modalities',
      'schedule',
      'instructors',
      'plans',
      'gallery',
      'testimonials',
      'faq',
      'contact'
    ],
    maxSections: 10,
    maxGalleryPhotos: 12,
    allowReorderSections: true,
    allowSystemSync: true,
    allowLeadCaptureStorage: true,
    allowRemoveBranding: true,
    allowCustomTypography: true,
    allowSurfaceOverride: true,
    allowCustomDomainAndSeo: true
  }
};

export const GFTEAM_COLOR_REFERENCES = {
  black: '#09090B',
  graphite: '#141418',
  green: '#00843D',
  greenVibrant: '#10B981',
  yellow: '#F59E0B',
  blue: '#1D4ED8',
  white: '#FAFAFA'
} as const;

export interface TemplateCatalogItem {
  id: SiteTemplateId;
  name: string;
  minPlan: SitePlanTier;
  description: string;
  defaultSurface: 'light' | 'dark';
  defaultPrimary: string;
  defaultSecondary: string;
  defaultTertiary: string;
  defaultFontPair: SiteFontPair;
}

export const TEMPLATE_CATALOG: TemplateCatalogItem[] = [
  {
    id: 'classic',
    name: 'Dojo Clássico',
    minPlan: 'basic',
    description: 'Fundo claro editorial com contraste limpo e referências verde e ouro.',
    defaultSurface: 'light',
    defaultPrimary: GFTEAM_COLOR_REFERENCES.green,
    defaultSecondary: GFTEAM_COLOR_REFERENCES.yellow,
    defaultTertiary: GFTEAM_COLOR_REFERENCES.blue,
    defaultFontPair: 'modern'
  },
  {
    id: 'urban_dark',
    name: 'Tatame GFTeam',
    minPlan: 'pro',
    description: 'Estética preta de alto contraste com verde, amarelo ouro e azul GFTeam.',
    defaultSurface: 'dark',
    defaultPrimary: GFTEAM_COLOR_REFERENCES.green,
    defaultSecondary: GFTEAM_COLOR_REFERENCES.yellow,
    defaultTertiary: GFTEAM_COLOR_REFERENCES.blue,
    defaultFontPair: 'athletic'
  },
  {
    id: 'arena_pro',
    name: 'Arena Performance',
    minPlan: 'pro',
    description: 'Tipografia atlética condensada sobre branco puro com acentos azul e ouro.',
    defaultSurface: 'light',
    defaultPrimary: GFTEAM_COLOR_REFERENCES.blue,
    defaultSecondary: GFTEAM_COLOR_REFERENCES.yellow,
    defaultTertiary: GFTEAM_COLOR_REFERENCES.green,
    defaultFontPair: 'athletic'
  },
  {
    id: 'editorial_elite',
    name: 'Black Belt Editorial',
    minPlan: 'enterprise',
    description: 'Composição sofisticada escura com serifa editorial, ouro e verde GFTeam.',
    defaultSurface: 'dark',
    defaultPrimary: GFTEAM_COLOR_REFERENCES.green,
    defaultSecondary: GFTEAM_COLOR_REFERENCES.yellow,
    defaultTertiary: GFTEAM_COLOR_REFERENCES.blue,
    defaultFontPair: 'editorial'
  }
];

export const SECTION_LABELS: Record<SiteSectionKey, { label: string; minPlan: SitePlanTier; description: string }> = {
  hero: { label: 'Cabeçalho Hero', minPlan: 'basic', description: 'Foto principal, título de impacto e chamada para aula experimental.' },
  about: { label: 'Sobre & Metodologia', minPlan: 'basic', description: 'História da escola, diferenciais e números reais da academia.' },
  modalities: { label: 'Modalidades & Programas', minPlan: 'basic', description: 'Jiu-Jitsu Adulto, Kids, No-Gi, Defesa Pessoal e competições.' },
  schedule: { label: 'Grade de Horários', minPlan: 'basic', description: 'Quadro semanal filtrável por categoria e horário.' },
  instructors: { label: 'Equipe de Professores', minPlan: 'pro', description: 'Faixas, graduação e trajetória dos instrutores.' },
  plans: { label: 'Planos & Mensalidades', minPlan: 'pro', description: 'Opções de matrícula com destaque para o plano principal.' },
  gallery: { label: 'Galeria do Tatame', minPlan: 'pro', description: 'Fotos do espaço, treinos e infraestrutura.' },
  testimonials: { label: 'Depoimentos', minPlan: 'pro', description: 'Relatos reais de alunos e famílias.' },
  faq: { label: 'Perguntas Frequentes', minPlan: 'enterprise', description: 'Dúvidas comuns sobre kimono, iniciantes e horários.' },
  contact: { label: 'Agendar Aula & Contato', minPlan: 'basic', description: 'Formulário de aula experimental, endereço e WhatsApp.' }
};

export function planRank(plan: SitePlanTier): number {
  if (plan === 'enterprise') return 3;
  if (plan === 'pro') return 2;
  return 1;
}

export function isPlanAtLeast(current: SitePlanTier, required: SitePlanTier): boolean {
  return planRank(current) >= planRank(required);
}

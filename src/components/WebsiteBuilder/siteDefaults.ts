import gfteamHeroImg from '../../assets/images/gfteam_hero_tatame_1797261324230.jpg';
import heroDojoImg from '../../assets/images/site_hero_dojo_1797034240016.jpg';
import trainingBjjImg from '../../assets/images/site_training_bjj_1797034240256.jpg';
import kidsMartialImg from '../../assets/images/site_kids_martial_1797034241152.jpg';
import instructorPortraitImg from '../../assets/images/site_instructor_portrait_1797034239690.jpg';
import {
  AcademySiteConfig,
  GFTEAM_COLOR_REFERENCES,
  PLAN_RULES,
  SitePlanTier,
  SiteSectionKey,
  SiteTemplateId,
  TEMPLATE_CATALOG
} from '../../types/website';

export const DEFAULT_SITE_IMAGES = {
  gfteamHero: gfteamHeroImg,
  heroDojo: heroDojoImg,
  trainingBjj: trainingBjjImg,
  kidsMartial: kidsMartialImg,
  instructorPortrait: instructorPortraitImg
};

export function sanitizeSlug(raw: string): string {
  const cleaned = (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  return cleaned.length >= 2 ? cleaned : 'minha-academia';
}

export function createDefaultSiteConfig(params: {
  slug?: string;
  tenantId: string;
  plan: SitePlanTier;
  academyName?: string;
  logoUrl?: string;
}): AcademySiteConfig {
  const rules = PLAN_RULES[params.plan];
  const academyName = (params.academyName || 'GFTeam Limeira').trim();
  const slug = sanitizeSlug(params.slug || (params.tenantId === 'default_gym' ? 'gfteam-limeira' : params.tenantId));

  const defaultSections: SiteSectionKey[] =
    params.plan === 'basic'
      ? ['hero', 'about', 'schedule', 'contact']
      : params.plan === 'pro'
      ? ['hero', 'about', 'modalities', 'schedule', 'instructors', 'plans', 'contact']
      : ['hero', 'about', 'modalities', 'schedule', 'instructors', 'plans', 'gallery', 'testimonials', 'faq', 'contact'];

  const templateId: SiteTemplateId =
    params.plan === 'basic' ? 'classic' : 'urban_dark';

  const templateMeta = TEMPLATE_CATALOG.find(t => t.id === templateId) || TEMPLATE_CATALOG[0];

  const base: AcademySiteConfig = {
    slug,
    tenantId: params.tenantId || 'default_gym',
    plan: params.plan,
    published: false,
    templateId,
    theme: {
      primaryColor: GFTEAM_COLOR_REFERENCES.green,
      secondaryColor: GFTEAM_COLOR_REFERENCES.yellow,
      tertiaryColor: GFTEAM_COLOR_REFERENCES.blue,
      palettePreset: 'gfteam',
      surfaceMode: rules.allowSurfaceOverride ? 'dark' : 'auto',
      fontPair: rules.allowCustomTypography ? 'athletic' : templateMeta.defaultFontPair
    },
    identity: {
      academyName,
      tagline: 'Grappling Fight Team · Jiu-Jitsu, Disciplina e Performance',
      logoUrl: params.logoUrl || '',
      cityState: 'Limeira, SP',
      address: 'Rua Exemplo, 420 - Centro, Limeira - SP',
      whatsapp: '5519999999999',
      email: 'contato@academia.com.br',
      instagram: '@gfteamlimeira',
      mapsUrl: '',
      customDomain: '',
      analyticsId: '',
      hidePlatformBadge: rules.allowRemoveBranding
    },
    hero: {
      eyebrow: 'Família GFTeam · Iniciantes, Adultos e Infantil',
      headline: `Não para, não para, não para na ${academyName}`,
      subheadline:
        'Treinos estruturados de Jiu-Jitsu Brasileiro com metodologia progressiva GFTeam, professores graduados e turmas para todas as idades.',
      ctaLabel: 'Agendar Aula Experimental',
      secondaryCtaLabel: 'Ver Horários',
      imageUrl: gfteamHeroImg
    },
    about: {
      title: 'Metodologia estruturada do primeiro dia à faixa preta',
      story:
        'Nossa escola combina a tradição competitiva e pedagógica da GFTeam com acompanhamento próximo da evolução de cada aluno. Do iniciante que nunca subiu no tatame ao atleta de alto rendimento, cada treino tem propósito claro.',
      highlights: [
        'Turmas específicas para iniciantes com ensino gradual e seguro',
        'Programa Kids focado em coordenação, respeito e confiança',
        'Metodologia alinhada à tradição mundial da Grappling Fight Team'
      ],
      stats: [
        { label: 'Anos de ensino no tatame', value: '12+' },
        { label: 'Horários semanais', value: '28' },
        { label: 'Professores credenciados', value: '6' }
      ]
    },
    sections: defaultSections.slice(0, rules.maxSections),
    modalities: [
      {
        id: 'mod-bjj-fund',
        title: 'Jiu-Jitsu Fundamentos',
        audience: 'Iniciantes e Adultos',
        level: 'Sem experiência prévia',
        description: 'Base de movimentação, quedas seguras, controle de posições e finalizações essenciais.'
      },
      {
        id: 'mod-bjj-all',
        title: 'Jiu-Jitsu Todos os Níveis',
        audience: 'Adultos e Juvenis',
        level: 'Branca à Preta',
        description: 'Sequências técnicas avançadas, treino específico posicional e sparring supervisionado.'
      },
      {
        id: 'mod-kids',
        title: 'Jiu-Jitsu Kids',
        audience: '4 a 13 anos',
        level: 'Dividido por idade',
        description: 'Desenvolvimento motor, foco escolar, disciplina positiva e defesa pessoal lúdica.'
      },
      {
        id: 'mod-nogi',
        title: 'No-Gi & Submission',
        audience: 'Adultos',
        level: 'Intermediário e Avançado',
        description: 'Ritmo dinâmico sem kimono com foco em pegadas funcionais e transições rápidas.'
      }
    ],
    schedulePreview: [
      { id: 'sch-1', day: 'Seg / Qua / Sex', time: '07:00', className: 'Jiu-Jitsu Manhã', instructor: 'Prof. Titular', category: 'Adulto' },
      { id: 'sch-2', day: 'Seg a Sex', time: '18:00', className: 'Jiu-Jitsu Kids', instructor: 'Equipe Infantil', category: 'Kids' },
      { id: 'sch-3', day: 'Seg / Qua / Sex', time: '19:30', className: 'Jiu-Jitsu Fundamentos', instructor: 'Prof. Titular', category: 'Iniciantes' },
      { id: 'sch-4', day: 'Ter / Qui', time: '20:30', className: 'No-Gi & Competição', instructor: 'Prof. Titular', category: 'Adulto' }
    ],
    instructors: [
      {
        id: 'inst-1',
        name: 'Professor Responsável',
        belt: 'Faixa Preta',
        role: 'Head Coach & Fundador',
        bio: 'Mais de uma década formando faixas coloridas e pretas com foco em técnica limpa e longevidade no esporte.',
        photoUrl: instructorPortraitImg
      }
    ],
    plans: [
      {
        id: 'plan-rec',
        name: 'Mensal Tradicional',
        priceLabel: 'R$ 180',
        cadence: '/mês',
        summary: 'Ideal para quem busca constância de 2 a 3 treinos por semana.',
        features: ['Acesso às turmas de Fundamentos e Todos os Níveis', 'Check-in automático no balcão', 'Avaliação inicial incluída'],
        highlighted: false
      },
      {
        id: 'plan-full',
        name: 'Ilimitado Full Tatame',
        priceLabel: 'R$ 230',
        cadence: '/mês',
        summary: 'Treine todos os dias em qualquer horário de kimono ou No-Gi.',
        features: ['Acesso livre a todos os horários semanais', 'Inclui No-Gi e treinos de competição', 'Acompanhamento de graduação no portal'],
        highlighted: true
      }
    ],
    gallery: [
      { id: 'gal-1', url: gfteamHeroImg, caption: 'Tatame principal com identidade visual GFTeam' },
      { id: 'gal-2', url: heroDojoImg, caption: 'Área ampla de treino com iluminação natural' },
      { id: 'gal-3', url: trainingBjjImg, caption: 'Treino técnico supervisionado para adultos' },
      { id: 'gal-4', url: kidsMartialImg, caption: 'Turma infantil com acompanhamento pedagógico' }
    ].slice(0, rules.maxGalleryPhotos),
    testimonials: [
      {
        id: 'test-1',
        authorName: 'Rafael Mendes',
        role: 'Aluno há 2 anos · Engenheiro',
        quote: 'Comecei aos 34 anos sem condicionamento algum. Em seis meses já tinha reduzido o estresse e ganhado disposição para treinar três vezes por semana.'
      },
      {
        id: 'test-2',
        authorName: 'Camila Ferreira',
        role: 'Mãe de aluno Kids · Arquiteta',
        quote: 'Meu filho melhorou muito a concentração e o respeito em casa desde que entrou na turma infantil. A equipe acolhe com muita seriedade.'
      }
    ],
    faqs: [
      {
        id: 'faq-1',
        question: 'Preciso ter kimono para fazer a aula experimental?',
        answer: 'Não. Para a primeira aula você pode vir com roupa confortável sem zíper ou botões. Emprestamos um kimono higienizado para o seu primeiro treino.'
      },
      {
        id: 'faq-2',
        question: 'Nunca lutei antes. Consigo acompanhar a turma?',
        answer: 'Sim. Temos horários dedicados a iniciantes onde ensinamos rolamentos, posturas básicas e movimentos sem pressão de competição.'
      },
      {
        id: 'faq-3',
        question: 'Vocês aceitam Gympass / Wellhub ou TotalPass?',
        answer: 'Consulte nossos planos parceiros diretamente pelo WhatsApp informando o horário que deseja treinar.'
      }
    ]
  };

  return sanitizeSiteForPlan(base, params.plan);
}

/**
 * Generates or applies the GFTeam color system (Black, Green, Gold/Yellow, Blue, White)
 * while preserving the academy's slug, identity info, custom domain, and existing content.
 */
export function buildGFTeamSitePreset(
  existing: AcademySiteConfig,
  plan: SitePlanTier,
  mode: 'colors_only' | 'full' = 'full',
  surfacePreference: 'auto' | 'light' | 'dark' = 'dark'
): AcademySiteConfig {
  const rules = PLAN_RULES[plan];
  const preferredTemplate: SiteTemplateId = rules.allowedTemplates.includes('urban_dark')
    ? 'urban_dark'
    : rules.allowedTemplates[0];

  const baseTheme = {
    primaryColor: GFTEAM_COLOR_REFERENCES.green,
    secondaryColor: GFTEAM_COLOR_REFERENCES.yellow,
    tertiaryColor: GFTEAM_COLOR_REFERENCES.blue,
    palettePreset: 'gfteam' as const,
    surfaceMode: rules.allowSurfaceOverride ? surfacePreference : ('auto' as const),
    fontPair: rules.allowCustomTypography ? ('athletic' as const) : ('modern' as const)
  };

  if (mode === 'colors_only') {
    return sanitizeSiteForPlan(
      {
        ...existing,
        templateId: preferredTemplate,
        theme: baseTheme,
        hero: {
          ...existing.hero,
          imageUrl: existing.hero?.imageUrl || gfteamHeroImg
        }
      },
      plan
    );
  }

  const fresh = createDefaultSiteConfig({
    slug: existing.slug,
    tenantId: existing.tenantId,
    plan,
    academyName: existing.identity?.academyName,
    logoUrl: existing.identity?.logoUrl
  });

  return sanitizeSiteForPlan(
    {
      ...fresh,
      published: existing.published,
      templateId: preferredTemplate,
      theme: baseTheme,
      identity: {
        ...fresh.identity,
        ...existing.identity,
        tagline:
          existing.identity?.tagline ||
          'Grappling Fight Team · Jiu-Jitsu, Disciplina e Performance'
      },
      hero: {
        ...fresh.hero,
        headline:
          existing.hero?.headline ||
          `Não para, não para, não para na ${existing.identity?.academyName || 'GFTeam'}`,
        imageUrl: gfteamHeroImg
      }
    },
    plan
  );
}

/**
 * Ensures the payload saved to Firestore strictly adheres to the active plan rules
 * AND Firestore Security Rules (`isValidAcademySite`).
 */
export function sanitizeSiteForPlan(site: AcademySiteConfig, plan: SitePlanTier): AcademySiteConfig {
  const rules = PLAN_RULES[plan];
  const validTemplate: SiteTemplateId = rules.allowedTemplates.includes(site.templateId)
    ? site.templateId
    : rules.allowedTemplates[0];

  // Filter sections to those allowed in the plan and clamp to maxSections
  const dedupedSections = Array.from(new Set(site.sections || [])).filter(sec =>
    rules.allowedSections.includes(sec)
  );
  if (!dedupedSections.includes('hero')) dedupedSections.unshift('hero');
  if (!dedupedSections.includes('contact') && dedupedSections.length < rules.maxSections) {
    dedupedSections.push('contact');
  }
  const clampedSections = dedupedSections.slice(0, rules.maxSections);

  const clampedGallery = (site.gallery || []).slice(0, rules.maxGalleryPhotos);

  const templateMeta = TEMPLATE_CATALOG.find(t => t.id === validTemplate) || TEMPLATE_CATALOG[0];

  return {
    ...site,
    slug: sanitizeSlug(site.slug),
    plan,
    templateId: validTemplate,
    sections: clampedSections,
    gallery: clampedGallery,
    theme: {
      primaryColor: site.theme?.primaryColor || templateMeta.defaultPrimary,
      secondaryColor: site.theme?.secondaryColor || templateMeta.defaultSecondary,
      tertiaryColor: site.theme?.tertiaryColor || templateMeta.defaultTertiary,
      palettePreset: site.theme?.palettePreset || 'gfteam',
      surfaceMode: rules.allowSurfaceOverride ? (site.theme?.surfaceMode || 'auto') : 'auto',
      fontPair: rules.allowCustomTypography ? (site.theme?.fontPair || templateMeta.defaultFontPair) : templateMeta.defaultFontPair
    },
    identity: {
      ...site.identity,
      hidePlatformBadge: rules.allowRemoveBranding ? Boolean(site.identity?.hidePlatformBadge) : false,
      customDomain: site.identity?.customDomain || '',
      analyticsId: rules.allowCustomDomainAndSeo ? (site.identity?.analyticsId || '') : ''
    }
  };
}

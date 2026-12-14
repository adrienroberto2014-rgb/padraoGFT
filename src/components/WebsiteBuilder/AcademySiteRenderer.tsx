import React, { useMemo, useState } from 'react';
import {
  MapPin,
  Phone,
  Mail,
  ChevronDown,
  ChevronUp,
  Check,
  ArrowUpRight,
  ImageOff,
  Calendar,
  ShieldCheck,
  LogIn
} from 'lucide-react';
import {
  AcademySiteConfig,
  GFTEAM_COLOR_REFERENCES,
  PLAN_RULES,
  SiteFontPair,
  SiteSectionKey,
  TEMPLATE_CATALOG
} from '../../types/website';
import { submitPublicWebsiteLead } from '../../application/hooks/useAcademySite';
import toast from 'react-hot-toast';

function getContrastForeground(hex?: string): string {
  const clean = (hex || '#00843D').replace('#', '');
  if (clean.length !== 6) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance > 0.32 ? '#09090B' : '#FFFFFF';
}

interface AcademySiteRendererProps {
  site: AcademySiteConfig;
  isPublicLive?: boolean;
  previewDevice?: 'desktop' | 'mobile';
  onOpenPortal?: (roleHint?: 'student' | 'staff') => void;
}

const FONT_STACKS: Record<SiteFontPair, { display: string; body: string }> = {
  modern: {
    display: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
    body: '"DM Sans", ui-sans-serif, system-ui, sans-serif'
  },
  athletic: {
    display: '"Barlow Condensed", ui-sans-serif, system-ui, sans-serif',
    body: '"DM Sans", ui-sans-serif, system-ui, sans-serif'
  },
  editorial: {
    display: '"Playfair Display", Georgia, serif',
    body: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif'
  }
};

const SiteImage: React.FC<{
  src?: string;
  alt: string;
  className?: string;
  isDark?: boolean;
}> = ({ src, alt, className = '', isDark }) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 p-6 text-center ${
          isDark ? 'bg-zinc-900 text-zinc-500' : 'bg-zinc-100 text-zinc-400'
        } ${className}`}
      >
        <ImageOff className="w-6 h-6 opacity-60" />
        <span className="text-xs font-medium max-w-[200px] truncate">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export const AcademySiteRenderer: React.FC<AcademySiteRendererProps> = ({
  site,
  isPublicLive = false,
  previewDevice = 'desktop',
  onOpenPortal
}) => {
  const rules = PLAN_RULES[site.plan];
  const templateMeta =
    TEMPLATE_CATALOG.find((t) => t.id === site.templateId) || TEMPLATE_CATALOG[0];

  const isDark =
    site.theme.surfaceMode === 'dark'
      ? true
      : site.theme.surfaceMode === 'light'
      ? false
      : templateMeta.defaultSurface === 'dark';

  const primaryColor = site.theme.primaryColor || templateMeta.defaultPrimary || GFTEAM_COLOR_REFERENCES.green;
  const secondaryColor = site.theme.secondaryColor || templateMeta.defaultSecondary || GFTEAM_COLOR_REFERENCES.yellow;
  const tertiaryColor = site.theme.tertiaryColor || templateMeta.defaultTertiary || GFTEAM_COLOR_REFERENCES.blue;
  const primaryBtnText = getContrastForeground(primaryColor);
  const accentTextOnSurface = isDark && primaryColor.toLowerCase() === GFTEAM_COLOR_REFERENCES.green.toLowerCase()
    ? GFTEAM_COLOR_REFERENCES.greenVibrant
    : primaryColor;
  const blueTextOnSurface = isDark && tertiaryColor.toLowerCase() === GFTEAM_COLOR_REFERENCES.blue.toLowerCase()
    ? '#60A5FA'
    : tertiaryColor;
  const fonts = FONT_STACKS[site.theme.fontPair || templateMeta.defaultFontPair];

  const activeSections: SiteSectionKey[] = useMemo(() => {
    const allowed = new Set(rules.allowedSections);
    const list = (site.sections || []).filter((s) => allowed.has(s));
    return list.slice(0, rules.maxSections);
  }, [site.sections, rules]);

  const [scheduleFilter, setScheduleFilter] = useState<string>('Todos');
  const [openFaqId, setOpenFaqId] = useState<string | null>(
    site.faqs?.[0]?.id || null
  );

  // Lead form state
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadEmail, setLeadEmail] = useState('');
  const [leadInterest, setLeadInterest] = useState(
    site.modalities?.[0]?.title || 'Jiu-Jitsu'
  );
  const [leadMessage, setLeadMessage] = useState('');
  const [submittingLead, setSubmittingLead] = useState(false);
  const [leadSubmitted, setLeadSubmitted] = useState(false);

  const scheduleCategories = useMemo(() => {
    const cats = Array.from(
      new Set((site.schedulePreview || []).map((s) => s.category).filter(Boolean))
    );
    return ['Todos', ...cats];
  }, [site.schedulePreview]);

  const filteredSchedule = useMemo(() => {
    if (scheduleFilter === 'Todos') return site.schedulePreview || [];
    return (site.schedulePreview || []).filter(
      (s) => s.category === scheduleFilter
    );
  }, [site.schedulePreview, scheduleFilter]);

  const whatsappDigits = (site.identity.whatsapp || '').replace(/\D/g, '');
  const whatsappHref = whatsappDigits
    ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
        `Olá! Vim pelo site da ${site.identity.academyName} e gostaria de agendar uma aula experimental.`
      )}`
    : '#contact';

  const handleLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadName.trim() || leadPhone.replace(/\D/g, '').length < 8) {
      toast.error('Informe seu nome e WhatsApp válidos.');
      return;
    }
    setSubmittingLead(true);
    try {
      if (isPublicLive && site.published && rules.allowLeadCaptureStorage) {
        await submitPublicWebsiteLead({
          siteSlug: site.slug,
          tenantId: site.tenantId,
          name: leadName,
          phone: leadPhone,
          email: leadEmail,
          interest: leadInterest,
          message: leadMessage
        });
      }
      setLeadSubmitted(true);
      toast.success(
        isPublicLive
          ? 'Solicitação enviada com sucesso! Nossa equipe entrará em contato.'
          : 'Pré-visualização: formulário validado (em produção, salva direto na aba Leads).'
      );
      setLeadName('');
      setLeadPhone('');
      setLeadEmail('');
      setLeadMessage('');
    } catch (err) {
      console.error('Erro ao enviar lead:', err);
      toast.error('Não foi possível enviar sua solicitação. Tente pelo WhatsApp.');
    } finally {
      setSubmittingLead(false);
    }
  };

  // Surface tokens adhering strictly to 60-30-10 & WCAG AA contrast
  const surfaceBg = isDark ? 'bg-[#09090B] text-zinc-100' : 'bg-[#FAFAFA] text-zinc-900';
  const cardBg = isDark
    ? 'bg-[#121216] border-zinc-800/90'
    : 'bg-white border-zinc-200/90';
  const mutedText = isDark ? 'text-zinc-400' : 'text-zinc-600';
  const subtleBorder = isDark ? 'border-zinc-800/80' : 'border-zinc-200/80';

  const navLinks: Array<{ id: SiteSectionKey; label: string }> = activeSections
    .filter((s) => s !== 'hero' && s !== 'contact')
    .slice(0, 4)
    .map((sec) => ({
      id: sec,
      label:
        sec === 'about'
          ? 'Sobre'
          : sec === 'modalities'
          ? 'Modalidades'
          : sec === 'schedule'
          ? 'Horários'
          : sec === 'instructors'
          ? 'Professores'
          : sec === 'plans'
          ? 'Planos'
          : sec === 'gallery'
          ? 'Estrutura'
          : sec === 'testimonials'
          ? 'Depoimentos'
          : 'Dúvidas'
    }));

  const isAthletic = site.theme.fontPair === 'athletic' || site.templateId === 'arena_pro';
  const isCompactMobile = previewDevice === 'mobile';

  const showPlatformFooterBadge = !rules.allowRemoveBranding || !site.identity.hidePlatformBadge;

  const renderSection = (sectionKey: SiteSectionKey) => {
    switch (sectionKey) {
      case 'hero':
        return (
          <section
            key="hero"
            id="hero"
            className={`border-b ${subtleBorder} ${isDark ? 'bg-[#09090B]' : 'bg-white'}`}
          >
            <div
              className={`max-w-[1200px] mx-auto px-5 sm:px-8 py-12 ${
                isCompactMobile ? 'space-y-8' : 'lg:py-20 grid lg:grid-cols-12 gap-10 items-stretch'
              }`}
            >
              <div className={isCompactMobile ? 'space-y-6' : 'lg:col-span-6 flex flex-col justify-center space-y-6'}>
                <div className="space-y-2.5">
                  <div
                    className="h-0.5 w-16 rounded-full"
                    style={{
                      background: `linear-gradient(90deg, ${primaryColor} 0%, ${secondaryColor} 55%, ${tertiaryColor} 100%)`
                    }}
                  />
                  <p
                    className={`text-xs font-semibold tracking-wide ${
                      isDark ? 'text-amber-400' : mutedText
                    }`}
                  >
                    {site.hero.eyebrow}
                    {site.identity.cityState ? ` · ${site.identity.cityState}` : ''}
                  </p>
                </div>

                <h1
                  style={{
                    fontFamily: fonts.display,
                    fontSize: isCompactMobile ? '2.15rem' : 'clamp(2.25rem, 4vw, 3.65rem)',
                    lineHeight: isAthletic ? 0.98 : 1.08
                  }}
                  className={`font-bold tracking-tight text-balance ${
                    isAthletic ? 'uppercase' : ''
                  }`}
                >
                  {site.hero.headline}
                </h1>

                <p className={`text-base leading-relaxed max-w-xl ${mutedText}`}>
                  {site.hero.subheadline}
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <a
                    href="#contact"
                    style={{ backgroundColor: primaryColor, color: primaryBtnText }}
                    className="px-6 py-3.5 rounded-lg text-sm font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                  >
                    {site.hero.ctaLabel || 'Agendar Aula Experimental'}
                  </a>
                  {activeSections.includes('schedule') && (
                    <a
                      href="#schedule"
                      style={{ borderColor: isDark ? 'rgba(245, 158, 11, 0.35)' : undefined }}
                      className={`px-5 py-3.5 rounded-lg text-sm font-medium border ${subtleBorder} ${
                        isDark ? 'hover:bg-zinc-900 text-zinc-100' : 'hover:bg-zinc-50 text-zinc-800'
                      } transition-colors whitespace-nowrap shrink-0`}
                    >
                      {site.hero.secondaryCtaLabel || 'Ver Horários'}
                    </a>
                  )}
                </div>
              </div>

              <div className={isCompactMobile ? '' : 'lg:col-span-6'}>
                <div
                  className={`relative rounded-xl overflow-hidden border ${subtleBorder} aspect-[16/10] ${
                    isCompactMobile ? '' : 'lg:h-full lg:aspect-auto lg:min-h-[380px]'
                  }`}
                >
                  <SiteImage
                    src={site.hero.imageUrl}
                    alt={site.identity.academyName}
                    isDark={isDark}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent pointer-events-none" />
                  <div className="absolute bottom-4 left-5 right-5 space-y-2 text-white">
                    <div>
                      <p className="text-xs text-zinc-300">{site.identity.tagline}</p>
                      <p className="text-sm font-semibold">{site.identity.academyName}</p>
                    </div>
                    <div
                      className="h-0.5 w-full rounded-full opacity-90"
                      style={{
                        background: `linear-gradient(90deg, ${primaryColor} 0%, ${secondaryColor} 50%, ${tertiaryColor} 100%)`
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>
        );

      case 'about':
        return (
          <section key="about" id="about" className={`border-b ${subtleBorder}`}>
            <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-14 lg:py-20 space-y-10">
              <div className={isCompactMobile ? 'space-y-6' : 'grid lg:grid-cols-12 gap-10 items-start'}>
                <div className={isCompactMobile ? 'space-y-4' : 'lg:col-span-7 space-y-4'}>
                  <p className={`text-xs font-medium ${mutedText}`}>Metodologia & Estrutura</p>
                  <h2
                    style={{ fontFamily: fonts.display }}
                    className={`text-2xl sm:text-3xl font-bold tracking-tight text-balance ${
                      isAthletic ? 'uppercase' : ''
                    }`}
                  >
                    {site.about.title}
                  </h2>
                  <p className={`text-base leading-relaxed max-w-2xl ${mutedText}`}>
                    {site.about.story}
                  </p>
                </div>

                <div className={isCompactMobile ? 'space-y-3' : 'lg:col-span-5 space-y-3'}>
                  {(site.about.highlights || []).map((item, idx) => (
                    <div
                      key={idx}
                      className={`p-4 rounded-xl border ${cardBg} flex items-start gap-3`}
                    >
                      <Check
                        className="w-4 h-4 mt-0.5 shrink-0"
                        style={{ color: accentTextOnSurface }}
                      />
                      <span className="text-sm leading-snug">{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              {(site.about.stats || []).length > 0 && (
                <div
                  className={`grid ${
                    isCompactMobile ? 'grid-cols-1 gap-4' : 'grid-cols-1 sm:grid-cols-3 gap-6'
                  } pt-6 border-t ${subtleBorder}`}
                >
                  {site.about.stats.map((st, idx) => {
                    const statColor =
                      idx % 3 === 0
                        ? accentTextOnSurface
                        : idx % 3 === 1
                        ? secondaryColor
                        : blueTextOnSurface;
                    return (
                      <div key={idx} className="space-y-1">
                        <p
                          style={{ fontFamily: fonts.display, color: statColor }}
                          className="text-3xl font-bold tabular-nums tracking-tight"
                        >
                          {st.value}
                        </p>
                        <p className={`text-xs font-medium ${mutedText}`}>{st.label}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        );

      case 'modalities':
        return (
          <section key="modalities" id="modalities" className={`border-b ${subtleBorder}`}>
            <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-14 lg:py-20 space-y-8">
              <div className="max-w-2xl space-y-2">
                <p className={`text-xs font-medium ${mutedText}`}>Programas de Treino</p>
                <h2
                  style={{ fontFamily: fonts.display }}
                  className={`text-2xl sm:text-3xl font-bold tracking-tight ${
                    isAthletic ? 'uppercase' : ''
                  }`}
                >
                  Modalidades para cada fase no tatame
                </h2>
              </div>

              <div
                className={`grid ${
                  isCompactMobile ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'
                } gap-5`}
              >
                {(site.modalities || []).map((mod, index) => (
                  <div
                    key={mod.id}
                    className={`p-6 rounded-xl border ${cardBg} flex flex-col justify-between space-y-4`}
                  >
                    <div className="space-y-2">
                      <div className={`flex items-center gap-2 text-xs ${mutedText}`}>
                        <span className="tabular-nums font-medium">
                          {String(index + 1).padStart(2, '0')}.
                        </span>
                        <span>{mod.audience}</span>
                        <span aria-hidden="true">·</span>
                        <span>{mod.level}</span>
                      </div>
                      <h3
                        style={{ fontFamily: fonts.display }}
                        className="text-xl font-semibold tracking-tight"
                      >
                        {mod.title}
                      </h3>
                      <p className={`text-sm leading-relaxed ${mutedText}`}>{mod.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        );

      case 'schedule':
        return (
          <section key="schedule" id="schedule" className={`border-b ${subtleBorder}`}>
            <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-14 lg:py-20 space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-2">
                  <p className={`text-xs font-medium ${mutedText}`}>Grade Semanal</p>
                  <h2
                    style={{ fontFamily: fonts.display }}
                    className={`text-2xl sm:text-3xl font-bold tracking-tight ${
                      isAthletic ? 'uppercase' : ''
                    }`}
                  >
                    Horários das Turmas
                  </h2>
                </div>

                {scheduleCategories.length > 1 && (
                  <div
                    className={`inline-flex items-center gap-1 p-1 rounded-lg border ${subtleBorder} ${
                      isDark ? 'bg-zinc-900' : 'bg-zinc-100'
                    }`}
                  >
                    {scheduleCategories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setScheduleFilter(cat)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          scheduleFilter === cat
                            ? isDark
                              ? 'bg-zinc-800 text-white'
                              : 'bg-white text-zinc-900 shadow-sm'
                            : `${mutedText} hover:text-current`
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className={`rounded-xl border overflow-hidden ${cardBg}`}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className={`border-b ${subtleBorder} text-xs font-medium ${mutedText}`}>
                        <th className="px-5 py-3.5">Dia</th>
                        <th className="px-5 py-3.5">Horário</th>
                        <th className="px-5 py-3.5">Turma</th>
                        <th className="px-5 py-3.5">Categoria</th>
                        <th className="px-5 py-3.5">Instrutor</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${subtleBorder}`}>
                      {filteredSchedule.map((row) => (
                        <tr key={row.id} className="text-sm">
                          <td className="px-5 py-3.5 font-medium whitespace-nowrap">{row.day}</td>
                          <td className="px-5 py-3.5 font-mono tabular-nums whitespace-nowrap">
                            {row.time}
                          </td>
                          <td className="px-5 py-3.5 font-semibold">{row.className}</td>
                          <td className={`px-5 py-3.5 ${mutedText}`}>{row.category}</td>
                          <td className={`px-5 py-3.5 ${mutedText}`}>{row.instructor}</td>
                        </tr>
                      ))}
                      {filteredSchedule.length === 0 && (
                        <tr>
                          <td colSpan={5} className={`px-5 py-8 text-center text-sm ${mutedText}`}>
                            Nenhum horário encontrado nesta categoria.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>
        );

      case 'instructors':
        return (
          <section key="instructors" id="instructors" className={`border-b ${subtleBorder}`}>
            <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-14 lg:py-20 space-y-8">
              <div className="space-y-2">
                <p className={`text-xs font-medium ${mutedText}`}>Liderança Técnica</p>
                <h2
                  style={{ fontFamily: fonts.display }}
                  className={`text-2xl sm:text-3xl font-bold tracking-tight ${
                    isAthletic ? 'uppercase' : ''
                  }`}
                >
                  Professores & Instrutores
                </h2>
              </div>

              <div
                className={`grid ${
                  isCompactMobile ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                } gap-6`}
              >
                {(site.instructors || []).map((inst) => (
                  <article key={inst.id} className={`rounded-xl border overflow-hidden ${cardBg}`}>
                    <div className="aspect-[4/3] overflow-hidden">
                      <SiteImage
                        src={inst.photoUrl}
                        alt={inst.name}
                        isDark={isDark}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-5 space-y-2">
                      <p className={`text-xs ${mutedText}`}>
                        {inst.belt} · {inst.role}
                      </p>
                      <h3
                        style={{ fontFamily: fonts.display }}
                        className="text-lg font-semibold tracking-tight"
                      >
                        {inst.name}
                      </h3>
                      <p className={`text-sm leading-relaxed ${mutedText}`}>{inst.bio}</p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        );

      case 'plans':
        return (
          <section key="plans" id="plans" className={`border-b ${subtleBorder}`}>
            <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-14 lg:py-20 space-y-8">
              <div className="max-w-2xl space-y-2">
                <p className={`text-xs font-medium ${mutedText}`}>Matrícula Transparente</p>
                <h2
                  style={{ fontFamily: fonts.display }}
                  className={`text-2xl sm:text-3xl font-bold tracking-tight ${
                    isAthletic ? 'uppercase' : ''
                  }`}
                >
                  Planos da Academia
                </h2>
              </div>

              <div
                className={`grid ${
                  isCompactMobile ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
                } gap-6`}
              >
                {(site.plans || []).map((pl) => (
                  <div
                    key={pl.id}
                    style={
                      pl.highlighted
                        ? { borderColor: secondaryColor, borderTopWidth: '3px' }
                        : undefined
                    }
                    className={`p-6 rounded-xl border ${cardBg} flex flex-col justify-between space-y-6`}
                  >
                    <div className="space-y-4">
                      <div className="space-y-1">
                        {pl.highlighted && (
                          <p
                            style={{ color: secondaryColor }}
                            className="text-xs font-semibold"
                          >
                            Mais escolhido
                          </p>
                        )}
                        <h3
                          style={{ fontFamily: fonts.display }}
                          className="text-xl font-bold tracking-tight"
                        >
                          {pl.name}
                        </h3>
                        <p className={`text-sm ${mutedText}`}>{pl.summary}</p>
                      </div>

                      <div className="flex items-baseline gap-1">
                        <span className="text-3xl font-bold tabular-nums">{pl.priceLabel}</span>
                        <span className={`text-sm ${mutedText}`}>{pl.cadence}</span>
                      </div>

                      <ul className="space-y-2.5 pt-2 border-t border-dashed border-zinc-300/40">
                        {(pl.features || []).map((ft, idx) => (
                          <li key={idx} className="flex items-start gap-2.5 text-sm">
                            <Check
                              className="w-4 h-4 mt-0.5 shrink-0"
                              style={{ color: accentTextOnSurface }}
                            />
                            <span>{ft}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <a
                      href="#contact"
                      onClick={() => setLeadInterest(`Plano: ${pl.name}`)}
                      style={
                        pl.highlighted
                          ? { backgroundColor: primaryColor, color: primaryBtnText }
                          : undefined
                      }
                      className={`w-full py-3 px-4 rounded-lg text-center text-sm font-semibold transition-opacity ${
                        pl.highlighted
                          ? 'hover:opacity-90'
                          : isDark
                          ? 'bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
                          : 'bg-zinc-900 text-white hover:bg-zinc-800'
                      }`}
                    >
                      Quero este plano
                    </a>
                  </div>
                ))}
              </div>
            </div>
          </section>
        );

      case 'gallery': {
        const galleryItems = (site.gallery || []).slice(0, rules.maxGalleryPhotos);
        return (
          <section key="gallery" id="gallery" className={`border-b ${subtleBorder}`}>
            <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-14 lg:py-20 space-y-8">
              <div className="space-y-2">
                <p className={`text-xs font-medium ${mutedText}`}>Espaço & Treinos</p>
                <h2
                  style={{ fontFamily: fonts.display }}
                  className={`text-2xl sm:text-3xl font-bold tracking-tight ${
                    isAthletic ? 'uppercase' : ''
                  }`}
                >
                  Nossa Estrutura
                </h2>
              </div>

              <div
                className={`grid ${
                  isCompactMobile ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                } gap-5`}
              >
                {galleryItems.map((img) => (
                  <figure key={img.id} className={`rounded-xl border overflow-hidden ${cardBg}`}>
                    <div className="aspect-[4/3] overflow-hidden">
                      <SiteImage
                        src={img.url}
                        alt={img.caption || site.identity.academyName}
                        isDark={isDark}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    {img.caption && (
                      <figcaption className={`px-4 py-3 text-xs ${mutedText}`}>
                        {img.caption}
                      </figcaption>
                    )}
                  </figure>
                ))}
              </div>
            </div>
          </section>
        );
      }

      case 'testimonials':
        return (
          <section key="testimonials" id="testimonials" className={`border-b ${subtleBorder}`}>
            <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-14 lg:py-20 space-y-8">
              <div className="space-y-2">
                <p className={`text-xs font-medium ${mutedText}`}>Comunidade</p>
                <h2
                  style={{ fontFamily: fonts.display }}
                  className={`text-2xl sm:text-3xl font-bold tracking-tight ${
                    isAthletic ? 'uppercase' : ''
                  }`}
                >
                  Quem treina recomenda
                </h2>
              </div>

              <div
                className={`grid ${
                  isCompactMobile ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'
                } gap-6`}
              >
                {(site.testimonials || []).map((item) => (
                  <blockquote key={item.id} className={`p-6 rounded-xl border ${cardBg} space-y-4`}>
                    <p className="text-base leading-relaxed">“{item.quote}”</p>
                    <footer className={`text-xs ${mutedText}`}>
                      <strong className={isDark ? 'text-zinc-200' : 'text-zinc-900'}>
                        {item.authorName}
                      </strong>
                      <span aria-hidden="true"> · </span>
                      <span>{item.role}</span>
                    </footer>
                  </blockquote>
                ))}
              </div>
            </div>
          </section>
        );

      case 'faq':
        return (
          <section key="faq" id="faq" className={`border-b ${subtleBorder}`}>
            <div className="max-w-[900px] mx-auto px-5 sm:px-8 py-14 lg:py-20 space-y-8">
              <div className="space-y-2">
                <p className={`text-xs font-medium ${mutedText}`}>Primeiros Passos</p>
                <h2
                  style={{ fontFamily: fonts.display }}
                  className={`text-2xl sm:text-3xl font-bold tracking-tight ${
                    isAthletic ? 'uppercase' : ''
                  }`}
                >
                  Perguntas Frequentes
                </h2>
              </div>

              <div className={`divide-y ${subtleBorder} rounded-xl border ${cardBg}`}>
                {(site.faqs || []).map((faq) => {
                  const isOpen = openFaqId === faq.id;
                  return (
                    <div key={faq.id} className="px-6 py-4">
                      <button
                        type="button"
                        onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                        className="w-full flex items-center justify-between gap-4 text-left font-medium text-sm sm:text-base"
                      >
                        <span>{faq.question}</span>
                        {isOpen ? (
                          <ChevronUp className="w-4 h-4 shrink-0 opacity-70" />
                        ) : (
                          <ChevronDown className="w-4 h-4 shrink-0 opacity-70" />
                        )}
                      </button>
                      {isOpen && (
                        <p className={`mt-3 text-sm leading-relaxed ${mutedText}`}>{faq.answer}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        );

      case 'contact':
        return (
          <section key="contact" id="contact">
            <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-14 lg:py-20">
              <div
                className={`grid ${
                  isCompactMobile ? 'grid-cols-1' : 'lg:grid-cols-12'
                } gap-10 items-start`}
              >
                <div className={isCompactMobile ? 'space-y-5' : 'lg:col-span-5 space-y-6'}>
                  <div className="space-y-2">
                    <p className={`text-xs font-medium ${mutedText}`}>Aula Experimental</p>
                    <h2
                      style={{ fontFamily: fonts.display }}
                      className={`text-2xl sm:text-3xl font-bold tracking-tight ${
                        isAthletic ? 'uppercase' : ''
                      }`}
                    >
                      Venha conhecer o tatame
                    </h2>
                    <p className={`text-sm leading-relaxed ${mutedText}`}>
                      Deixe seu contato para reservar sua primeira aula ou fale direto no WhatsApp da
                      recepção.
                    </p>
                  </div>

                  <div className={`space-y-3 pt-2 text-sm ${mutedText}`}>
                    {site.identity.address && (
                      <div className="flex items-start gap-3">
                        <MapPin className="w-4 h-4 mt-0.5 shrink-0" />
                        <span>{site.identity.address}</span>
                      </div>
                    )}
                    {site.identity.whatsapp && (
                      <div className="flex items-center gap-3">
                        <Phone className="w-4 h-4 shrink-0" />
                        <span className="tabular-nums">{site.identity.whatsapp}</span>
                      </div>
                    )}
                    {site.identity.email && (
                      <div className="flex items-center gap-3">
                        <Mail className="w-4 h-4 shrink-0" />
                        <span>{site.identity.email}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-3 pt-2">
                    {whatsappDigits && (
                      <a
                        href={whatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
                      >
                        Falar no WhatsApp
                        <ArrowUpRight className="w-4 h-4" />
                      </a>
                    )}
                    {site.identity.mapsUrl && (
                      <a
                        href={site.identity.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex items-center gap-2 px-4 py-3 rounded-lg text-sm font-medium border ${subtleBorder}`}
                      >
                        Abrir Mapa
                      </a>
                    )}
                  </div>
                </div>

                <div className={isCompactMobile ? '' : 'lg:col-span-7'}>
                  <div className={`p-6 sm:p-8 rounded-xl border ${cardBg}`}>
                    {leadSubmitted ? (
                      <div className="py-8 text-center space-y-3">
                        <Calendar
                          className="w-10 h-10 mx-auto"
                          style={{ color: primaryColor }}
                        />
                        <h3 className="text-lg font-semibold">Pedido recebido!</h3>
                        <p className={`text-sm max-w-md mx-auto ${mutedText}`}>
                          Nossa recepção entrará em contato pelo WhatsApp para confirmar o melhor
                          horário para você.
                        </p>
                        <button
                          type="button"
                          onClick={() => setLeadSubmitted(false)}
                          className={`mt-2 px-4 py-2 text-xs font-medium rounded-lg border ${subtleBorder}`}
                        >
                          Enviar outra solicitação
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={handleLeadSubmit} className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <label className="text-xs font-medium">Nome completo</label>
                            <input
                              required
                              type="text"
                              value={leadName}
                              onChange={(e) => setLeadName(e.target.value)}
                              placeholder="Seu nome"
                              className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none ${
                                isDark
                                  ? 'bg-zinc-900 border-zinc-800 text-white focus:border-zinc-500'
                                  : 'bg-zinc-50 border-zinc-200 text-zinc-900 focus:border-zinc-900'
                              }`}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <label className="text-xs font-medium">WhatsApp / Telefone</label>
                            <input
                              required
                              type="tel"
                              value={leadPhone}
                              onChange={(e) => setLeadPhone(e.target.value)}
                              placeholder="(19) 99999-9999"
                              className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none tabular-nums ${
                                isDark
                                  ? 'bg-zinc-900 border-zinc-800 text-white focus:border-zinc-500'
                                  : 'bg-zinc-50 border-zinc-200 text-zinc-900 focus:border-zinc-900'
                              }`}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <label className="text-xs font-medium">E-mail (opcional)</label>
                            <input
                              type="email"
                              value={leadEmail}
                              onChange={(e) => setLeadEmail(e.target.value)}
                              placeholder="voce@email.com"
                              className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none ${
                                isDark
                                  ? 'bg-zinc-900 border-zinc-800 text-white focus:border-zinc-500'
                                  : 'bg-zinc-50 border-zinc-200 text-zinc-900 focus:border-zinc-900'
                              }`}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <label className="text-xs font-medium">Interesse principal</label>
                            <select
                              value={leadInterest}
                              onChange={(e) => setLeadInterest(e.target.value)}
                              className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none ${
                                isDark
                                  ? 'bg-zinc-900 border-zinc-800 text-white focus:border-zinc-500'
                                  : 'bg-zinc-50 border-zinc-200 text-zinc-900 focus:border-zinc-900'
                              }`}
                            >
                              {(site.modalities || []).map((m) => (
                                <option key={m.id} value={m.title}>
                                  {m.title}
                                </option>
                              ))}
                              <option value="Aula Experimental Geral">Aula Experimental</option>
                            </select>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-medium">Horário preferido ou dúvida</label>
                          <textarea
                            rows={3}
                            value={leadMessage}
                            onChange={(e) => setLeadMessage(e.target.value)}
                            placeholder="Ex.: Gostaria de treinar à noite por volta das 19h30."
                            className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none resize-none ${
                              isDark
                                ? 'bg-zinc-900 border-zinc-800 text-white focus:border-zinc-500'
                                : 'bg-zinc-50 border-zinc-200 text-zinc-900 focus:border-zinc-900'
                            }`}
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={submittingLead}
                          style={{ backgroundColor: primaryColor, color: primaryBtnText }}
                          className="w-full py-3.5 px-6 rounded-lg text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
                        >
                          {submittingLead ? 'Enviando...' : 'Agendar Aula Experimental'}
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>
        );
    }
  };

  return (
    <div style={{ fontFamily: fonts.body }} className={`min-h-full ${surfaceBg}`}>
      {/* GFTeam Tricolor Athletic Top Accent */}
      <div
        className="h-[3px] w-full"
        style={{
          background: `linear-gradient(90deg, ${primaryColor} 0%, ${primaryColor} 40%, ${secondaryColor} 40%, ${secondaryColor} 72%, ${tertiaryColor} 72%, ${tertiaryColor} 100%)`
        }}
      />
      {/* Strictly adheres to Top Bar Contract: [Brand] — [Nav links] — [1 Primary CTA] */}
      <header
        className={`sticky top-0 z-20 border-b ${subtleBorder} backdrop-blur-md ${
          isDark ? 'bg-[#09090B]/92' : 'bg-white/92'
        }`}
      >
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#hero"
            style={{ fontFamily: fonts.display }}
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight whitespace-nowrap shrink-0"
          >
            {site.identity.logoUrl ? (
              <img
                src={site.identity.logoUrl}
                alt=""
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-md object-cover shrink-0"
              />
            ) : (
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <rect x="1.5" y="1.5" width="21" height="21" rx="4" fill="#09090B" stroke={isDark ? '#27272A' : '#18181B'} strokeWidth="1.5" />
                <path d="M5 17L11.5 6H14.5L8 17H5Z" fill={primaryColor} />
                <path d="M10.5 17L15 9.2L17.5 13.5L15.4 17H10.5Z" fill={secondaryColor} />
                <path d="M15.8 7.5L19 13V17H16.8L14.3 10L15.8 7.5Z" fill={tertiaryColor} />
              </svg>
            )}
            <span className="truncate max-w-[180px] sm:max-w-[220px]">
              {site.identity.academyName}
            </span>
          </a>

          {!isCompactMobile && (
            <nav className={`hidden md:flex items-center gap-6 text-sm font-medium ${mutedText}`}>
              {navLinks.slice(0, 4).map((lnk) => (
                <a
                  key={lnk.id}
                  href={`#${lnk.id}`}
                  className="hover:text-current hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                >
                  {lnk.label}
                </a>
              ))}
              <button
                type="button"
                onClick={() => {
                  if (onOpenPortal) {
                    onOpenPortal();
                  } else {
                    toast('No site publicado, este link abre o portal de alunos e professores.');
                  }
                }}
                className="inline-flex items-center gap-1.5 hover:text-current hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                Portal
              </button>
            </nav>
          )}

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (onOpenPortal) {
                  onOpenPortal();
                } else {
                  toast('No site publicado, este botão abre o login de alunos e professores.');
                }
              }}
              className={`${
                isCompactMobile ? 'inline-flex' : 'inline-flex md:hidden'
              } items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border ${subtleBorder} ${
                isDark ? 'hover:bg-zinc-900 text-zinc-200' : 'hover:bg-zinc-50 text-zinc-800'
              } transition-colors whitespace-nowrap shrink-0`}
            >
              <LogIn className="w-3.5 h-3.5" />
              Portal
            </button>
            <a
              href="#contact"
              style={{ backgroundColor: primaryColor, color: primaryBtnText }}
              className="px-4 py-2 rounded-lg text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              Agendar Aula
            </a>
          </div>
        </div>
      </header>

      <main>{activeSections.map((sectionKey) => renderSection(sectionKey))}</main>

      <footer className={`border-t ${subtleBorder} py-10`}>
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
          <div className="space-y-1">
            <p className="font-semibold">{site.identity.academyName}</p>
            <p className={mutedText}>
              © {new Date().getFullYear()} Todos os direitos reservados.
              {site.identity.instagram ? ` · ${site.identity.instagram}` : ''}
            </p>
          </div>

          <div className={`flex flex-wrap items-center gap-4 ${mutedText}`}>
            <button
              type="button"
              onClick={() => (onOpenPortal ? onOpenPortal('student') : undefined)}
              className="hover:underline font-medium"
            >
              Área do Aluno
            </button>
            <button
              type="button"
              onClick={() => (onOpenPortal ? onOpenPortal('staff') : undefined)}
              className="hover:underline font-medium"
            >
              Portal do Professor
            </button>
            {site.identity.customDomain && (
              <span className="tabular-nums">{site.identity.customDomain}</span>
            )}
            {showPlatformFooterBadge && (
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                Site oficial via DojoSync ({rules.label})
              </span>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
};

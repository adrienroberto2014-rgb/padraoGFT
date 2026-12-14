import React, { useEffect, useMemo, useState } from 'react';
import {
  Globe,
  Eye,
  Monitor,
  Smartphone,
  Lock,
  Check,
  Copy,
  ExternalLink,
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  RefreshCw,
  Upload,
  Layers,
  Palette,
  FileText,
  Users,
  Inbox,
  X,
  Save
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../contexts/AuthContext';
import { TargetAcademySiteContext, useAcademySite } from '../../application/hooks/useAcademySite';
import {
  AcademySiteConfig,
  GFTEAM_COLOR_REFERENCES,
  isPlanAtLeast,
  PLAN_RULES,
  SECTION_LABELS,
  SiteFontPair,
  SitePlanTier,
  SiteSectionKey,
  TEMPLATE_CATALOG,
  WebsiteLead
} from '../../types/website';
import {
  buildGFTeamSitePreset,
  DEFAULT_SITE_IMAGES,
  sanitizeSiteForPlan,
  sanitizeSlug
} from './siteDefaults';
import { normalizeDomainHost } from '../../infrastructure/firebase/domainMappings';
import { AcademySiteRenderer } from './AcademySiteRenderer';
import { cn } from '../../utils/formatters';

interface WebsiteBuilderViewProps {
  classesData?: any[];
  instructorsData?: any[];
  plansData?: any[];
  settings?: any;
  targetAcademy?: TargetAcademySiteContext;
}

type BuilderTab = 'visual' | 'sections' | 'identity' | 'content' | 'leads';

async function compressImageFileToDataUrl(file: File, maxWidth = 960, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = reader.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export const WebsiteBuilderView: React.FC<WebsiteBuilderViewProps> = ({
  classesData = [],
  instructorsData = [],
  plansData = [],
  settings,
  targetAcademy
}) => {
  const { academyPlan, isSuperAdmin, gymInfo } = useAuth();
  const [simulatedPlan, setSimulatedPlan] = useState<SitePlanTier | null>(null);
  const basePlan = targetAcademy?.plan || academyPlan || 'basic';
  const activePlan: SitePlanTier =
    isSuperAdmin && simulatedPlan ? simulatedPlan : basePlan;

  const { site, leads, loading, saving, saveSite, updateLeadStatus, deleteLead } =
    useAcademySite({ planOverride: activePlan, targetAcademy });

  const [draft, setDraft] = useState<AcademySiteConfig | null>(null);
  const [savedSlug, setSavedSlug] = useState<string | undefined>(undefined);
  const [activeTab, setActiveTab] = useState<BuilderTab>('visual');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [showPlanMatrix, setShowPlanMatrix] = useState(false);

  const rules = PLAN_RULES[activePlan];

  // Hydrate draft whenever site loads or plan simulation switches
  useEffect(() => {
    if (!site) return;
    const syncedLogo = !site.identity.logoUrl && settings?.logoUrl ? settings.logoUrl : site.identity.logoUrl;
    const targetName = targetAcademy?.name || gymInfo?.name;
    const syncedName =
      site.identity.academyName === 'GFTeam Limeira' && targetName
        ? targetName
        : site.identity.academyName;
    const hydrated = sanitizeSiteForPlan(
      {
        ...site,
        identity: {
          ...site.identity,
          academyName: syncedName,
          logoUrl: syncedLogo
        }
      },
      activePlan
    );
    setDraft(hydrated);
    setSavedSlug(site.slug);
  }, [site, activePlan, gymInfo?.name, targetAcademy?.name, settings?.logoUrl]);

  const publicSiteUrl = useMemo(() => {
    const slug = sanitizeSlug(draft?.slug || 'minha-academia');
    return `${window.location.origin}/?site=${slug}`;
  }, [draft?.slug]);

  const handleSave = async (publishOverride?: boolean) => {
    if (!draft) return;
    const nextDraft: AcademySiteConfig = {
      ...draft,
      published: typeof publishOverride === 'boolean' ? publishOverride : draft.published
    };
    try {
      const saved = await saveSite(nextDraft, savedSlug);
      setDraft(saved);
      setSavedSlug(saved.slug);
      toast.success(
        saved.published
          ? 'Site salvo e publicado com sucesso!'
          : 'Rascunho do site salvo com sucesso!'
      );
    } catch (err) {
      console.error('Erro ao salvar site:', err);
      toast.error('Erro ao salvar alterações do site.');
    }
  };

  const handleGenerateGFTeamSite = async (
    mode: 'full' | 'colors_only' = 'full',
    surfacePreference: 'auto' | 'light' | 'dark' = 'dark'
  ) => {
    if (!draft) return;
    const generated = buildGFTeamSitePreset(draft, activePlan, mode, surfacePreference);
    setDraft(generated);
    try {
      const saved = await saveSite(generated, savedSlug);
      setDraft(saved);
      setSavedSlug(saved.slug);
      toast.success(
        mode === 'colors_only'
          ? 'Referências de cor da GFTeam aplicadas e salvas!'
          : 'Site gerado com as referências da GFTeam! Você já pode publicar ou ajustar os textos depois.'
      );
    } catch (err) {
      console.error('Erro ao gerar site GFTeam:', err);
      toast.success('Pré-visualização atualizada com as cores da GFTeam! Clique em Salvar para gravar.');
    }
  };

  const toggleSection = (sec: SiteSectionKey) => {
    if (!draft) return;
    const meta = SECTION_LABELS[sec];
    if (!isPlanAtLeast(activePlan, meta.minPlan)) {
      toast.error(`A seção "${meta.label}" está disponível a partir do Plano ${PLAN_RULES[meta.minPlan].label}.`);
      return;
    }

    const exists = draft.sections.includes(sec);
    if (exists) {
      if (sec === 'hero') {
        toast.error('O cabeçalho Hero é obrigatório em todos os sites.');
        return;
      }
      setDraft({ ...draft, sections: draft.sections.filter((s) => s !== sec) });
    } else {
      if (draft.sections.length >= rules.maxSections) {
        toast.error(
          `Seu Plano ${rules.label} permite até ${rules.maxSections} seções ativas. Desative outra ou faça upgrade.`
        );
        return;
      }
      setDraft({ ...draft, sections: [...draft.sections, sec] });
    }
  };

  const moveSection = (sec: SiteSectionKey, dir: -1 | 1) => {
    if (!draft || !rules.allowReorderSections) return;
    const idx = draft.sections.indexOf(sec);
    if (idx < 0) return;
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= draft.sections.length) return;
    const copy = [...draft.sections];
    const [removed] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, removed);
    setDraft({ ...draft, sections: copy });
  };

  const handleImportClasses = () => {
    if (!draft) return;
    if (!rules.allowSystemSync) {
      toast.error('A sincronização automática com turmas do sistema é exclusiva dos planos Pro e Enterprise.');
      return;
    }
    if (!classesData || classesData.length === 0) {
      toast.error('Nenhuma turma cadastrada no módulo Aulas para importar.');
      return;
    }

    const mapped = classesData.slice(0, 12).map((c: any, idx: number) => ({
      id: `sys-cls-${c.id || idx}`,
      day: c.dayOfWeek || 'Semanal',
      time: c.startTime
        ? new Date(c.startTime).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
        : c.time || '19:00',
      className: c.title || c.name || 'Jiu-Jitsu',
      instructor: c.instructorName || 'Equipe',
      category: Array.isArray(c.categories) && c.categories.length > 0 ? c.categories[0] : 'Adulto'
    }));

    setDraft({ ...draft, schedulePreview: mapped });
    toast.success(`${mapped.length} horários importados das turmas do sistema!`);
  };

  const handleImportInstructors = () => {
    if (!draft) return;
    if (!rules.allowSystemSync) {
      toast.error('Importação automática de professores disponível nos planos Pro e Enterprise.');
      return;
    }
    if (!instructorsData || instructorsData.length === 0) {
      toast.error('Nenhum professor cadastrado no módulo Professores.');
      return;
    }
    const mapped = instructorsData.slice(0, 8).map((inst: any, idx: number) => ({
      id: `sys-inst-${inst.id || idx}`,
      name: inst.name || 'Professor',
      belt: inst.belt || 'Faixa Preta',
      role: inst.specialty || 'Instrutor da Academia',
      bio: inst.bio || 'Experiência no ensino técnico e formação de alunos dentro e fora do tatame.',
      photoUrl: inst.photoUrl || DEFAULT_SITE_IMAGES.instructorPortrait
    }));
    setDraft({ ...draft, instructors: mapped });
    toast.success(`${mapped.length} professores importados do cadastro!`);
  };

  const handleImportPlans = () => {
    if (!draft) return;
    if (!rules.allowSystemSync) {
      toast.error('Importação de planos disponível nos planos Pro e Enterprise.');
      return;
    }
    if (!plansData || plansData.length === 0) {
      toast.error('Nenhum plano cadastrado no módulo Planos.');
      return;
    }
    const activePlans = plansData.filter((p: any) => p.status !== 'Inactive').slice(0, 6);
    const mapped = activePlans.map((p: any, idx: number) => ({
      id: `sys-plan-${p.id || idx}`,
      name: p.name || 'Plano Mensal',
      priceLabel: `R$ ${Number(p.price || 0).toFixed(0)}`,
      cadence: p.durationMonths && p.durationMonths > 1 ? `/${p.durationMonths} meses` : '/mês',
      summary: p.description || 'Acesso às turmas regulares da academia.',
      features: [
        'Acompanhamento de frequência no balcão',
        'Acesso ao portal do aluno',
        `Duração: ${p.durationMonths || 1} ${(p.durationMonths || 1) > 1 ? 'meses' : 'mês'}`
      ],
      highlighted: idx === 1
    }));
    setDraft({ ...draft, plans: mapped });
    toast.success(`${mapped.length} planos importados do financeiro!`);
  };

  const handleHeroUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !draft) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 1100, 0.76);
      setDraft({ ...draft, hero: { ...draft.hero, imageUrl: dataUrl } });
      toast.success('Imagem de capa atualizada.');
    } catch {
      toast.error('Erro ao processar imagem selecionada.');
    }
  };

  const handleGalleryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !draft) return;
    if (draft.gallery.length >= rules.maxGalleryPhotos) {
      toast.error(`Limite de ${rules.maxGalleryPhotos} fotos do Plano ${rules.label} atingido.`);
      return;
    }
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 900, 0.74);
      setDraft({
        ...draft,
        gallery: [
          ...draft.gallery,
          { id: `gal_${Date.now()}`, url: dataUrl, caption: 'Treino na academia' }
        ]
      });
      toast.success('Foto adicionada à galeria.');
    } catch {
      toast.error('Erro ao processar foto.');
    }
  };

  if (loading || !draft) {
    return (
      <div className="p-12 text-center space-y-3">
        <div className="w-8 h-8 border-2 border-zinc-900 dark:border-white border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-sm text-zinc-500">Carregando Construtor de Site...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top SaaS Builder Header */}
      <header className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span>Construtor de Site</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                Plano {rules.label}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {draft.sections.length}/{rules.maxSections} seções
              </span>
              <span aria-hidden="true">·</span>
              <span>{draft.published ? 'Publicado no ar' : 'Modo Rascunho'}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-white">
              Site Oficial da Academia
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">{rules.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isSuperAdmin && (
              <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg border border-zinc-200 dark:border-zinc-700">
                {(['basic', 'pro', 'enterprise'] as SitePlanTier[]).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setSimulatedPlan(tier)}
                    className={cn(
                      'px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0',
                      activePlan === tier
                        ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white shadow-sm'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900'
                    )}
                    title="Simular recursos deste plano"
                  >
                    {PLAN_RULES[tier].label}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowPlanMatrix(true)}
              className="px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              Recursos por Plano
            </button>

            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(publicSiteUrl);
                toast.success('Link público copiado!');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              Copiar Link
            </button>

            {draft.published && (
              <a
                href={publicSiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Abrir Site
              </a>
            )}

            <button
              type="button"
              disabled={saving}
              onClick={() => handleGenerateGFTeamSite('full', 'dark')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-white text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              title="Gerar layout completo com Preto, Verde, Amarelo Ouro e Azul GFTeam"
            >
              <Palette className="w-3.5 h-3.5 text-emerald-600" />
              Gerar Site GFTeam
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(!draft.published)}
              className={cn(
                'inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                draft.published
                  ? 'border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
              )}
            >
              <Globe className="w-3.5 h-3.5" />
              {draft.published ? 'Pausar Publicação' : 'Publicar Site'}
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Salvando...' : 'Salvar Alterações'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Editor + Live Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Editor Panel */}
        <section className="xl:col-span-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
          {/* Sub-navigation Tabs */}
          <div className="flex items-center gap-1 p-2 border-b border-zinc-200 dark:border-zinc-800 overflow-x-auto bg-zinc-50/70 dark:bg-zinc-950/40">
            {(
              [
                { id: 'visual', label: 'Visual', icon: Palette },
                { id: 'sections', label: 'Seções', icon: Layers },
                { id: 'identity', label: 'Identidade', icon: FileText },
                { id: 'content', label: 'Conteúdo', icon: Users },
                { id: 'leads', label: `Leads (${leads.length})`, icon: Inbox }
              ] as Array<{ id: BuilderTab; label: string; icon: any }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0',
                  activeTab === tab.id
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                )}
              >
                <tab.icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            ))}
          </div>

          <div className="p-5 sm:p-6 space-y-6 max-h-[760px] overflow-y-auto">
            {activeTab === 'visual' && (
              <div className="space-y-6">
                {/* GFTeam Official Color System Quick Generator */}
                <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                        Referências de Cor GFTeam
                      </h3>
                      <p className="text-xs text-zinc-500">
                        Preto, Verde, Amarelo Ouro, Azul Royal e Branco
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0" aria-label="Paleta GFTeam">
                      <span className="w-4 h-4 rounded border border-zinc-300 dark:border-zinc-700 bg-[#09090B]" title="Preto" />
                      <span className="w-4 h-4 rounded bg-[#00843D]" title="Verde GFTeam" />
                      <span className="w-4 h-4 rounded bg-[#F59E0B]" title="Ouro GFTeam" />
                      <span className="w-4 h-4 rounded bg-[#1D4ED8]" title="Azul GFTeam" />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleGenerateGFTeamSite('full', 'dark')}
                      className="flex-1 min-w-[160px] px-3 py-2 rounded-lg bg-[#00843D] text-white text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
                    >
                      Gerar Site GFTeam (Escuro)
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleGenerateGFTeamSite('colors_only', 'dark')}
                      className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50"
                    >
                      Aplicar Só Cores
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                      Escolha o Template
                    </h3>
                    <span className="text-xs text-zinc-500">
                      {rules.allowedTemplates.length} de {TEMPLATE_CATALOG.length} liberados
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3">
                    {TEMPLATE_CATALOG.map((tpl) => {
                      const unlocked = isPlanAtLeast(activePlan, tpl.minPlan);
                      const selected = draft.templateId === tpl.id;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => {
                            if (!unlocked) {
                              toast.error(
                                `O template "${tpl.name}" exige o Plano ${PLAN_RULES[tpl.minPlan].label}.`
                              );
                              return;
                            }
                            setDraft({
                              ...draft,
                              templateId: tpl.id,
                              theme: {
                                ...draft.theme,
                                primaryColor: tpl.defaultPrimary,
                                secondaryColor: tpl.defaultSecondary,
                                tertiaryColor: tpl.defaultTertiary,
                                fontPair: rules.allowCustomTypography
                                  ? draft.theme.fontPair
                                  : tpl.defaultFontPair
                              }
                            });
                          }}
                          className={cn(
                            'text-left p-4 rounded-xl border transition-all flex items-start justify-between gap-3',
                            selected
                              ? 'border-zinc-900 dark:border-white bg-zinc-50 dark:bg-zinc-800/60'
                              : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300',
                            !unlocked && 'opacity-70'
                          )}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-zinc-900 dark:text-white">
                                {tpl.name}
                              </span>
                              <span className="text-xs text-zinc-500">
                                · Plano {PLAN_RULES[tpl.minPlan].label}
                              </span>
                            </div>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                              {tpl.description}
                            </p>
                          </div>
                          {unlocked ? (
                            selected && (
                              <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-1" />
                            )
                          ) : (
                            <Lock className="w-4 h-4 text-zinc-400 shrink-0 mt-1" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Primary & GFTeam Accent Colors */}
                <div className="space-y-4 pt-4 border-t border-zinc-200 dark:border-zinc-800">
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Cor Principal (Botões & CTAs)
                    </label>
                    <div className="flex flex-wrap items-center gap-2.5">
                      {[
                        GFTEAM_COLOR_REFERENCES.green,
                        GFTEAM_COLOR_REFERENCES.greenVibrant,
                        GFTEAM_COLOR_REFERENCES.yellow,
                        GFTEAM_COLOR_REFERENCES.blue,
                        GFTEAM_COLOR_REFERENCES.black,
                        '#b91c1c'
                      ].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() =>
                            setDraft({ ...draft, theme: { ...draft.theme, primaryColor: hex } })
                          }
                          style={{ backgroundColor: hex }}
                          className={cn(
                            'w-8 h-8 rounded-lg border-2 transition-transform',
                            draft.theme.primaryColor === hex
                              ? 'border-zinc-900 dark:border-white scale-110'
                              : 'border-zinc-300/40'
                          )}
                          title={hex}
                        />
                      ))}
                      <input
                        type="color"
                        value={draft.theme.primaryColor}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            theme: { ...draft.theme, primaryColor: e.target.value }
                          })
                        }
                        className="w-9 h-8 rounded border border-zinc-200 cursor-pointer"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                        Cor Secundária (Ouro / Destaque)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={draft.theme.secondaryColor || GFTEAM_COLOR_REFERENCES.yellow}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              theme: { ...draft.theme, secondaryColor: e.target.value }
                            })
                          }
                          className="w-9 h-8 rounded border border-zinc-200 cursor-pointer"
                        />
                        <span className="text-xs font-mono text-zinc-500">
                          {draft.theme.secondaryColor || GFTEAM_COLOR_REFERENCES.yellow}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                        Cor Terciária (Azul / Apoio)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={draft.theme.tertiaryColor || GFTEAM_COLOR_REFERENCES.blue}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              theme: { ...draft.theme, tertiaryColor: e.target.value }
                            })
                          }
                          className="w-9 h-8 rounded border border-zinc-200 cursor-pointer"
                        />
                        <span className="text-xs font-mono text-zinc-500">
                          {draft.theme.tertiaryColor || GFTEAM_COLOR_REFERENCES.blue}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Enterprise Typography & Surface */}
                <div className="space-y-4 pt-4 border-t border-zinc-200 dark:border-zinc-800">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Tipografia & Superfície
                    </span>
                    {!rules.allowCustomTypography && (
                      <span className="inline-flex items-center gap-1 text-xs text-zinc-500">
                        <Lock className="w-3 h-3" /> Enterprise
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'modern', label: 'Moderna' },
                        { id: 'athletic', label: 'Atlética' },
                        { id: 'editorial', label: 'Editorial' }
                      ] as Array<{ id: SiteFontPair; label: string }>
                    ).map((fp) => (
                      <button
                        key={fp.id}
                        type="button"
                        disabled={!rules.allowCustomTypography}
                        onClick={() =>
                          setDraft({ ...draft, theme: { ...draft.theme, fontPair: fp.id } })
                        }
                        className={cn(
                          'px-3 py-2 rounded-lg border text-xs font-medium transition-colors disabled:opacity-50',
                          draft.theme.fontPair === fp.id
                            ? 'border-zinc-900 dark:border-white bg-zinc-100 dark:bg-zinc-800'
                            : 'border-zinc-200 dark:border-zinc-700'
                        )}
                      >
                        {fp.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {(['auto', 'light', 'dark'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        disabled={!rules.allowSurfaceOverride}
                        onClick={() =>
                          setDraft({ ...draft, theme: { ...draft.theme, surfaceMode: mode } })
                        }
                        className={cn(
                          'px-3 py-2 rounded-lg border text-xs font-medium transition-colors disabled:opacity-50',
                          draft.theme.surfaceMode === mode
                            ? 'border-zinc-900 dark:border-white bg-zinc-100 dark:bg-zinc-800'
                            : 'border-zinc-200 dark:border-zinc-700'
                        )}
                      >
                        {mode === 'auto' ? 'Padrão' : mode === 'light' ? 'Claro' : 'Escuro'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Branding Footer Toggle */}
                <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                      Ocultar selo DojoSync no rodapé
                    </p>
                    <p className="text-xs text-zinc-500">
                      {rules.allowRemoveBranding
                        ? 'Disponível no seu plano.'
                        : 'Disponível a partir do Plano Pro.'}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    disabled={!rules.allowRemoveBranding}
                    checked={Boolean(draft.identity.hidePlatformBadge)}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        identity: { ...draft.identity, hidePlatformBadge: e.target.checked }
                      })
                    }
                    className="w-4 h-4 accent-zinc-900"
                  />
                </div>
              </div>
            )}

            {activeTab === 'sections' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                      Seções do Site
                    </h3>
                    <p className="text-xs text-zinc-500">
                      Ativas: <span className="tabular-nums font-semibold">{draft.sections.length}</span> de{' '}
                      <span className="tabular-nums font-semibold">{rules.maxSections}</span> no Plano{' '}
                      {rules.label}
                    </p>
                  </div>
                  {!rules.allowReorderSections && (
                    <span className="inline-flex items-center gap-1 text-xs text-zinc-500">
                      <Lock className="w-3 h-3" /> Ordem livre no Enterprise
                    </span>
                  )}
                </div>

                <div className="space-y-2.5">
                  {(Object.keys(SECTION_LABELS) as SiteSectionKey[]).map((secKey) => {
                    const meta = SECTION_LABELS[secKey];
                    const unlocked = isPlanAtLeast(activePlan, meta.minPlan);
                    const active = draft.sections.includes(secKey);
                    const idx = draft.sections.indexOf(secKey);

                    return (
                      <div
                        key={secKey}
                        className={cn(
                          'p-3.5 rounded-xl border flex items-center justify-between gap-3',
                          active
                            ? 'border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-800/40'
                            : 'border-zinc-200 dark:border-zinc-800',
                          !unlocked && 'opacity-65'
                        )}
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-zinc-900 dark:text-white truncate">
                              {meta.label}
                            </span>
                            {meta.minPlan !== 'basic' && (
                              <span className="text-xs text-zinc-500">
                                · {PLAN_RULES[meta.minPlan].label}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-zinc-500 line-clamp-1">{meta.description}</p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {active && rules.allowReorderSections && (
                            <>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveSection(secKey, -1)}
                                className="p-1.5 rounded border border-zinc-200 dark:border-zinc-700 disabled:opacity-30"
                                title="Mover para cima"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === draft.sections.length - 1}
                                onClick={() => moveSection(secKey, 1)}
                                className="p-1.5 rounded border border-zinc-200 dark:border-zinc-700 disabled:opacity-30"
                                title="Mover para baixo"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => toggleSection(secKey)}
                            className={cn(
                              'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap',
                              !unlocked
                                ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500'
                                : active
                                ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                                : 'border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                            )}
                          >
                            {!unlocked ? (
                              <span className="inline-flex items-center gap-1">
                                <Lock className="w-3 h-3" /> {PLAN_RULES[meta.minPlan].label}
                              </span>
                            ) : active ? (
                              'Ativa'
                            ) : (
                              'Ativar'
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'identity' && (
              <div className="space-y-5">
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                    Endereço & Identidade
                  </h3>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      Link do Site (slug)
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-zinc-400 font-mono">?site=</span>
                      <input
                        type="text"
                        value={draft.slug}
                        onChange={(e) =>
                          setDraft({ ...draft, slug: sanitizeSlug(e.target.value) })
                        }
                        className="flex-1 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                        Nome da Academia
                      </label>
                      <input
                        type="text"
                        value={draft.identity.academyName}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            identity: { ...draft.identity, academyName: e.target.value }
                          })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                        Cidade / Estado
                      </label>
                      <input
                        type="text"
                        value={draft.identity.cityState}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            identity: { ...draft.identity, cityState: e.target.value }
                          })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm"
                      />
                    </div>
                  </div>
                </div>

                {/* Hero Editor */}
                <div className="space-y-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                    Banner Principal (Hero)
                  </h3>
                  <input
                    type="text"
                    value={draft.hero.eyebrow}
                    onChange={(e) =>
                      setDraft({ ...draft, hero: { ...draft.hero, eyebrow: e.target.value } })
                    }
                    placeholder="Chamada superior"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm"
                  />
                  <input
                    type="text"
                    value={draft.hero.headline}
                    onChange={(e) =>
                      setDraft({ ...draft, hero: { ...draft.hero, headline: e.target.value } })
                    }
                    placeholder="Título principal"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm font-semibold"
                  />
                  <textarea
                    rows={3}
                    value={draft.hero.subheadline}
                    onChange={(e) =>
                      setDraft({ ...draft, hero: { ...draft.hero, subheadline: e.target.value } })
                    }
                    placeholder="Subtítulo descritivo"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm resize-none"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800">
                      <Upload className="w-3.5 h-3.5" />
                      Enviar Foto de Capa
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleHeroUpload}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          hero: { ...draft.hero, imageUrl: DEFAULT_SITE_IMAGES.gfteamHero }
                        })
                      }
                      className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium"
                    >
                      Foto GFTeam
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          hero: { ...draft.hero, imageUrl: DEFAULT_SITE_IMAGES.heroDojo }
                        })
                      }
                      className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium"
                    >
                      Foto Tatame
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          hero: { ...draft.hero, imageUrl: DEFAULT_SITE_IMAGES.trainingBjj }
                        })
                      }
                      className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium"
                    >
                      Foto Treino
                    </button>
                  </div>
                </div>

                {/* About & Contact */}
                <div className="space-y-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                    Sobre & Contato
                  </h3>
                  <input
                    type="text"
                    value={draft.about.title}
                    onChange={(e) =>
                      setDraft({ ...draft, about: { ...draft.about, title: e.target.value } })
                    }
                    placeholder="Título da seção Sobre"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm"
                  />
                  <textarea
                    rows={3}
                    value={draft.about.story}
                    onChange={(e) =>
                      setDraft({ ...draft, about: { ...draft.about, story: e.target.value } })
                    }
                    placeholder="História e metodologia"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm resize-none"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={draft.identity.whatsapp}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          identity: { ...draft.identity, whatsapp: e.target.value }
                        })
                      }
                      placeholder="WhatsApp (ex: 5519999999999)"
                      className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm"
                    />
                    <input
                      type="text"
                      value={draft.identity.instagram || ''}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          identity: { ...draft.identity, instagram: e.target.value }
                        })
                      }
                      placeholder="Instagram (@academia)"
                      className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm"
                    />
                  </div>
                  <input
                    type="text"
                    value={draft.identity.address}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        identity: { ...draft.identity, address: e.target.value }
                      })
                    }
                    placeholder="Endereço completo"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm"
                  />
                </div>

                {/* Custom Domain & SEO */}
                <div className="space-y-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                      Domínio Próprio & Analytics
                    </h3>
                    {!rules.allowCustomDomainAndSeo && !isSuperAdmin && (
                      <span className="inline-flex items-center gap-1 text-xs text-zinc-500">
                        <Lock className="w-3 h-3" /> Enterprise
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      disabled={!rules.allowCustomDomainAndSeo && !isSuperAdmin}
                      value={draft.identity.customDomain || ''}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          identity: { ...draft.identity, customDomain: e.target.value }
                        })
                      }
                      placeholder="www.suaacademia.com.br"
                      className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm disabled:opacity-50"
                    />
                    <input
                      type="text"
                      disabled={!rules.allowCustomDomainAndSeo && !isSuperAdmin}
                      value={draft.identity.analyticsId || ''}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          identity: { ...draft.identity, analyticsId: e.target.value }
                        })
                      }
                      placeholder="ID GA4 / Meta Pixel"
                      className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm disabled:opacity-50"
                    />
                  </div>
                  {normalizeDomainHost(draft.identity.customDomain) && (
                    <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-2 text-xs">
                      <span className="text-zinc-600 dark:text-zinc-300 truncate">
                        Acesso de site, professores e alunos via{' '}
                        <strong className="font-mono">
                          {normalizeDomainHost(draft.identity.customDomain)}
                        </strong>
                      </span>
                      <a
                        href={`${window.location.origin}/?domain=${normalizeDomainHost(draft.identity.customDomain)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-emerald-600 font-semibold hover:underline shrink-0"
                      >
                        Simular domínio
                      </a>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'content' && (
              <div className="space-y-6">
                {/* System Sync Strip */}
                <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/40 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                      Sincronizar Dados Reais do Sistema
                    </span>
                    {!rules.allowSystemSync && (
                      <span className="inline-flex items-center gap-1 text-xs text-zinc-500">
                        <Lock className="w-3 h-3" /> Pro / Enterprise
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleImportClasses}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium"
                    >
                      <RefreshCw className="w-3 h-3" /> Importar Horários ({classesData.length})
                    </button>
                    <button
                      type="button"
                      onClick={handleImportInstructors}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium"
                    >
                      <RefreshCw className="w-3 h-3" /> Importar Professores ({instructorsData.length})
                    </button>
                    <button
                      type="button"
                      onClick={handleImportPlans}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium"
                    >
                      <RefreshCw className="w-3 h-3" /> Importar Planos ({plansData.length})
                    </button>
                  </div>
                </div>

                {/* Modalidades Editor */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                      Modalidades ({draft.modalities.length})
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          modalities: [
                            ...draft.modalities,
                            {
                              id: `mod_${Date.now()}`,
                              title: 'Nova Modalidade',
                              audience: 'Adultos',
                              level: 'Todos os níveis',
                              description: 'Descrição objetiva do programa de treino.'
                            }
                          ]
                        })
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-zinc-900 dark:text-white"
                    >
                      <Plus className="w-3.5 h-3.5" /> Adicionar
                    </button>
                  </div>
                  {draft.modalities.map((mod, idx) => (
                    <div
                      key={mod.id}
                      className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={mod.title}
                          onChange={(e) => {
                            const next = [...draft.modalities];
                            next[idx] = { ...mod, title: e.target.value };
                            setDraft({ ...draft, modalities: next });
                          }}
                          className="flex-1 px-2.5 py-1.5 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs font-semibold"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              modalities: draft.modalities.filter((m) => m.id !== mod.id)
                            })
                          }
                          className="p-1.5 text-zinc-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={mod.description}
                        onChange={(e) => {
                          const next = [...draft.modalities];
                          next[idx] = { ...mod, description: e.target.value };
                          setDraft({ ...draft, modalities: next });
                        }}
                        className="w-full px-2.5 py-1.5 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs"
                      />
                    </div>
                  ))}
                </div>

                {/* Horários Editor */}
                <div className="space-y-2.5 pt-4 border-t border-zinc-200 dark:border-zinc-800">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                      Horários Públicos ({draft.schedulePreview.length})
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          schedulePreview: [
                            ...draft.schedulePreview,
                            {
                              id: `sch_${Date.now()}`,
                              day: 'Seg / Qua / Sex',
                              time: '19:30',
                              className: 'Jiu-Jitsu Adulto',
                              instructor: 'Prof. Titular',
                              category: 'Adulto'
                            }
                          ]
                        })
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium"
                    >
                      <Plus className="w-3.5 h-3.5" /> Adicionar
                    </button>
                  </div>
                  {draft.schedulePreview.map((row, idx) => (
                    <div
                      key={row.id}
                      className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800"
                    >
                      <input
                        type="text"
                        value={row.day}
                        onChange={(e) => {
                          const next = [...draft.schedulePreview];
                          next[idx] = { ...row, day: e.target.value };
                          setDraft({ ...draft, schedulePreview: next });
                        }}
                        className="col-span-4 px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs"
                      />
                      <input
                        type="text"
                        value={row.time}
                        onChange={(e) => {
                          const next = [...draft.schedulePreview];
                          next[idx] = { ...row, time: e.target.value };
                          setDraft({ ...draft, schedulePreview: next });
                        }}
                        className="col-span-2 px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs font-mono"
                      />
                      <input
                        type="text"
                        value={row.className}
                        onChange={(e) => {
                          const next = [...draft.schedulePreview];
                          next[idx] = { ...row, className: e.target.value };
                          setDraft({ ...draft, schedulePreview: next });
                        }}
                        className="col-span-5 px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            schedulePreview: draft.schedulePreview.filter((s) => s.id !== row.id)
                          })
                        }
                        className="col-span-1 p-1 text-zinc-400 hover:text-rose-500 justify-self-end"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Gallery Photos */}
                <div className="space-y-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                      Galeria ({draft.gallery.length}/{rules.maxGalleryPhotos} fotos)
                    </h4>
                    <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer">
                      <Upload className="w-3 h-3" /> Enviar Foto
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleGalleryUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {draft.gallery.map((g) => (
                      <div
                        key={g.id}
                        className="relative rounded-lg border border-zinc-200 dark:border-zinc-800 overflow-hidden"
                      >
                        <img
                          src={g.url}
                          alt={g.caption}
                          className="w-full h-24 object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              gallery: draft.gallery.filter((item) => item.id !== g.id)
                            })
                          }
                          className="absolute top-1.5 right-1.5 p-1 rounded bg-black/70 text-white"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'leads' && (
              <div className="space-y-4">
                {!rules.allowLeadCaptureStorage ? (
                  <div className="p-6 rounded-xl border border-zinc-200 dark:border-zinc-800 text-center space-y-2">
                    <Lock className="w-6 h-6 text-zinc-400 mx-auto" />
                    <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                      Caixa de Leads disponível no Plano Pro e Enterprise
                    </p>
                    <p className="text-xs text-zinc-500 leading-relaxed">
                      No Plano Basic, visitantes podem entrar em contato direto pelo botão do
                      WhatsApp. A partir do Pro, cada inscrição no formulário é registrada aqui com
                      status de atendimento.
                    </p>
                  </div>
                ) : leads.length === 0 ? (
                  <div className="p-6 rounded-xl border border-zinc-200 dark:border-zinc-800 text-center space-y-1">
                    <Inbox className="w-6 h-6 text-zinc-400 mx-auto" />
                    <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                      Nenhum lead recebido ainda
                    </p>
                    <p className="text-xs text-zinc-500">
                      Publique seu site e compartilhe o link para receber agendamentos de aula
                      experimental.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {leads.map((lead) => (
                      <div
                        key={lead.id}
                        className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                              {lead.name}
                            </p>
                            <p className="text-xs text-zinc-500 tabular-nums">
                              {lead.phone}
                              {lead.interest ? ` · ${lead.interest}` : ''}
                            </p>
                          </div>
                          <select
                            value={lead.status}
                            onChange={(e) =>
                              updateLeadStatus(lead.id, e.target.value as WebsiteLead['status'])
                            }
                            className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs font-medium"
                          >
                            <option value="new">Novo</option>
                            <option value="contacted">Contatado</option>
                            <option value="scheduled">Aula Agendada</option>
                            <option value="archived">Arquivado</option>
                          </select>
                        </div>
                        {lead.message && (
                          <p className="text-xs text-zinc-600 dark:text-zinc-400">
                            {lead.message}
                          </p>
                        )}
                        <div className="flex items-center justify-between pt-1">
                          <a
                            href={`https://wa.me/${lead.phone.replace(/\D/g, '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-medium text-emerald-600 hover:underline"
                          >
                            Responder no WhatsApp
                          </a>
                          <button
                            type="button"
                            onClick={() => deleteLead(lead.id)}
                            className="text-xs text-zinc-400 hover:text-rose-500"
                          >
                            Excluir
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Right Live Preview Column */}
        <section className="xl:col-span-7 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 bg-zinc-50/70 dark:bg-zinc-950/40">
            <div className="flex items-center gap-2 text-xs text-zinc-500 min-w-0">
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono truncate">?site={draft.slug}</span>
            </div>

            <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg">
              <button
                type="button"
                onClick={() => setPreviewDevice('desktop')}
                className={cn(
                  'inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors',
                  previewDevice === 'desktop'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-500'
                )}
              >
                <Monitor className="w-3.5 h-3.5" /> Desktop
              </button>
              <button
                type="button"
                onClick={() => setPreviewDevice('mobile')}
                className={cn(
                  'inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors',
                  previewDevice === 'mobile'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-500'
                )}
              >
                <Smartphone className="w-3.5 h-3.5" /> Mobile
              </button>
            </div>
          </div>

          <div className="p-4 bg-zinc-100 dark:bg-zinc-950 flex justify-center">
            <div
              className={cn(
                'border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-y-auto max-h-[720px] shadow-sm transition-all bg-white',
                previewDevice === 'mobile' ? 'w-[390px] max-w-full' : 'w-full'
              )}
            >
              <AcademySiteRenderer
                site={draft}
                isPublicLive={false}
                previewDevice={previewDevice}
              />
            </div>
          </div>
        </section>
      </div>

      {/* Plan Feature Comparison Modal */}
      {showPlanMatrix && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div
            onClick={() => setShowPlanMatrix(false)}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />
          <div className="relative w-full max-w-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
                  Recursos do Construtor por Plano
                </h2>
                <p className="text-xs text-zinc-500">
                  O plano contratado pela academia define automaticamente templates, seções e
                  ferramentas disponíveis.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPlanMatrix(false)}
                className="p-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500">
                    <th className="py-3 pr-4">Recurso</th>
                    <th className="py-3 px-4">Basic</th>
                    <th className="py-3 px-4">Pro</th>
                    <th className="py-3 px-4">Enterprise</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 text-xs sm:text-sm">
                  <tr>
                    <td className="py-3 pr-4 font-medium">Templates disponíveis</td>
                    <td className="py-3 px-4 tabular-nums">1 clássico</td>
                    <td className="py-3 px-4 tabular-nums">3 templates</td>
                    <td className="py-3 px-4 tabular-nums font-semibold">Todos (4)</td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-medium">Seções na página</td>
                    <td className="py-3 px-4 tabular-nums">Até 4</td>
                    <td className="py-3 px-4 tabular-nums">Até 7</td>
                    <td className="py-3 px-4 tabular-nums font-semibold">Ilimitadas + Ordem livre</td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-medium">Fotos na galeria</td>
                    <td className="py-3 px-4 tabular-nums">2 fotos</td>
                    <td className="py-3 px-4 tabular-nums">6 fotos</td>
                    <td className="py-3 px-4 tabular-nums font-semibold">12 fotos</td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-medium">Sincronizar Turmas/Professores/Planos</td>
                    <td className="py-3 px-4 text-zinc-400">Manual</td>
                    <td className="py-3 px-4 text-emerald-600 font-medium">Incluído</td>
                    <td className="py-3 px-4 text-emerald-600 font-medium">Incluído</td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-medium">Captação de Leads no painel</td>
                    <td className="py-3 px-4 text-zinc-400">Somente WhatsApp</td>
                    <td className="py-3 px-4 text-emerald-600 font-medium">Incluído</td>
                    <td className="py-3 px-4 text-emerald-600 font-medium">Incluído</td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-medium">Remover marca DojoSync (White-label)</td>
                    <td className="py-3 px-4 text-zinc-400">—</td>
                    <td className="py-3 px-4 text-emerald-600 font-medium">Opcional</td>
                    <td className="py-3 px-4 text-emerald-600 font-medium">Total</td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-medium">Tipografia, Domínio próprio & Pixel</td>
                    <td className="py-3 px-4 text-zinc-400">—</td>
                    <td className="py-3 px-4 text-zinc-400">—</td>
                    <td className="py-3 px-4 text-emerald-600 font-medium">Incluído</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

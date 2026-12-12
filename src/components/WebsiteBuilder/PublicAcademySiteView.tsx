import React, { useEffect, useState } from 'react';
import { Toaster } from 'react-hot-toast';
import { Globe, ArrowLeft, Users, ShieldCheck, X, ArrowRight } from 'lucide-react';
import { fetchPublicAcademySite } from '../../application/hooks/useAcademySite';
import { AcademySiteConfig } from '../../types/website';
import { AcademySiteRenderer } from './AcademySiteRenderer';

interface PublicAcademySiteViewProps {
  siteSlug: string;
  onEnterPortal?: (site: AcademySiteConfig, roleHint?: 'student' | 'staff') => void;
}

export const PublicAcademySiteView: React.FC<PublicAcademySiteViewProps> = ({
  siteSlug,
  onEnterPortal
}) => {
  const [site, setSite] = useState<AcademySiteConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPortalModalOpen, setIsPortalModalOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchPublicAcademySite(siteSlug)
      .then((res) => {
        if (!cancelled) {
          setSite(res);
          if (res?.identity?.academyName) {
            document.title = `${res.identity.academyName} · ${res.identity.cityState || 'Site Oficial'}`;
          }
        }
      })
      .catch((err) => {
        console.error('Erro ao carregar site público:', err);
        if (!cancelled) setSite(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [siteSlug]);

  const handleOpenPortal = (roleHint?: 'student' | 'staff') => {
    if (!site) return;
    if (roleHint) {
      navigateToAcademyPortal(roleHint);
      return;
    }
    setIsPortalModalOpen(true);
  };

  const navigateToAcademyPortal = (roleHint: 'student' | 'staff') => {
    if (!site) return;
    if (onEnterPortal) {
      setIsPortalModalOpen(false);
      onEnterPortal(site, roleHint);
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.delete('site');
    url.searchParams.set('gym', site.slug);
    url.searchParams.set('portal', roleHint);
    window.location.href = url.toString();
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-zinc-900 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-zinc-600 font-medium">Carregando site da academia...</p>
        </div>
      </div>
    );
  }

  if (!site) {
    return (
      <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-zinc-200 rounded-2xl p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-zinc-100 flex items-center justify-center mx-auto text-zinc-500">
            <Globe className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-zinc-900">Site ainda não publicado</h1>
          <p className="text-sm text-zinc-600 leading-relaxed">
            O endereço <span className="font-mono text-zinc-900">?site={siteSlug}</span> não está
            publicado no momento. Caso você seja o administrador, acesse o Construtor de Site para
            publicar.
          </p>
          <a
            href={`${window.location.origin}/?gym=${siteSlug}`}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-zinc-900 text-white text-sm font-semibold rounded-lg hover:bg-zinc-800 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Acessar Portal da Academia
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Toaster position="top-right" />
      <AcademySiteRenderer
        site={site}
        isPublicLive={true}
        onOpenPortal={handleOpenPortal}
      />

      {isPortalModalOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
          <div
            onClick={() => setIsPortalModalOpen(false)}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />
          <div className="relative w-full max-w-md bg-white border border-zinc-200 rounded-2xl shadow-2xl p-6 sm:p-7 space-y-5 text-zinc-900">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-medium text-zinc-500">Acesso ao Sistema</p>
                <h2 className="text-xl font-bold tracking-tight">
                  {site.identity.academyName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsPortalModalOpen(false)}
                className="p-2 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-zinc-600">
              Escolha seu perfil para entrar no sistema oficial desta academia:
            </p>

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => navigateToAcademyPortal('student')}
                className="w-full p-4 rounded-xl border border-zinc-200 hover:border-zinc-900 hover:bg-zinc-50 transition-all text-left flex items-center justify-between gap-4 group"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-lg bg-zinc-100 text-zinc-800 flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-zinc-900">
                      Portal do Aluno e Responsável
                    </p>
                    <p className="text-xs text-zinc-500">
                      Frequência, graduação, avaliações e mensalidades
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-zinc-400 group-hover:text-zinc-900 transition-colors shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => navigateToAcademyPortal('staff')}
                className="w-full p-4 rounded-xl border border-zinc-200 hover:border-zinc-900 hover:bg-zinc-50 transition-all text-left flex items-center justify-between gap-4 group"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-lg bg-zinc-900 text-white flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-zinc-900">
                      Portal do Professor e Equipe
                    </p>
                    <p className="text-xs text-zinc-500">
                      Lista de chamada, turmas, alunos e gestão da unidade
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-zinc-400 group-hover:text-zinc-900 transition-colors shrink-0" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

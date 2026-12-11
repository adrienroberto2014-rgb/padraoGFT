import React, { useState, useEffect } from 'react';
import { Download, X, Smartphone, Sparkles } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { PWAInstallButton } from './PWAInstallButton';

export const PWAInstallBanner: React.FC = () => {
  const { isInstalled, isInstallable, isIOS } = usePWAInstall();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const isDismissed = sessionStorage.getItem('pwa_banner_dismissed') === 'true';
    if (isDismissed) {
      setDismissed(true);
    }
  }, []);

  if (isInstalled || dismissed) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    sessionStorage.setItem('pwa_banner_dismissed', 'true');
  };

  return (
    <div className="relative mb-6 p-4 rounded-2xl bg-gradient-to-r from-zinc-900 via-neutral-900 to-black text-white border border-red-500/30 shadow-xl overflow-hidden animate-in fade-in slide-in-from-top-4 duration-500">
      {/* Background glow accent */}
      <div className="absolute top-0 right-0 w-64 h-64 bg-red-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-red-600 to-red-700 flex items-center justify-center text-white shadow-lg shadow-red-600/30 shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-bold tracking-tight">Instale o App OssManager</h4>
              <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider bg-red-600/30 text-red-400 px-2 py-0.5 rounded-full border border-red-500/20">
                <Sparkles className="w-2.5 h-2.5" />
                Rápido & Offline
              </span>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              Tenha acesso direto da tela inicial, com tela cheia, modo quiosque no tablet e resposta instantânea.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 self-end sm:self-auto shrink-0">
          <PWAInstallButton variant="compact" showAlwaysIfGuideAvailable={true} />
          <button
            type="button"
            onClick={handleDismiss}
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
            title="Fechar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

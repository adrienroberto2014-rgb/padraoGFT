import React, { useState } from 'react';
import { Download, Smartphone, Check, X, Share, PlusSquare, ExternalLink, Copy, CheckCheck, Laptop } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { cn } from '../../utils/formatters';
import toast from 'react-hot-toast';

interface PWAInstallButtonProps {
  className?: string;
  variant?: 'primary' | 'secondary' | 'compact' | 'sidebar' | 'tablet' | 'login';
  showAlways?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  className,
  variant = 'primary',
  showAlways = true
}) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showInstructionsModal, setShowInstructionsModal] = useState(false);
  const [copied, setCopied] = useState(false);

  // If already running in standalone mode (already launched from home screen icon)
  if (isInstalled && !showAlways) {
    return null;
  }

  // Handle click
  const handleInstallClick = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }

    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        // If dismissed or failed, show guidance
        setShowInstructionsModal(true);
      }
    } else {
      // Show guided instructions for iOS, Chrome tablet, or when prompt is not yet ambient
      setShowInstructionsModal(true);
    }
  };

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';

  const handleCopyLink = () => {
    navigator.clipboard.writeText(currentUrl);
    setCopied(true);
    toast.success("Link copiado! Abra no navegador do seu tablet ou celular.");
    setTimeout(() => setCopied(false), 3000);
  };

  const handleOpenDirect = () => {
    window.open(currentUrl, '_blank');
  };

  return (
    <>
      {/* 1. Variante Tablet (botão de destaque no topo da tela de check-in) */}
      {variant === 'tablet' && (
        <button
          type="button"
          onClick={handleInstallClick}
          className={cn(
            "flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold tracking-tight transition-all shadow-md active:scale-95 cursor-pointer",
            isInstalled 
              ? "bg-emerald-600/20 text-emerald-400 border border-emerald-500/30"
              : "bg-red-600 hover:bg-red-700 text-white shadow-red-600/30 border border-red-500/40 animate-pulse hover:animate-none",
            className
          )}
          title="Instalar OssManager no Tablet como aplicativo nativo de tela cheia"
        >
          {isInstalled ? (
            <>
              <Check className="w-4 h-4 text-emerald-400" />
              <span>App Instalado</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              <span>Instalar App</span>
            </>
          )}
        </button>
      )}

      {/* 2. Variante Sidebar (menu lateral) */}
      {variant === 'sidebar' && (
        <button
          type="button"
          onClick={handleInstallClick}
          className={cn(
            "w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition-all shadow-sm active:scale-[0.98] cursor-pointer",
            isInstalled
              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
              : "bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white shadow-red-600/20",
            className
          )}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {isInstalled ? <Check className="w-4 h-4 text-emerald-500 shrink-0" /> : <Download className="w-4 h-4 shrink-0" />}
            <span className="truncate">{isInstalled ? "App Instalado" : "Instalar no Dispositivo"}</span>
          </div>
          <span className="text-[10px] bg-white/20 px-1.5 py-0.5 rounded uppercase font-black">
            {isInstalled ? "✓" : "App"}
          </span>
        </button>
      )}

      {/* 3. Variante Login (topo ou rodapé da tela de login) */}
      {variant === 'login' && (
        <button
          type="button"
          onClick={handleInstallClick}
          className={cn(
            "inline-flex items-center gap-2 px-4 py-2 bg-white/80 dark:bg-zinc-800/80 hover:bg-white dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-xs font-bold rounded-full shadow-md border border-zinc-200 dark:border-white/10 backdrop-blur-sm transition-all hover:scale-105 active:scale-95 cursor-pointer",
            className
          )}
        >
          <Smartphone className="w-4 h-4 text-red-600" />
          <span>Instalar Aplicativo</span>
        </button>
      )}

      {/* 4. Variante Compact (cabeçalho mobile) */}
      {variant === 'compact' && (
        <button
          type="button"
          onClick={handleInstallClick}
          className={cn(
            "flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all shadow-sm active:scale-95 cursor-pointer",
            isInstalled
              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              : "bg-red-600 text-white hover:bg-red-700 shadow-red-600/20",
            className
          )}
          title="Instalar Aplicativo no Dispositivo"
        >
          {isInstalled ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
          <span>{isInstalled ? "Instalado" : "Instalar App"}</span>
        </button>
      )}

      {/* 5. Variante Primária (botão principal) */}
      {variant === 'primary' && (
        <button
          type="button"
          onClick={handleInstallClick}
          className={cn(
            "inline-flex items-center gap-2.5 px-5 py-2.5 rounded-2xl text-sm font-bold transition-all shadow-lg active:scale-[0.98] cursor-pointer",
            isInstalled
              ? "bg-emerald-600 text-white shadow-emerald-600/25"
              : "bg-red-600 hover:bg-red-700 text-white shadow-red-600/25",
            className
          )}
        >
          {isInstalled ? <Check className="w-4 h-4" /> : <Download className="w-4 h-4" />}
          <span>{isInstalled ? "Aplicativo Instalado" : "Instalar Aplicativo no Dispositivo"}</span>
        </button>
      )}

      {/* 6. Variante Secundária */}
      {variant === 'secondary' && (
        <button
          type="button"
          onClick={handleInstallClick}
          className={cn(
            "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all bg-zinc-100 hover:bg-zinc-200 dark:bg-white/10 dark:hover:bg-white/15 text-zinc-800 dark:text-zinc-100 border border-zinc-200 dark:border-white/10 active:scale-[0.98] cursor-pointer",
            className
          )}
        >
          <Smartphone className="w-4 h-4 text-red-600" />
          <span>Como Instalar o App</span>
        </button>
      )}

      {/* Modal Interativo de Instalação Passo a Passo */}
      {showInstructionsModal && (
        <div 
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setShowInstructionsModal(false)}
        >
          <div 
            className="relative w-full max-w-lg bg-white dark:bg-zinc-900 border border-gray-100 dark:border-white/10 rounded-[32px] p-6 sm:p-8 shadow-2xl space-y-6 max-h-[90vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            <button
              onClick={() => setShowInstructionsModal(false)}
              className="absolute top-5 right-5 p-2 text-gray-400 hover:text-gray-600 dark:hover:text-white rounded-full hover:bg-gray-100 dark:hover:bg-white/5 transition-all"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-red-600 to-rose-700 flex items-center justify-center text-white shadow-xl shadow-red-600/30 shrink-0">
                <Smartphone className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-xl font-bold text-gray-900 dark:text-white">Instalar o OssManager</h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Aplicativo de alta performance com tela cheia e modo quiosque
                </p>
              </div>
            </div>

            {/* Aviso especial se estiver dentro do iframe de preview */}
            {isInIframe && (
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-400 text-xs space-y-2">
                <div className="font-bold flex items-center gap-1.5">
                  <span>💡 Importante: Você está visualizando pelo editor</span>
                </div>
                <p className="leading-relaxed">
                  Os navegadores (Chrome e Safari) só permitem instalar o aplicativo na tela inicial quando ele é aberto na sua URL direta, fora do painel de desenvolvimento.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleOpenDirect}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 text-black font-bold rounded-lg hover:bg-amber-400 transition-colors shadow-sm text-[11px]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Abrir em Nova Aba
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-black/10 dark:bg-white/10 hover:bg-black/20 text-current font-bold rounded-lg transition-colors text-[11px]"
                  >
                    {copied ? <CheckCheck className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? "Link Copiado!" : "Copiar Link para o Tablet"}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Botão de instalação direta do navegador se estiver disponível */}
            {isInstallable && (
              <div className="p-4 rounded-2xl bg-red-600/10 border border-red-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-red-600 dark:text-red-400">Seu navegador suporta instalação com 1 clique:</p>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">Clique para instalar o ícone agora no seu dispositivo</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await install();
                    setShowInstructionsModal(false);
                  }}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl shadow-md transition-all shrink-0"
                >
                  Instalar com 1 Clique
                </button>
              </div>
            )}

            {/* Abas / Instruções por Plataforma */}
            <div className="space-y-4">
              {/* Android / Tablet Chrome */}
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-white/5 border border-zinc-200 dark:border-white/5 space-y-3">
                <div className="flex items-center gap-2 font-bold text-xs text-gray-900 dark:text-white">
                  <Smartphone className="w-4 h-4 text-emerald-500" />
                  <span>No Tablet Android ou Celular (Google Chrome):</span>
                </div>
                
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                  <strong>💡 Se criou um atalho comum anteriormente:</strong> Remova o atalho antigo da tela inicial do tablet (segure o ícone e arraste para "Remover"), depois atualize a página para o Chrome liberar a instalação nativa.
                </div>

                <ol className="text-xs text-gray-600 dark:text-gray-300 space-y-2 list-decimal list-inside pl-1">
                  <li>Toque no botão <strong>"Instalar App"</strong> no topo da tela ou abra o menu de <strong>três pontos (⋮)</strong> no canto do Chrome.</li>
                  <li>Selecione a opção <strong>"Instalar aplicativo"</strong> (com ícone de download).</li>
                  <li>Na janela de confirmação que abrir, toque em <strong>"Instalar"</strong>.</li>
                  <li>O aplicativo será adicionado aos seus aplicativos do tablet e abrirá automaticamente em <strong>tela cheia</strong>, sem nenhuma barra de navegação!</li>
                </ol>
              </div>

              {/* iPhone / iPad Safari */}
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-white/5 border border-zinc-200 dark:border-white/5 space-y-3">
                <div className="flex items-center gap-2 font-bold text-xs text-gray-900 dark:text-white">
                  <Smartphone className="w-4 h-4 text-blue-500" />
                  <span>No iPhone ou iPad (Navegador Safari):</span>
                </div>
                <ol className="text-xs text-gray-600 dark:text-gray-300 space-y-2 list-decimal list-inside pl-1">
                  <li>Toque no botão <Share className="w-3.5 h-3.5 text-blue-500 inline mx-0.5" /> <strong>Compartilhar</strong> na barra de ferramentas do Safari.</li>
                  <li>Role a lista de ações para baixo e toque em <PlusSquare className="w-3.5 h-3.5 inline mx-0.5" /> <strong>Adicionar à Tela de Início</strong>.</li>
                  <li>Toque em <strong>Adicionar</strong> no canto superior direito.</li>
                </ol>
              </div>

              {/* Computador Desktop Chrome / Edge */}
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-white/5 border border-zinc-200 dark:border-white/5 space-y-3">
                <div className="flex items-center gap-2 font-bold text-xs text-gray-900 dark:text-white">
                  <Laptop className="w-4 h-4 text-purple-500" />
                  <span>No Computador (Chrome / Edge no Windows ou Mac):</span>
                </div>
                <ol className="text-xs text-gray-600 dark:text-gray-300 space-y-2 list-decimal list-inside pl-1">
                  <li>Olhe para a <strong>barra de endereço (onde fica o link)</strong> no topo do navegador.</li>
                  <li>Clique no ícone de <strong>instalação de aplicativo</strong> (computador com uma seta para baixo).</li>
                  <li>Ou clique no menu (⋮) do Chrome e selecione <strong>"Instalar OssManager"</strong>.</li>
                </ol>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowInstructionsModal(false)}
                className="w-full py-3 bg-zinc-900 dark:bg-white text-white dark:text-black font-bold text-sm rounded-xl hover:opacity-90 transition-all shadow-md cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

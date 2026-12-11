import React from 'react';
import { WifiOff, RefreshCw, CloudOff, AlertCircle } from 'lucide-react';
import { useNetworkStatus } from '../../application/hooks/useNetworkStatus';
import { cn } from '../../utils/formatters';

interface OfflineStatusBannerProps {
  compact?: boolean;
  className?: string;
}

export const OfflineStatusBanner: React.FC<OfflineStatusBannerProps> = ({ 
  compact = false,
  className = ""
}) => {
  const { 
    isOnline, 
    pendingCount, 
    isSyncing, 
    syncNow, 
    isQuotaPaused, 
    cooldownRemainingMs 
  } = useNetworkStatus();

  // If online, not in quota pause, and no items pending, render a subtle indicator or nothing in compact mode
  if (isOnline && pendingCount === 0 && !isQuotaPaused) {
    if (compact) {
      return (
        <div className={cn("inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20", className)}>
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Online</span>
        </div>
      );
    }
    return null;
  }

  // Remaining minutes in cooldown
  const remainingMin = Math.ceil(cooldownRemainingMs / 60000);

  // If compact mode
  if (compact) {
    return (
      <div className={cn(
        "inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold transition-all shadow-sm",
        !isOnline 
          ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30" 
          : isQuotaPaused
            ? "bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30"
            : "bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30",
        className
      )}>
        {!isOnline ? (
          <WifiOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 animate-pulse" />
        ) : isQuotaPaused ? (
          <AlertCircle className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
        ) : (
          <CloudOff className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
        )}
        <span>
          {!isOnline 
            ? "Modo Offline" 
            : isQuotaPaused 
              ? `Cota pausada (~${remainingMin}m)`
              : "Fila Local"}
          {pendingCount > 0 && ` (${pendingCount})`}
        </span>
        {isOnline && pendingCount > 0 && !isQuotaPaused && (
          <button
            onClick={() => syncNow()}
            disabled={isSyncing}
            className="ml-1 p-1 hover:bg-black/10 dark:hover:bg-white/10 rounded-full transition-colors"
            title="Sincronizar fila agora"
          >
            <RefreshCw className={cn("w-3.5 h-3.5", isSyncing && "animate-spin")} />
          </button>
        )}
      </div>
    );
  }

  // Full Banner Mode
  return (
    <div className={cn(
      "w-full rounded-2xl p-4 transition-all border flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm",
      !isOnline 
        ? "bg-amber-500/10 dark:bg-amber-500/15 border-amber-500/30 text-amber-900 dark:text-amber-200" 
        : isQuotaPaused
          ? "bg-purple-500/10 dark:bg-purple-500/15 border-purple-500/30 text-purple-900 dark:text-purple-200"
          : "bg-blue-500/10 dark:bg-blue-500/15 border-blue-500/30 text-blue-900 dark:text-blue-200",
      className
    )}>
      <div className="flex items-center gap-3">
        <div className={cn(
          "w-10 h-10 rounded-xl flex items-center justify-center shrink-0",
          !isOnline 
            ? "bg-amber-500/20 text-amber-600 dark:text-amber-400" 
            : isQuotaPaused
              ? "bg-purple-500/20 text-purple-600 dark:text-purple-400"
              : "bg-blue-500/20 text-blue-600 dark:text-blue-400"
        )}>
          {!isOnline ? (
            <WifiOff className="w-5 h-5 animate-pulse" />
          ) : isQuotaPaused ? (
            <AlertCircle className="w-5 h-5" />
          ) : (
            <CloudOff className="w-5 h-5" />
          )}
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-black tracking-tight uppercase">
              {!isOnline 
                ? "Modo Offline Ativo" 
                : isQuotaPaused
                  ? "Cota do Firebase em Pausa Automática"
                  : "Fila de Check-ins Offline"}
            </h4>
            {pendingCount > 0 && (
              <span className={cn(
                "px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider",
                !isOnline 
                  ? "bg-amber-500/20 text-amber-700 dark:text-amber-300" 
                  : isQuotaPaused
                    ? "bg-purple-500/20 text-purple-700 dark:text-purple-300"
                    : "bg-blue-500/20 text-blue-700 dark:text-blue-300"
              )}>
                {pendingCount} {pendingCount === 1 ? 'na fila' : 'na fila'}
              </span>
            )}
          </div>
          <p className="text-xs opacity-85 mt-0.5">
            {!isOnline 
              ? "Sem conexão com a internet. Todos os check-ins continuam funcionando normalmente na fila local e serão sincronizados automaticamente assim que a conexão retornar."
              : isQuotaPaused
                ? `O limite diário do Firebase foi atingido temporariamente. Seus registros estão 100% seguros no tablet e serão enviados automaticamente assim que a cota normalizar (pausa de ~${remainingMin} min).`
                : "Existem check-ins salvos localmente na fila aguardando sincronização com a nuvem."
            }
          </p>
        </div>
      </div>

      {isOnline && pendingCount > 0 && !isQuotaPaused && (
        <button
          onClick={() => syncNow()}
          disabled={isSyncing}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-xs font-bold rounded-xl transition-all shadow-sm shrink-0"
        >
          <RefreshCw className={cn("w-3.5 h-3.5", isSyncing && "animate-spin")} />
          <span>{isSyncing ? "Sincronizando..." : "Sincronizar Fila"}</span>
        </button>
      )}
    </div>
  );
};

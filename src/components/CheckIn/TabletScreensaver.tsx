import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { 
  Camera, 
  Sparkles, 
  Clock, 
  Calendar, 
  Settings2, 
  X, 
  ChevronRight, 
  Upload, 
  Trash2, 
  Image as ImageIcon, 
  Check, 
  RotateCcw,
  Plus,
  Link2,
  Cloud,
  FolderSync
} from 'lucide-react';
import { Logo } from '../ui/Logo';
import { cn } from '../../utils/formatters';
import { compressImage } from '../../utils/imageCompressor';
import { parseGoogleDriveUrl } from '../../utils/googleDriveHelper';
import {
  getDriveAccessToken,
  fetchDriveImageBlobUrl,
  listDriveFolderImages
} from '../../services/googleDriveService';
import toast from 'react-hot-toast';

// Curated high-resolution martial arts training photos
import bjjTrainingTatame from '../../assets/images/bjj_training_tatame_1794358016324.jpg';
import bjjTeamLineup from '../../assets/images/bjj_team_lineup_1794358028402.jpg';
import bjjBeltFocus from '../../assets/images/bjj_belt_focus_1794358042888.jpg';

export interface TrainingPhotoItem {
  id: string;
  url: string;
  title: string;
  subtitle?: string;
  isCustom?: boolean;
  driveFileId?: string;
  thumbnailUrl?: string;
  isDrive?: boolean;
  isDriveFolderSync?: boolean;
}

const DEFAULT_PRESET_PHOTOS: TrainingPhotoItem[] = [
  {
    id: 'preset_tatame',
    url: bjjTrainingTatame,
    title: 'Treino de Alto Rendimento',
    subtitle: 'Dedicação diária no tatame',
    isCustom: false
  },
  {
    id: 'preset_lineup',
    url: bjjTeamLineup,
    title: 'Tradição e Irmandade',
    subtitle: 'Respeito ao mestre e aos companheiros',
    isCustom: false
  },
  {
    id: 'preset_belt',
    url: bjjBeltFocus,
    title: 'Foco e Superação',
    subtitle: 'Cada faixa conta uma história de luta',
    isCustom: false
  }
];

interface TabletScreensaverProps {
  onWakeUp: () => void;
  settings?: any;
  gymInfo?: any;
  nextClass?: any;
  currentClass?: any;
  idleTimeoutSeconds: number;
  onUpdateTimeout: (seconds: number) => void;
  onSaveTrainingPhotos?: (photos: TrainingPhotoItem[]) => Promise<void> | void;
}

const MOTIVATIONAL_QUOTES = [
  { text: "A mente domina o corpo. O tatame é a nossa segunda casa.", author: "GFTeam Filosofia" },
  { text: "Não pare quando estiver cansado. Pare quando tiver terminado.", author: "Disciplina Diária" },
  { text: "A faixa preta é apenas a faixa branca que nunca desistiu.", author: "Jiu-Jitsu Lifestyle" },
  { text: "Humildade, Respeito, Disciplina e Lealdade. GFTeam não para!", author: "GFTeam Brasil" },
  { text: "A repetição com exaustão leva à perfeição técnica.", author: "Mestre Júlio Cesar" },
  { text: "Quem treina duro, luta fácil. O segredo está na constância.", author: "Foco no Treino" }
];

const safeFormat = (date: any, formatStr: string, options?: any, fallback: string = '--:--') => {
  try {
    if (!date) return fallback;
    let d: Date;
    if (date instanceof Date) {
      d = date;
    } else if (typeof date?.toDate === 'function') {
      d = date.toDate();
    } else if (typeof date?.seconds === 'number') {
      d = new Date(date.seconds * 1000);
    } else if (typeof date === 'string') {
      const trimmed = date.trim();
      if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(trimmed)) {
        return formatStr === 'ss' ? '00' : trimmed.substring(0, 5);
      }
      d = new Date(date);
    } else {
      d = new Date(date);
    }
    if (!d || isNaN(d.getTime())) return fallback;
    return format(d, formatStr, options);
  } catch {
    return fallback;
  }
};

export const TabletScreensaver: React.FC<TabletScreensaverProps> = ({
  onWakeUp,
  settings,
  gymInfo,
  nextClass,
  currentClass,
  idleTimeoutSeconds,
  onUpdateTimeout,
  onSaveTrainingPhotos
}) => {
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);
  const [currentQuoteIndex, setCurrentQuoteIndex] = useState(0);
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const [showConfig, setShowConfig] = useState(false);
  const [configTab, setConfigTab] = useState<'photos' | 'settings'>('photos');
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Initialize custom photos from settings or localStorage
  const [customPhotos, setCustomPhotos] = useState<TrainingPhotoItem[]>(() => {
    try {
      if (settings?.trainingPhotos && Array.isArray(settings.trainingPhotos) && settings.trainingPhotos.length > 0) {
        return settings.trainingPhotos.map((item: any, idx: number) => {
          if (typeof item === 'string') {
            return {
              id: `custom_${idx}`,
              url: item,
              title: `Foto do Treino ${idx + 1}`,
              isCustom: true
            };
          }
          return {
            id: item.id || `custom_${idx}`,
            url: item.url,
            title: item.title || `Foto do Treino ${idx + 1}`,
            subtitle: item.subtitle,
            isCustom: true
          };
        });
      }
      const local = localStorage.getItem('tablet_custom_photos');
      if (local) {
        return JSON.parse(local);
      }
    } catch (e) {
      console.warn("Could not parse saved custom photos:", e);
    }
    return [];
  });

  // Keep state in sync if settings changes externally
  useEffect(() => {
    if (settings?.trainingPhotos && Array.isArray(settings.trainingPhotos)) {
      const parsed = settings.trainingPhotos.map((item: any, idx: number) => {
        if (typeof item === 'string') {
          return { id: `custom_${idx}`, url: item, title: `Foto ${idx + 1}`, isCustom: true };
        }
        return { ...item, isCustom: true };
      });
      setCustomPhotos(parsed);
    }
  }, [settings?.trainingPhotos]);

  // Combine Brand Logo Slide + Presets + Custom Photos into the rotation
  const slides = useMemo(() => {
    const list: any[] = [];

    // 1. First Photo
    if (customPhotos.length > 0) {
      list.push({
        type: 'photo',
        image: customPhotos[0].url,
        thumbnailUrl: customPhotos[0].thumbnailUrl,
        driveFileId: customPhotos[0].driveFileId,
        title: customPhotos[0].title || 'Nosso Treino no Tatame',
        subtitle: gymInfo?.name || 'GFTeam Limeira'
      });
    } else {
      list.push({
        type: 'photo',
        image: DEFAULT_PRESET_PHOTOS[0].url,
        title: DEFAULT_PRESET_PHOTOS[0].title,
        subtitle: DEFAULT_PRESET_PHOTOS[0].subtitle
      });
    }

    // 2. Central Brand Slide (Dedicated GFTeam Crest Presentation)
    list.push({
      type: 'brand',
      image: null,
      title: gymInfo?.name ? gymInfo.name.toUpperCase() : 'GFTEAM LIMEIRA',
      subtitle: 'Centro de Excelência em Artes Marciais'
    });

    // 3. Remaining custom photos or presets
    if (customPhotos.length > 1) {
      customPhotos.slice(1).forEach((photo) => {
        list.push({
          type: 'photo',
          image: photo.url,
          thumbnailUrl: photo.thumbnailUrl,
          driveFileId: photo.driveFileId,
          title: photo.title || 'Família GFTeam no Tatame',
          subtitle: gymInfo?.name || 'GFTeam Limeira'
        });
      });
    } else {
      DEFAULT_PRESET_PHOTOS.slice(1).forEach(preset => {
        list.push({
          type: 'photo',
          image: preset.url,
          title: preset.title,
          subtitle: preset.subtitle
        });
      });
    }

    return list;
  }, [customPhotos, gymInfo?.name]);

  // Keep slide index valid when photo list changes
  useEffect(() => {
    if (currentSlideIndex >= slides.length) {
      setCurrentSlideIndex(0);
    }
  }, [slides.length, currentSlideIndex]);

  // Clock timer
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Slide rotation every 7 seconds
  useEffect(() => {
    const slideTimer = setInterval(() => {
      setCurrentSlideIndex(prev => (prev + 1) % slides.length);
    }, 7000);
    return () => clearInterval(slideTimer);
  }, [slides.length]);

  // Quote rotation every 10 seconds
  useEffect(() => {
    const quoteTimer = setInterval(() => {
      setCurrentQuoteIndex(prev => (prev + 1) % MOTIVATIONAL_QUOTES.length);
    }, 10000);
    return () => clearInterval(quoteTimer);
  }, []);

  // Handle Photo Upload
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploading(true);
    const toastId = toast.loading(`Comprimindo e adicionando ${files.length} foto(s)...`);

    try {
      const newItems: TrainingPhotoItem[] = [];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        try {
          const compressed = await compressImage(file, 1600, 0.82);
          const cleanName = file.name.replace(/\.[^/.]+$/, "").substring(0, 30);
          newItems.push({
            id: `custom_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            url: compressed,
            title: cleanName || `Treino GFTeam`,
            subtitle: 'Foto da Academia',
            isCustom: true
          });
        } catch (compErr) {
          console.error("Error compressing file:", file.name, compErr);
        }
      }

      if (newItems.length === 0) {
        toast.error("Nenhuma imagem válida pôde ser processada.", { id: toastId });
        return;
      }

      const updated = [...customPhotos, ...newItems];
      setCustomPhotos(updated);

      // Persist in localStorage and invoke callback for cloud storage
      try {
        localStorage.setItem('tablet_custom_photos', JSON.stringify(updated));
      } catch (err) {
        console.warn("Could not save to localStorage (quota):", err);
      }

      if (onSaveTrainingPhotos) {
        await onSaveTrainingPhotos(updated);
      }

      toast.success(`${newItems.length} foto(s) adicionada(s) ao protetor de tela!`, { id: toastId });
    } catch (err: any) {
      console.error("Photo upload error:", err);
      toast.error("Erro ao adicionar fotos.", { id: toastId });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Handle Remove Photo
  const handleRemovePhoto = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = customPhotos.filter(p => p.id !== id);
    setCustomPhotos(updated);

    try {
      localStorage.setItem('tablet_custom_photos', JSON.stringify(updated));
    } catch (err) {
      console.warn("Could not update localStorage:", err);
    }

    if (onSaveTrainingPhotos) {
      await onSaveTrainingPhotos(updated);
    }
    toast.success("Foto removida do protetor.");
  };

  // Reset to Default Preset Photos
  const handleResetToPresets = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setCustomPhotos([]);
    localStorage.removeItem('tablet_custom_photos');
    if (onSaveTrainingPhotos) {
      await onSaveTrainingPhotos([]);
    }
    toast.success("Fotos originais do protetor restauradas!");
  };

  const [isDriveLinkModalOpen, setIsDriveLinkModalOpen] = useState(false);
  const [driveUrlInput, setDriveUrlInput] = useState('');
  const [driveTitleInput, setDriveTitleInput] = useState('');

  const handleAddDriveLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driveUrlInput.trim()) return;

    const parsed = parseGoogleDriveUrl(driveUrlInput.trim());
    if (!parsed.isValid || !parsed.directUrl) {
      toast.error(parsed.error || "Link inválido.");
      return;
    }

    if (parsed.isFolder && parsed.fileId) {
      const token = getDriveAccessToken();
      if (!token) {
        toast.error("Para sincronizar uma pasta inteira automaticamente, vá em Configurações > Identidade & Protetor e conecte sua conta Google Drive.");
        return;
      }
      const toastId = toast.loading("Sincronizando fotos da pasta do Drive...");
      try {
        const driveImages = await listDriveFolderImages(parsed.fileId, token);
        const nonFolder = customPhotos.filter(p => !p.isDriveFolderSync);
        const updated = [...driveImages, ...nonFolder];
        setCustomPhotos(updated);
        try {
          localStorage.setItem('tablet_custom_photos', JSON.stringify(updated));
        } catch {}
        if (onSaveTrainingPhotos) {
          await onSaveTrainingPhotos(updated);
        }
        toast.success(`${driveImages.length} foto(s) sincronizada(s) da pasta!`, { id: toastId });
        setDriveUrlInput('');
        setDriveTitleInput('');
        setIsDriveLinkModalOpen(false);
      } catch (err: any) {
        toast.error(err?.message || "Erro ao sincronizar pasta do Drive.", { id: toastId });
      }
      return;
    }

    const newItem: TrainingPhotoItem = {
      id: `drive_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      url: parsed.directImageUrl || parsed.directUrl,
      driveFileId: parsed.fileId,
      title: driveTitleInput.trim() || 'Foto do Treino (Drive)',
      subtitle: parsed.isDrive ? 'Google Drive Cloud' : 'Link Web',
      isCustom: true,
      isDrive: parsed.isDrive
    };

    const updated = [...customPhotos, newItem];
    setCustomPhotos(updated);

    try {
      localStorage.setItem('tablet_custom_photos', JSON.stringify(updated));
    } catch (err) {
      console.warn("Could not save to localStorage:", err);
    }

    if (onSaveTrainingPhotos) {
      await onSaveTrainingPhotos(updated);
    }

    toast.success("Foto do Google Drive adicionada com sucesso!");
    setDriveUrlInput('');
    setDriveTitleInput('');
    setIsDriveLinkModalOpen(false);
  };

  const currentSlide = slides[currentSlideIndex] || slides[0];
  const currentQuote = MOTIVATIONAL_QUOTES[currentQuoteIndex];
  const [fallbackSlideSrc, setFallbackSlideSrc] = useState<Record<string, string>>({});

  const activeSlideImageSrc = useMemo(() => {
    if (!currentSlide?.image) return '';
    return fallbackSlideSrc[currentSlide.image] || currentSlide.image;
  }, [currentSlide?.image, fallbackSlideSrc]);

  const handleSlideImageError = async () => {
    if (!currentSlide?.image) return;
    if (currentSlide.thumbnailUrl && fallbackSlideSrc[currentSlide.image] !== currentSlide.thumbnailUrl && !fallbackSlideSrc[currentSlide.image]) {
      setFallbackSlideSrc(prev => ({ ...prev, [currentSlide.image]: currentSlide.thumbnailUrl }));
      return;
    }
    const token = getDriveAccessToken();
    if (token && currentSlide.driveFileId) {
      const blobUrl = await fetchDriveImageBlobUrl(currentSlide.driveFileId, token);
      if (blobUrl) {
        setFallbackSlideSrc(prev => ({ ...prev, [currentSlide.image]: blobUrl }));
      }
    }
  };

  return (
    <div 
      onClick={onWakeUp}
      className="fixed inset-0 z-50 bg-black cursor-pointer select-none overflow-hidden flex flex-col justify-between"
      title="Toque para iniciar check-in"
    >
      {/* Background Slideshow with Crossfade & Ken Burns Zoom */}
      <div className="absolute inset-0 z-0 overflow-hidden">
        <AnimatePresence mode="wait">
          {currentSlide.type === 'photo' && activeSlideImageSrc ? (
            <motion.div
              key={`slide-${currentSlideIndex}`}
              initial={{ opacity: 0, scale: 1.05 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 1.5, ease: 'easeOut' }}
              className="absolute inset-0"
            >
              <img 
                src={activeSlideImageSrc} 
                alt={currentSlide.title} 
                onError={handleSlideImageError}
                className="w-full h-full object-cover object-center filter brightness-[0.55] contrast-[1.12]" 
              />
            </motion.div>
          ) : (
            <motion.div
              key={`slide-${currentSlideIndex}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.2 }}
              className="absolute inset-0 bg-gradient-to-br from-black via-zinc-950 to-neutral-900"
            >
              {/* Radial academy glow */}
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-emerald-950/30 via-black to-black" />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Ambient Gradient Overlays for High Contrast Readability */}
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/45 to-black/80" />
        <div className="absolute inset-0 bg-radial-gradient from-transparent via-black/40 to-black/90 pointer-events-none" />
      </div>

      {/* Top Header Bar */}
      <div className="relative z-10 w-full px-8 py-6 flex items-center justify-between">
        {/* Academy Identifier */}
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center p-2 shadow-2xl shadow-emerald-500/10 border border-white/20">
            <Logo size="sm" className="w-full h-full" settings={settings} />
          </div>
          <div>
            <span className="text-white font-serif font-black tracking-tight text-xl italic uppercase">
              {gymInfo?.name || "GFTeam Limeira"}
            </span>
            <span className="block text-emerald-400 font-mono text-xs tracking-wider uppercase font-semibold">
              Sistema de Check-in Ativo
            </span>
          </div>
        </div>

        {/* Action Controls & Active Class Info */}
        <div className="flex items-center gap-3">
          {currentClass ? (
            <div className="hidden sm:flex items-center gap-2 px-4 py-2 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 backdrop-blur-md">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
              <span className="text-xs font-bold uppercase tracking-wider">
                Em andamento: {currentClass.title || currentClass.name || 'Aula'}
              </span>
            </div>
          ) : nextClass ? (
            <div className="hidden sm:flex items-center gap-2 px-4 py-2 rounded-2xl bg-white/10 border border-white/15 text-white/90 backdrop-blur-md">
              <Clock className="w-4 h-4 text-emerald-400" />
              <span className="text-xs font-medium">
                Próximo treino: <strong className="font-bold text-white">{nextClass.title || nextClass.name}</strong> ({typeof nextClass.startTime === 'string' ? nextClass.startTime : safeFormat(nextClass.startTime, 'HH:mm', undefined, 'Hoje')})
              </span>
            </div>
          ) : null}

          {/* Photos Manager Quick Button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setConfigTab('photos');
              setShowConfig(true);
            }}
            className="px-3.5 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white border border-white/20 backdrop-blur-md transition-all flex items-center gap-2 text-xs font-bold shadow-xl"
            title="Gerenciar fotos do treino"
          >
            <ImageIcon className="w-4 h-4 text-emerald-400" />
            <span className="hidden sm:inline">Fotos ({slides.filter(s => s.type === 'photo').length})</span>
          </button>

          {/* Config Settings Gear */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setConfigTab('settings');
              setShowConfig(true);
            }}
            className="p-2.5 rounded-2xl bg-white/5 hover:bg-white/15 text-white/60 hover:text-white border border-white/10 backdrop-blur-md transition-all"
            title="Configurações do protetor"
          >
            <Settings2 className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Center Content: Huge Glowing Clock + Logo + Motivational Quote */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-6 max-w-4xl mx-auto space-y-8">
        
        {/* Main Prominent GFTeam Logo Presentation */}
        <motion.div 
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 1 }}
          className="relative group"
        >
          <div className="absolute -inset-4 bg-gradient-to-r from-emerald-500/20 via-yellow-500/10 to-blue-500/20 rounded-[38px] blur-2xl opacity-60 animate-pulse" />
          <div className="relative w-52 sm:w-64 h-28 sm:h-32 bg-white rounded-[32px] p-4 flex items-center justify-center shadow-2xl shadow-black/80 border border-white/30 backdrop-blur-md">
            <Logo size="lg" className="w-full h-full" settings={settings} />
          </div>
        </motion.div>

        {/* Big Crisp Clock & Date */}
        <div className="space-y-1">
          <div className="text-6xl sm:text-8xl font-black font-mono tracking-tight text-white drop-shadow-[0_10px_20px_rgba(0,0,0,0.8)]">
            {safeFormat(currentTime, 'HH:mm', undefined, '--:--')}
            <span className="text-3xl sm:text-5xl text-emerald-400 font-normal ml-2">
              :{safeFormat(currentTime, 'ss', undefined, '00')}
            </span>
          </div>
          <div className="text-base sm:text-xl font-medium text-white/80 capitalize flex items-center justify-center gap-2">
            <Calendar className="w-4 h-4 text-emerald-400" />
            <span>{safeFormat(currentTime, "EEEE, d 'de' MMMM", { locale: ptBR }, '')}</span>
          </div>
        </div>

        {/* Slide Caption Indicator */}
        {currentSlide.type === 'photo' && (
          <motion.div 
            key={`caption-${currentSlideIndex}`}
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-black/40 border border-white/10 text-white/80 text-xs font-semibold backdrop-blur-md"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>{currentSlide.title}</span>
          </motion.div>
        )}

        {/* Animated Motivational Jiu-Jitsu Quote */}
        <div className="min-h-[70px] flex items-center justify-center max-w-2xl px-4">
          <AnimatePresence mode="wait">
            <motion.div
              key={`quote-${currentQuoteIndex}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.8 }}
              className="space-y-2"
            >
              <p className="text-lg sm:text-2xl font-serif italic text-white/95 font-medium leading-relaxed drop-shadow-md">
                "{currentQuote.text}"
              </p>
              <p className="text-xs sm:text-sm font-mono uppercase tracking-widest text-emerald-400 font-bold">
                — {currentQuote.author}
              </p>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* Bottom Wake-Up Interaction Prompt */}
      <div className="relative z-10 w-full px-8 pb-10 flex flex-col sm:flex-row items-center justify-between gap-4">
        {/* Slide Indicator dots */}
        <div className="flex items-center gap-2">
          {slides.map((_, i) => (
            <button
              key={i}
              onClick={(e) => {
                e.stopPropagation();
                setCurrentSlideIndex(i);
              }}
              className={cn(
                "h-1.5 rounded-full transition-all duration-500",
                i === currentSlideIndex 
                  ? "w-8 bg-emerald-400 shadow-lg shadow-emerald-400/50" 
                  : "w-2 bg-white/30 hover:bg-white/50"
              )}
            />
          ))}
        </div>

        {/* Floating Call-to-Action Pill: Camera Sensor + Touch Prompt */}
        <motion.div
          animate={{ scale: [1, 1.02, 1] }}
          transition={{ repeat: Infinity, duration: 2.5, ease: "easeInOut" }}
          className="px-6 py-3 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 backdrop-blur-xl shadow-2xl flex items-center gap-3 text-white transition-all group"
        >
          <div className="relative flex items-center justify-center">
            <span className="w-3 h-3 rounded-full bg-emerald-400 animate-ping absolute" />
            <Camera className="w-5 h-5 text-emerald-400 relative z-10" />
          </div>
          <div className="text-left">
            <span className="block text-sm font-bold tracking-tight group-hover:text-emerald-300 transition-colors">
              Aproxime-se para Check-in Facial
            </span>
            <span className="block text-[11px] text-white/60 font-normal">
              A câmera detecta automaticamente ou toque em qualquer lugar
            </span>
          </div>
          <ChevronRight className="w-4 h-4 text-white/40 group-hover:text-white transition-colors" />
        </motion.div>
      </div>

      {/* Hidden File Input for Image Upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handlePhotoUpload}
        className="hidden"
      />

      {/* Modal: Gerenciamento de Fotos e Configuração */}
      <AnimatePresence>
        {showConfig && (
          <div 
            onClick={(e) => e.stopPropagation()}
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 sm:p-6"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-2xl bg-zinc-900 border border-white/15 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 text-left max-h-[90vh] flex flex-col overflow-hidden"
            >
              {/* Header with Tabs */}
              <div className="flex items-center justify-between border-b border-white/10 pb-4 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-2xl bg-emerald-500/20 text-emerald-400">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-white">Fotos do Protetor de Tela</h3>
                    <p className="text-xs text-white/50">Personalize as imagens exibidas quando o tablet estiver ocioso</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowConfig(false)}
                  className="p-2 text-white/40 hover:text-white rounded-xl hover:bg-white/10 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Navigation Tabs */}
              <div className="flex gap-2 p-1 bg-white/5 rounded-2xl shrink-0">
                <button
                  onClick={() => setConfigTab('photos')}
                  className={cn(
                    "flex-1 py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2",
                    configTab === 'photos'
                      ? "bg-white text-black shadow-lg"
                      : "text-white/60 hover:text-white"
                  )}
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>Galeria de Fotos ({customPhotos.length > 0 ? customPhotos.length : DEFAULT_PRESET_PHOTOS.length})</span>
                </button>
                <button
                  onClick={() => setConfigTab('settings')}
                  className={cn(
                    "flex-1 py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2",
                    configTab === 'settings'
                      ? "bg-white text-black shadow-lg"
                      : "text-white/60 hover:text-white"
                  )}
                >
                  <Clock className="w-4 h-4" />
                  <span>Tempo de Ociosidade</span>
                </button>
              </div>

              {/* Content: Photos Manager Tab */}
              {configTab === 'photos' && (
                <div className="flex-1 overflow-y-auto space-y-6 pr-1">
                  {/* Action Bar: Upload Button & Reset */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-4 bg-white/5 border border-white/10 rounded-2xl">
                    <div>
                      <h4 className="text-sm font-bold text-white">Adicionar Fotos do Treino</h4>
                      <p className="text-xs text-white/50">Selecione fotos do celular, tablet ou câmera</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isUploading}
                        className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs transition-all flex items-center gap-2 shadow-lg shadow-emerald-500/20 active:scale-95 cursor-pointer"
                      >
                        <Upload className="w-4 h-4" />
                        <span>{isUploading ? "Processando..." : "Enviar Fotos"}</span>
                      </button>

                      <button
                        onClick={() => setIsDriveLinkModalOpen(true)}
                        className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs transition-all flex items-center gap-1.5 border border-white/10 active:scale-95 cursor-pointer"
                        title="Adicionar foto por link do Google Drive ou da Web"
                      >
                        <Cloud className="w-3.5 h-3.5 text-blue-400" />
                        <span>Link do Drive</span>
                      </button>

                      {customPhotos.length > 0 && (
                        <button
                          onClick={handleResetToPresets}
                          className="px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white/70 hover:text-white font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer"
                          title="Restaurar fotos padrão"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Padrão</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {settings?.driveFolderConfig?.folderId && (
                    <div className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-500/25 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FolderSync className="w-4 h-4 text-blue-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">
                            Pasta Automatizada: {settings.driveFolderConfig.folderName || 'Google Drive'}
                          </p>
                          <p className="text-[11px] text-white/60">
                            {settings.driveFolderConfig.photoCount ?? 0} foto(s) sincronizada(s) via Google Drive
                          </p>
                        </div>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold shrink-0">
                        Ativa
                      </span>
                    </div>
                  )}

                  {/* Modal de Inserir Link do Google Drive / Web */}
                  {isDriveLinkModalOpen && (
                    <div className="p-4 bg-zinc-900 border border-blue-500/30 rounded-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200">
                      <div className="flex items-center justify-between pb-2 border-b border-white/10">
                        <div className="flex items-center gap-2">
                          <Cloud className="w-5 h-5 text-blue-400" />
                          <h5 className="text-sm font-bold text-white">Adicionar Foto do Google Drive</h5>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsDriveLinkModalOpen(false)}
                          className="p-1 text-white/50 hover:text-white rounded-lg hover:bg-white/10"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <p className="text-xs text-white/60 leading-relaxed">
                        Cole o link de compartilhamento de qualquer foto do seu Google Drive (<span className="text-blue-300">"Qualquer pessoa com o link pode ver"</span>). O sistema converte automaticamente em imagem direta via CDN do Google, sem consumir espaço no banco de dados!
                      </p>

                      <form onSubmit={handleAddDriveLink} className="space-y-3">
                        <div>
                          <label className="text-[11px] font-bold text-white/70 uppercase tracking-wider block mb-1">
                            Link do Google Drive (ou link direto de imagem)
                          </label>
                          <input
                            type="url"
                            required
                            placeholder="https://drive.google.com/file/d/..."
                            value={driveUrlInput}
                            onChange={(e) => setDriveUrlInput(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/15 text-white placeholder-white/30 text-xs focus:outline-none focus:border-blue-400"
                          />
                        </div>

                        <div>
                          <label className="text-[11px] font-bold text-white/70 uppercase tracking-wider block mb-1">
                            Legenda da Foto (Opcional)
                          </label>
                          <input
                            type="text"
                            placeholder="Ex: Treino das 19h - Graduação de Faixas"
                            value={driveTitleInput}
                            onChange={(e) => setDriveTitleInput(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/15 text-white placeholder-white/30 text-xs focus:outline-none focus:border-blue-400"
                          />
                        </div>

                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setIsDriveLinkModalOpen(false)}
                            className="px-3 py-2 rounded-xl text-xs text-white/60 hover:text-white hover:bg-white/5 transition-all"
                          >
                            Cancelar
                          </button>
                          <button
                            type="submit"
                            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Adicionar Foto</span>
                          </button>
                        </div>
                      </form>
                    </div>
                  )}

                  {/* Photos Grid */}
                  <div className="space-y-3">
                    <label className="text-xs uppercase tracking-wider font-mono font-bold text-white/60">
                      Fotos Atualmente em Rotação:
                    </label>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {/* If no custom photos, show default curated presets */}
                      {customPhotos.length === 0 ? (
                        DEFAULT_PRESET_PHOTOS.map((preset, idx) => (
                          <div 
                            key={preset.id}
                            className="relative aspect-video rounded-2xl overflow-hidden border border-white/15 group bg-zinc-800"
                          >
                            <img 
                              src={preset.url} 
                              alt={preset.title} 
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex flex-col justify-end p-2.5">
                              <span className="text-[10px] font-black uppercase text-emerald-400">Padrão GFTeam</span>
                              <span className="text-xs font-bold text-white truncate">{preset.title}</span>
                            </div>
                          </div>
                        ))
                      ) : (
                        customPhotos.map((photo, idx) => (
                          <div 
                            key={photo.id}
                            className="relative aspect-video rounded-2xl overflow-hidden border border-white/20 group bg-zinc-800 shadow-md"
                          >
                            <img 
                              src={photo.url} 
                              alt={photo.title} 
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent flex flex-col justify-between p-2.5">
                              <div className="flex justify-end">
                                <button
                                  onClick={(e) => handleRemovePhoto(photo.id, e)}
                                  className="p-1.5 rounded-lg bg-rose-500/80 hover:bg-rose-500 text-white transition-all shadow-md active:scale-95"
                                  title="Remover esta foto"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <div>
                                <span className="text-[9px] font-black uppercase tracking-wider text-emerald-400">Foto {idx + 1}</span>
                                <p className="text-xs font-bold text-white truncate">{photo.title}</p>
                              </div>
                            </div>
                          </div>
                        ))
                      )}

                      {/* Add Photo Card Tile */}
                      <button
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isUploading}
                        className="aspect-video rounded-2xl border-2 border-dashed border-white/20 hover:border-emerald-400/50 hover:bg-emerald-500/5 transition-all flex flex-col items-center justify-center gap-2 text-white/50 hover:text-emerald-400 group"
                      >
                        <div className="p-3 rounded-full bg-white/5 group-hover:bg-emerald-500/20 transition-colors">
                          <Plus className="w-5 h-5 text-white/70 group-hover:text-emerald-400" />
                        </div>
                        <span className="text-xs font-bold">Nova Foto</span>
                      </button>
                    </div>
                  </div>

                  {/* Informative Tip */}
                  <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-1">
                    <p className="text-xs font-bold text-white/90">Dica para fotos do treino:</p>
                    <p className="text-xs text-white/60 leading-relaxed">
                      As imagens são automaticamente otimizadas em alta resolução para a tela do tablet. Você pode enviar fotos de treinos no tatame, seminários, graduações e confraternizações da academia.
                    </p>
                  </div>
                </div>
              )}

              {/* Content: Timeout Settings Tab */}
              {configTab === 'settings' && (
                <div className="flex-1 overflow-y-auto space-y-6 pr-1">
                  <div className="space-y-3">
                    <label className="text-xs uppercase tracking-wider font-mono font-bold text-white/70">
                      Ativar protetor de tela após:
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { label: '15 Segundos', val: 15 },
                        { label: '30 Segundos (Padrão)', val: 30 },
                        { label: '1 Minuto', val: 60 },
                        { label: '2 Minutos', val: 120 },
                        { label: '5 Minutos', val: 300 },
                        { label: 'Desativado', val: 0 },
                      ].map(opt => (
                        <button
                          key={opt.val}
                          onClick={() => {
                            onUpdateTimeout(opt.val);
                            toast.success(`Tempo de descanso definido: ${opt.label}`);
                          }}
                          className={cn(
                            "p-3.5 rounded-2xl text-xs font-bold text-left transition-all border flex items-center justify-between",
                            idleTimeoutSeconds === opt.val
                              ? "bg-emerald-500 text-black border-emerald-400 shadow-lg shadow-emerald-500/20"
                              : "bg-white/5 hover:bg-white/10 text-white/80 border-white/10"
                          )}
                        >
                          <span>{opt.label}</span>
                          {idleTimeoutSeconds === opt.val && <Check className="w-4 h-4 text-black" />}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
                      <Sparkles className="w-4 h-4" />
                      <span>Detecção Inteligente com Câmera</span>
                    </div>
                    <p className="text-xs text-white/60 leading-relaxed">
                      A câmera do tablet monitora em segundo plano. Assim que qualquer aluno ou instrutor se aproximar, o protetor de tela desativa na hora e faz o check-in facial!
                    </p>
                  </div>
                </div>
              )}

              {/* Bottom Action Footer */}
              <div className="pt-2 border-t border-white/10 shrink-0 flex items-center justify-between gap-3">
                <span className="text-xs text-white/50">
                  {slides.filter(s => s.type === 'photo').length} foto(s) em exibição
                </span>
                <button
                  onClick={() => setShowConfig(false)}
                  className="px-6 py-3 rounded-2xl bg-white text-black font-bold text-xs hover:bg-white/90 transition-all shadow-xl"
                >
                  Concluir e Voltar
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

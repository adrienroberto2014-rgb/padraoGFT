import React, { useState, useEffect, useMemo } from 'react';
import { 
  RefreshCw, 
  CheckCircle2, 
  AlertCircle, 
  Camera, 
  Search, 
  X, 
  ChevronRight, 
  History,
  LogOut,
  ExternalLink,
  HelpCircle,
  Sparkles,
  Maximize,
  Minimize
} from 'lucide-react';
import { format, subMinutes, isWithinInterval, addMinutes, differenceInMinutes, isSameDay } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { logout } from '../../firebase';
import { collection, query, orderBy, limit, getDocs } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useStudents } from '../../application/hooks/useStudents';
import { useClasses } from '../../application/hooks/useClasses';
import { useSettings } from '../../application/hooks/useSettings';
import { usePlans } from '../../application/hooks/usePlans';
import { useCheckIn } from '../../application/hooks/useCheckIn';
import { useTabletCheckIn } from '../../application/hooks/useTabletCheckIn';
import { useNetworkStatus } from '../../application/hooks/useNetworkStatus';
import { OfflineStorageService } from '../../services/offlineStorageService';
import { Logo } from '../ui/Logo';
import { OfflineStatusBanner } from '../ui/OfflineStatusBanner';
import { TabletScreensaver } from './TabletScreensaver';
import { cn, getSafeClassDate } from '../../utils/formatters';
import { motion, AnimatePresence } from 'motion/react';
import toast from 'react-hot-toast';
import { getFaceDescriptor, loadModels, createFaceMatcher } from '../../services/faceRecognitionService';
import * as faceapi from 'face-api.js';

const formatSafeTime = (timeVal: any, fallback: string = '--:--', pattern: string = 'HH:mm'): string => {
  if (!timeVal) return fallback;
  try {
    if (typeof timeVal === 'string') {
      const trimmed = timeVal.trim();
      if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(trimmed)) {
        return pattern === 'HH:mm:ss' ? (trimmed.length === 5 ? `${trimmed}:00` : trimmed) : trimmed.substring(0, 5);
      }
      const d = new Date(timeVal);
      if (!isNaN(d.getTime())) return format(d, pattern);
      return trimmed || fallback;
    }
    if (timeVal instanceof Date) {
      return !isNaN(timeVal.getTime()) ? format(timeVal, pattern) : fallback;
    }
    if (timeVal?.toDate && typeof timeVal.toDate === 'function') {
      const d = timeVal.toDate();
      return !isNaN(d.getTime()) ? format(d, pattern) : fallback;
    }
    if (typeof timeVal?.seconds === 'number') {
      const d = new Date(timeVal.seconds * 1000);
      return !isNaN(d.getTime()) ? format(d, pattern) : fallback;
    }
    const d = new Date(timeVal);
    return !isNaN(d.getTime()) ? format(d, pattern) : fallback;
  } catch {
    return fallback;
  }
};

export const CheckInTabletView = () => {
  const { isCheckInTablet, isAdmin, tenantId, tenantDb, gymInfo, loading: authLoading } = useAuth();
  const { students, loading: studentsLoading } = useStudents(true, isAdmin || isCheckInTablet);
  const { classes, loading: classesLoading } = useClasses(true);
  const { settings, updateSettings } = useSettings();
  const { plans } = usePlans();
  // Disable continuous onSnapshot listener on checkins to prevent 50,000+ quota reads/day on the tablet
  const { registerCheckIn } = useCheckIn(false);
  const { isOnline, pendingCount, isSyncing, syncNow, isQuotaPaused, triggerDebouncedSync } = useNetworkStatus();

  const { 
    getTodayPortuguese, 
    findOverlappingClasses, 
    getAutoMatchedClasses,
    processCheckIn, 
    validateGympassToken,
    validateGympassById 
  } = useTabletCheckIn(classes, students, registerCheckIn);

  const [searchTerm, setSearchTerm] = useState("");
  const [status, setStatus] = useState<{ type: 'success' | 'error' | null, message: string }>({ type: null, message: "" });
  const [mode, setMode] = useState<'selection' | 'manual' | 'facial' | 'gympass'>('facial');
  const [recentCheckIns, setRecentCheckIns] = useState<any[]>([]);
  const [sessionCheckIns, setSessionCheckIns] = useState<any[]>([]);
  const [initialCheckIns, setInitialCheckIns] = useState<any[]>([]);
  const [isModelsLoading, setIsModelsLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [isClassModalOpen, setIsClassModalOpen] = useState(false);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [pendingStudent, setPendingStudent] = useState<any>(null);
  const [isCheckingIn, setIsCheckingIn] = useState(false);
  const [gympassToken, setGympassToken] = useState("");
  const [isValidatingGympass, setIsValidatingGympass] = useState(false);
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const activeStreamRef = React.useRef<MediaStream | null>(null);
  const facialSessionRef = React.useRef<number>(0);
  const faceMatcherRef = React.useRef<faceapi.FaceMatcher | null>(null);
  const detectionTimeoutRef = React.useRef<any>(null);
  const lastCheckedInWithFacialRef = React.useRef<Record<string, number>>({});
  const consecutiveMatchesRef = React.useRef<{ studentId: string; count: number }>({ studentId: '', count: 0 });
  const isProcessingFacialRef = React.useRef(false);
  const isClassModalOpenRef = React.useRef(false);
  const studentsRef = React.useRef(students);
  const modeRef = React.useRef(mode);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Idle / Screensaver State
  const [isIdle, setIsIdle] = useState(false);
  const [idleTimeoutSeconds, setIdleTimeoutSeconds] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('tablet_idle_timeout');
      return saved !== null ? Number(saved) : 30; // default 30 seconds
    } catch {
      return 30;
    }
  });
  const lastActivityRef = React.useRef<number>(Date.now());
  const isIdleRef = React.useRef<boolean>(false);

  useEffect(() => {
    isIdleRef.current = isIdle;
  }, [isIdle]);

  const handleUpdateTimeout = (seconds: number) => {
    setIdleTimeoutSeconds(seconds);
    try {
      localStorage.setItem('tablet_idle_timeout', String(seconds));
    } catch (e) {
      console.warn("Could not save idle timeout:", e);
    }
  };

  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch (e) {
      console.warn("Fullscreen request error:", e);
    }
  };
  const handleSaveTrainingPhotos = async (photos: any[]) => {
    try {
      if (updateSettings) {
        await updateSettings({ trainingPhotos: photos });
      }
    } catch (e) {
      console.warn("Could not save training photos to settings:", e);
    }
  };

  // Activity listeners to wake up or postpone screensaver
  useEffect(() => {
    const handleActivity = () => {
      lastActivityRef.current = Date.now();
      if (isIdleRef.current) {
        setIsIdle(false);
      }
    };

    window.addEventListener('pointerdown', handleActivity);
    window.addEventListener('touchstart', handleActivity);
    window.addEventListener('keydown', handleActivity);
    window.addEventListener('mousemove', handleActivity);

    return () => {
      window.removeEventListener('pointerdown', handleActivity);
      window.removeEventListener('touchstart', handleActivity);
      window.removeEventListener('keydown', handleActivity);
      window.removeEventListener('mousemove', handleActivity);
    };
  }, []);

  // Idle timer check: enters idle screensaver after timeout of inactivity
  useEffect(() => {
    if (idleTimeoutSeconds <= 0) {
      if (isIdle) setIsIdle(false);
      return;
    }

    const interval = setInterval(() => {
      const elapsed = Date.now() - lastActivityRef.current;
      if (
        !isIdleRef.current &&
        elapsed >= idleTimeoutSeconds * 1000 &&
        !isClassModalOpenRef.current &&
        !isProcessingFacialRef.current
      ) {
        // Automatically ensure mode is facial so the camera remains active to detect students in front of the tablet
        if (mode !== 'facial') {
          setMode('facial');
        }
        setIsIdle(true);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [idleTimeoutSeconds, mode, isIdle]);

  useEffect(() => {
    studentsRef.current = students;
  }, [students]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    isClassModalOpenRef.current = isClassModalOpen;
    if (!isClassModalOpen && mode === 'facial') {
      setTimeout(() => {
        isProcessingFacialRef.current = false;
      }, 500);
    }
  }, [isClassModalOpen, mode]);

  useEffect(() => {
    if (isClassModalOpen) {
      const timer = setTimeout(() => {
        setIsClassModalOpen(false);
        setPendingStudent(null);
        setSelectedClassIds([]);
      }, 10000); // 10 seconds auto-close
      return () => clearTimeout(timer);
    }
  }, [isClassModalOpen, selectedClassIds]);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // 1. One-time initial fetch of recent check-ins on mount (avoids continuous onSnapshot read costs)
  useEffect(() => {
    if (!tenantDb) return;
    let isMounted = true;
    const fetchRecentOnce = async () => {
      try {
        const q = query(collection(tenantDb, 'checkins'), orderBy('time', 'desc'), limit(5));
        const snap = await getDocs(q);
        if (isMounted) {
          const docs = snap.docs.map(d => ({
            id: d.id,
            studentName: d.data().studentName,
            className: d.data().className,
            time: d.data().time,
            isOfflineQueued: false
          }));
          setInitialCheckIns(docs);
        }
      } catch (err) {
        console.warn("Could not fetch recent checkins on mount:", err);
      }
    };
    fetchRecentOnce();
    return () => { isMounted = false; };
  }, [tenantDb]);

  // 2. Combine offline queue, current session check-ins, and initial fetched records
  useEffect(() => {
    const activeTenantId = tenantId || 'default_gym';
    const queuedItems = OfflineStorageService.getPendingCheckIns(activeTenantId);

    const queuedFormatted = queuedItems.map(q => ({
      id: q.localId,
      studentName: q.studentName,
      className: q.className,
      time: new Date(q.timestamp),
      isOfflineQueued: true
    }));

    const sessionFormatted = sessionCheckIns.map(s => ({
      ...s,
      isOfflineQueued: s.isOfflineQueued ?? false
    }));

    const cloudFormatted = (initialCheckIns || [])
      .filter(ci => ci.time)
      .map(ci => ({
        id: ci.id,
        studentName: ci.studentName,
        className: ci.className,
        time: ci.time,
        isOfflineQueued: false
      }));

    // Deduplicate: If an item is both in queue/session and cloud, prefer queue/session
    const combined = [...queuedFormatted, ...sessionFormatted, ...cloudFormatted];
    const unique = new Map<string, any>();
    combined.forEach(item => {
      const timeVal = item.time?.toDate ? item.time.toDate().getTime() : new Date(item.time || 0).getTime();
      const key = `${item.studentName}_${item.className}_${Math.floor(timeVal / (5 * 60 * 1000))}`;
      if (!unique.has(key)) {
        unique.set(key, item);
      }
    });

    const sorted = Array.from(unique.values()).sort((a, b) => {
      const bTime = b.time?.toDate ? b.time.toDate().getTime() : new Date(b.time || 0).getTime();
      const aTime = a.time?.toDate ? a.time.toDate().getTime() : new Date(a.time || 0).getTime();
      return bTime - aTime;
    }).slice(0, 5);

    setRecentCheckIns(sorted);
  }, [sessionCheckIns, initialCheckIns, pendingCount, tenantId]);

  // Build or refresh FaceMatcher reactively whenever students load/change without interrupting the camera
  useEffect(() => {
    const activeStudents = (students || []).filter((s: any) => s.status === 'Active');
    const studentsWithFace = activeStudents.filter((s: any) => s.faceDescriptor);

    if (studentsWithFace.length === 0) {
      faceMatcherRef.current = null;
      return;
    }

    const labeledDescriptors = studentsWithFace.map((s: any) => {
      try {
        let descriptorArray: any;
        if (typeof s.faceDescriptor === 'string') {
          descriptorArray = JSON.parse(s.faceDescriptor);
        } else {
          descriptorArray = Array.isArray(s.faceDescriptor)
            ? s.faceDescriptor
            : Object.values(s.faceDescriptor);
        }

        const cleanDescriptor = (Array.isArray(descriptorArray) ? descriptorArray : [])
          .map((v: any) => Number(v))
          .filter((v: number) => !isNaN(v));

        if (cleanDescriptor.length !== 128) return null;
        return new faceapi.LabeledFaceDescriptors(s.id, [new Float32Array(cleanDescriptor)]);
      } catch {
        return null;
      }
    }).filter((d): d is faceapi.LabeledFaceDescriptors => d !== null);

    faceMatcherRef.current = labeledDescriptors.length > 0
      ? createFaceMatcher(labeledDescriptors)
      : null;
  }, [students]);

  useEffect(() => {
    if (mode === 'facial') {
      startFacialRecognition();
    } else {
      stopFacialRecognition();
    }
    return () => stopFacialRecognition();
  }, [mode]);

  const stopCameraStream = () => {
    if (activeStreamRef.current) {
      activeStreamRef.current.getTracks().forEach(track => {
        try { track.stop(); } catch {}
      });
      activeStreamRef.current = null;
    }
    if (videoRef.current?.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(track => {
        try { track.stop(); } catch {}
      });
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  };

  const requestTabletCamera = async (): Promise<MediaStream> => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const insecureErr: any = new Error('Acesso à câmera indisponível neste navegador ou conexão não segura (HTTPS obrigatório).');
      insecureErr.name = 'InsecureContextError';
      throw insecureErr;
    }

    // Progressive fallback chain optimized for Android/iOS tablets (portrait & landscape)
    const constraintsList: MediaStreamConstraints[] = [
      { video: { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
      { video: { facingMode: 'user' }, audio: false },
      { video: true, audio: false }
    ];

    let lastError: any = null;
    for (const constraints of constraintsList) {
      try {
        return await navigator.mediaDevices.getUserMedia(constraints);
      } catch (err: any) {
        lastError = err;
        // Stop retrying if user explicitly denied permission or camera hardware is missing
        if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
          throw err;
        }
        console.warn('Camera constraint fallback:', constraints, err?.name || err?.message);
      }
    }
    throw lastError || new Error('Não foi possível acessar a câmera.');
  };

  const startFacialRecognition = async () => {
    const sessionId = ++facialSessionRef.current;
    stopCameraStream();
    if (detectionTimeoutRef.current) {
      clearTimeout(detectionTimeoutRef.current);
      detectionTimeoutRef.current = null;
    }

    try {
      setCameraError(null);
      setIsModelsLoading(true);
      setLoadingStep("Iniciando câmera...");

      // 1. Open camera immediately and attach to video element so the feed appears right away
      const stream = await requestTabletCamera();

      // If stopped/unmounted while getUserMedia was awaiting, release hardware immediately!
      if (facialSessionRef.current !== sessionId || modeRef.current !== 'facial') {
        stream.getTracks().forEach(track => track.stop());
        return;
      }

      activeStreamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.setAttribute('playsinline', 'true');
        videoRef.current.muted = true;
        try {
          await Promise.race([
            videoRef.current.play(),
            new Promise((_, reject) => setTimeout(() => reject(new Error("Video play timeout")), 4000))
          ]);
        } catch (playError) {
          console.warn("Video autoplay warning (will retry on metadata):", playError);
        }
      }
      setCameraReady(true);

      // 2. Load AI models while camera video is already live on screen
      setLoadingStep("Carregando Inteligência Artificial...");
      try {
        await loadModels();
      } catch (modelError) {
        console.error("Failed to load AI models:", modelError);
        toast.error("Erro ao carregar inteligência artificial. Verifique sua conexão.");
        if (facialSessionRef.current === sessionId) {
          setIsModelsLoading(false);
          setLoadingStep("");
          setCameraError("Falha ao carregar os modelos de IA facial. Verifique a conexão de internet do tablet.");
        }
        return;
      }

      if (facialSessionRef.current !== sessionId || modeRef.current !== 'facial') {
        return;
      }

      setIsModelsLoading(false);
      setLoadingStep("");

      // 3. Sequential detection loop (prevents overlapping TensorFlow calls on tablet CPUs)
      isProcessingFacialRef.current = false;

      const runDetectionCycle = async () => {
        if (facialSessionRef.current !== sessionId || modeRef.current !== 'facial') {
          return;
        }

        const videoEl = videoRef.current;
        if (
          videoEl &&
          videoEl.readyState >= 2 &&
          videoEl.videoWidth > 0 &&
          !isProcessingFacialRef.current &&
          !isClassModalOpenRef.current
        ) {
          try {
            setIsScanning(true);
            const detection = await getFaceDescriptor(videoEl);

            if (facialSessionRef.current !== sessionId || modeRef.current !== 'facial') {
              return;
            }

            if (detection && detection.descriptor) {
              // Any person appeared in front of the tablet camera: wake up screensaver automatically!
              lastActivityRef.current = Date.now();
              if (isIdleRef.current) {
                setIsIdle(false);
              }

              if (faceMatcherRef.current && detection.descriptor.length === 128) {
                const bestMatch = faceMatcherRef.current.findBestMatch(detection.descriptor);

                const isHighConfidence = bestMatch.label !== 'unknown' && bestMatch.distance < 0.38;
                const isMediumConfidence = bestMatch.label !== 'unknown' && bestMatch.distance < 0.44;

                if (isHighConfidence || isMediumConfidence) {
                  const student = studentsRef.current.find(s => s.id === bestMatch.label);
                  if (student) {
                    if (!isHighConfidence) {
                      if (consecutiveMatchesRef.current.studentId === student.id) {
                        consecutiveMatchesRef.current.count += 1;
                      } else {
                        consecutiveMatchesRef.current = { studentId: student.id, count: 1 };
                        detectionTimeoutRef.current = setTimeout(runDetectionCycle, 450);
                        return;
                      }

                      if (consecutiveMatchesRef.current.count < 2) {
                        detectionTimeoutRef.current = setTimeout(runDetectionCycle, 450);
                        return;
                      }
                    }

                    consecutiveMatchesRef.current = { studentId: '', count: 0 };

                    const nowMs = Date.now();
                    const lastCheckMs = lastCheckedInWithFacialRef.current[student.id] || 0;
                    if (nowMs - lastCheckMs < 10000) {
                      setIsScanning(false);
                      detectionTimeoutRef.current = setTimeout(runDetectionCycle, 550);
                      return;
                    }

                    isProcessingFacialRef.current = true;
                    lastCheckedInWithFacialRef.current[student.id] = nowMs;
                    setIsScanning(false);

                    if (student.gympassId) {
                      try {
                        toast.loading("Validando Wellhub (Gympass)...", { id: 'gympass-auto' });
                        const data = await validateGympassById(student.gympassId);

                        if (data.valid) {
                          toast.success("Check-in Wellhub detectado!", { id: 'gympass-auto' });
                          await handleCheckIn(student, undefined, true);
                        } else {
                          toast.error("Check-in não encontrado no App Wellhub. Faça o check-in no celular primeiro.", { id: 'gympass-auto', duration: 5000 });
                          isProcessingFacialRef.current = false;
                        }
                      } catch {
                        toast.error("Erro ao validar Gympass.", { id: 'gympass-auto' });
                        isProcessingFacialRef.current = false;
                      }
                    } else {
                      await handleCheckIn(student);
                    }

                    if (facialSessionRef.current === sessionId && modeRef.current === 'facial') {
                      detectionTimeoutRef.current = setTimeout(runDetectionCycle, 700);
                    }
                    return;
                  }
                } else {
                  consecutiveMatchesRef.current = { studentId: '', count: 0 };
                }
              }
            } else {
              consecutiveMatchesRef.current = { studentId: '', count: 0 };
            }
          } catch (e) {
            console.error("Detection loop error:", e);
          } finally {
            setTimeout(() => setIsScanning(false), 180);
          }
        }

        if (facialSessionRef.current === sessionId && modeRef.current === 'facial') {
          detectionTimeoutRef.current = setTimeout(runDetectionCycle, 500);
        }
      };

      detectionTimeoutRef.current = setTimeout(runDetectionCycle, 350);
    } catch (error: any) {
      if (facialSessionRef.current !== sessionId) return;
      console.error("Facial recognition error:", error);
      const errorMessage = error?.message || String(error);

      if (errorMessage.includes("Permission denied") || errorMessage.includes("NotAllowedError") || error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError") {
        toast.error("Acesso à câmera negado.");
        setCameraError("Câmera bloqueada nas permissões do navegador. Toque no ícone de cadeado ao lado do endereço e permita o acesso à Câmera.");
      } else if (error?.name === "NotFoundError" || error?.name === "DevicesNotFoundError") {
        toast.error("Nenhuma câmera encontrada neste dispositivo.");
        setCameraError("Nenhuma câmera detectada neste tablet. Verifique se a câmera frontal está habilitada.");
      } else if (error?.name === "NotReadableError" || error?.name === "TrackStartError") {
        toast.error("Câmera em uso por outro aplicativo.");
        setCameraError("A câmera está ocupada por outro aplicativo ou aba. Feche outros apps que usam a câmera e toque em Tentar Novamente.");
      } else if (error?.name === "InsecureContextError") {
        toast.error("Conexão segura (HTTPS) necessária para câmera.");
        setCameraError(errorMessage);
      } else {
        toast.error(`Erro ao iniciar câmera: ${errorMessage}`);
        setCameraError(`Não foi possível iniciar a câmera (${error?.name || 'Erro'}): ${errorMessage}`);
      }

      setCameraReady(false);
      setIsModelsLoading(false);
      setLoadingStep("");
    }
  };

  const stopFacialRecognition = () => {
    facialSessionRef.current += 1;
    if (detectionTimeoutRef.current) {
      clearTimeout(detectionTimeoutRef.current);
      detectionTimeoutRef.current = null;
    }
    stopCameraStream();
  };

  const activeAndUpcomingClasses = useMemo(() => {
    const now = currentTime;
    const today = getTodayPortuguese();
    
    console.log("Filtering classes for today:", today, "Total classes:", classes.length);
    
    const filtered = classes.filter((cls: any) => {
      try {
        // If the class has a specific date, check if it's today
        if (cls.date) {
          const classDate = getSafeClassDate(cls.date);
          if (isNaN(classDate.getTime()) || !isSameDay(classDate, now)) return false;
        } else {
          // Fallback for old classes without date field
          if (cls.isRecurring && cls.weekOffset !== 0) return false;
          const match = cls.dayOfWeek === today || (cls.daysOfWeek && cls.daysOfWeek.includes(today));
          if (!match) return false;
        }
        return true;
      } catch {
        return false;
      }
    });

    // Deduplicate by title + startTime + endTime
    const uniqueClasses = new Map();
    filtered.forEach((cls: any) => {
      const timeStr = formatSafeTime(cls.startTime, '');
      const endTimeStr = formatSafeTime(cls.endTime, '');
      const key = `${cls.title || cls.name}-${timeStr}-${endTimeStr}`;
      
      if (!uniqueClasses.has(key)) {
        uniqueClasses.set(key, cls);
      }
    });

    const result = Array.from(uniqueClasses.values()).sort((a, b) => {
      const timeA = formatSafeTime(a.startTime, '');
      const timeB = formatSafeTime(b.startTime, '');
      return timeA.localeCompare(timeB);
    });

    return result;
  }, [classes, currentTime]);

  const getClassStatus = (cls: any) => {
    try {
      const now = currentTime instanceof Date ? currentTime : new Date();
      let start: Date | null = null;
      let end: Date | null = null;

      if (typeof cls.startTime === 'string' && typeof cls.endTime === 'string') {
        const [startH, startM] = cls.startTime.split(':').map(Number);
        const [endH, endM] = cls.endTime.split(':').map(Number);
        if (!isNaN(startH) && !isNaN(startM)) {
          start = new Date(now);
          start.setHours(startH, startM, 0, 0);
        }
        if (!isNaN(endH) && !isNaN(endM)) {
          end = new Date(now);
          end.setHours(endH, endM, 0, 0);
        }
      } else if (cls.startTime && cls.endTime) {
        const s = cls.startTime?.toDate ? cls.startTime.toDate() : new Date(cls.startTime);
        const e = cls.endTime?.toDate ? cls.endTime.toDate() : new Date(cls.endTime);
        if (!isNaN(s.getTime())) start = s;
        if (!isNaN(e.getTime())) end = e;
      }

      if (!start || !end || isNaN(start.getTime()) || isNaN(end.getTime())) {
        return { label: 'Horário Indefinido', color: 'text-gray-500' };
      }

      if (now < start) {
        const diff = differenceInMinutes(start, now);
        if (diff > 60) {
          return { label: `Hoje às ${formatSafeTime(start)}`, color: 'text-gray-400' };
        }
        return { label: `Começa em ${diff} min`, color: 'text-blue-400' };
      } else if (now <= end) {
        const diff = differenceInMinutes(end, now);
        return { label: `Em andamento (${diff} min restantes)`, color: 'text-emerald-400' };
      }
      return { label: 'Finalizada', color: 'text-gray-500' };
    } catch {
      return { label: 'Finalizada', color: 'text-gray-500' };
    }
  };

  const nextClass = useMemo(() => {
    return activeAndUpcomingClasses.find(c => {
      const st = getClassStatus(c);
      return st.label.includes('Começa') || st.label.includes('Hoje às');
    });
  }, [activeAndUpcomingClasses, currentTime]);

  const currentClass = useMemo(() => {
    return activeAndUpcomingClasses.find(c => {
      const st = getClassStatus(c);
      return st.label.includes('Em andamento');
    });
  }, [activeAndUpcomingClasses, currentTime]);

  const handleGympassValidation = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!gympassToken || gympassToken.length < 5) {
      toast.error("Por favor, insira um token válido.");
      return;
    }

    setIsValidatingGympass(true);
    try {
      const data = await validateGympassToken(gympassToken);

      if (data.valid) {
        const localStudent = students.find(s => s.gympassId === data.student.id);
        if (localStudent) {
          toast.success(`Aluno identificado: ${localStudent.name}`);
          handleCheckIn(localStudent, undefined, true);
        } else {
          setStatus({ 
            type: 'error', 
            message: `Gympass ID (${data.student.id}) não vinculado a nenhum aluno local.` 
          });
          toast.error("ID Gympass não vinculado.");
        }
      } else {
        setStatus({ type: 'error', message: data.message || "Token Wellhub inválido ou expirado." });
      }
    } catch (error: any) {
      setStatus({ type: 'error', message: error.message });
      toast.error(error.message);
    } finally {
      setIsValidatingGympass(false);
      setGympassToken("");
    }
  };

  const handleCheckIn = async (student: any, targetClasses?: any[], fromGympass: boolean = false) => {
    const studentToProcess = student || pendingStudent;
    if (!studentToProcess) {
      isProcessingFacialRef.current = false;
      return;
    }

    if (!targetClasses || targetClasses.length === 0) {
      const matchResult = getAutoMatchedClasses(studentToProcess, plans);

      if (matchResult.status === 'no_classes_open') {
        const todayList = (matchResult as any).todayClasses || [];
        if (todayList.length > 0) {
          const sorted = [...todayList].sort((a: any, b: any) => {
            const timeA = typeof a.startTime === 'string' ? a.startTime : '';
            const timeB = typeof b.startTime === 'string' ? b.startTime : '';
            return timeA.localeCompare(timeB);
          });
          const next = sorted[0];
          const timeStr = typeof next.startTime === 'string' ? next.startTime : '';
          const msg = `Check-in fechado. Próxima aula: ${next.title || next.name || 'Aula'}${timeStr ? ` às ${timeStr}` : ''} (abre 30min antes).`;
          setStatus({ type: 'error', message: msg });
          toast.error(msg, { duration: 5000 });
        } else {
          const msg = "Nenhuma aula cadastrada para hoje na grade de horários.";
          setStatus({ type: 'error', message: msg });
          toast.error(msg, { duration: 5000 });
        }
        setTimeout(() => setStatus({ type: null, message: "" }), 6000);
        setTimeout(() => {
          isProcessingFacialRef.current = false;
        }, 3000);
        return;
      }

      if (matchResult.status === 'already_checked_in') {
        setStatus({ type: 'success', message: `Check-in já realizado para ${studentToProcess.name}` });
        setTimeout(() => setStatus({ type: null, message: "" }), 5000);
        setTimeout(() => {
          isProcessingFacialRef.current = false;
        }, 5000);
        return;
      }

      if (matchResult.status === 'single_match') {
        // Automatic direct check-in with 0 taps!
        targetClasses = matchResult.targetClasses;
      } else if (matchResult.status === 'multiple_matches') {
        // Option C: Multiple simultaneous classes for different modalities (e.g. Jiu-Jitsu and Muay Thai at the same time)
        setPendingStudent(studentToProcess);
        setSelectedClassIds([]);
        setIsClassModalOpen(true);
        return;
      }
    }

    let isAlreadyPresent = false;
    try {
      setIsCheckingIn(true);
      const result = await processCheckIn(studentToProcess, targetClasses!, fromGympass);

      if (result.successCount > 0) {
        const classNames = targetClasses!.map((c: any) => `${c.title || c.name || 'Aula'}${c.startTime ? ` (${typeof c.startTime === 'string' ? c.startTime : 'Hoje'})` : ''}`).join(', ');
        
        // Add to local session check-ins so tablet shows it immediately without needing a Firestore read listener
        const sessionItems = targetClasses!.map((c: any) => ({
          id: `session_${Date.now()}_${c.id}`,
          studentName: studentToProcess.name,
          className: c.title || c.name || 'Aula',
          time: new Date(),
          isOfflineQueued: Boolean((result as any).offlineCount && (result as any).offlineCount > 0)
        }));
        setSessionCheckIns(prev => [...sessionItems, ...prev].slice(0, 10));

        // Schedule debounced batch sync (atomic batch commit to Firestore in 2.5s)
        triggerDebouncedSync(2500);

        if ((result as any).offlineCount && (result as any).offlineCount > 0) {
          setStatus({ 
            type: 'success', 
            message: `Check-in salvo offline: ${studentToProcess.name} • ${classNames} (Sincronização pendente)` 
          });
          toast.success(`Check-in registrado offline: ${classNames}`, { icon: '📡' });
        } else {
          setStatus({ 
            type: 'success', 
            message: `Check-in confirmado: ${studentToProcess.name} • ${classNames}` 
          });
          toast.success(`Check-in realizado: ${classNames}`);
        }
      } else if (result.alreadyPresentCount > 0) {
        isAlreadyPresent = true;
        setStatus({ type: 'success', message: `Check-in já realizado para ${studentToProcess.name}` });
      } else {
        setStatus({ type: 'error', message: "Nenhuma aula compatível encontrada no momento." });
      }
    } catch (error) {
      toast.error("Erro ao realizar check-in.");
    } finally {
      setIsCheckingIn(false);
      setSearchTerm("");
      
      // If we are in facial mode, stay in facial mode to keep the camera active!
      if (mode !== 'facial') {
        setMode('selection');
      }
      
      setPendingStudent(null);
      setIsClassModalOpen(false);
      setTimeout(() => setStatus({ type: null, message: "" }), 5000);
      
      // Wait before allowing the same frame to scan a new face.
      // If the student already checked in, wait 5 seconds as requested; otherwise 2.5 seconds.
      setTimeout(() => {
        isProcessingFacialRef.current = false;
      }, isAlreadyPresent ? 5000 : 2500);
    }
  };

  const filteredStudents = useMemo(() => {
    if (!searchTerm || searchTerm.length < 2) return [];
    return students.filter((s: any) => 
      s.status === 'Active' && 
      (
        s.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
        (s.email && s.email.toLowerCase().includes(searchTerm.toLowerCase()))
      )
    ).slice(0, 5);
  }, [students, searchTerm]);

  return (
    <div className="min-h-screen bg-black flex flex-col items-center justify-center p-6 sm:p-12 relative overflow-hidden">
      <div className="absolute top-6 left-6 z-50">
        <button 
          onClick={logout}
          className="p-2 bg-white/5 hover:bg-white/10 text-white/20 hover:text-rose-500 rounded-xl transition-all border border-white/10 shadow-xl backdrop-blur-sm"
          title="Sair do Modo Tablet"
        >
          <LogOut className="w-5 h-5" />
        </button>
      </div>

      <div className="absolute top-6 right-6 z-50 flex items-center gap-3">
        <OfflineStatusBanner compact />
        <button 
          onClick={toggleFullscreen}
          className="px-3 py-2 bg-white/5 hover:bg-white/10 text-white/60 hover:text-white rounded-xl transition-all border border-white/10 flex items-center gap-1.5 text-xs font-medium cursor-pointer"
          title={isFullscreen ? "Sair da Tela Cheia" : "Modo Tela Cheia (Ocultar barras e guias do navegador)"}
        >
          {isFullscreen ? <Minimize className="w-4 h-4 text-amber-400" /> : <Maximize className="w-4 h-4 text-blue-400" />}
          <span className="hidden sm:inline">{isFullscreen ? "Sair Tela Cheia" : "Tela Cheia"}</span>
        </button>
        <button 
          onClick={() => setIsIdle(true)}
          className="px-3 py-2 bg-white/5 hover:bg-white/10 text-white/50 hover:text-emerald-400 rounded-xl transition-all border border-white/10 flex items-center gap-2 text-xs font-medium"
          title="Ativar Protetor de Tela (Fotos do Treino e Logo GFTeam)"
        >
          <Sparkles className="w-4 h-4 text-emerald-400" />
          <span className="hidden sm:inline">Protetor</span>
        </button>
        <button 
          onClick={() => window.location.reload()}
          className="p-2 bg-white/5 hover:bg-white/10 text-white/40 hover:text-white rounded-xl transition-all border border-white/10"
          title="Recarregar Sistema"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      <div className="absolute inset-0 overflow-hidden pointer-events-none opacity-20">
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-emerald-500 rounded-full blur-[120px]" />
        <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-blue-500 rounded-full blur-[120px]" />
      </div>

      <div className="w-full max-w-2xl space-y-10 relative z-10">
        <div className="text-center space-y-6">
          <div className="relative inline-block group">
            <div className="w-48 h-24 bg-white rounded-[28px] flex items-center justify-center shadow-2xl shadow-black/20 overflow-hidden p-4">
              <Logo size="lg" className="w-full h-full" settings={settings} />
            </div>
          </div>
          <div className="space-y-2">
            <h1 className="text-4xl font-serif font-bold text-white italic tracking-tighter leading-none">
              Gfteam <span className="text-gray-400 font-light not-italic">Limeira</span>
            </h1>
            <div className="text-emerald-500 font-mono text-xl font-bold tracking-widest">
              {formatSafeTime(currentTime, '--:--:--', 'HH:mm:ss')}
            </div>
            {pendingCount > 0 && (
              <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-bold animate-in fade-in">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                <span>{pendingCount} {pendingCount === 1 ? 'check-in na fila offline' : 'check-ins na fila offline'}</span>
                {isOnline && !isQuotaPaused && (
                  <button 
                    onClick={() => syncNow()}
                    disabled={isSyncing}
                    className="ml-1 p-0.5 hover:bg-amber-500/20 rounded transition-colors text-amber-300"
                    title="Sincronizar fila agora"
                  >
                    <RefreshCw className={cn("w-3 h-3", isSyncing && "animate-spin")} />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <AnimatePresence>
          {status.type && (
            <motion.div 
              initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }}
              className={cn(
                "p-6 rounded-3xl border flex items-center gap-4 shadow-2xl",
                status.type === 'success' ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400" : "bg-rose-500/10 border-rose-500/20 text-rose-400"
              )}
            >
              {status.type === 'success' ? <CheckCircle2 className="w-8 h-8" /> : <AlertCircle className="w-8 h-8" />}
              <p className="text-lg font-bold">{status.message}</p>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="space-y-6">
          {(authLoading || studentsLoading || classesLoading) && (
            <div className="flex flex-col items-center justify-center py-12 gap-4">
              <RefreshCw className="w-12 h-12 text-emerald-500 animate-spin" />
              <p className="text-gray-400 font-medium animate-pulse uppercase tracking-[0.2em] text-xs">Sincronizando dados...</p>
            </div>
          )}

          {!authLoading && !studentsLoading && !classesLoading && activeAndUpcomingClasses.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {activeAndUpcomingClasses.map((cls: any) => {
                const status = getClassStatus(cls);
                return (
                  <div key={`class-${cls.id}`} className="p-4 bg-white/5 border border-white/10 rounded-2xl flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase tracking-widest text-gray-500">
                        {formatSafeTime(cls.startTime)}
                      </span>
                      <span className={cn("text-[10px] font-bold uppercase", status.color)}>
                        {status.label}
                      </span>
                    </div>
                    <h4 className="text-white font-bold truncate uppercase italic">{cls.title || cls.name}</h4>
                  </div>
                );
              })}
            </div>
          )}

          {!authLoading && !studentsLoading && !classesLoading && classes.length > 0 && activeAndUpcomingClasses.length === 0 && (
            <div className="p-6 bg-blue-500/10 border border-blue-500/20 rounded-3xl text-blue-400 flex items-center gap-4">
              <AlertCircle className="w-8 h-8" />
              <p className="font-bold">Não há aulas agendadas para hoje ({getTodayPortuguese()}). Total de {classes.length} aulas cadastradas.</p>
            </div>
          )}

          {!authLoading && !studentsLoading && !classesLoading && classes.length === 0 && (
            <div className="p-6 bg-amber-500/10 border border-amber-500/20 rounded-3xl text-amber-400 flex items-center gap-4">
              <AlertCircle className="w-8 h-8" />
              <p className="font-bold">Aviso: Nenhuma aula cadastrada no sistema para o tenant {tenantId}. O check-in não funcionará sem aulas.</p>
            </div>
          )}

          {mode === 'selection' && (
            <div className="flex flex-col gap-6">
              <div className={cn(
                "grid grid-cols-1 gap-6", 
                isAdmin ? "sm:grid-cols-3" : "sm:grid-cols-1 max-w-sm mx-auto w-full"
              )}>
                <button 
                  onClick={() => setMode('facial')}
                  className="group p-8 bg-white/5 hover:bg-white/10 border border-white/10 rounded-[32px] transition-all text-center space-y-4 shadow-xl"
                >
                  <div className="w-16 h-16 bg-emerald-500/20 rounded-2xl flex items-center justify-center mx-auto transition-transform group-hover:scale-110">
                    <Camera className="w-8 h-8 text-emerald-500" />
                  </div>
                  <h3 className="text-sm font-bold text-white uppercase tracking-widest">Biometria Facial</h3>
                </button>

                {isAdmin && (
                  <button 
                    onClick={() => setMode('gympass')}
                    className="group p-8 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/20 rounded-[32px] transition-all text-center space-y-4"
                  >
                    <div className="w-16 h-16 bg-emerald-400 rounded-2xl flex items-center justify-center mx-auto transition-transform group-hover:scale-110 shadow-[0_0_20px_rgba(52,211,153,0.3)]">
                      <img src="https://images.ctfassets.net/8u9z6yovhbmv/7L8f9XyB8I0yM6aKEM0KmA/807e3e4a2d39803131c93a8d1e4eb4d0/Gympass_Logo.png" className="w-10 h-10 object-contain brightness-0" alt="Gympass" />
                    </div>
                    <h3 className="text-sm font-bold text-white uppercase tracking-widest">Check-in Wellhub</h3>
                  </button>
                )}

                {isAdmin && (
                  <button 
                    onClick={() => setMode('manual')}
                    className="group p-8 bg-white/5 hover:bg-white/10 border border-white/10 rounded-[32px] transition-all text-center space-y-4"
                  >
                    <div className="w-16 h-16 bg-gray-500/20 rounded-2xl flex items-center justify-center mx-auto transition-transform group-hover:scale-110">
                      <Search className="w-8 h-8 text-gray-400" />
                    </div>
                    <h3 className="text-sm font-bold text-white uppercase tracking-widest">Busca Manual</h3>
                  </button>
                )}
              </div>

              {/* Recent Check-ins List (No Photos) */}
              {recentCheckIns.length > 0 && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-gray-400 px-2">
                    <History className="w-4 h-4" />
                    <span className="text-[10px] font-black uppercase tracking-[0.2em]">Check-ins Recentes</span>
                  </div>
                  <div className="bg-white/5 border border-white/10 rounded-[32px] overflow-hidden">
                    {recentCheckIns.map((checkIn, index) => (
                      <div 
                        key={`checkin-recent-${checkIn.id}-${index}`} 
                        className={cn(
                          "p-4 flex items-center justify-between border-white/5",
                          index !== recentCheckIns.length - 1 && "border-b"
                        )}
                      >
                        <div className="flex flex-col">
                          <div className="flex items-center gap-2">
                            <span className="text-white font-bold text-sm uppercase italic">{checkIn.studentName}</span>
                            {checkIn.isOfflineQueued && (
                              <span className="px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-400 border border-amber-500/30">
                                Na fila offline
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-gray-500 font-medium uppercase tracking-widest">{checkIn.className}</span>
                        </div>
                        <div className={cn("font-mono text-xs font-bold", checkIn.isOfflineQueued ? "text-amber-400" : "text-emerald-500")}>
                          {formatSafeTime(checkIn.time)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {mode === 'gympass' && (
            <div className="bg-white/5 border border-white/10 rounded-[32px] p-8 space-y-8 animate-in zoom-in-95 duration-300">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-emerald-400 rounded-xl flex items-center justify-center">
                    <img src="https://images.ctfassets.net/8u9z6yovhbmv/7L8f9XyB8I0yM6aKEM0KmA/807e3e4a2d39803131c93a8d1e4eb4d0/Gympass_Logo.png" className="w-6 h-6 object-contain brightness-0" alt="" />
                  </div>
                  <div>
                    <h3 className="text-xl font-bold text-white uppercase italic">Validar Wellhub</h3>
                    <p className="text-xs text-gray-500 font-medium tracking-wider">INSIRA SEU TOKEN DO APLICATIVO</p>
                  </div>
                </div>
                <button onClick={() => setMode('selection')} className="p-2 text-gray-400 hover:text-white rounded-full hover:bg-white/5 transition-all">
                  <X className="w-6 h-6" />
                </button>
              </div>

              <form onSubmit={handleGympassValidation} className="space-y-6">
                <div className="relative">
                  <input 
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoFocus
                    placeholder="DIGITE O TOKEN (EX: 1234567)"
                    value={gympassToken}
                    onChange={(e) => setGympassToken(e.target.value.replace(/\D/g, ''))}
                    className="w-full bg-white/10 border-2 border-white/10 rounded-2xl py-6 px-6 text-white text-3xl font-mono text-center tracking-[0.5em] focus:ring-4 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all outline-none"
                    maxLength={12}
                  />
                </div>

                <div className="flex flex-col gap-4">
                  <button 
                    type="submit"
                    disabled={isValidatingGympass || !gympassToken}
                    className="w-full py-5 bg-emerald-500 text-black font-black text-lg rounded-2xl hover:bg-emerald-400 transition-all uppercase italic shadow-xl shadow-emerald-500/20 active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-3"
                  >
                    {isValidatingGympass ? (
                      <>
                        <RefreshCw className="w-6 h-6 animate-spin" />
                        Validando...
                      </>
                    ) : (
                      "Confirmar Token"
                    )}
                  </button>
                  <p className="text-[10px] text-gray-500 text-center font-bold uppercase tracking-widest px-8 leading-relaxed">
                    AO CONFIRMAR, O SISTEMA IRÁ VALIDAR SUA ELEGIBILIDADE DIRETAMENTE COM A PLATAFORMA WELLHUB.
                  </p>
                </div>
              </form>
            </div>
          )}

          {mode === 'manual' && (
            <div className="bg-white/5 border border-white/10 rounded-[32px] p-8 space-y-6">
              <div className="flex items-center justify-between">
                <h3 className="text-2xl font-bold text-white">Busca de Aluno</h3>
                <button onClick={() => setMode('selection')} className="text-gray-400 hover:text-white">
                  <X className="w-6 h-6" />
                </button>
              </div>
              <input 
                type="text"
                placeholder="Seu nome ou e-mail..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-white/10 border-none rounded-2xl py-4 px-6 text-white text-lg focus:ring-2 focus:ring-blue-500"
              />
              <div className="space-y-3">
                {searchTerm.length >= 2 && filteredStudents.map((student: any) => (
                  <button
                    key={`student-manual-${student.id}`}
                    onClick={() => handleCheckIn(student)}
                    className="w-full flex items-center justify-between p-4 bg-white/5 hover:bg-white/10 rounded-2xl transition-colors"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 rounded-full bg-gray-800 flex items-center justify-center text-white font-bold">
                        {student.name[0]}
                      </div>
                      <div className="text-left text-white font-bold">{student.name}</div>
                    </div>
                    <ChevronRight className="w-6 h-6 text-gray-600" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {mode === 'facial' && (
            <div className="bg-white/5 border border-white/10 rounded-[32px] p-8 space-y-6 text-center">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-2xl font-bold text-white">Reconhecimento Facial</h3>
                <button onClick={() => setMode('selection')} className="text-gray-400 hover:text-white">
                  <X className="w-6 h-6" />
                </button>
              </div>
              
              <div className="relative aspect-video bg-black rounded-2xl overflow-hidden shadow-2xl border border-white/10">
                {/* Video element should ALWAYS be in DOM when mode is facial to keep ref stable */}
                <video 
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  className={cn(
                    "-scale-x-100 w-full h-full object-cover transition-opacity duration-500",
                    (!cameraReady || cameraError) ? "opacity-0" : "opacity-100"
                  )}
                />

                {cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-6 sm:p-8 text-center gap-5 bg-gray-900/95 z-[60] overflow-y-auto">
                    <div className="w-14 h-14 bg-rose-500/20 rounded-full flex items-center justify-center shrink-0">
                      <Camera className="w-7 h-7 text-rose-500" />
                    </div>
                    <div className="space-y-1.5">
                      <h4 className="text-white font-bold text-lg">Problema ao Iniciar a Câmera</h4>
                      <p className="text-gray-300 text-xs sm:text-sm leading-relaxed max-w-md">
                        {cameraError}
                      </p>
                    </div>
                    
                    <div className="bg-white/5 p-4 rounded-xl border border-white/10 w-full max-w-md text-left space-y-2">
                      <p className="text-[10px] font-black uppercase tracking-widest text-emerald-500">Como resolver no Tablet:</p>
                      <ul className="text-xs text-gray-300 space-y-1.5">
                        <li className="flex gap-2">
                          <span className="text-emerald-500 font-bold">1.</span>
                          <span>Toque no ícone de <b>cadeado</b> ou <b>configurações</b> ao lado do endereço do site.</span>
                        </li>
                        <li className="flex gap-2">
                          <span className="text-emerald-500 font-bold">2.</span>
                          <span>Ative a permissão de <b>Câmera</b> como "Permitir".</span>
                        </li>
                        <li className="flex gap-2">
                          <span className="text-emerald-500 font-bold">3.</span>
                          <span>Certifique-se de que nenhum outro app esteja usando a câmera e toque abaixo.</span>
                        </li>
                      </ul>
                    </div>

                    <div className="flex flex-col sm:flex-row w-full max-w-md gap-3">
                      <button 
                        onClick={() => {
                          setCameraError(null);
                          startFacialRecognition();
                        }}
                        className="flex-1 py-3 bg-white text-black font-bold rounded-xl hover:bg-gray-200 transition-all text-sm"
                      >
                        Tentar Novamente
                      </button>
                      <button 
                        onClick={() => window.location.reload()}
                        className="flex-1 py-3 bg-emerald-600 text-white font-bold rounded-xl hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-500/20 text-sm"
                      >
                        Recarregar Sistema
                      </button>
                    </div>
                  </div>
                )}

                {isModelsLoading && !cameraError && (
                  <div className={cn(
                    "absolute inset-0 flex flex-col items-center justify-center gap-4 text-emerald-500 z-50 transition-all",
                    cameraReady ? "bg-black/45 backdrop-blur-[2px]" : "bg-black/85"
                  )}>
                    <div className="relative">
                      <RefreshCw className="w-12 h-12 animate-spin" />
                      <div className="absolute inset-0 flex items-center justify-center">
                        <div className="w-2 h-2 bg-emerald-500 rounded-full animate-ping" />
                      </div>
                    </div>
                    <div className="space-y-1 text-center px-4">
                      <p className="font-black animate-pulse uppercase tracking-[0.2em] text-xs">
                        {cameraReady ? "Câmera Ativa" : "Aguarde um momento"}
                      </p>
                      <p className="text-[11px] text-emerald-400 font-medium uppercase tracking-widest">{loadingStep}</p>
                    </div>
                    <button 
                      onClick={() => setMode('selection')}
                      className="mt-2 px-5 py-2 bg-white/10 hover:bg-white/20 text-white text-[10px] font-black uppercase tracking-widest rounded-full transition-all"
                    >
                      Cancelar
                    </button>
                  </div>
                )}

                {cameraReady && !isModelsLoading && !cameraError && !studentsLoading && !faceMatcherRef.current && (
                  <div className="absolute top-3 left-3 right-3 z-40 px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-500/30 text-amber-300 text-xs font-semibold backdrop-blur-md">
                    Câmera ativa. Nenhum aluno possui biometria facial cadastrada ainda.
                  </div>
                )}

                <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                  {/* Responsive Circle Frame */}
                  <div className={cn(
                    "w-[min(72%,320px)] sm:w-[min(65%,360px)] aspect-square rounded-full border-2 relative transition-all duration-500 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]",
                    isScanning ? "border-emerald-500 shadow-[0_0_30px_rgba(16,185,129,0.4),0_0_0_9999px_rgba(0,0,0,0.35)]" : "border-emerald-500/40"
                  )}>
                    {/* Animated Scanning Ring */}
                    {isScanning && (
                      <motion.div 
                        initial={{ scale: 0.8, opacity: 0 }}
                        animate={{ scale: 1.1, opacity: [0, 0.5, 0] }}
                        transition={{ duration: 2, repeat: Infinity, ease: "easeOut" }}
                        className="absolute inset-0 rounded-full border-4 border-emerald-500/30"
                      />
                    )}

                    {/* Corner accents (adapted for circle) */}
                    <div className={cn("absolute -top-1 -left-1 w-12 h-12 border-t-4 border-l-4 rounded-tl-[60px] transition-colors", isScanning ? "border-emerald-500" : "border-emerald-500/50")} />
                    <div className={cn("absolute -top-1 -right-1 w-12 h-12 border-t-4 border-r-4 rounded-tr-[60px] transition-colors", isScanning ? "border-emerald-500" : "border-emerald-500/50")} />
                    <div className={cn("absolute -bottom-1 -left-1 w-12 h-12 border-b-4 border-l-4 rounded-bl-[60px] transition-colors", isScanning ? "border-emerald-500" : "border-emerald-500/50")} />
                    <div className={cn("absolute -bottom-1 -right-1 w-12 h-12 border-b-4 border-r-4 rounded-br-[60px] transition-colors", isScanning ? "border-emerald-500" : "border-emerald-500/50")} />
                    
                    {/* Scanning Line (adapted for circle) */}
                    {isScanning && (
                      <motion.div 
                        initial={{ top: "10%" }}
                        animate={{ top: "90%" }}
                        transition={{ duration: 2.5, repeat: Infinity, repeatType: "reverse", ease: "easeInOut" }}
                        className="absolute left-[10%] right-[10%] h-1 bg-gradient-to-r from-transparent via-emerald-500 to-transparent shadow-[0_0_15px_rgba(16,185,129,0.8)] z-10"
                      />
                    )}
                  </div>
                </div>
              </div>
              
              <p className="text-gray-400 font-medium">Posicione seu rosto no centro da moldura</p>
            </div>
          )}
        </div>
      </div>

      {/* Modal de Escolha de Aula */}
      <AnimatePresence>
        {isClassModalOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              className="absolute inset-0 bg-black/90 backdrop-blur-md"
              onClick={() => setIsClassModalOpen(false)}
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-lg bg-[#0a0a0a] border border-white/10 rounded-[40px] p-8 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className="flex items-center justify-between mb-8 shrink-0">
                <div>
                  <h3 className="text-2xl font-black text-white italic uppercase tracking-tighter">Escolha suas Aulas</h3>
                  <p className="text-emerald-400 text-xs font-bold uppercase tracking-widest mt-1">Olá, {pendingStudent?.name}</p>
                </div>
                <button onClick={() => setIsClassModalOpen(false)} className="text-gray-400 hover:text-white p-2">
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="space-y-4 overflow-y-auto pr-2 custom-scrollbar">
                {activeAndUpcomingClasses.map((cls: any) => {
                  const classStatus = getClassStatus(cls);
                  const isCompatible = !cls.categories || cls.categories.length === 0 || cls.categories.includes(pendingStudent?.category);
                  const studentModalities = pendingStudent?.modalities || [];
                  const isModalityCompatible = studentModalities.length === 0 || studentModalities.includes(cls.modality || 'Jiu-Jitsu');
                  
                  // Plan Check
                  const studentPlan = plans.find(p => p.id === pendingStudent?.planId);
                  const isModalityAllowedByPlan = !studentPlan || 
                    !studentPlan.allowedModalities ||
                    studentPlan.allowedModalities.length === 0 ||
                    studentPlan.allowedModalities.includes(cls.modality || 'Jiu-Jitsu');

                  const isSelected = selectedClassIds.includes(cls.id);
                  const alreadyCheckedIn = cls.presence?.includes(pendingStudent?.id);
                  const finalCompatibility = isCompatible && isModalityCompatible && isModalityAllowedByPlan;
                  
                  return (
                    <button
                      key={cls.id}
                      disabled={!finalCompatibility || alreadyCheckedIn}
                      onClick={() => {
                        if (isSelected) {
                          setSelectedClassIds(prev => prev.filter(id => id !== cls.id));
                        } else {
                          setSelectedClassIds(prev => [...prev, cls.id]);
                        }
                      }}
                      className={cn(
                        "w-full p-6 border rounded-3xl text-left transition-all relative group overflow-hidden",
                        alreadyCheckedIn 
                          ? "bg-blue-500/5 border-blue-500/30 opacity-70 cursor-not-allowed"
                          : !finalCompatibility
                            ? "bg-white/2 opacity-40 border-white/5 cursor-not-allowed grayscale"
                            : isSelected 
                              ? "bg-emerald-500/10 border-emerald-500 shadow-lg shadow-emerald-500/10" 
                              : "bg-white/5 border-white/10 hover:border-emerald-500/50 hover:bg-emerald-500/5"
                      )}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[10px] font-black uppercase text-gray-500 tracking-widest">
                          {formatSafeTime(cls.startTime)}
                        </span>
                        <div className="flex items-center gap-3">
                          {alreadyCheckedIn && (
                            <span className="text-[8px] font-black uppercase px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30 flex items-center gap-1">
                              <CheckCircle2 className="w-2 h-2" />
                              Já Presente
                            </span>
                          )}
                          {isSelected && (
                            <span className="text-[8px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500 text-black">Selecionado</span>
                          )}
                          <span className={cn("text-[10px] font-bold uppercase", classStatus.color)}>
                            {classStatus.label}
                          </span>
                        </div>
                      </div>
                      
                      <h4 className="text-white font-bold text-lg uppercase italic mb-1">{cls.title || cls.name}</h4>
                      
                      <div className="flex flex-wrap gap-2">
                        <span className={cn(
                          "text-[8px] font-black uppercase px-2 py-0.5 rounded-full border",
                          cls.modality === 'Muay Thai' ? "bg-rose-500 text-black border-rose-500" : "bg-blue-500 text-white border-blue-500"
                        )}>
                          {cls.modality || 'Jiu-Jitsu'}
                        </span>
                        {cls.categories && cls.categories.map((cat: string) => (
                          <span key={cat} className={cn(
                            "text-[8px] font-black uppercase px-2 py-0.5 rounded-full border",
                            cat === pendingStudent?.category 
                              ? "bg-emerald-500 text-black border-emerald-500" 
                              : "text-gray-500 border-white/10"
                          )}>
                            {cat}
                          </span>
                        ))}
                      </div>

                      {!isCompatible && !alreadyCheckedIn && (
                        <div className="mt-4 flex items-center gap-2 text-rose-400">
                          <AlertCircle className="w-4 h-4" />
                          <span className="text-[10px] font-bold uppercase">Categoria incompatível ({pendingStudent?.category})</span>
                        </div>
                      )}

                      {!isModalityCompatible && isCompatible && !alreadyCheckedIn && (
                        <div className="mt-4 flex items-center gap-2 text-rose-400">
                          <AlertCircle className="w-4 h-4" />
                          <span className="text-[10px] font-bold uppercase">Você não está matriculado nesta modalidade ({cls.modality || 'Jiu-Jitsu'})</span>
                        </div>
                      )}

                      {!isModalityAllowedByPlan && isModalityCompatible && isCompatible && !alreadyCheckedIn && (
                        <div className="mt-4 flex items-center gap-2 text-rose-400">
                          <AlertCircle className="w-4 h-4" />
                          <span className="text-[10px] font-bold uppercase">Seu plano não inclui esta modalidade ({cls.modality || 'Jiu-Jitsu'})</span>
                        </div>
                      )}

                      {alreadyCheckedIn && (
                        <div className="mt-4 flex items-center gap-2 text-blue-400">
                          <CheckCircle2 className="w-4 h-4" />
                          <span className="text-[10px] font-bold uppercase">Você já está na lista de presença</span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="mt-8 pt-6 border-t border-white/10 shrink-0">
                <button
                  disabled={selectedClassIds.length === 0 || isCheckingIn}
                  onClick={() => {
                    const targetClasses = classes.filter(cls => selectedClassIds.includes(cls.id));
                    handleCheckIn(pendingStudent, targetClasses);
                  }}
                  className={cn(
                    "w-full py-4 border-2 font-black rounded-2xl transition-all uppercase italic flex items-center justify-center gap-3",
                    selectedClassIds.length > 0 
                      ? "bg-emerald-500 border-emerald-500 text-black shadow-xl shadow-emerald-500/20 active:scale-95" 
                      : "bg-transparent border-white/10 text-gray-500 grayscale cursor-not-allowed"
                  )}
                >
                  {isCheckingIn ? (
                    <RefreshCw className="w-5 h-5 animate-spin" />
                  ) : (
                    <>
                      Confirmar {selectedClassIds.length > 1 ? `${selectedClassIds.length} Check-ins` : 'Check-in'}
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Idle Screensaver Overlay (Training Photos + GFTeam Logo + Auto-wake on Camera) */}
      <AnimatePresence>
        {isIdle && (
          <TabletScreensaver
            onWakeUp={() => {
              lastActivityRef.current = Date.now();
              setIsIdle(false);
            }}
            settings={settings}
            gymInfo={gymInfo}
            nextClass={nextClass}
            currentClass={currentClass}
            idleTimeoutSeconds={idleTimeoutSeconds}
            onUpdateTimeout={handleUpdateTimeout}
            onSaveTrainingPhotos={handleSaveTrainingPhotos}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

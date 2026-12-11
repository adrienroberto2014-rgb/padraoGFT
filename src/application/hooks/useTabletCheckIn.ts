import { useState, useCallback } from 'react';
import { subMinutes, addMinutes, isWithinInterval, isSameDay, format } from 'date-fns';
import { useCheckIn } from './useCheckIn';
import { useAuth } from '../../contexts/AuthContext';
import { OfflineStorageService } from '../../services/offlineStorageService';
import toast from 'react-hot-toast';

export const useTabletCheckIn = (
  classes: any[], 
  students: any[], 
  externalRegisterCheckIn?: (checkIn: any, classData: any) => Promise<any>
) => {
  const fallbackCheckIn = useCheckIn(!externalRegisterCheckIn);
  const registerCheckIn = externalRegisterCheckIn || fallbackCheckIn.registerCheckIn;
  const { tenantId } = useAuth();
  const [isCheckingIn, setIsCheckingIn] = useState(false);

  const getTodayPortuguese = useCallback(() => {
    const daysMap: { [key: string]: string } = {
      '0': 'Domingo',
      '1': 'Segunda',
      '2': 'Terça',
      '3': 'Quarta',
      '4': 'Quinta',
      '5': 'Sexta',
      '6': 'Sábado'
    };
    return daysMap[new Date().getDay().toString()];
  }, []);

  const getSafeClassDate = (dateVal: any): Date => {
    if (!dateVal) return new Date();
    if (dateVal.toDate) return dateVal.toDate();
    if (dateVal.seconds) return new Date(dateVal.seconds * 1000);
    return new Date(dateVal);
  };

  const findOverlappingClasses = useCallback((student?: any) => {
    const now = new Date();
    const todayPortuguese = getTodayPortuguese();

    return classes.filter((cls: any) => {
      // 1. Day of week & date verification
      if (cls.date) {
        const classDate = getSafeClassDate(cls.date);
        if (!isSameDay(classDate, now)) return false;
      } else {
        const dayMatch = cls.dayOfWeek === todayPortuguese || (cls.daysOfWeek && cls.daysOfWeek.includes(todayPortuguese));
        if (!dayMatch) return false;
      }
      
      // 2. Parse start and end time
      let start: Date;
      let end: Date;

      if (typeof cls.startTime === 'string' && typeof cls.endTime === 'string') {
        const [startH, startM] = cls.startTime.split(':').map(Number);
        const [endH, endM] = cls.endTime.split(':').map(Number);
        start = new Date(now);
        start.setHours(startH, startM, 0, 0);
        end = new Date(now);
        end.setHours(endH, endM, 0, 0);
      } else if (cls.startTime && cls.endTime) {
        start = cls.startTime.toDate ? cls.startTime.toDate() : new Date(cls.startTime);
        end = cls.endTime.toDate ? cls.endTime.toDate() : new Date(cls.endTime);
      } else {
        return false;
      }

      // Check-in window: 30 min before class start (or custom offset) until 15 min after class end
      const bufferStart = subMinutes(start, cls.checkInOffset || 30);
      const bufferEnd = addMinutes(end, 15);
      return isWithinInterval(now, { start: bufferStart, end: bufferEnd });
    });
  }, [classes, getTodayPortuguese]);

  const getAutoMatchedClasses = useCallback((student: any, plans: any[] = []) => {
    const overlappingClasses = findOverlappingClasses(student);

    if (overlappingClasses.length === 0) {
      // Check if there are any classes scheduled for today at any time
      const now = new Date();
      const todayPortuguese = getTodayPortuguese();
      const todayClasses = classes.filter((cls: any) => {
        if (cls.date) {
          const classDate = getSafeClassDate(cls.date);
          return isSameDay(classDate, now);
        }
        return cls.dayOfWeek === todayPortuguese || (cls.daysOfWeek && cls.daysOfWeek.includes(todayPortuguese));
      });

      return { 
        status: 'no_classes_open' as const, 
        targetClasses: [], 
        candidateClasses: [],
        todayClasses
      };
    }

    const studentModalities: string[] = (student?.modalities || []).map((m: string) => m.toLowerCase().trim());
    const studentCategory: string = (student?.category || '').toLowerCase().trim();
    const studentPlan = plans?.find(p => p.id === student?.planId);
    const planModalities: string[] = (studentPlan?.allowedModalities || []).map((m: string) => m.toLowerCase().trim());

    // Score and evaluate each overlapping class
    const scoredClasses = overlappingClasses.map((cls: any) => {
      let isCategoryCompatible = true;
      let categoryScore = 0;
      const classCategories: string[] = (cls.categories || []).map((c: string) => c.toLowerCase().trim());

      if (classCategories.length > 0 && studentCategory) {
        const matchesCategory = classCategories.some(c => c.includes(studentCategory) || studentCategory.includes(c));
        if (matchesCategory) {
          categoryScore = 30; // Direct exact category match
        } else {
          isCategoryCompatible = false;
        }
      } else {
        categoryScore = 15; // Neutral category compatibility
      }

      let isModalityCompatible = true;
      let modalityScore = 0;
      const clsModality = (cls.modality || 'Jiu-Jitsu').toLowerCase().trim();
      
      const hasExplicitModality = studentModalities.length > 0 || planModalities.length > 0;
      if (hasExplicitModality) {
        const matchesStudentMod = studentModalities.some(m => m.includes(clsModality) || clsModality.includes(m));
        const matchesPlanMod = planModalities.some(m => m.includes(clsModality) || clsModality.includes(m));
        if (matchesStudentMod || matchesPlanMod) {
          modalityScore = 30;
        } else {
          isModalityCompatible = false;
        }
      } else {
        // Student has no specific modality defined: compatible with open active classes
        modalityScore = 15;
      }

      // Check time proximity (closer start time gets higher priority)
      const now = new Date();
      let start: Date;
      if (typeof cls.startTime === 'string') {
        const [startH, startM] = cls.startTime.split(':').map(Number);
        start = new Date(now);
        start.setHours(startH, startM, 0, 0);
      } else if (cls.startTime) {
        start = cls.startTime.toDate ? cls.startTime.toDate() : new Date(cls.startTime);
      } else {
        start = now;
      }

      const diffMinutes = Math.abs(now.getTime() - start.getTime()) / (1000 * 60);
      const timeScore = Math.max(0, 30 - diffMinutes);

      const isCheckedIn = cls.presence?.includes(student.id);

      return {
        cls,
        isCategoryCompatible,
        isModalityCompatible,
        isCheckedIn,
        score: categoryScore + modalityScore + timeScore,
        startTime: cls.startTime,
        modality: cls.modality || 'Jiu-Jitsu',
        title: cls.title || cls.name || 'Aula'
      };
    });

    // 1. Filter classes that are strictly compatible (category + modality)
    let compatible = scoredClasses.filter(sc => sc.isCategoryCompatible && sc.isModalityCompatible);

    // Fallback: If no strict match (e.g. student is unassigned or cross-training), allow all open classes of the hour
    if (compatible.length === 0) {
      compatible = scoredClasses;
    }

    // 2. Filter classes where the student is NOT yet checked in
    const notCheckedIn = compatible.filter(sc => !sc.isCheckedIn);

    if (notCheckedIn.length === 0) {
      // Student is already checked into all compatible classes!
      return { 
        status: 'already_checked_in' as const, 
        targetClasses: compatible.map(sc => sc.cls), 
        candidateClasses: [] 
      };
    }

    if (notCheckedIn.length === 1) {
      // Exactly 1 class match -> Auto-select directly!
      return { 
        status: 'single_match' as const, 
        targetClasses: [notCheckedIn[0].cls], 
        candidateClasses: [] 
      };
    }

    // Sort descending by match score
    notCheckedIn.sort((a, b) => b.score - a.score);

    // Check if there are simultaneous classes for different modalities
    const topClass = notCheckedIn[0];
    const parallelClasses = notCheckedIn.filter(sc => 
      sc.cls.id !== topClass.cls.id && 
      (sc.modality !== topClass.modality || sc.title !== topClass.title) &&
      Math.abs(sc.score - topClass.score) < 15
    );

    if (parallelClasses.length > 0) {
      // Multiple simultaneous compatible classes -> Option C: Quick modal selection
      return {
        status: 'multiple_matches' as const,
        targetClasses: [],
        candidateClasses: [topClass.cls, ...parallelClasses.map(p => p.cls)]
      };
    }

    // Single best class stands out -> Auto-select directly!
    return {
      status: 'single_match' as const,
      targetClasses: [topClass.cls],
      candidateClasses: []
    };
  }, [findOverlappingClasses, classes, getTodayPortuguese]);

  const processCheckIn = async (student: any, targetClasses: any[], fromGympass: boolean = false) => {
    setIsCheckingIn(true);
    const activeTenantId = tenantId || 'default_gym';
    try {
      let successCount = 0;
      let alreadyPresentCount = 0;
      let offlineCount = 0;

      for (const targetClass of targetClasses) {
        const currentPresence = targetClass.presence || [];
        if (currentPresence.includes(student.id)) {
          alreadyPresentCount++;
        } else {
          // Check if offline or if quota is in cooldown - queue immediately without blocking
          const isOfflineOrQuotaPaused = 
            (typeof navigator !== 'undefined' && !navigator.onLine) || 
            OfflineStorageService.isQuotaCoolingDown();

          // Queue check-in immediately to guarantee 0ms UI delay, prevent read loops, and batch writes
          OfflineStorageService.addPendingCheckIn(activeTenantId, {
            studentId: student.id,
            studentName: student.name,
            classId: targetClass.id,
            className: targetClass.name || targetClass.title || 'Aula',
            modality: targetClass.modality || 'Jiu-Jitsu',
            source: 'tablet',
            isGympass: fromGympass
          });

          // Update local memory presence array so student cannot check in twice
          if (!targetClass.presence) targetClass.presence = [];
          if (!targetClass.presence.includes(student.id)) {
            targetClass.presence.push(student.id);
          }

          if (fromGympass && student.gympassId) {
            try {
              fetch('/api/gympass/checkin', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ gympassId: student.gympassId, classId: targetClass.id })
              }).catch(err => console.error("Failed to notify Gympass:", err));
            } catch (err) {
              console.error("Failed to notify Gympass:", err);
            }
          }

          if (isOfflineOrQuotaPaused) {
            offlineCount++;
          }
          successCount++;
        }
      }

      return { successCount, alreadyPresentCount, offlineCount, incompatibleCount: 0 };
    } catch (error) {
      console.error("Check-in processing error:", error);
      throw error;
    } finally {
      setIsCheckingIn(false);
    }
  };

  const validateGympassToken = async (token: string) => {
    const response = await fetch('/api/gympass/validate-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Erro ao validar token Wellhub.");
    return data;
  };

  const validateGympassById = async (gympassId: string) => {
    const response = await fetch('/api/gympass/validate-by-id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gympassId })
    });
    const data = await response.json();
    return data;
  };

  return {
    isCheckingIn,
    getTodayPortuguese,
    findOverlappingClasses,
    getAutoMatchedClasses,
    processCheckIn,
    validateGympassToken,
    validateGympassById
  };
};

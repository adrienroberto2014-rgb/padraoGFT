import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const formatCurrency = (value: number) => {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(value);
};

export const getBeltColor = (beltName: string, belts: any[]) => {
  const belt = belts.find(b => b.name.toLowerCase() === beltName.toLowerCase());
  return belt ? belt.color : '#000000';
};

export const getBeltColor2 = (beltName: string, belts: any[]) => {
  const belt = belts.find(b => b.name.toLowerCase() === beltName.toLowerCase());
  return belt ? belt.color2 : null;
};

export const normalizeBeltName = (name: string) => {
  if (!name) return name;
  const lower = name.toLowerCase();
  if (lower === 'bjj. withe' || lower === 'bjj. white' || lower === 'withe') return 'Branca';
  return name;
};

export const getSafeClassDate = (dateField: any): Date => {
  if (!dateField) return new Date();
  
  try {
    if (typeof dateField === 'object' && dateField !== null) {
      if ('seconds' in dateField) {
        const d = new Date(dateField.seconds * 1000);
        if (isNaN(d.getTime())) return new Date();
        const utcHours = d.getUTCHours();
        if (utcHours >= 0 && utcHours < 12) {
          return new Date((dateField.seconds + 43200) * 1000);
        }
        return d;
      }
      if (dateField.toDate && typeof dateField.toDate === 'function') {
        const d = dateField.toDate();
        if (isNaN(d.getTime())) return new Date();
        if (d.getHours() < 12) {
          const copy = new Date(d);
          copy.setHours(12, 0, 0, 0);
          return copy;
        }
        return d;
      }
      if (dateField instanceof Date) {
        if (isNaN(dateField.getTime())) return new Date();
        const d = new Date(dateField.getTime());
        if (d.getHours() < 12) {
          d.setHours(12, 0, 0, 0);
        }
        return d;
      }
    }
    
    const d = new Date(dateField);
    if (isNaN(d.getTime())) return new Date();
    if (d.getHours() < 12) {
      d.setHours(12, 0, 0, 0);
    }
    return d;
  } catch {
    return new Date();
  }
};

export const parseSafeDate = (val: any): Date | null => {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? null : val;
  }
  if (typeof val === 'function') return null;
  if (typeof val.toDate === 'function') {
    try {
      const d = val.toDate();
      return isNaN(d.getTime()) ? null : d;
    } catch {
      return null;
    }
  }
  if (typeof val === 'object') {
    if (typeof val.seconds === 'number') {
      const d = new Date(val.seconds * 1000);
      return isNaN(d.getTime()) ? null : d;
    }
    if (typeof val._seconds === 'number') {
      const d = new Date(val._seconds * 1000);
      return isNaN(d.getTime()) ? null : d;
    }
  }
  if (typeof val === 'number') {
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const [y, m, d] = trimmed.split('-').map(Number);
      const date = new Date(y, m - 1, d);
      return isNaN(date.getTime()) ? null : date;
    }
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) {
      const [d, m, y] = trimmed.split('/').map(Number);
      const date = new Date(y, m - 1, d);
      return isNaN(date.getTime()) ? null : date;
    }
    const d = new Date(trimmed);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
};

export const safeFormatDate = (
  dateVal: any,
  formatFn: (d: Date, formatStr: string, options?: any) => string,
  formatStr: string,
  options?: any,
  fallback: string = ''
): string => {
  const d = parseSafeDate(dateVal);
  if (!d) return fallback;
  try {
    return formatFn(d, formatStr, options);
  } catch {
    return fallback;
  }
};


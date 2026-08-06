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
  
  if (typeof dateField === 'object' && dateField !== null) {
    if ('seconds' in dateField) {
      const d = new Date(dateField.seconds * 1000);
      const utcHours = d.getUTCHours();
      if (utcHours >= 0 && utcHours < 12) {
        return new Date((dateField.seconds + 43200) * 1000);
      }
      return d;
    }
    if (dateField.toDate && typeof dateField.toDate === 'function') {
      const d = dateField.toDate();
      if (d.getHours() < 12) {
        const copy = new Date(d);
        copy.setHours(12, 0, 0, 0);
        return copy;
      }
      return d;
    }
    if (dateField instanceof Date) {
      const d = new Date(dateField.getTime());
      if (d.getHours() < 12) {
        d.setHours(12, 0, 0, 0);
      }
      return d;
    }
  }
  
  const d = new Date(dateField);
  if (d.getHours() < 12) {
    d.setHours(12, 0, 0, 0);
  }
  return d;
};

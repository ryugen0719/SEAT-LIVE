import {
  Apple,
  Bell,
  BookOpen,
  Clover,
  Crown,
  Flame,
  Heart,
  Music,
  Rocket,
  Star,
  Sun,
  Umbrella,
} from 'lucide-react';
import { MemoryIconId } from '../engine/types';

export interface MemoryIconMeta {
  id: MemoryIconId;
  label: string;
  bg: string;
  border: string;
  text: string;
}

export const MEMORY_ICON_META: Record<MemoryIconId, MemoryIconMeta> = {
  APPLE: {
    id: 'APPLE',
    label: 'りんご',
    bg: 'bg-rose-50',
    border: 'border-rose-200',
    text: 'text-rose-600',
  },
  SUN: {
    id: 'SUN',
    label: 'たいよう',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    text: 'text-amber-600',
  },
  STAR: {
    id: 'STAR',
    label: 'ほし',
    bg: 'bg-yellow-50',
    border: 'border-yellow-300',
    text: 'text-yellow-600',
  },
  MUSIC: {
    id: 'MUSIC',
    label: 'おんぷ',
    bg: 'bg-indigo-50',
    border: 'border-indigo-200',
    text: 'text-indigo-600',
  },
  BOOK: {
    id: 'BOOK',
    label: 'ほん',
    bg: 'bg-sky-50',
    border: 'border-sky-200',
    text: 'text-sky-700',
  },
  BELL: {
    id: 'BELL',
    label: 'ベル',
    bg: 'bg-orange-50',
    border: 'border-orange-200',
    text: 'text-orange-600',
  },
  UMBRELLA: {
    id: 'UMBRELLA',
    label: 'かさ',
    bg: 'bg-cyan-50',
    border: 'border-cyan-200',
    text: 'text-cyan-700',
  },
  HEART: {
    id: 'HEART',
    label: 'ハート',
    bg: 'bg-pink-50',
    border: 'border-pink-200',
    text: 'text-pink-600',
  },
  CROWN: {
    id: 'CROWN',
    label: 'おうかん',
    bg: 'bg-amber-100/70',
    border: 'border-amber-300',
    text: 'text-amber-700',
  },
  FLAME: {
    id: 'FLAME',
    label: 'ほのお',
    bg: 'bg-red-50',
    border: 'border-red-200',
    text: 'text-red-600',
  },
  CLOVER: {
    id: 'CLOVER',
    label: 'クローバー',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    text: 'text-emerald-700',
  },
  ROCKET: {
    id: 'ROCKET',
    label: 'ロケット',
    bg: 'bg-violet-50',
    border: 'border-violet-200',
    text: 'text-violet-700',
  },
};

export function MemoryIconGlyph({
  iconId,
  className = 'w-6 h-6',
}: {
  iconId: MemoryIconId;
  className?: string;
}) {
  switch (iconId) {
    case 'APPLE':
      return <Apple className={className} />;
    case 'SUN':
      return <Sun className={className} />;
    case 'STAR':
      return <Star className={className} />;
    case 'MUSIC':
      return <Music className={className} />;
    case 'BOOK':
      return <BookOpen className={className} />;
    case 'BELL':
      return <Bell className={className} />;
    case 'UMBRELLA':
      return <Umbrella className={className} />;
    case 'HEART':
      return <Heart className={className} />;
    case 'CROWN':
      return <Crown className={className} />;
    case 'FLAME':
      return <Flame className={className} />;
    case 'CLOVER':
      return <Clover className={className} />;
    case 'ROCKET':
      return <Rocket className={className} />;
  }
}

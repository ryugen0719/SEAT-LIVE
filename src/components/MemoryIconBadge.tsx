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
  text: string;
}

export const MEMORY_ICON_META: Record<MemoryIconId, MemoryIconMeta> = {
  APPLE: {
    id: 'APPLE',
    label: 'りんご',
    bg: 'bg-[#FBECE9]',
    text: 'text-[#B05248]',
  },
  SUN: {
    id: 'SUN',
    label: 'たいよう',
    bg: 'bg-[#FDF0DA]',
    text: 'text-[#C77A14]',
  },
  STAR: {
    id: 'STAR',
    label: 'ほし',
    bg: 'bg-[#FBF4D5]',
    text: 'text-[#A87D0B]',
  },
  MUSIC: {
    id: 'MUSIC',
    label: 'おんぷ',
    bg: 'bg-[#EAEBF9]',
    text: 'text-[#4B55A8]',
  },
  BOOK: {
    id: 'BOOK',
    label: 'ほん',
    bg: 'bg-[#E6F0FA]',
    text: 'text-[#2866A8]',
  },
  BELL: {
    id: 'BELL',
    label: 'ベル',
    bg: 'bg-[#FCEEE0]',
    text: 'text-[#C4661D]',
  },
  UMBRELLA: {
    id: 'UMBRELLA',
    label: 'かさ',
    bg: 'bg-[#E3F4F6]',
    text: 'text-[#1E798A]',
  },
  HEART: {
    id: 'HEART',
    label: 'ハート',
    bg: 'bg-[#F8EAF2]',
    text: 'text-[#A84D7B]',
  },
  CROWN: {
    id: 'CROWN',
    label: 'おうかん',
    bg: 'bg-[#F8EAD1]',
    text: 'text-[#96610C]',
  },
  FLAME: {
    id: 'FLAME',
    label: 'ほのお',
    bg: 'bg-[#F9ECE7]',
    text: 'text-[#B45E43]',
  },
  CLOVER: {
    id: 'CLOVER',
    label: 'クローバー',
    bg: 'bg-[#E2F0EB]',
    text: 'text-[#1F5E4B]',
  },
  ROCKET: {
    id: 'ROCKET',
    label: 'ロケット',
    bg: 'bg-[#EFEAFA]',
    text: 'text-[#6A4CA8]',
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

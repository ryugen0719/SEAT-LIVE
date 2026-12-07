import { RpsHand } from '../engine/types';

interface Props {
  hand: RpsHand;
  className?: string;
}

export function RpsHandIcon({ hand, className = 'w-10 h-10' }: Props) {
  if (hand === RpsHand.ROCK) {
    return (
      <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
        <rect x="11" y="16" width="26" height="22" rx="10" stroke="currentColor" strokeWidth="3" />
        <path
          d="M17 16v-2a3 3 0 0 1 6 0v2M23 16v-3a3 3 0 0 1 6 0v3M29 17v-2a3 3 0 0 1 6 0v4"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M13 26c3-2 7-2 10 0"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (hand === RpsHand.SCISSORS) {
    return (
      <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
        <path
          d="M18 24V10a3 3 0 0 1 6 0v14M25 24l4-13a3 3 0 1 1 5.7 1.8L31 25"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="12" y="23" width="24" height="16" rx="8" stroke="currentColor" strokeWidth="3" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <path
        d="M14 25V13a2.5 2.5 0 0 1 5 0v10M19 23V9a2.5 2.5 0 0 1 5 0v14M24 23V10a2.5 2.5 0 0 1 5 0v13M29 24V14a2.5 2.5 0 0 1 5 0v12"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M14 25v6a10 10 0 0 0 20 0v-5"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

import React from 'react';

interface IconProps {
  className?: string;
}

export const CashIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="10.5" fill="#15803d" stroke="#052e16" strokeWidth="2" />
    <circle cx="12" cy="12" r="7.5" fill="#22c55e" />
    <text
      x="12"
      y="16.2"
      textAnchor="middle"
      fill="#ffffff"
      fontSize="12"
      fontWeight="900"
      fontFamily="Russo One, sans-serif"
    >
      $
    </text>
  </svg>
);

export const TechCoreIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <polygon
      points="12,1.5 22,12 12,22.5 2,12"
      fill="#06b6d4"
      stroke="#1e1b4b"
      strokeWidth="2"
    />
    <polygon points="12,5 18.2,12 12,19 5.8,12" fill="#a855f7" />
    <polygon points="12,7.5 15.5,12 12,16.5 8.5,12" fill="#e0f2fe" />
  </svg>
);

export const WingsCraftIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
    <path
      d="M16 3 L20 11 L29 19 L27 22 L19 19 L18 26 L22 28 L22 30 L16 28.5 L10 30 L10 28 L14 26 L13 19 L5 22 L3 19 L12 11 Z"
      fill="#38bdf8"
      stroke="#0c4a6e"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path d="M16 5.5 L18.2 12 L16 24 L13.8 12 Z" fill="#e0f2fe" />
  </svg>
);

export const FuelTankIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
    <rect
      x="8"
      y="7"
      width="16"
      height="21"
      rx="4"
      fill="#f97316"
      stroke="#7c2d12"
      strokeWidth="2"
    />
    <rect x="11" y="3" width="10" height="4" rx="1.5" fill="#fbbf24" stroke="#7c2d12" strokeWidth="1.5" />
    <path
      d="M16 12 C19.5 16 20 19.5 16 23 C12 19.5 12.5 16 16 12 Z"
      fill="#fef08a"
      stroke="#b45309"
      strokeWidth="1.2"
    />
  </svg>
);

export const ProfitStackIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
    <rect x="4" y="16" width="24" height="10" rx="2.5" fill="#16a34a" stroke="#052e16" strokeWidth="2" />
    <rect x="4" y="10" width="24" height="10" rx="2.5" fill="#22c55e" stroke="#052e16" strokeWidth="2" />
    <rect x="4" y="5" width="24" height="10" rx="2.5" fill="#4ade80" stroke="#052e16" strokeWidth="2" />
    <circle cx="16" cy="10" r="3.2" fill="#fef08a" stroke="#14532d" strokeWidth="1.2" />
  </svg>
);

export const CrateIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 28 28" className={className} aria-hidden="true">
    <rect x="3" y="5" width="22" height="18" rx="3" fill="#f59e0b" stroke="#451a03" strokeWidth="2" />
    <path d="M3 11 H25" stroke="#451a03" strokeWidth="2.5" />
    <rect x="11" y="9" width="6" height="6" rx="1" fill="#fef08a" stroke="#451a03" strokeWidth="1.5" />
    <path d="M7 15 L10 20 M21 15 L18 20" stroke="#92400e" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const SpinWheelIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 28 28" className={className} aria-hidden="true">
    <circle cx="14" cy="14" r="11" fill="#ef4444" stroke="#1e1b4b" strokeWidth="2" />
    <path d="M14 14 L14 3 A11 11 0 0 1 25 14 Z" fill="#facc15" />
    <path d="M14 14 L25 14 A11 11 0 0 1 14 25 Z" fill="#22c55e" />
    <path d="M14 14 L14 25 A11 11 0 0 1 3 14 Z" fill="#06b6d4" />
    <circle cx="14" cy="14" r="3.4" fill="#ffffff" stroke="#1e1b4b" strokeWidth="1.8" />
  </svg>
);

export const TechLabIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 28 28" className={className} aria-hidden="true">
    <rect x="7" y="7" width="14" height="14" rx="2.5" fill="#7c3aed" stroke="#1e1b4b" strokeWidth="2" />
    <rect x="10.5" y="10.5" width="7" height="7" rx="1" fill="#22d3ee" />
    <path d="M11 3 V7 M17 3 V7 M11 21 V25 M17 21 V25 M3 11 H7 M3 17 H7 M21 11 H25 M21 17 H25" stroke="#e0f2fe" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const HangarJetIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 28 28" className={className} aria-hidden="true">
    <path
      d="M14 3 L17.5 11 L25 17 L24 20 L17 17.5 L16.5 23 L20 25 L14 24 L8 25 L11.5 23 L11 17.5 L4 20 L3 17 L10.5 11 Z"
      fill="#e2e8f0"
      stroke="#0f172a"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
  </svg>
);

export const FinishFlagIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M5 3 V21" stroke="#f8fafc" strokeWidth="2.5" strokeLinecap="round" />
    <rect x="6" y="4" width="14" height="10" rx="1.5" fill="#ffffff" stroke="#0f172a" strokeWidth="1.5" />
    <rect x="6.5" y="4.5" width="4.5" height="4.5" fill="#0f172a" />
    <rect x="15" y="4.5" width="4.5" height="4.5" fill="#0f172a" />
    <rect x="11" y="9" width="4.5" height="4.5" fill="#0f172a" />
  </svg>
);

export const MissileMiniIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M12 2 L16 9 L16 18 L20 21 L15 20 L12 22 L9 20 L4 21 L8 18 L8 9 Z" fill="#facc15" stroke="#0f172a" strokeWidth="1.8" strokeLinejoin="round" />
  </svg>
);

export const SettingsGearIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      d="M12 8.5 A3.5 3.5 0 1 0 12 15.5 A3.5 3.5 0 1 0 12 8.5 Z M19.4 13.5 L21 12 L19.4 10.5 L19.8 8.3 L17.6 7.5 L16.8 5.4 L14.5 5.8 L13 4 L11 4 L9.5 5.8 L7.2 5.4 L6.4 7.5 L4.2 8.3 L4.6 10.5 L3 12 L4.6 13.5 L4.2 15.7 L6.4 16.5 L7.2 18.6 L9.5 18.2 L11 20 L13 20 L14.5 18.2 L16.8 18.6 L17.6 16.5 L19.8 15.7 Z"
      fill="#e2e8f0"
      stroke="#0f172a"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
  </svg>
);

export const JettisonIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M12 2 L15 8 L15 16 L9 16 L9 8 Z" fill="#38bdf8" stroke="#0c4a6e" strokeWidth="1.5" />
    <path d="M5 11 L7 13 L5 21 L3 19 Z" fill="#f97316" stroke="#7c2d12" strokeWidth="1.3" />
    <path d="M19 11 L17 13 L19 21 L21 19 Z" fill="#f97316" stroke="#7c2d12" strokeWidth="1.3" />
  </svg>
);

export const BoosterFlameIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 28 28" className={className} aria-hidden="true">
    <path
      d="M15.5 2 L7 14.5 H13.5 L11.5 26 L21.5 12.5 H15 L15.5 2 Z"
      fill="#22d3ee"
      stroke="#1e1b4b"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path
      d="M14.8 6.5 L10.2 13.5 H14.5 L13.2 21 L18.4 13.5 H14.2 Z"
      fill="#f0f9ff"
    />
  </svg>
);


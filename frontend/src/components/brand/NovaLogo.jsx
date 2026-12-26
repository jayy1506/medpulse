import React from 'react';

/**
 * Lexi Intelligence Mark Component (exported as NovaLogo for backward compatibility)
 * Renders the GyaanLab MedPulse Lexi Intelligence mark in Heritage Forest & Gold.
 */
export const NovaLogo = ({ size = 24, className = '' }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 160 160"
    width={size}
    height={size}
    className={className}
    style={{ minWidth: size, minHeight: size }}
    aria-hidden="true"
  >
    <rect width="160" height="160" rx="40" fill="var(--heritage-forest, #12352E)" />
    <path
      d="M80 20 C86 58 102 74 140 80 C102 86 86 102 80 140 C74 102 58 86 20 80 C58 74 74 58 80 20 Z"
      fill="var(--heritage-gold, #C7B58A)"
      fillOpacity="0.88"
    />
    <polyline
      points="22,80 52,80 64,60 80,104 94,70 102,80 138,80"
      fill="none"
      stroke="#FFFFFF"
      strokeWidth="6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export default NovaLogo;

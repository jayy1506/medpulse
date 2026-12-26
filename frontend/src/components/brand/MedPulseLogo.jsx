import React from 'react';
import { Link } from 'react-router-dom';
import { BRAND_CONFIG } from '../../config/brand';

export const MedPulseIcon = ({ className = 'w-8 h-8', showCross = true }) => (
  <svg
    viewBox="0 0 48 48"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Heritage Forest Squircle Container */}
    <rect width="48" height="48" rx="12" fill="#12352E" />

    {/* Subtle Clinical Cross Motif */}
    {showCross && (
      <path
        d="M24 10V38M10 24H38"
        stroke="#C7B58A"
        strokeOpacity="0.28"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
    )}

    {/* Dynamic Heartbeat / Pulse Wave Line */}
    <path
      d="M8 24H16L19 15L23 33L27 19L30 27L33 24H40"
      stroke="#F5F3ED"
      strokeWidth="3.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />

    {/* Heritage Gold Pulse Node */}
    <circle cx="23" cy="33" r="2.4" fill="#C7B58A" />
  </svg>
);

export const MedPulseLogo = ({
  showTagline = false,
  size = 'md',
  to = '/',
  className = ''
}) => {
  const iconSizes = {
    sm: 'w-7 h-7',
    md: 'w-9 h-9',
    lg: 'w-11 h-11'
  };

  const textSizes = {
    sm: 'text-base',
    md: 'text-lg',
    lg: 'text-xl'
  };

  const content = (
    <div className={`flex items-center gap-2.5 group select-none ${className}`}>
      <div className="transition-transform duration-200 group-hover:scale-105">
        <MedPulseIcon className={iconSizes[size] || iconSizes.md} />
      </div>
      <div className="flex flex-col leading-tight">
        <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-[#8E7C52]">
          {BRAND_CONFIG.parentBrand}
        </span>
        <div className={`font-serif font-bold tracking-tight text-[#12352E] ${textSizes[size] || textSizes.md}`}>
          {BRAND_CONFIG.shortProductName}
        </div>
        <span className="text-[10px] text-[#525854] font-medium tracking-wide">
          {showTagline ? BRAND_CONFIG.parentTagline : BRAND_CONFIG.productPositioning}
        </span>
      </div>
    </div>
  );

  return to ? (
    <Link to={to} className="focus:outline-none focus-visible:ring-2 focus-visible:ring-[#12352E] rounded-xl">
      {content}
    </Link>
  ) : (
    content
  );
};

export default MedPulseLogo;

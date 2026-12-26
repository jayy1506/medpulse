import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { MedPulseLogo } from '../components/brand/MedPulseLogo';
import { BRAND_CONFIG } from '../config/brand';
import {
  ChevronRight,
  ShieldCheck,
  BookOpen,
  ClipboardCheck,
  Sparkles,
  FlaskConical,
  BriefcaseMedical
} from 'lucide-react';

const ECOSYSTEM_PILLARS = [
  { name: BRAND_CONFIG.workspaces.library, desc: 'INC CBME Curriculum', icon: BookOpen },
  { name: BRAND_CONFIG.workspaces.quiz, desc: 'Server-Graded Exams', icon: ClipboardCheck },
  { name: BRAND_CONFIG.ai.fullName, desc: 'Personal Nursing AI', icon: Sparkles },
  { name: BRAND_CONFIG.workspaces.virtualLab, desc: 'Virtual Clinical Labs', icon: FlaskConical },
  { name: BRAND_CONFIG.workspaces.clinicalLogbook, desc: BRAND_CONFIG.workspaces.skillsPassport, icon: BriefcaseMedical }
];

export const LandingPage = () => {
  const { currentUser, role } = useAuth();

  const getPortalDestination = () => {
    if (!currentUser) return '/login';
    if (role === 'admin' || role === 'super_admin' || role === 'principal') return '/admin/dashboard';
    if (role === 'faculty' || role === 'hod') return '/faculty/dashboard';
    return '/dashboard';
  };

  const portalPath = getPortalDestination();

  return (
    <div className="min-h-screen bg-[#F5F3ED] text-[#202522] font-sans flex flex-col justify-between overflow-x-hidden selection:bg-[#12352E] selection:text-white">
      {/* 1. Parent Brand Institutional Strip */}
      <div className="bg-[#12352E] text-[#F5F3ED] text-[11px] sm:text-xs py-1.5 px-4 text-center font-medium flex items-center justify-center gap-2 shrink-0 border-b border-[#C7B58A]/30">
        <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#C7B58A]" />
        <span className="tracking-[0.14em] uppercase text-[10px] font-semibold text-[#C7B58A]">
          {BRAND_CONFIG.parentTagline}
        </span>
        <span className="opacity-50">&bull;</span>
        <span>{BRAND_CONFIG.productName} &mdash; {BRAND_CONFIG.productPositioning}</span>
      </div>

      {/* 2. Navigation Header */}
      <header className="bg-white border-b border-[#E2DFD7] px-4 sm:px-8 py-3 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <MedPulseLogo size="md" showTagline={false} />
        </div>

        <div className="flex items-center gap-3">
          <Link
            to={portalPath}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#12352E] hover:bg-[#0D2822] text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <span>{currentUser ? 'Open Workspace' : 'Sign In to Portal'}</span>
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>
      </header>

      {/* 3. Main Hero Section */}
      <main className="flex-1 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 flex flex-col justify-center items-center text-center my-auto">
        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white border border-[#C7B58A]/60 text-[#12352E] text-[11px] font-semibold tracking-wider uppercase mb-5">
          <span>{BRAND_CONFIG.parentBrand}</span>
          <span className="text-[#C7B58A]">&bull;</span>
          <span>{BRAND_CONFIG.productPositioning}</span>
        </div>

        <h1 className="font-serif text-3xl sm:text-5xl lg:text-[3.35rem] font-bold text-[#12352E] tracking-tight leading-[1.1] max-w-4xl">
          {BRAND_CONFIG.productName} &mdash;{' '}
          <span className="text-[#202522] font-semibold">
            {BRAND_CONFIG.productTagline}
          </span>
        </h1>

        <p className="text-sm sm:text-base text-[#525854] font-normal leading-relaxed max-w-2xl mt-4 sm:mt-5">
          An institutional nursing education ecosystem uniting Applied Anatomy, Physiology,
          Clinical Biochemistry, and Nutrition with server-graded assessments, clinical portfolios,
          and {BRAND_CONFIG.ai.fullName}.
        </p>

        {/* Primary CTA */}
        <div className="mt-7 sm:mt-8 flex items-center justify-center w-full sm:w-auto">
          <Link
            to={portalPath}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-3 rounded-lg bg-[#12352E] hover:bg-[#0D2822] text-white font-semibold text-sm shadow-xs transition-colors cursor-pointer group"
          >
            <span>{currentUser ? 'Enter Student Workspace' : 'Enter Institutional Portal'}</span>
            <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>

        {/* 5-Module Ecosystem Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 w-full mt-10">
          {ECOSYSTEM_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.name}
                className="bg-white border border-[#E2DFD7] rounded-lg p-3.5 text-left"
              >
                <div className="w-8 h-8 rounded-md bg-[#EBF2EF] text-[#12352E] flex items-center justify-center mb-2.5">
                  <Icon className="w-4 h-4" />
                </div>
                <div className="text-xs font-bold text-[#12352E]">{pillar.name}</div>
                <div className="text-[11px] text-[#525854] mt-0.5">{pillar.desc}</div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-center gap-2 text-[11px] sm:text-xs font-medium text-[#525854] mt-7">
          <ShieldCheck className="w-4 h-4 text-[#12352E] shrink-0" />
          <span>Strict Institutional Access &bull; Verified Indian Nursing Council (INC) CBME Standard</span>
        </div>
      </main>

      {/* 4. Footer */}
      <footer className="bg-white border-t border-[#E2DFD7] py-3.5 px-4 text-center shrink-0">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#525854]">
          <div className="flex items-center gap-2">
            <MedPulseLogo size="sm" showTagline={false} />
            <span>&bull; {BRAND_CONFIG.parentTagline}</span>
          </div>
          <div>
            {BRAND_CONFIG.productName} &bull; {BRAND_CONFIG.productPositioning}
          </div>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;

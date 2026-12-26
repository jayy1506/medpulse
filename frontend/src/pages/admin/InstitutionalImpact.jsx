import React, { useState, useEffect, useCallback } from 'react';
import BackToDashboardBar from '../../components/layout/BackToDashboardBar';
import { apiClient } from '../../api/client';
import {
  Building2,
  Users,
  BookOpen,
  ClipboardCheck,
  Sparkles,
  IndianRupee,
  RefreshCw,
  Database,
  CheckCircle2
} from 'lucide-react';

export const InstitutionalImpact = () => {
  const [impact, setImpact] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const loadImpact = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await apiClient('/api/analytics/institutional-impact');
      if (res?.success && res.impact) {
        setImpact(res.impact);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load institutional impact metrics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadImpact();
  }, [loadImpact]);

  return (
    <div className="min-h-screen bg-[#F5F3ED] text-[#202522] pb-16 font-sans">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        <BackToDashboardBar breadcrumbs={[{ label: 'Institutional Impact' }]} />
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-[#C7B58A]/60 text-[#12352E] text-xs font-bold mb-2">
              <Building2 className="w-4 h-4 text-[#8E7C52]" />
              <span>Institutional Impact &amp; Pilot Readiness</span>
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#12352E] tracking-tight">
              Stakeholder Telemetry &amp; Funding Dashboard
            </h1>
            <p className="text-sm text-[#525854] mt-1">
              Live MongoDB counts across users, curriculum, assessments, and Lexi Intelligence usage — zero fabricated metrics.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#DCE8EE] text-xs font-bold text-[#123B50]">
              <Database className="w-3.5 h-3.5 text-[#159A91]" />
              {impact?.dataSource === 'mongodb_live' ? 'Live MongoDB' : 'Status: Checking'}
            </span>
            <button
              type="button"
              onClick={loadImpact}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#123B50] hover:bg-[#159A91] text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-xl text-xs font-semibold">
            {errorMsg}
          </div>
        )}

        {/* Primary KPI Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl p-5 border border-[#DCE8EE] shadow-sm">
            <div className="flex items-center justify-between text-xs font-bold text-[#607D8B]">
              <span>Enrolled Students</span>
              <Users className="w-4 h-4 text-[#159A91]" />
            </div>
            <div className="text-3xl font-black text-[#123B50] mt-2">
              {impact?.users?.students ?? 0}
            </div>
            <div className="text-[11px] text-[#607D8B] mt-1">
              Faculty: {impact?.users?.faculty ?? 0} &bull; Admins: {impact?.users?.admins ?? 0}
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-[#DCE8EE] shadow-sm">
            <div className="flex items-center justify-between text-xs font-bold text-[#607D8B]">
              <span>Curriculum Units &amp; MCQs</span>
              <BookOpen className="w-4 h-4 text-[#159A91]" />
            </div>
            <div className="text-3xl font-black text-[#123B50] mt-2">
              {impact?.curriculum?.subtopics ?? 0}
            </div>
            <div className="text-[11px] text-[#607D8B] mt-1">
              Chapters: {impact?.curriculum?.chapters ?? 0} &bull; Questions: {impact?.curriculum?.questions ?? 0}
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-[#DCE8EE] shadow-sm">
            <div className="flex items-center justify-between text-xs font-bold text-[#607D8B]">
              <span>Server-Graded Attempts</span>
              <ClipboardCheck className="w-4 h-4 text-[#159A91]" />
            </div>
            <div className="text-3xl font-black text-[#123B50] mt-2">
              {impact?.assessments?.totalAttempts ?? 0}
            </div>
            <div className="text-[11px] text-[#607D8B] mt-1">
              Pass Rate: {impact?.assessments?.passRatePercent ?? 0}% ({impact?.assessments?.passedAttempts ?? 0} passed)
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-[#DCE8EE] shadow-sm">
            <div className="flex items-center justify-between text-xs font-bold text-[#607D8B]">
              <span>Lexi Intelligence Usage</span>
              <Sparkles className="w-4 h-4 text-[#159A91]" />
            </div>
            <div className="text-3xl font-black text-[#123B50] mt-2">
              {impact?.aiUsage?.totalNovaQueries ?? 0}
            </div>
            <div className="text-[11px] text-[#607D8B] mt-1">
              Conversations: {impact?.aiUsage?.totalConversations ?? 0}
            </div>
          </div>
        </div>

        {/* Studio Governance & Pilot Budget */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl p-6 border border-[#DCE8EE] shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[#159A91]" />
              <h2 className="text-base font-extrabold text-[#123B50]">Faculty Governance &amp; Content Quality</h2>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-[#F8FBFD] border border-[#DCE8EE]">
                <div className="text-xs font-bold text-[#607D8B]">Published Studio Drafts</div>
                <div className="text-2xl font-black text-emerald-600 mt-1">
                  {impact?.curriculum?.publishedDrafts ?? 0}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[#F8FBFD] border border-[#DCE8EE]">
                <div className="text-xs font-bold text-[#607D8B]">Pending Faculty Review</div>
                <div className="text-2xl font-black text-amber-600 mt-1">
                  {impact?.curriculum?.pendingDrafts ?? 0}
                </div>
              </div>
            </div>
            <p className="text-xs text-[#607D8B]">
              All AI-generated MCQs, flashcards, and model answers pass through MedPulse Studio&apos;s faculty review queue before student release.
            </p>
          </div>

          <div className="bg-white rounded-2xl p-6 border border-[#DCE8EE] shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <IndianRupee className="w-5 h-5 text-[#159A91]" />
              <h2 className="text-base font-extrabold text-[#123B50]">
                Monthly Pilot Infrastructure Budget (~&#8377;{impact?.pilotBudgetTargetInr ?? 5000}/mo)
              </h2>
            </div>
            <ul className="space-y-2 text-xs text-[#263746]">
              <li className="flex justify-between py-1 border-b border-[#DCE8EE]">
                <span>Frontend Hosting (Cloudflare Pages)</span>
                <span className="font-bold">&#8377;0 (Free Tier)</span>
              </li>
              <li className="flex justify-between py-1 border-b border-[#DCE8EE]">
                <span>Backend API (Render Starter / Standard)</span>
                <span className="font-bold">~&#8377;600 &ndash; &#8377;2,100</span>
              </li>
              <li className="flex justify-between py-1 border-b border-[#DCE8EE]">
                <span>Database &amp; Cache (MongoDB Atlas + Upstash Redis)</span>
                <span className="font-bold">~&#8377;0 &ndash; &#8377;1,200</span>
              </li>
              <li className="flex justify-between py-1">
                <span>AI Providers (Gemini Flash + NVIDIA NIM with Redis Caching)</span>
                <span className="font-bold">~&#8377;1,000 &ndash; &#8377;1,700</span>
              </li>
            </ul>
            <p className="text-[11px] text-[#607D8B]">
              See <code className="font-bold">COST_ESTIMATION.md</code> in the repository root for full unit economics.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default InstitutionalImpact;

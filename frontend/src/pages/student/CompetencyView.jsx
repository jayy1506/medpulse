import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { Award, TrendingUp, AlertTriangle, CheckCircle2, BookOpen, RefreshCw, Users, Sparkles } from 'lucide-react';

export const CompetencyView = () => {
  const { isFaculty, isAdmin } = useAuth();
  const canViewCohort = isFaculty || isAdmin;

  const [report, setReport] = useState(null);
  const [cohort, setCohort] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('personal'); // 'personal' | 'cohort'

  const loadAnalytics = async () => {
    setLoading(true);
    try {
      const [compRes, cohortRes] = await Promise.all([
        apiClient('/api/analytics/competency'),
        canViewCohort ? apiClient('/api/analytics/cohort') : Promise.resolve(null)
      ]);
      if (compRes?.success && compRes.report) setReport(compRes.report);
      if (cohortRes?.success && cohortRes.cohort) setCohort(cohortRes.cohort);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canViewCohort]);

  return (
    <div className="min-h-screen bg-[#F0F6F8] text-[#263746] pb-16 font-sans">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-[#159A91]">
              Rule-Based Academic Mastery Tracker
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-[#123B50]">
              Competency Intelligence Engine
            </h1>
            <p className="text-xs text-neutral-600 mt-1">
              {report?.disclaimer || 'Academic knowledge mastery indicator only — not a substitute for clinical competency certification.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {canViewCohort && (
              <div className="flex bg-white border border-neutral-200 rounded-xl p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setTab('personal')}
                  className={`px-3 py-1.5 rounded-lg cursor-pointer ${tab === 'personal' ? 'bg-[#123B50] text-white' : 'text-neutral-600'}`}
                >
                  My Mastery
                </button>
                <button
                  type="button"
                  onClick={() => setTab('cohort')}
                  className={`px-3 py-1.5 rounded-lg cursor-pointer ${tab === 'cohort' ? 'bg-[#123B50] text-white' : 'text-neutral-600'}`}
                >
                  Cohort Analytics
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={loadAnalytics}
              className="p-2 bg-white border border-neutral-200 rounded-xl hover:border-[#159A91] cursor-pointer"
              title="Refresh analytics"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="bg-white rounded-3xl p-10 text-center border border-neutral-200 text-xs font-semibold text-neutral-500">
            Computing mastery metrics from verified assessments...
          </div>
        ) : tab === 'cohort' && cohort ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-neutral-200">
                <div className="text-xs font-bold text-neutral-500">Registered Students</div>
                <div className="text-2xl font-black text-[#123B50] mt-1">{cohort.totalStudents}</div>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-neutral-200">
                <div className="text-xs font-bold text-neutral-500">Attempts Analyzed</div>
                <div className="text-2xl font-black text-[#159A91] mt-1">{cohort.totalAttemptsAnalyzed || 0}</div>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-neutral-200">
                <div className="text-xs font-bold text-neutral-500">Average Cohort Accuracy</div>
                <div className="text-2xl font-black text-[#123B50] mt-1">{cohort.averageCohortAccuracy}%</div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white p-6 rounded-3xl border border-neutral-200 space-y-3">
                <h2 className="font-black text-sm text-[#123B50] flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-600" />
                  Students Requiring Support (&lt; 75% Avg)
                </h2>
                {cohort.studentsNeedingSupport?.length === 0 ? (
                  <p className="text-xs text-neutral-500">No students currently below the 75% INC benchmark.</p>
                ) : (
                  <div className="space-y-2">
                    {cohort.studentsNeedingSupport.map((s) => (
                      <div key={s.studentId} className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-bold text-[#123B50]">{s.studentName}</div>
                          <div className="text-neutral-500">{s.studentEmail || s.studentId}</div>
                        </div>
                        <span className="font-black text-amber-800">{s.averageAccuracy}% ({s.attempts} attempts)</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white p-6 rounded-3xl border border-neutral-200 space-y-3">
                <h2 className="font-black text-sm text-[#123B50] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600" />
                  Common Cohort Learning Gaps
                </h2>
                {cohort.commonWeakTopics?.length === 0 ? (
                  <p className="text-xs text-neutral-500">No common weak topics detected yet.</p>
                ) : (
                  <div className="space-y-2">
                    {cohort.commonWeakTopics.map((t) => (
                      <div key={t.topic} className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 flex items-center justify-between text-xs">
                        <span className="font-bold text-[#123B50]">{t.topic}</span>
                        <span className="font-black text-red-600">{t.averageAccuracy}% ({t.attempts} attempts)</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Summary Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-neutral-200">
                <div className="flex items-center justify-between text-xs font-bold text-neutral-500">
                  <span>Overall Accuracy</span>
                  <Award className="w-4 h-4 text-[#159A91]" />
                </div>
                <div className="text-2xl font-black text-[#123B50] mt-1">{report?.overallAccuracy || 0}%</div>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-neutral-200">
                <div className="flex items-center justify-between text-xs font-bold text-neutral-500">
                  <span>Completed Assessments</span>
                  <TrendingUp className="w-4 h-4 text-[#159A91]" />
                </div>
                <div className="text-2xl font-black text-[#123B50] mt-1">{report?.totalAttempts || 0}</div>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-neutral-200">
                <div className="flex items-center justify-between text-xs font-bold text-neutral-500">
                  <span>Completed Curriculum Units</span>
                  <BookOpen className="w-4 h-4 text-[#159A91]" />
                </div>
                <div className="text-2xl font-black text-[#123B50] mt-1">{report?.totalCompletedUnits || 0}</div>
              </div>
            </div>

            {/* Subject Mastery Breakdown */}
            <div className="bg-white p-6 rounded-3xl border border-neutral-200 space-y-4">
              <h2 className="font-black text-base text-[#123B50]">Subject-Wise Competency Mastery</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(report?.subjectMastery || []).map((s) => (
                  <div key={s.key} className="p-4 rounded-2xl bg-neutral-50 border border-neutral-200 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-black text-[#123B50]">{s.subject}</span>
                      <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                        s.masteryLevel === 'Mastered'
                          ? 'bg-emerald-50 text-emerald-700'
                          : s.masteryLevel === 'Developing'
                          ? 'bg-amber-50 text-amber-800'
                          : 'bg-neutral-200 text-neutral-700'
                      }`}>
                        {s.masteryLevel}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-neutral-200 rounded-full overflow-hidden">
                      <div className="h-full bg-[#159A91] transition-all" style={{ width: `${s.masteryScore}%` }} />
                    </div>
                    <div className="flex justify-between text-[11px] text-neutral-500 font-semibold">
                      <span>Accuracy: {s.averageAccuracy}% ({s.attemptsCount} attempts)</span>
                      <span>Units: {s.completedUnits}/{s.totalUnits}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Weak & Strong Concepts + Revision Plan */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white p-6 rounded-3xl border border-neutral-200 space-y-3">
                <h2 className="font-black text-sm text-[#123B50] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#159A91]" />
                  Recommended Revision Plan
                </h2>
                {(report?.recommendedRevision || []).length === 0 ? (
                  <p className="text-xs text-neutral-500">
                    Complete unit assessments in <Link to="/syllabus" className="text-[#159A91] font-bold underline">MedPulse Learn</Link> to generate personalized revision targets.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {report.recommendedRevision.map((r) => (
                      <div key={r.topic} className="p-3 rounded-xl bg-[#E9F5F3] border border-[#159A91]/20 text-xs space-y-1">
                        <div className="flex justify-between font-bold text-[#123B50]">
                          <span>{r.topic}</span>
                          <span className="text-amber-700">{r.currentAccuracy}%</span>
                        </div>
                        <p className="text-neutral-600">{r.action}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white p-6 rounded-3xl border border-neutral-200 space-y-3">
                <h2 className="font-black text-sm text-[#123B50] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Mastered Topics (&ge; 75%)
                </h2>
                {(report?.strongTopics || []).length === 0 ? (
                  <p className="text-xs text-neutral-500">No mastered topics recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {report.strongTopics.slice(0, 6).map((t) => (
                      <div key={t.topic} className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200 flex justify-between text-xs">
                        <span className="font-bold text-[#123B50]">{t.topic}</span>
                        <span className="font-black text-emerald-700">{t.averageAccuracy}%</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default CompetencyView;

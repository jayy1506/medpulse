import React, { useState, useCallback } from 'react';
import { useParams, useLocation } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { useApiQuery, invalidateQueryPrefix } from '../../queries/useQueryClient';
import { useToast } from '../../context/ToastContext';
import BackToDashboardBar from '../../components/layout/BackToDashboardBar';
import {
  User,
  BookOpen,
  ClipboardList,
  Video,
  Stethoscope,
  Sparkles,
  Clock,
  MessageSquarePlus,
  RefreshCw,
  Printer,
  AlertCircle,
  CheckCircle2,
  XCircle,
  ChevronDown,
  ChevronRight
} from 'lucide-react';

const TABS = [
  { id: 'overview', label: 'Academic & Subjects', icon: BookOpen },
  { id: 'assessments', label: 'Assessment History', icon: ClipboardList },
  { id: 'lectures', label: 'Lecture Analytics', icon: Video },
  { id: 'clinical', label: 'Clinical & Skills', icon: Stethoscope },
  { id: 'lexi', label: 'Lexi Analytics', icon: Sparkles },
  { id: 'timeline', label: 'Timeline & Feedback', icon: Clock }
];

const getInitials = (name = '') =>
  String(name)
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'ST';

export const StudentProfilePage = () => {
  const { studentId } = useParams();
  const location = useLocation();
  const { showToast } = useToast();

  const returnTo = location.state?.returnTo || '/faculty/students';
  const encodedId = encodeURIComponent(studentId || '');

  const [activeTab, setActiveTab] = useState('overview');
  const [expandedSubjects, setExpandedSubjects] = useState({});

  // Load overview first (Phase 5 optimization), then load detailed tab sections on demand
  const {
    data: overviewRes,
    loading,
    error: errorMsg,
    refetch: refetchOverview
  } = useApiQuery(`/api/v1/faculty/students/${encodedId}/overview`, { enabled: Boolean(studentId) });

  const {
    data: progressRes,
    refetch: refetchProgress
  } = useApiQuery(`/api/v1/faculty/students/${encodedId}/progress`, {
    enabled: Boolean(studentId) && (activeTab === 'overview' || activeTab === 'lectures')
  });

  const {
    data: assessmentsRes,
    refetch: refetchAssessments
  } = useApiQuery(`/api/v1/faculty/students/${encodedId}/assessments`, {
    enabled: Boolean(studentId) && activeTab === 'assessments'
  });

  const {
    data: clinicalRes,
    refetch: refetchClinical
  } = useApiQuery(`/api/v1/faculty/students/${encodedId}/clinical`, {
    enabled: Boolean(studentId) && activeTab === 'clinical'
  });

  const {
    data: activityRes,
    refetch: refetchActivity
  } = useApiQuery(`/api/v1/faculty/students/${encodedId}/activity`, {
    enabled: Boolean(studentId) && (activeTab === 'lexi' || activeTab === 'timeline')
  });

  const data = {
    profile: overviewRes?.profile || null,
    summary: overviewRes?.summary || null,
    subjectProgress: progressRes?.subjectProgress || [],
    videoAnalytics: progressRes?.videoAnalytics || [],
    attempts: assessmentsRes?.attempts || [],
    clinical: clinicalRes?.clinical || null,
    lexiAnalytics: activityRes?.lexiAnalytics || null,
    feedback: activityRes?.feedback || [],
    timeline: activityRes?.timeline || []
  };

  // Feedback form
  const [fbCategory, setFbCategory] = useState('feedback');
  const [fbSubject, setFbSubject] = useState('General');
  const [fbTopic, setFbTopic] = useState('');
  const [fbComment, setFbComment] = useState('');
  const [submittingFb, setSubmittingFb] = useState(false);

  const loadProfile = useCallback(async () => {
    invalidateQueryPrefix(`/api/v1/faculty/students/${encodedId}`);
    await Promise.all([
      refetchOverview(),
      activeTab === 'overview' || activeTab === 'lectures' ? refetchProgress() : Promise.resolve(),
      activeTab === 'assessments' ? refetchAssessments() : Promise.resolve(),
      activeTab === 'clinical' ? refetchClinical() : Promise.resolve(),
      activeTab === 'lexi' || activeTab === 'timeline' ? refetchActivity() : Promise.resolve()
    ]);
  }, [encodedId, activeTab, refetchOverview, refetchProgress, refetchAssessments, refetchClinical, refetchActivity]);

  const handleFeedbackSubmit = async (e) => {
    e.preventDefault();
    if (!fbComment.trim()) return;
    setSubmittingFb(true);
    try {
      const res = await apiClient(`/api/v1/faculty/students/${encodedId}/feedback`, {
        method: 'POST',
        body: JSON.stringify({
          category: fbCategory,
          subject: fbSubject,
          recommendedTopic: fbTopic,
          comment: fbComment.trim(),
          sharedWithStudent: true
        })
      });
      if (!res?.success) throw new Error(res?.error || 'Failed to save feedback.');
      showToast('Faculty feedback saved to student profile.', 'success');
      setFbComment('');
      setFbTopic('');
      await loadProfile();
    } catch (err) {
      showToast(err.message || 'Failed to submit feedback.', 'error');
    } finally {
      setSubmittingFb(false);
    }
  };

  const toggleSubject = (subName) => {
    setExpandedSubjects((prev) => ({ ...prev, [subName]: !prev[subName] }));
  };

  const profile = data?.profile;
  const summary = data?.summary;

  return (
    <div className="min-h-screen bg-[#F5F3ED] text-[#202522] pb-16 font-sans">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        <BackToDashboardBar
          backTo={returnTo}
          backLabel="Back to My Students"
          breadcrumbs={[
            { label: 'My Students', to: returnTo },
            { label: profile?.name || 'Student 360° Profile' }
          ]}
          rightActions={
            <>
              <button
                type="button"
                onClick={loadProfile}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#DCE8EE] text-xs font-bold text-[#123B50] cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#12352E] hover:bg-[#0D2822] text-white text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print / Save PDF Report</span>
              </button>
            </>
          }
        />

        {errorMsg ? (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 flex items-center justify-between gap-3 text-xs text-rose-800 font-semibold">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button type="button" onClick={loadProfile} className="px-3 py-1.5 rounded-xl bg-rose-700 text-white font-bold cursor-pointer">
              Retry
            </button>
          </div>
        ) : loading || !profile ? (
          <div className="space-y-4">
            <div className="h-36 bg-white rounded-2xl border border-[#DCE8EE] animate-pulse" />
            <div className="h-64 bg-white rounded-2xl border border-[#DCE8EE] animate-pulse" />
          </div>
        ) : (
          <>
            {/* Student Header Card */}
            <div className="bg-white rounded-2xl border border-[#DCE8EE] p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="flex items-start gap-4">
                <div className="w-16 h-16 rounded-full bg-[#E9F5F3] border-2 border-[#159A91]/40 flex items-center justify-center text-xl font-black text-[#123B50] shrink-0">
                  {getInitials(profile.name)}
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl sm:text-2xl font-black text-[#123B50]">{profile.name}</h1>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 capitalize">
                      {profile.accountStatus}
                    </span>
                  </div>
                  <p className="text-xs text-[#607D8B]">{profile.email}</p>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-[#123B50] pt-1">
                    <span>Enrollment: <strong className="font-mono">{profile.enrollmentNumber}</strong></span>
                    <span>&bull;</span>
                    <span>{profile.nursingProgram}</span>
                    <span>&bull;</span>
                    <span>Sem: {profile.semester}</span>
                    <span>&bull;</span>
                    <span>Batch: {profile.batch}</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-3 gap-3 text-center">
                <div className="px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#DCE8EE]">
                  <div className="text-[10px] text-[#607D8B] font-bold">Completion</div>
                  <div className="text-base font-black text-[#123B50]">{summary.courseCompletion}%</div>
                </div>
                <div className="px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#DCE8EE]">
                  <div className="text-[10px] text-[#607D8B] font-bold">Tests</div>
                  <div className="text-base font-black text-[#123B50]">{summary.testsAttempted}</div>
                </div>
                <div className="px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#DCE8EE]">
                  <div className="text-[10px] text-[#607D8B] font-bold">Avg Score</div>
                  <div className="text-base font-black text-[#159A91]">
                    {summary.averageScore === null ? 'N/A' : `${summary.averageScore}%`}
                  </div>
                </div>
                <div className="px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#DCE8EE]">
                  <div className="text-[10px] text-[#607D8B] font-bold">Lectures</div>
                  <div className="text-base font-black text-[#123B50]">
                    {summary.lecturesCompleted}/{summary.totalPublishedLectures}
                  </div>
                </div>
                <div className="px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#DCE8EE]">
                  <div className="text-[10px] text-[#607D8B] font-bold">Clinical Hrs</div>
                  <div className="text-base font-black text-[#123B50]">{summary.verifiedClinicalHours}h</div>
                </div>
                <div className="px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#DCE8EE]">
                  <div className="text-[10px] text-[#607D8B] font-bold">Modules</div>
                  <div className="text-base font-black text-[#123B50]">
                    {summary.completedModules}/{summary.totalModules}
                  </div>
                </div>
              </div>
            </div>

            {/* Section Tabs */}
            <div className="flex flex-wrap gap-1.5 p-1.5 bg-white rounded-2xl border border-[#DCE8EE]">
              {TABS.map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      active ? 'bg-[#123B50] text-white' : 'text-[#607D8B] hover:text-[#123B50] hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tab Content */}
            {activeTab === 'overview' && (
              <div className="bg-white rounded-2xl border border-[#DCE8EE] p-5 shadow-xs space-y-4">
                <h2 className="text-sm font-black text-[#123B50]">Subject &amp; Module Progress (Dynamic Curriculum)</h2>
                {data.subjectProgress?.length === 0 ? (
                  <p className="text-xs text-[#607D8B]">No curriculum chapters configured yet.</p>
                ) : (
                  <div className="space-y-3">
                    {data.subjectProgress.map((sub) => {
                      const isOpen = Boolean(expandedSubjects[sub.subject]);
                      return (
                        <div key={sub.subject} className="border border-[#DCE8EE] rounded-xl overflow-hidden">
                          <button
                            type="button"
                            onClick={() => toggleSubject(sub.subject)}
                            className="w-full px-4 py-3 bg-[#F8FAFC] flex items-center justify-between text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-2">
                              {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                              <span className="text-xs font-bold text-[#123B50]">{sub.subject}</span>
                            </div>
                            <span className="text-xs font-bold text-[#159A91]">
                              {sub.completedChapters}/{sub.totalChapters} chapters ({sub.completionPercent}%)
                            </span>
                          </button>
                          {isOpen && (
                            <div className="divide-y divide-[#EEF4F7] px-4 py-2">
                              {sub.chapters.map((ch) => (
                                <div key={ch.id} className="py-2 flex items-center justify-between text-xs">
                                  <span className="font-medium text-[#123B50]">
                                    Module {ch.order}: {ch.title}
                                  </span>
                                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    ch.completed ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                                  }`}>
                                    {ch.completed ? 'Completed' : 'Pending'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'assessments' && (
              <div className="bg-white rounded-2xl border border-[#DCE8EE] p-5 shadow-xs space-y-4">
                <h2 className="text-sm font-black text-[#123B50]">Complete Assessment History ({data.attempts?.length || 0})</h2>
                {data.attempts?.length === 0 ? (
                  <p className="text-xs text-[#607D8B]">This student has not attempted any assessments yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="border-b border-[#DCE8EE] text-[11px] font-bold uppercase text-[#607D8B]">
                        <tr>
                          <th className="py-2.5 px-3">Assessment</th>
                          <th className="py-2.5 px-3">Score</th>
                          <th className="py-2.5 px-3">Percentage</th>
                          <th className="py-2.5 px-3">Result</th>
                          <th className="py-2.5 px-3">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EEF4F7]">
                        {data.attempts.map((a) => (
                          <tr key={a._id}>
                            <td className="py-2.5 px-3 font-semibold text-[#123B50]">{a.topicTitle || a.scopeId}</td>
                            <td className="py-2.5 px-3 font-bold">{a.score}/{a.totalQuestions}</td>
                            <td className="py-2.5 px-3 font-bold">{a.percentage}%</td>
                            <td className="py-2.5 px-3">
                              {a.passed ? (
                                <span className="inline-flex items-center gap-1 text-emerald-700 font-bold"><CheckCircle2 className="w-3.5 h-3.5" /> Pass</span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-rose-700 font-bold"><XCircle className="w-3.5 h-3.5" /> Fail</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-[#607D8B]">{new Date(a.timestamp || a.createdAt).toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'lectures' && (
              <div className="bg-white rounded-2xl border border-[#DCE8EE] p-5 shadow-xs space-y-4">
                <h2 className="text-sm font-black text-[#123B50]">Video Lecture Playback Analytics</h2>
                {data.videoAnalytics?.length === 0 ? (
                  <p className="text-xs text-[#607D8B]">No lecture playback records recorded yet.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {data.videoAnalytics.map((v) => (
                      <div key={v.id} className="p-3.5 rounded-xl border border-[#DCE8EE] flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#123B50] truncate">{v.title}</div>
                          <div className="text-[11px] text-[#607D8B]">{v.subject} · Watched {Math.round((v.watchedSeconds || 0) / 60)}m</div>
                        </div>
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          v.completed ? 'bg-emerald-50 text-emerald-700' : 'bg-sky-50 text-sky-700'
                        }`}>
                          {v.completed ? 'Completed' : `${v.completionPercent}%`}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'clinical' && (
              <div className="bg-white rounded-2xl border border-[#DCE8EE] p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-black text-[#123B50]">Clinical Logbook &amp; Skills Passport</h2>
                  <span className="text-xs font-bold text-[#159A91]">
                    Verified Hours: {data.clinical?.verifiedHours ?? 0}h · Pending Logs: {data.clinical?.pendingCount ?? 0}
                  </span>
                </div>
                {data.clinical?.logs?.length === 0 ? (
                  <p className="text-xs text-[#607D8B]">No clinical log entries submitted yet.</p>
                ) : (
                  <div className="space-y-2">
                    {data.clinical.logs.map((l) => (
                      <div key={l._id} className="p-3 rounded-xl border border-[#DCE8EE] flex items-center justify-between text-xs">
                        <div>
                          <div className="font-bold text-[#123B50]">{l.procedureName}</div>
                          <div className="text-[11px] text-[#607D8B]">{l.department} · {l.hours}h · {l.supervisionLevel}</div>
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-[#123B50] capitalize">
                          {l.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'lexi' && (
              <div className="bg-white rounded-2xl border border-[#DCE8EE] p-5 shadow-xs space-y-3">
                <h2 className="text-sm font-black text-[#123B50]">Lexi Learning Analytics (Aggregate Only)</h2>
                <p className="text-xs text-[#607D8B]">
                  Private AI conversations are protected. Only aggregate subject exploration counts are shown.
                </p>
                {data.lexiAnalytics?.subjectsExplored?.length === 0 ? (
                  <p className="text-xs text-[#607D8B]">No Lexi Intelligence interactions recorded yet.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {data.lexiAnalytics.subjectsExplored.map((item) => (
                      <div key={item.subject} className="p-3 rounded-xl border border-[#DCE8EE]">
                        <div className="text-xs font-bold text-[#123B50]">{item.subject}</div>
                        <div className="text-lg font-black text-[#159A91] mt-1">{item.interactions} queries</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'timeline' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="bg-white rounded-2xl border border-[#DCE8EE] p-5 shadow-xs space-y-4">
                  <h2 className="text-sm font-black text-[#123B50] flex items-center gap-2">
                    <MessageSquarePlus className="w-4 h-4 text-[#159A91]" />
                    <span>Add Faculty Feedback / Remediation</span>
                  </h2>
                  <form onSubmit={handleFeedbackSubmit} className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <select
                        value={fbCategory}
                        onChange={(e) => setFbCategory(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-[#DCE8EE] text-xs font-semibold"
                      >
                        <option value="feedback">Academic Feedback</option>
                        <option value="remediation">Remediation Plan</option>
                        <option value="commendation">Commendation</option>
                        <option value="follow_up">Follow-up Required</option>
                      </select>
                      <input
                        type="text"
                        value={fbSubject}
                        onChange={(e) => setFbSubject(e.target.value)}
                        placeholder="Subject (e.g. Anatomy)"
                        className="px-3 py-2 rounded-xl border border-[#DCE8EE] text-xs"
                      />
                    </div>
                    <input
                      type="text"
                      value={fbTopic}
                      onChange={(e) => setFbTopic(e.target.value)}
                      placeholder="Recommended revision topic (optional)"
                      className="w-full px-3 py-2 rounded-xl border border-[#DCE8EE] text-xs"
                    />
                    <textarea
                      rows={3}
                      required
                      value={fbComment}
                      onChange={(e) => setFbComment(e.target.value)}
                      placeholder="Write constructive academic feedback or remediation instructions..."
                      className="w-full px-3 py-2 rounded-xl border border-[#DCE8EE] text-xs"
                    />
                    <button
                      type="submit"
                      disabled={submittingFb}
                      className="px-4 py-2 rounded-xl bg-[#159A91] hover:bg-[#123B50] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {submittingFb ? 'Saving...' : 'Save Feedback'}
                    </button>
                  </form>

                  <div className="pt-3 border-t border-[#EEF4F7] space-y-2">
                    <h3 className="text-xs font-bold text-[#607D8B]">Recorded Faculty Feedback ({data.feedback?.length || 0})</h3>
                    {data.feedback?.map((f) => (
                      <div key={f._id} className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DCE8EE] text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#123B50] capitalize">{f.category} · {f.subject}</span>
                          <span className="text-[10px] text-[#607D8B]">{new Date(f.createdAt).toLocaleDateString()}</span>
                        </div>
                        <p className="text-[#123B50]">{f.comment}</p>
                        {f.recommendedTopic && (
                          <p className="text-[11px] text-[#159A91] font-semibold">Revision: {f.recommendedTopic}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-[#DCE8EE] p-5 shadow-xs space-y-3">
                  <h2 className="text-sm font-black text-[#123B50]">Chronological Activity Timeline</h2>
                  {data.timeline?.length === 0 ? (
                    <p className="text-xs text-[#607D8B]">No academic activity recorded yet.</p>
                  ) : (
                    <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                      {data.timeline.map((item, idx) => (
                        <div key={`${item.type}-${idx}`} className="p-3 rounded-xl border border-[#EEF4F7] flex items-start justify-between gap-3 text-xs">
                          <div>
                            <div className="font-bold text-[#123B50]">{item.title}</div>
                            <div className="text-[11px] text-[#607D8B]">{item.detail}</div>
                          </div>
                          <span className="text-[10px] text-[#607D8B] shrink-0">
                            {new Date(item.timestamp).toLocaleDateString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default StudentProfilePage;

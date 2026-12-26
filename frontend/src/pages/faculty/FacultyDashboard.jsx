import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import BackToDashboardBar from '../../components/layout/BackToDashboardBar';
import { FacultyLectureManager } from '../../components/curriculum/FacultyLectureManager';
import {
  Stethoscope,
  BookOpen,
  ClipboardList,
  PlusCircle,
  TrendingUp,
  ArrowUpRight,
  Sparkles,
  CheckCircle2,
  XCircle,
  Trash2,
  RefreshCw,
  Clock,
  FileText,
  Users
} from 'lucide-react';

const DRAFT_TYPE_LABELS = {
  question: 'MCQ Question',
  flashcard: 'Flashcard',
  model_answer: 'Model Answer',
  summary: 'Chapter Summary'
};

const STATUS_BADGES = {
  pending_review: 'bg-amber-100 text-amber-800 border-amber-200',
  approved: 'bg-sky-100 text-sky-800 border-sky-200',
  published: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  rejected: 'bg-rose-100 text-rose-800 border-rose-200'
};

const SUBJECT_OPTIONS = ['Biochemistry', 'Anatomy', 'Physiology', 'Nutrition'];

export const FacultyDashboard = () => {
  const { role } = useAuth();
  const { showToast } = useToast();

  const [overview, setOverview] = useState(null);
  const [rosterSummary, setRosterSummary] = useState(null);
  const [drafts, setDrafts] = useState([]);
  const [statusFilter, setStatusFilter] = useState('pending_review');
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [reviewingId, setReviewingId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Generator form state
  const [draftType, setDraftType] = useState('question');
  const [subject, setSubject] = useState('Biochemistry');
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState('medium');
  const [marks, setMarks] = useState(5);
  const [sourceText, setSourceText] = useState('');

  const loadStudio = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const query = statusFilter === 'all' ? '' : `?status=${encodeURIComponent(statusFilter)}`;
      const [ovRes, drRes, stuRes] = await Promise.all([
        apiClient('/api/studio/overview'),
        apiClient(`/api/studio/drafts${query}`),
        apiClient('/api/faculty/students?limit=1').catch(() => null)
      ]);
      if (ovRes?.success) setOverview(ovRes.overview);
      if (drRes?.success) setDrafts(drRes.drafts || []);
      if (stuRes?.success) setRosterSummary(stuRes.summary || null);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load MedPulse Studio.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadStudio();
  }, [loadStudio]);

  const handleGenerateDraft = async (e) => {
    e.preventDefault();
    if (topic.trim().length < 3) {
      setErrorMsg('Please enter a topic of at least 3 characters.');
      return;
    }
    setGenerating(true);
    setErrorMsg('');
    try {
      const res = await apiClient('/api/studio/drafts/generate', {
        method: 'POST',
        body: {
          draftType,
          subject,
          topic: topic.trim(),
          difficulty,
          marks: Number(marks) || 5,
          sourceText: sourceText.trim()
        }
      });
      if (res?.success && res.draft) {
        showToast('AI draft created and added to Pending Review queue.', 'success');
        setTopic('');
        setSourceText('');
        setStatusFilter('pending_review');
        await loadStudio();
      }
    } catch (err) {
      setErrorMsg(err.message || 'AI draft generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleReviewAction = async (draftId, action) => {
    setReviewingId(draftId);
    setErrorMsg('');
    try {
      const res = await apiClient(`/api/studio/drafts/${draftId}/review`, {
        method: 'PATCH',
        body: { action }
      });
      if (res?.success) {
        const msg =
          action === 'publish'
            ? 'Draft published! MCQs are now live in the Question Bank.'
            : action === 'approve'
              ? 'Draft approved.'
              : 'Draft rejected.';
        showToast(msg, 'success');
        await loadStudio();
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update draft status.');
    } finally {
      setReviewingId('');
    }
  };

  const handleDeleteDraft = async (draftId) => {
    setReviewingId(draftId);
    setErrorMsg('');
    try {
      const res = await apiClient(`/api/studio/drafts/${draftId}`, { method: 'DELETE' });
      if (res?.success) {
        showToast('Draft removed from queue.', 'info');
        await loadStudio();
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to delete draft.');
    } finally {
      setReviewingId('');
    }
  };

  const availableSubjects =
    overview?.assignedSubjects?.length > 0 ? overview.assignedSubjects : SUBJECT_OPTIONS;

  return (
    <div className="min-h-screen bg-[#F5F3ED] text-[#202522] pb-16 font-sans">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {(role === 'admin' || role === 'super_admin' || role === 'principal') && (
          <BackToDashboardBar
            backTo="/admin/dashboard"
            backLabel="Back to Admin Dashboard"
            breadcrumbs={[{ label: 'Faculty Studio' }]}
          />
        )}
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-[#E2DFD7] text-[#12352E] text-xs font-bold mb-2">
              <Stethoscope className="w-4 h-4 text-[#8E7C52]" />
              <span>GyaanLab MedPulse &bull; Faculty Studio</span>
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#12352E] tracking-tight">
              Faculty Studio &amp; Curriculum Review Queue
            </h1>
            <p className="text-sm text-[#525854] mt-1">
              Generate Lexi-assisted MCQs, flashcards, and model answers. All AI drafts require explicit faculty review before publication.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/faculty/students"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#12352E] hover:bg-[#159A91] text-white rounded-xl text-xs font-bold shadow-sm transition-colors"
            >
              <Users className="w-4 h-4" />
              My Students ({rosterSummary?.enrolledStudents ?? '—'})
            </Link>
            <Link
              to="/faculty/questions"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#159A91] hover:bg-[#123B50] text-white rounded-xl text-xs font-bold shadow-sm transition-colors"
            >
              <PlusCircle className="w-4 h-4" />
              Question Bank
            </Link>
            <Link
              to="/faculty/results"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#DCE8EE] hover:border-[#159A91] text-[#123B50] rounded-xl text-xs font-bold transition-colors"
            >
              <ClipboardList className="w-4 h-4 text-[#159A91]" />
              Student Results
            </Link>
            <Link
              to="/competency"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#DCE8EE] hover:border-[#159A91] text-[#123B50] rounded-xl text-xs font-bold transition-colors"
            >
              <TrendingUp className="w-4 h-4 text-[#159A91]" />
              Cohort Mastery
            </Link>
            <Link
              to="/impact"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#DCE8EE] hover:border-[#159A91] text-[#123B50] rounded-xl text-xs font-bold transition-colors"
            >
              <TrendingUp className="w-4 h-4 text-[#159A91]" />
              Institutional Impact
            </Link>
            <Link
              to="/syllabus"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#DCE8EE] hover:border-[#159A91] text-[#123B50] rounded-xl text-xs font-bold transition-colors"
            >
              <BookOpen className="w-4 h-4 text-[#159A91]" />
              Curriculum
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Overview KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Link
            to="/faculty/students"
            className="bg-white rounded-2xl p-4 border border-[#DCE8EE] hover:border-[#159A91] shadow-sm transition-colors block"
          >
            <div className="text-xs font-bold text-[#607D8B]">Enrolled Students</div>
            <div className="text-2xl font-black text-[#123B50] mt-1">
              {rosterSummary?.enrolledStudents ?? 0}
            </div>
          </Link>
          <div className="bg-white rounded-2xl p-4 border border-[#DCE8EE] shadow-sm">
            <div className="text-xs font-bold text-[#607D8B]">Pending Review</div>
            <div className="text-2xl font-black text-amber-600 mt-1">
              {overview?.draftCounts?.pending_review ?? 0}
            </div>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-[#DCE8EE] shadow-sm">
            <div className="text-xs font-bold text-[#607D8B]">Published Drafts</div>
            <div className="text-2xl font-black text-emerald-600 mt-1">
              {overview?.draftCounts?.published ?? 0}
            </div>
          </div>
          <Link
            to="/faculty/results"
            className="bg-white rounded-2xl p-4 border border-[#DCE8EE] hover:border-[#159A91] shadow-sm transition-colors block"
          >
            <div className="text-xs font-bold text-[#607D8B]">Cohort Avg Accuracy</div>
            <div className="text-2xl font-black text-[#159A91] mt-1">
              {(rosterSummary?.totalSubmissions ?? overview?.cohortSummary?.totalAttemptsEvaluated ?? 0) > 0
                ? `${rosterSummary?.averageCohortScore ?? overview?.cohortSummary?.averageAccuracyPercent ?? 0}%`
                : 'N/A'}
            </div>
          </Link>
        </div>

        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-xl text-xs font-semibold">
            {errorMsg}
          </div>
        )}

        {/* Main Studio Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: AI Draft Generator */}
          <form
            onSubmit={handleGenerateDraft}
            className="lg:col-span-5 bg-white rounded-2xl p-5 sm:p-6 border border-[#DCE8EE] shadow-sm space-y-4"
          >
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-[#159A91]/10 text-[#159A91] flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#123B50]">AI Draft Generator</h2>
                <p className="text-xs text-[#607D8B]">Drafts enter Pending Review before students see them</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#123B50] mb-1">Draft Type</label>
                <select
                  value={draftType}
                  onChange={(e) => setDraftType(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#DCE8EE] bg-[#F8FBFD] text-xs font-semibold text-[#123B50]"
                >
                  <option value="question">MCQ Question</option>
                  <option value="flashcard">Flashcard</option>
                  <option value="model_answer">Model Answer</option>
                  <option value="summary">Chapter Summary</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#123B50] mb-1">Subject</label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#DCE8EE] bg-[#F8FBFD] text-xs font-semibold text-[#123B50]"
                >
                  {availableSubjects.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#123B50] mb-1">
                Topic / Learning Objective
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g., Rate-limiting enzymes of glycolysis"
                className="w-full px-3 py-2 rounded-xl border border-[#DCE8EE] bg-[#F8FBFD] text-xs text-[#123B50]"
                required
              />
            </div>

            {draftType === 'question' && (
              <div>
                <label className="block text-xs font-bold text-[#123B50] mb-1">Difficulty</label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#DCE8EE] bg-[#F8FBFD] text-xs font-semibold text-[#123B50]"
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>
            )}

            {draftType === 'model_answer' && (
              <div>
                <label className="block text-xs font-bold text-[#123B50] mb-1">Allocated Marks</label>
                <select
                  value={marks}
                  onChange={(e) => setMarks(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-[#DCE8EE] bg-[#F8FBFD] text-xs font-semibold text-[#123B50]"
                >
                  <option value={2}>2 Marks</option>
                  <option value={3}>3 Marks</option>
                  <option value={5}>5 Marks</option>
                  <option value={10}>10 Marks</option>
                  <option value={15}>15 Marks</option>
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#123B50] mb-1">
                Reference Excerpt (Optional)
              </label>
              <textarea
                rows={3}
                value={sourceText}
                onChange={(e) => setSourceText(e.target.value)}
                placeholder="Paste faculty-approved notes or textbook excerpt to ground the AI draft..."
                className="w-full px-3 py-2 rounded-xl border border-[#DCE8EE] bg-[#F8FBFD] text-xs text-[#123B50]"
              />
            </div>

            <button
              type="submit"
              disabled={generating}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#159A91] hover:bg-[#123B50] disabled:opacity-60 text-white text-xs font-extrabold transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {generating ? 'Generating AI Draft...' : 'Generate Draft for Review'}
            </button>
          </form>

          {/* Right: Review Queue */}
          <div className="lg:col-span-7 bg-white rounded-2xl p-5 sm:p-6 border border-[#DCE8EE] shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#159A91]" />
                <h2 className="text-base font-extrabold text-[#123B50]">AI Draft Review Queue</h2>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {['pending_review', 'published', 'approved', 'rejected', 'all'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      statusFilter === st
                        ? 'bg-[#123B50] text-white'
                        : 'bg-[#F0F6F8] text-[#607D8B] hover:text-[#123B50]'
                    }`}
                  >
                    {st.replace('_', ' ')}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={loadStudio}
                  title="Refresh queue"
                  className="p-1.5 rounded-lg bg-[#F0F6F8] text-[#123B50] hover:bg-[#DCE8EE] cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {loading ? (
              <div className="py-10 text-center text-xs font-semibold text-[#607D8B]">
                Loading review queue...
              </div>
            ) : drafts.length === 0 ? (
              <div className="py-10 text-center rounded-xl bg-[#F8FBFD] border border-dashed border-[#DCE8EE] text-xs text-[#607D8B]">
                No drafts found for filter <span className="font-bold">{statusFilter.replace('_', ' ')}</span>.
              </div>
            ) : (
              <div className="space-y-4">
                {drafts.map((draft) => {
                  const isBusy = reviewingId === draft._id;
                  return (
                    <div
                      key={draft._id}
                      className="rounded-xl border border-[#DCE8EE] bg-[#F8FBFD] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-[#123B50] text-white text-[10px] font-bold">
                            {DRAFT_TYPE_LABELS[draft.draftType] || draft.draftType}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-white border border-[#DCE8EE] text-[#123B50] text-[10px] font-bold">
                            {draft.subject}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                              STATUS_BADGES[draft.status] || 'bg-neutral-100 text-neutral-700'
                            }`}
                          >
                            {draft.status.replace('_', ' ')}
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 text-[10px] text-[#607D8B]">
                          <Clock className="w-3 h-3" />
                          {new Date(draft.createdAt).toLocaleDateString()}
                        </span>
                      </div>

                      <div className="text-xs font-bold text-[#123B50]">{draft.title}</div>

                      {draft.draftType === 'question' && draft.payload && (
                        <div className="space-y-2 text-xs text-[#263746]">
                          <p className="font-semibold">{draft.payload.text}</p>
                          <ul className="space-y-1">
                            {(draft.payload.options || []).map((opt, idx) => (
                              <li
                                key={idx}
                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] ${
                                  idx === draft.payload.answer
                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-bold'
                                    : 'bg-white border-[#DCE8EE]'
                                }`}
                              >
                                {String.fromCharCode(65 + idx)}. {opt}
                              </li>
                            ))}
                          </ul>
                          {draft.payload.explanation && (
                            <p className="text-[11px] text-[#607D8B] italic">
                              Rationale: {draft.payload.explanation}
                            </p>
                          )}
                        </div>
                      )}

                      {draft.draftType === 'flashcard' && draft.payload && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          <div className="p-2.5 rounded-lg bg-white border border-[#DCE8EE]">
                            <span className="block text-[10px] font-bold text-[#607D8B] uppercase">Front</span>
                            {draft.payload.front}
                          </div>
                          <div className="p-2.5 rounded-lg bg-white border border-[#DCE8EE]">
                            <span className="block text-[10px] font-bold text-[#607D8B] uppercase">Back</span>
                            {draft.payload.back}
                          </div>
                        </div>
                      )}

                      {(draft.draftType === 'summary' || draft.draftType === 'model_answer') &&
                        draft.payload && (
                          <div className="p-3 rounded-lg bg-white border border-[#DCE8EE] text-xs whitespace-pre-wrap max-h-48 overflow-y-auto">
                            {draft.payload.content}
                          </div>
                        )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DCE8EE]">
                        <span className="text-[10px] text-[#607D8B]">
                          Model: {draft.aiModel || 'Gemini'} · Author: {draft.createdBy?.name || 'Faculty'}
                        </span>

                        <div className="flex flex-wrap items-center gap-2">
                          {(draft.status === 'pending_review' || draft.status === 'approved') && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleReviewAction(draft._id, 'publish')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Publish
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleReviewAction(draft._id, 'reject')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 disabled:opacity-50 text-rose-700 text-[11px] font-bold cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Reject
                              </button>
                            </>
                          )}
                          {draft.status !== 'published' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeleteDraft(draft._id)}
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white hover:bg-rose-50 border border-[#DCE8EE] text-[#607D8B] hover:text-rose-700 text-[11px] font-bold cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Faculty Lecture Library Management */}
        <FacultyLectureManager />
      </div>
    </div>
  );
};

export default FacultyDashboard;

import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, getApiUrl } from '../../api/client';
import { getSessionToken } from '../../utils/authSession';
import BackToDashboardBar from '../layout/BackToDashboardBar';
import {
  Search,
  CheckCircle,
  XCircle,
  Stethoscope,
  Clock,
  RefreshCw,
  Download,
  AlertCircle,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ArrowUpDown,
  ClipboardList
} from 'lucide-react';

const STATUS_BADGE = {
  'Not Started': 'bg-slate-100 text-slate-700 border-slate-200',
  'In Progress': 'bg-sky-50 text-sky-700 border-sky-200',
  Passed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Needs Attention': 'bg-amber-50 text-amber-800 border-amber-200'
};

const ACCOUNT_BADGE = {
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  inactive: 'bg-slate-100 text-slate-600 border-slate-200',
  suspended: 'bg-rose-50 text-rose-700 border-rose-200'
};

const formatDateTime = (iso) => {
  if (!iso) return 'No activity';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'No activity';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
};

export const StudentAssessmentAuditView = ({
  badgeLabel = 'INC CBME Continuous Internal Assessment Dashboard',
  title = 'Student Assessment Records & Audit',
  subtitle = 'Authoritative enrolled student roster with course completion, assessment attempts, and academic status.',
  breadcrumbLabel = 'Student Assessment Records & Audit'
}) => {
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('roster'); // 'roster' | 'attempts'
  const [students, setStudents] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [summary, setSummary] = useState({
    enrolledStudents: 0,
    totalSubmissions: 0,
    averageCohortScore: null,
    attemptPassRate: null,
    uniqueStudentPassRate: null,
    activeCurriculumModules: 0
  });
  const [filterOptions, setFilterOptions] = useState({
    programs: [],
    semesters: [],
    batches: [],
    subjects: []
  });
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });

  // Filters & sorting
  const [search, setSearch] = useState('');
  const [program, setProgram] = useState('all');
  const [semester, setSemester] = useState('all');
  const [batch, setBatch] = useState('all');
  const [subject, setSubject] = useState('all');
  const [assessmentStatus, setAssessmentStatus] = useState('all');
  const [sortBy, setSortBy] = useState('name');
  const [sortDir, setSortDir] = useState('asc');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [exporting, setExporting] = useState(false);

  const buildQueryString = useCallback(
    (includePagination = true) => {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (program !== 'all') params.set('program', program);
      if (semester !== 'all') params.set('semester', semester);
      if (batch !== 'all') params.set('batch', batch);
      if (subject !== 'all') params.set('subject', subject);
      if (assessmentStatus !== 'all') params.set('assessmentStatus', assessmentStatus);
      params.set('sortBy', sortBy);
      params.set('sortDir', sortDir);
      if (includePagination) {
        params.set('page', String(page));
        params.set('limit', '25');
      }
      return params.toString();
    },
    [search, program, semester, batch, subject, assessmentStatus, sortBy, sortDir, page]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const qs = buildQueryString(true);
      const [rosterRes, attemptsRes] = await Promise.all([
        apiClient(`/api/faculty/students?${qs}`),
        apiClient('/api/assessments/attempts?limit=500')
      ]);

      if (!rosterRes?.success) {
        throw new Error(rosterRes?.error || 'Failed to load enrolled student roster.');
      }

      setStudents(Array.isArray(rosterRes.students) ? rosterRes.students : []);
      setSummary(rosterRes.summary || {});
      setFilterOptions(rosterRes.filterOptions || { programs: [], semesters: [], batches: [], subjects: [] });
      setPagination(rosterRes.pagination || { page: 1, limit: 25, total: 0, totalPages: 1 });

      if (attemptsRes?.success && Array.isArray(attemptsRes.attempts)) {
        setAttempts(
          attemptsRes.attempts.map((a) => ({
            id: a._id,
            studentId: a.studentId,
            studentName: a.studentName || 'Student',
            studentEmail: a.studentEmail || a.studentId || '',
            topicTitle: a.scopeName || a.topicTitle || 'Assessment',
            score: a.score ?? 0,
            totalQuestions: a.totalQuestions ?? 0,
            percentage: a.percentage ?? 0,
            passed: Boolean(a.passed),
            timeSpentFormatted: a.timeSpentSeconds
              ? `${Math.max(1, Math.round(a.timeSpentSeconds / 60))} min`
              : 'N/A',
            completedAt: a.timestamp ? new Date(a.timestamp).toLocaleString() : '—'
          }))
        );
      } else {
        setAttempts([]);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Unable to load assessment records from server.');
    } finally {
      setLoading(false);
    }
  }, [buildQueryString]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleResetFilters = () => {
    setSearch('');
    setProgram('all');
    setSemester('all');
    setBatch('all');
    setSubject('all');
    setAssessmentStatus('all');
    setSortBy('name');
    setSortDir('asc');
    setPage(1);
  };

  const handleToggleSort = (field) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir('asc');
    }
    setPage(1);
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      if (activeTab === 'roster') {
        const qs = buildQueryString(false);
        const token = getSessionToken();
        const res = await fetch(getApiUrl(`/api/faculty/students/export?${qs}`), {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        if (!res.ok) throw new Error('Failed to export student roster CSV.');
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `medpulse_student_roster_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
      } else {
        const escapeCell = (v) => {
          const s = String(v ?? '');
          const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
          return `"${safe.replace(/"/g, '""')}"`;
        };
        const headers = ['Student Name', 'Email', 'Assessment', 'Score', 'Total Questions', 'Percentage', 'Result', 'Completed At'];
        const rows = filteredAttempts.map((a) =>
          [a.studentName, a.studentEmail, a.topicTitle, a.score, a.totalQuestions, `${a.percentage}%`, a.passed ? 'PASS' : 'FAIL', a.completedAt]
            .map(escapeCell)
            .join(',')
        );
        const csv = [headers.map(escapeCell).join(','), ...rows].join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `medpulse_assessment_attempts_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
      }
    } catch (err) {
      setErrorMsg(err.message || 'CSV export failed.');
    } finally {
      setExporting(false);
    }
  };

  const filteredAttempts = attempts.filter((a) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (a.studentName || '').toLowerCase().includes(q) ||
      (a.studentEmail || '').toLowerCase().includes(q) ||
      (a.topicTitle || '').toLowerCase().includes(q)
    );
  });

  const hasActiveFilters =
    search.trim() !== '' ||
    program !== 'all' ||
    semester !== 'all' ||
    batch !== 'all' ||
    subject !== 'all' ||
    assessmentStatus !== 'all';

  return (
    <div className="min-h-screen bg-[#F5F3ED] text-[#202522] pb-16 font-sans">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-5">
        <BackToDashboardBar
          breadcrumbs={[{ label: breadcrumbLabel }]}
          rightActions={
            <>
              <button
                type="button"
                onClick={loadData}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#DCE8EE] hover:border-[#159A91] text-xs font-bold text-[#123B50] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={exporting || loading}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#12352E] hover:bg-[#0D2822] text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exporting ? 'Exporting...' : 'Export Filtered CSV'}</span>
              </button>
            </>
          }
        />

        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-[#C7B58A]/60 text-[#12352E] text-xs font-bold mb-2">
              <Stethoscope className="w-3.5 h-3.5 text-[#8E7C52]" />
              <span>{badgeLabel}</span>
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#12352E] tracking-tight">{title}</h1>
            <p className="text-xs sm:text-sm text-[#525854] mt-1">{subtitle}</p>
          </div>

          {/* Tab Switcher */}
          <div className="flex items-center gap-1 p-1 bg-white rounded-xl border border-[#E2DFD7] self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setActiveTab('roster')}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'roster' ? 'bg-[#12352E] text-white shadow-2xs' : 'text-[#525854] hover:text-[#12352E]'
              }`}
            >
              Student Roster &amp; Completion ({summary.enrolledStudents ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('attempts')}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'attempts' ? 'bg-[#12352E] text-white shadow-2xs' : 'text-[#525854] hover:text-[#12352E]'
              }`}
            >
              All Test Attempts ({summary.totalSubmissions ?? attempts.length})
            </button>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-[#DCE8EE] p-4 sm:p-5 shadow-xs">
            <span className="text-[11px] font-bold text-[#607D8B] uppercase tracking-wider block">
              Enrolled Students
            </span>
            <p className="text-2xl sm:text-3xl font-black text-[#159A91] mt-1">
              {loading ? '—' : summary.enrolledStudents ?? 0}
            </p>
            <span className="text-[11px] text-[#607D8B] font-medium">Authorized cohort records</span>
          </div>

          <div className="bg-white rounded-2xl border border-[#DCE8EE] p-4 sm:p-5 shadow-xs">
            <span className="text-[11px] font-bold text-[#607D8B] uppercase tracking-wider block">
              Total Submissions
            </span>
            <p className="text-2xl sm:text-3xl font-black text-[#123B50] mt-1">
              {loading ? '—' : summary.totalSubmissions ?? 0}
            </p>
            <span className="text-[11px] text-[#607D8B] font-medium">
              Across {summary.activeCurriculumModules || 0} curriculum modules
            </span>
          </div>

          <div className="bg-white rounded-2xl border border-[#DCE8EE] p-4 sm:p-5 shadow-xs">
            <span className="text-[11px] font-bold text-[#607D8B] uppercase tracking-wider block">
              Average Cohort Score
            </span>
            <p className="text-2xl sm:text-3xl font-black text-[#123B50] mt-1">
              {loading ? '—' : summary.averageCohortScore === null || summary.averageCohortScore === undefined ? 'N/A' : `${summary.averageCohortScore}%`}
            </p>
            <span className="text-[11px] text-[#607D8B] font-medium">Eligible graded attempts only</span>
          </div>

          <div className="bg-white rounded-2xl border border-[#DCE8EE] p-4 sm:p-5 shadow-xs">
            <span className="text-[11px] font-bold text-[#607D8B] uppercase tracking-wider block">
              Competency Pass Rate
            </span>
            <p className="text-2xl sm:text-3xl font-black text-[#123B50] mt-1">
              {loading ? '—' : summary.attemptPassRate === null || summary.attemptPassRate === undefined ? 'N/A' : `${summary.attemptPassRate}%`}
            </p>
            <span className="text-[11px] text-[#607D8B] font-medium">
              {summary.uniqueStudentPassRate !== null && summary.uniqueStudentPassRate !== undefined
                ? `Unique students: ${summary.uniqueStudentPassRate}%`
                : 'No graded attempts yet'}
            </span>
          </div>
        </div>

        {/* Search & Filters Bar */}
        <div className="bg-white rounded-2xl border border-[#DCE8EE] p-4 shadow-xs space-y-3">
          <div className="flex flex-col lg:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#607D8B] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search by student name, email, or enrollment number..."
                className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#DCE8EE] text-xs font-medium text-[#123B50] focus:outline-none focus:border-[#159A91]"
              />
            </div>

            {activeTab === 'roster' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-wrap gap-2">
                <select
                  aria-label="Filter by program"
                  value={program}
                  onChange={(e) => {
                    setProgram(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-2 rounded-xl border border-[#DCE8EE] bg-white text-xs font-semibold text-[#123B50]"
                >
                  <option value="all">All Programs</option>
                  {filterOptions.programs.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>

                <select
                  aria-label="Filter by semester"
                  value={semester}
                  onChange={(e) => {
                    setSemester(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-2 rounded-xl border border-[#DCE8EE] bg-white text-xs font-semibold text-[#123B50]"
                >
                  <option value="all">All Semesters</option>
                  {filterOptions.semesters.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>

                <select
                  aria-label="Filter by batch"
                  value={batch}
                  onChange={(e) => {
                    setBatch(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-2 rounded-xl border border-[#DCE8EE] bg-white text-xs font-semibold text-[#123B50]"
                >
                  <option value="all">All Batches</option>
                  {filterOptions.batches.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>

                <select
                  aria-label="Filter by subject"
                  value={subject}
                  onChange={(e) => {
                    setSubject(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-2 rounded-xl border border-[#DCE8EE] bg-white text-xs font-semibold text-[#123B50]"
                >
                  <option value="all">All Subjects</option>
                  {filterOptions.subjects.map((sub) => (
                    <option key={sub} value={sub}>{sub}</option>
                  ))}
                </select>

                <select
                  aria-label="Filter by assessment status"
                  value={assessmentStatus}
                  onChange={(e) => {
                    setAssessmentStatus(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-2 rounded-xl border border-[#DCE8EE] bg-white text-xs font-semibold text-[#123B50]"
                >
                  <option value="all">All Statuses</option>
                  <option value="not_started">Not Started</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Passed / Completed</option>
                  <option value="requires_attention">Needs Attention</option>
                </select>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl border border-[#DCE8EE] hover:bg-slate-50 text-xs font-bold text-[#607D8B] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* API Error State (distinct from empty results) */}
        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-rose-800 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={loadData}
              className="px-3.5 py-1.5 rounded-xl bg-rose-700 text-white text-xs font-bold hover:bg-rose-800 cursor-pointer self-start sm:self-auto"
            >
              Retry
            </button>
          </div>
        )}

        {/* Main Content Table */}
        {activeTab === 'roster' ? (
          <div className="bg-white rounded-2xl border border-[#DCE8EE] shadow-xs overflow-hidden">
            {loading ? (
              <div className="p-6 space-y-3" aria-busy="true" aria-label="Loading student roster">
                {[1, 2, 3, 4, 5].map((row) => (
                  <div key={row} className="h-12 bg-slate-100 rounded-xl animate-pulse" />
                ))}
              </div>
            ) : students.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <ClipboardList className="w-10 h-10 text-[#90A4AE] mx-auto" />
                <p className="text-sm font-bold text-[#123B50]">
                  {hasActiveFilters ? 'No enrolled students match the active filters.' : 'No enrolled students found in your authorized cohort.'}
                </p>
                <p className="text-xs text-[#607D8B]">
                  {hasActiveFilters
                    ? 'Try clearing or adjusting your search and filter criteria.'
                    : 'Students added and enrolled by an administrator will appear here automatically.'}
                </p>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto max-h-[65vh]">
                  <table className="w-full text-left border-collapse min-w-[1040px]">
                    <thead className="sticky top-0 z-10 bg-[#F8FAFC] border-b border-[#DCE8EE] text-[11px] font-bold uppercase tracking-wider text-[#607D8B]">
                      <tr>
                        <th className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => handleToggleSort('name')}
                            className="inline-flex items-center gap-1 hover:text-[#123B50] cursor-pointer"
                          >
                            <span>Student</span>
                            <ArrowUpDown className="w-3 h-3" />
                          </button>
                        </th>
                        <th className="py-3 px-3">Enrollment</th>
                        <th className="py-3 px-3">Program / Sem / Batch</th>
                        <th className="py-3 px-3">Assigned Subjects</th>
                        <th className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() => handleToggleSort('courseCompletion')}
                            className="inline-flex items-center gap-1 hover:text-[#123B50] cursor-pointer"
                          >
                            <span>Completion</span>
                            <ArrowUpDown className="w-3 h-3" />
                          </button>
                        </th>
                        <th className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() => handleToggleSort('testsAttempted')}
                            className="inline-flex items-center gap-1 hover:text-[#123B50] cursor-pointer"
                          >
                            <span>Tests</span>
                            <ArrowUpDown className="w-3 h-3" />
                          </button>
                        </th>
                        <th className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() => handleToggleSort('averageScore')}
                            className="inline-flex items-center gap-1 hover:text-[#123B50] cursor-pointer"
                          >
                            <span>Avg Score</span>
                            <ArrowUpDown className="w-3 h-3" />
                          </button>
                        </th>
                        <th className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() => handleToggleSort('lastActivityAt')}
                            className="inline-flex items-center gap-1 hover:text-[#123B50] cursor-pointer"
                          >
                            <span>Last Activity</span>
                            <ArrowUpDown className="w-3 h-3" />
                          </button>
                        </th>
                        <th className="py-3 px-3">Account</th>
                        <th className="py-3 px-3">Assessment Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF4F7] text-xs">
                      {students.map((stu) => (
                        <tr key={stu.id} className="hover:bg-[#F8FBFC] transition-colors">
                          <td className="py-3 px-4 max-w-[220px]">
                            <button
                              type="button"
                              onClick={() => navigate(`/faculty/students/${stu.id}`)}
                              className="text-left group cursor-pointer"
                            >
                              <div className="font-bold text-[#123B50] group-hover:text-[#159A91] truncate">
                                {stu.name}
                              </div>
                              <div className="text-[11px] text-[#607D8B] truncate" title={stu.email}>
                                {stu.email}
                              </div>
                            </button>
                          </td>
                          <td className="py-3 px-3 font-mono text-[11px] text-[#123B50]">
                            {stu.enrollmentNumber}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-[#123B50]">{stu.nursingProgram}</div>
                            <div className="text-[11px] text-[#607D8B]">
                              Sem: {stu.semester} · Batch: {stu.batch}
                            </div>
                          </td>
                          <td className="py-3 px-3 max-w-[180px]">
                            {stu.assignedSubjects?.length > 0 ? (
                              <span className="text-[11px] text-[#123B50] line-clamp-2">
                                {stu.assignedSubjects.join(', ')}
                              </span>
                            ) : (
                              <span className="text-[11px] text-[#607D8B]">Core Curriculum</span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2">
                              <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-[#159A91] rounded-full"
                                  style={{ width: `${stu.courseCompletion}%` }}
                                />
                              </div>
                              <span className="font-bold text-[#123B50]">{stu.courseCompletion}%</span>
                            </div>
                          </td>
                          <td className="py-3 px-3 font-bold text-[#123B50]">{stu.testsAttempted}</td>
                          <td className="py-3 px-3 font-bold text-[#123B50]">
                            {stu.averageScore === null ? '—' : `${stu.averageScore}%`}
                          </td>
                          <td className="py-3 px-3 text-[11px] text-[#607D8B]">
                            {formatDateTime(stu.lastActivityAt)}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border capitalize ${
                                ACCOUNT_BADGE[stu.accountStatus] || ACCOUNT_BADGE.active
                              }`}
                            >
                              {stu.accountStatus}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                STATUS_BADGE[stu.assessmentStatus] || STATUS_BADGE['Not Started']
                              }`}
                            >
                              {stu.assessmentStatus}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => navigate(`/faculty/students/${stu.id}`)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#E9F5F3] hover:bg-[#159A91] text-[#123B50] hover:text-white text-[11px] font-bold transition-colors cursor-pointer"
                            >
                              <span>View Details</span>
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                <div className="px-4 py-3 border-t border-[#EEF4F7] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#607D8B]">
                  <span>
                    Showing {students.length} of {pagination.total} enrolled students (Page {pagination.page} of {pagination.totalPages})
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={pagination.page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-[#DCE8EE] bg-white text-[#123B50] font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Prev</span>
                    </button>
                    <button
                      type="button"
                      disabled={pagination.page >= pagination.totalPages}
                      onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-[#DCE8EE] bg-white text-[#123B50] font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-[#DCE8EE] shadow-xs overflow-hidden">
            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3, 4].map((r) => (
                  <div key={r} className="h-12 bg-slate-100 rounded-xl animate-pulse" />
                ))}
              </div>
            ) : filteredAttempts.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <Clock className="w-10 h-10 text-[#90A4AE] mx-auto" />
                <p className="text-sm font-bold text-[#123B50]">No assessment submissions recorded yet.</p>
                <p className="text-xs text-[#607D8B]">
                  Enrolled students with zero attempts are visible in the Student Roster &amp; Completion tab with &ldquo;Not Started&rdquo; status.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[65vh]">
                <table className="w-full text-left border-collapse min-w-[780px]">
                  <thead className="sticky top-0 z-10 bg-[#F8FAFC] border-b border-[#DCE8EE] text-[11px] font-bold uppercase tracking-wider text-[#607D8B]">
                    <tr>
                      <th className="py-3 px-4">Student</th>
                      <th className="py-3 px-3">Assessment</th>
                      <th className="py-3 px-3">Score</th>
                      <th className="py-3 px-3">Percentage</th>
                      <th className="py-3 px-3">Result</th>
                      <th className="py-3 px-3">Duration</th>
                      <th className="py-3 px-4">Submitted At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF4F7] text-xs">
                    {filteredAttempts.map((att) => (
                      <tr key={att.id} className="hover:bg-[#F8FBFC]">
                        <td className="py-3 px-4">
                          <div className="font-bold text-[#123B50]">{att.studentName}</div>
                          <div className="text-[11px] text-[#607D8B]">{att.studentEmail}</div>
                        </td>
                        <td className="py-3 px-3 font-medium text-[#123B50]">{att.topicTitle}</td>
                        <td className="py-3 px-3 font-bold text-[#123B50]">
                          {att.score} / {att.totalQuestions}
                        </td>
                        <td className="py-3 px-3 font-bold text-[#123B50]">{att.percentage}%</td>
                        <td className="py-3 px-3">
                          {att.passed ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                              <CheckCircle className="w-3 h-3" /> PASS
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                              <XCircle className="w-3 h-3" /> FAIL
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-[#607D8B]">{att.timeSpentFormatted}</td>
                        <td className="py-3 px-4 text-[#607D8B]">{att.completedAt}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default StudentAssessmentAuditView;

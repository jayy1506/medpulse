import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { apiClient, getApiUrl } from '../../api/client';
import { getSessionToken } from '../../utils/authSession';
import BackToDashboardBar from '../../components/layout/BackToDashboardBar';
import {
  Users,
  Search,
  LayoutGrid,
  Table2,
  RefreshCw,
  Download,
  RotateCcw,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ExternalLink
} from 'lucide-react';

const STATUS_BADGE = {
  'Not Started': 'bg-slate-100 text-slate-700 border-slate-200',
  'In Progress': 'bg-sky-50 text-sky-700 border-sky-200',
  Passed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Needs Attention': 'bg-amber-50 text-amber-800 border-amber-200'
};

const getInitials = (name = '') =>
  String(name)
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'ST';

const formatLastActivity = (iso) => {
  if (!iso) return 'No activity';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'No activity';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const MyStudentsPage = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [viewMode, setViewMode] = useState(searchParams.get('view') || 'table');
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [program, setProgram] = useState(searchParams.get('program') || 'all');
  const [semester, setSemester] = useState(searchParams.get('semester') || 'all');
  const [batch, setBatch] = useState(searchParams.get('batch') || 'all');
  const [subject, setSubject] = useState(searchParams.get('subject') || 'all');
  const [status, setStatus] = useState(searchParams.get('status') || 'all');
  const [page, setPage] = useState(Number(searchParams.get('page')) || 1);

  const [students, setStudents] = useState([]);
  const [summary, setSummary] = useState({});
  const [filterOptions, setFilterOptions] = useState({ programs: [], semesters: [], batches: [], subjects: [] });
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Persist directory filters in URL so returning from /faculty/students/:id restores exact view
  useEffect(() => {
    const next = new URLSearchParams();
    if (viewMode !== 'table') next.set('view', viewMode);
    if (search.trim()) next.set('search', search.trim());
    if (program !== 'all') next.set('program', program);
    if (semester !== 'all') next.set('semester', semester);
    if (batch !== 'all') next.set('batch', batch);
    if (subject !== 'all') next.set('subject', subject);
    if (status !== 'all') next.set('status', status);
    if (page > 1) next.set('page', String(page));
    setSearchParams(next, { replace: true });
  }, [viewMode, search, program, semester, batch, subject, status, page, setSearchParams]);

  const buildApiQs = useCallback(
    (includePage = true) => {
      const p = new URLSearchParams();
      if (search.trim()) p.set('search', search.trim());
      if (program !== 'all') p.set('program', program);
      if (semester !== 'all') p.set('semester', semester);
      if (batch !== 'all') p.set('batch', batch);
      if (subject !== 'all') p.set('subject', subject);
      if (status !== 'all') p.set('learningStatus', status);
      if (includePage) {
        p.set('page', String(page));
        p.set('limit', '24');
      }
      return p.toString();
    },
    [search, program, semester, batch, subject, status, page]
  );

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await apiClient(`/api/faculty/students?${buildApiQs(true)}`);
      if (!res?.success) throw new Error(res?.error || 'Failed to load enrolled students.');
      setStudents(res.students || []);
      setSummary(res.summary || {});
      setFilterOptions(res.filterOptions || { programs: [], semesters: [], batches: [], subjects: [] });
      setPagination(res.pagination || { page: 1, limit: 24, total: 0, totalPages: 1 });
    } catch (err) {
      setErrorMsg(err.message || 'Unable to load My Students directory.');
    } finally {
      setLoading(false);
    }
  }, [buildApiQs]);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  const openStudentProfile = (studentId) => {
    const returnQuery = searchParams.toString();
    navigate(`/faculty/students/${studentId}`, {
      state: { returnTo: returnQuery ? `/faculty/students?${returnQuery}` : '/faculty/students' }
    });
  };

  const handleExportCsv = async () => {
    try {
      const token = getSessionToken();
      const res = await fetch(getApiUrl(`/api/faculty/students/export?${buildApiQs(false)}`), {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (!res.ok) throw new Error('CSV export failed.');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `medpulse_my_students_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to export CSV.');
    }
  };

  const handleReset = () => {
    setSearch('');
    setProgram('all');
    setSemester('all');
    setBatch('all');
    setSubject('all');
    setStatus('all');
    setPage(1);
  };

  return (
    <div className="min-h-screen bg-[#F5F3ED] text-[#202522] pb-16 font-sans">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-5">
        <BackToDashboardBar
          breadcrumbs={[{ label: 'My Students' }]}
          rightActions={
            <>
              <div className="inline-flex items-center p-0.5 rounded-xl bg-white border border-[#DCE8EE]">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    viewMode === 'table' ? 'bg-[#123B50] text-white' : 'text-[#607D8B]'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    viewMode === 'grid' ? 'bg-[#123B50] text-white' : 'text-[#607D8B]'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Cards</span>
                </button>
              </div>
              <button
                type="button"
                onClick={loadStudents}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#DCE8EE] text-xs font-bold text-[#123B50] cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#123B50] hover:bg-[#159A91] text-white text-xs font-bold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </>
          }
        />

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-[#C7B58A]/60 text-[#12352E] text-xs font-bold mb-2">
              <Users className="w-3.5 h-3.5 text-[#8E7C52]" />
              <span>Faculty Studio &bull; Enrolled Cohort Directory</span>
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#12352E] tracking-tight">My Students</h1>
            <p className="text-xs sm:text-sm text-[#525854] mt-1">
              Click any student avatar or name to open their full 360° Academic, Clinical &amp; Assessment Profile.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs font-bold">
            <span className="px-3 py-1.5 rounded-xl bg-white border border-[#DCE8EE] text-[#123B50]">
              Enrolled: {summary.enrolledStudents ?? 0}
            </span>
            <span className="px-3 py-1.5 rounded-xl bg-white border border-[#DCE8EE] text-[#159A91]">
              Avg Score: {summary.averageCohortScore === null || summary.averageCohortScore === undefined ? 'N/A' : `${summary.averageCohortScore}%`}
            </span>
          </div>
        </div>

        {/* Filters */}
        <div className="bg-white rounded-2xl border border-[#DCE8EE] p-4 shadow-xs flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#607D8B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by name, enrollment number, or institutional email..."
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#DCE8EE] text-xs font-medium text-[#123B50] focus:outline-none focus:border-[#159A91]"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={program}
              onChange={(e) => { setProgram(e.target.value); setPage(1); }}
              className="px-3 py-2 rounded-xl border border-[#DCE8EE] bg-white text-xs font-semibold text-[#123B50]"
            >
              <option value="all">All Programs</option>
              {filterOptions.programs.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <select
              value={semester}
              onChange={(e) => { setSemester(e.target.value); setPage(1); }}
              className="px-3 py-2 rounded-xl border border-[#DCE8EE] bg-white text-xs font-semibold text-[#123B50]"
            >
              <option value="all">All Semesters</option>
              {filterOptions.semesters.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select
              value={batch}
              onChange={(e) => { setBatch(e.target.value); setPage(1); }}
              className="px-3 py-2 rounded-xl border border-[#DCE8EE] bg-white text-xs font-semibold text-[#123B50]"
            >
              <option value="all">All Batches</option>
              {filterOptions.batches.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <select
              value={subject}
              onChange={(e) => { setSubject(e.target.value); setPage(1); }}
              className="px-3 py-2 rounded-xl border border-[#DCE8EE] bg-white text-xs font-semibold text-[#123B50]"
            >
              <option value="all">All Subjects</option>
              {filterOptions.subjects.map((sub) => <option key={sub} value={sub}>{sub}</option>)}
            </select>
            <select
              value={status}
              onChange={(e) => { setStatus(e.target.value); setPage(1); }}
              className="px-3 py-2 rounded-xl border border-[#DCE8EE] bg-white text-xs font-semibold text-[#123B50]"
            >
              <option value="all">All Statuses</option>
              <option value="not_started">Not Started</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
              <option value="requires_attention">Requires Attention</option>
            </select>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#DCE8EE] text-xs font-bold text-[#607D8B] hover:bg-slate-50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-center justify-between gap-3 text-xs text-rose-800 font-semibold">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button type="button" onClick={loadStudents} className="px-3 py-1 rounded-lg bg-rose-700 text-white font-bold cursor-pointer">
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-36 bg-white rounded-2xl border border-[#DCE8EE] animate-pulse" />
            ))}
          </div>
        ) : students.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#DCE8EE] p-12 text-center space-y-2">
            <Users className="w-10 h-10 text-[#90A4AE] mx-auto" />
            <p className="text-sm font-bold text-[#123B50]">No enrolled students found.</p>
            <p className="text-xs text-[#607D8B]">Adjust your filters or enroll students via Institution Command Center.</p>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {students.map((stu) => (
              <div
                key={stu.id}
                onClick={() => openStudentProfile(stu.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter') openStudentProfile(stu.id); }}
                className="bg-white rounded-2xl border border-[#DCE8EE] hover:border-[#159A91] p-5 shadow-xs hover:shadow-md transition-all cursor-pointer space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-full bg-[#E9F5F3] border border-[#159A91]/30 flex items-center justify-center text-sm font-black text-[#123B50] shrink-0">
                      {getInitials(stu.name)}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-[#123B50] truncate">{stu.name}</h3>
                      <p className="text-[11px] text-[#607D8B] truncate">{stu.email}</p>
                      <p className="text-[10px] font-mono text-[#607D8B] mt-0.5">{stu.enrollmentNumber}</p>
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${STATUS_BADGE[stu.assessmentStatus] || STATUS_BADGE['Not Started']}`}>
                    {stu.assessmentStatus}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#EEF4F7] text-center">
                  <div>
                    <div className="text-[10px] text-[#607D8B] font-semibold">Completion</div>
                    <div className="text-xs font-black text-[#123B50]">{stu.courseCompletion}%</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#607D8B] font-semibold">Avg Score</div>
                    <div className="text-xs font-black text-[#159A91]">{stu.averageScore === null ? '—' : `${stu.averageScore}%`}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#607D8B] font-semibold">Last Activity</div>
                    <div className="text-[11px] font-bold text-[#123B50] truncate">{formatLastActivity(stu.lastActivityAt)}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-[#DCE8EE] shadow-xs overflow-hidden">
            <div className="overflow-x-auto max-h-[65vh]">
              <table className="w-full text-left border-collapse min-w-[920px]">
                <thead className="sticky top-0 z-10 bg-[#F8FAFC] border-b border-[#DCE8EE] text-[11px] font-bold uppercase tracking-wider text-[#607D8B]">
                  <tr>
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-3">Enrollment No.</th>
                    <th className="py-3 px-3">Program / Sem / Batch</th>
                    <th className="py-3 px-3">Completion</th>
                    <th className="py-3 px-3">Avg Score</th>
                    <th className="py-3 px-3">Last Activity</th>
                    <th className="py-3 px-3">Learning Status</th>
                    <th className="py-3 px-4 text-right">Profile</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF4F7] text-xs">
                  {students.map((stu) => (
                    <tr
                      key={stu.id}
                      onClick={() => openStudentProfile(stu.id)}
                      className="hover:bg-[#F8FBFC] cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-[#E9F5F3] border border-[#159A91]/30 flex items-center justify-center text-xs font-black text-[#123B50] shrink-0">
                            {getInitials(stu.name)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-[#123B50] truncate">{stu.name}</div>
                            <div className="text-[11px] text-[#607D8B] truncate">{stu.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px]">{stu.enrollmentNumber}</td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-[#123B50]">{stu.nursingProgram}</div>
                        <div className="text-[11px] text-[#607D8B]">Sem: {stu.semester} · Batch: {stu.batch}</div>
                      </td>
                      <td className="py-3 px-3 font-bold">{stu.courseCompletion}%</td>
                      <td className="py-3 px-3 font-bold text-[#159A91]">
                        {stu.averageScore === null ? '—' : `${stu.averageScore}%`}
                      </td>
                      <td className="py-3 px-3 text-[11px] text-[#607D8B]">{formatLastActivity(stu.lastActivityAt)}</td>
                      <td className="py-3 px-3">
                        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_BADGE[stu.assessmentStatus] || STATUS_BADGE['Not Started']}`}>
                          {stu.assessmentStatus}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-[#E9F5F3] text-[#123B50] text-[11px] font-bold">
                          <span>Open 360°</span>
                          <ExternalLink className="w-3 h-3" />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Pagination */}
        {!loading && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between text-xs text-[#607D8B]">
            <span>Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#DCE8EE] bg-white font-bold disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#DCE8EE] bg-white font-bold disabled:opacity-40 cursor-pointer"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default MyStudentsPage;

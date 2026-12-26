import React, { useState, useEffect, useCallback } from 'react';
import { apiClient } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import {
  ClipboardList,
  CheckCircle2,
  Clock,
  AlertTriangle,
  PlusCircle,
  ShieldCheck,
  XCircle
} from 'lucide-react';

export const ClinicalLogbookPage = () => {
  const { role } = useAuth();
  const isVerifier = ['clinical_instructor', 'faculty', 'hod', 'principal', 'admin', 'super_admin'].includes(role);

  const [logs, setLogs] = useState([]);
  const [postings, setPostings] = useState([]);
  const [passport, setPassport] = useState(null);
  const [lifecycle, setLifecycle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [form, setForm] = useState({
    department: 'Medical-Surgical Ward',
    postingLocation: '',
    logType: 'procedure',
    procedureName: '',
    supervisionLevel: 'observed',
    hours: 2,
    reflection: ''
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [logsRes, passRes, postRes, lifeRes] = await Promise.all([
        apiClient('/api/clinical-logs'),
        apiClient('/api/clinical-logs/passport'),
        apiClient('/api/clinical-logs/postings').catch(() => null),
        apiClient('/api/analytics/lifecycle').catch(() => null)
      ]);
      if (logsRes?.success) setLogs(logsRes.logs || []);
      if (passRes?.success) setPassport(passRes.passport || null);
      if (postRes?.success) setPostings(postRes.postings || []);
      if (lifeRes?.success) setLifecycle(lifeRes.lifecycle || null);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load clinical logbook.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.procedureName.trim()) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await apiClient('/api/clinical-logs', {
        method: 'POST',
        body: JSON.stringify(form)
      });
      if (!res?.success) throw new Error(res?.error || 'Failed to submit clinical log.');
      setForm((prev) => ({ ...prev, procedureName: '', reflection: '' }));
      await loadData();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify = async (id, status) => {
    try {
      const res = await apiClient(`/api/clinical-logs/${id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ status })
      });
      if (res?.success) await loadData();
    } catch (err) {
      setErrorMsg(err.message || 'Verification failed.');
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F3ED] text-[#202522] pb-16 font-sans">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-[#E2DFD7] text-[#12352E] text-xs font-bold mb-2">
            <ClipboardList className="w-4 h-4 text-[#8E7C52]" />
            <span>GyaanLab MedPulse &bull; Clinical Portfolio &amp; GyaanLab Skills Passport</span>
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#12352E] tracking-tight">
            Clinical Portfolio &amp; GyaanLab Skills Passport
          </h1>
          <p className="text-sm text-[#525854] mt-1">
            Record supervised clinical postings and procedures without patient-identifiable data. Instructor verification is required for competency credit.
          </p>
        </div>

        <div className="flex items-start gap-2.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 text-xs">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            {passport?.disclaimer || 'Virtual simulation completion does not replace instructor-verified clinical competency. Do not enter real patient names or identifiers.'}
          </span>
        </div>

        {/* Skills Passport Summary */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl p-4 border border-[#DCE8EE] shadow-2xs">
            <div className="text-xs font-bold text-[#607D8B]">Verified Clinical Hours</div>
            <div className="text-2xl font-black text-[#0D9488] mt-1">{passport?.verifiedHours ?? 0} hrs</div>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-[#DCE8EE] shadow-2xs">
            <div className="text-xs font-bold text-[#607D8B]">Instructor Approved</div>
            <div className="text-2xl font-black text-emerald-600 mt-1">{passport?.approvedCount ?? 0}</div>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-[#DCE8EE] shadow-2xs">
            <div className="text-xs font-bold text-[#607D8B]">Pending Verification</div>
            <div className="text-2xl font-black text-amber-600 mt-1">{passport?.pendingCount ?? 0}</div>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-[#DCE8EE] shadow-2xs">
            <div className="text-xs font-bold text-[#607D8B]">Needs Revision</div>
            <div className="text-2xl font-black text-rose-600 mt-1">{passport?.needsRevisionCount ?? 0}</div>
          </div>
        </div>

        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-xl text-xs font-semibold">
            {errorMsg}
          </div>
        )}

        {(lifecycle || postings.length > 0) && (
          <div className="bg-white rounded-2xl p-4 border border-[#DCE8EE] shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-extrabold text-[#10243A]">
                Nursing Student Lifecycle &amp; Clinical Postings
              </div>
              {lifecycle && (
                <span className="font-bold text-[#0D9488]">
                  {lifecycle.completedStages}/{lifecycle.totalStages} Stages ({lifecycle.completionPercentage}%) • {passport?.verifiedHours ?? 0}h / {passport?.requiredHours ?? 0}h Clinical Hours
                </span>
              )}
            </div>
            {postings.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {postings.slice(0, 4).map((p) => (
                  <span key={p._id} className="px-2.5 py-1 rounded-lg bg-[#F7F9FC] border border-[#DCE8EE] text-[11px] font-semibold text-[#10243A]">
                    {p.department}{p.ward ? ` (${p.ward})` : ''} • {p.requiredHours}h • {p.status}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Log Entry Form */}
          <form onSubmit={handleSubmit} className="lg:col-span-5 bg-white rounded-2xl p-5 border border-[#DCE8EE] shadow-2xs space-y-3 text-xs">
            <div className="flex items-center gap-2 font-extrabold text-sm text-[#10243A]">
              <PlusCircle className="w-4 h-4 text-[#0D9488]" />
              <span>Log Clinical Activity</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold mb-1">Department</label>
                <input required value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-[#DCE8EE] bg-[#F7F9FC]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Log Type</label>
                <select value={form.logType} onChange={(e) => setForm({ ...form, logType: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-[#DCE8EE] bg-[#F7F9FC] font-semibold">
                  <option value="procedure">Procedure</option>
                  <option value="posting">Clinical Posting</option>
                  <option value="case_study">Academic Case Study</option>
                  <option value="reflection">Learning Reflection</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-bold mb-1">Procedure / Competency Name</label>
              <input required placeholder="e.g., Vital Signs &amp; Aseptic Wound Dressing" value={form.procedureName} onChange={(e) => setForm({ ...form, procedureName: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-[#DCE8EE] bg-[#F7F9FC]" />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold mb-1">Supervision Level</label>
                <select value={form.supervisionLevel} onChange={(e) => setForm({ ...form, supervisionLevel: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-[#DCE8EE] bg-[#F7F9FC] font-semibold">
                  <option value="observed">Observed</option>
                  <option value="assisted">Assisted</option>
                  <option value="performed_supervised">Performed Under Supervision</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Clinical Hours</label>
                <input type="number" step="0.5" min="0.5" max="24" value={form.hours} onChange={(e) => setForm({ ...form, hours: Number(e.target.value) || 1 })} className="w-full px-3 py-2 rounded-xl border border-[#DCE8EE] bg-[#F7F9FC]" />
              </div>
            </div>

            <div>
              <label className="block font-bold mb-1">Learning Reflection (Anonymized)</label>
              <textarea rows={3} placeholder="Key clinical takeaways (no patient identifiers)..." value={form.reflection} onChange={(e) => setForm({ ...form, reflection: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-[#DCE8EE] bg-[#F7F9FC]" />
            </div>

            <button type="submit" disabled={submitting} className="w-full py-2.5 rounded-xl bg-[#10243A] hover:bg-[#0D9488] text-white font-bold transition-colors cursor-pointer disabled:opacity-60">
              {submitting ? 'Submitting...' : 'Submit for Instructor Verification'}
            </button>
          </form>

          {/* Submissions List */}
          <div className="lg:col-span-7 bg-white rounded-2xl p-5 border border-[#DCE8EE] shadow-2xs space-y-3">
            <h2 className="text-sm font-extrabold text-[#10243A] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0D9488]" />
              <span>Submitted Clinical Entries</span>
            </h2>

            {loading ? (
              <div className="py-8 text-center text-xs text-[#607D8B]">Loading clinical logbook...</div>
            ) : logs.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#607D8B] bg-[#F7F9FC] rounded-xl border border-dashed border-[#DCE8EE]">
                No clinical log entries recorded yet.
              </div>
            ) : (
              <div className="space-y-3">
                {logs.map((entry) => (
                  <div key={entry._id} className="p-4 rounded-xl bg-[#F7F9FC] border border-[#DCE8EE] text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-extrabold text-[#10243A]">{entry.procedureName}</span>
                        <span className="text-[#607D8B] ml-2">({entry.department} &bull; {entry.hours}h)</span>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        entry.status === 'approved'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : entry.status === 'needs_revision'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}>
                        {entry.status === 'approved' ? 'Verified' : entry.status === 'needs_revision' ? 'Needs Revision' : 'Pending Review'}
                      </span>
                    </div>
                    {entry.reflection && <p className="text-[#607D8B]">{entry.reflection}</p>}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#607D8B]">
                      <span>Student: {entry.studentName} &bull; Level: {entry.supervisionLevel.replace('_', ' ')}</span>
                      {isVerifier && entry.status === 'pending' && (
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => handleVerify(entry._id, 'approved')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button type="button" onClick={() => handleVerify(entry._id, 'needs_revision')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-bold cursor-pointer">
                            <XCircle className="w-3.5 h-3.5" /> Revision
                          </button>
                        </div>
                      )}
                      {entry.verifiedBy?.name && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <Clock className="w-3 h-3" /> Verified by {entry.verifiedBy.name}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ClinicalLogbookPage;

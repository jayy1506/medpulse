import React, { useState, useEffect, useCallback } from 'react';
import { apiClient } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { AdaptiveTableWrapper, AsyncStateBoundary } from '../ui/AdaptiveLayout';
import { SkeletonTable } from '../ui/Skeleton';
import {
  Video,
  CheckCircle2,
  XCircle,
  Trash2,
  Search,
  RefreshCw,
  UploadCloud,
  Eye,
  X
} from 'lucide-react';

const SUBJECTS = ['anatomy', 'physiology', 'biochemistry', 'nutrition'];

export const FacultyLectureManager = () => {
  const { role } = useAuth();
  const { showToast } = useToast();
  const canPublish = ['hod', 'principal', 'admin', 'super_admin'].includes(role);

  const [lectures, setLectures] = useState([]);
  const [coverage, setCoverage] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [url, setUrl] = useState('');
  const [subjectId, setSubjectId] = useState('anatomy');
  const [moduleId, setModuleId] = useState('anatomy-unit-1');
  const [language, setLanguage] = useState('en');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [validation, setValidation] = useState(null);
  const [validating, setValidating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [previewLecture, setPreviewLecture] = useState(null);
  const [previewModuleId, setPreviewModuleId] = useState('');
  const [seeding, setSeeding] = useState(false);

  const extractInlineVideoId = (raw = '') => {
    const trimmed = String(raw || '').trim();
    if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
    const match = trimmed.match(/(?:v=|youtu\.be\/|\/embed\/|\/shorts\/)([a-zA-Z0-9_-]{11})/);
    return match ? match[1] : null;
  };
  const inlinePreviewId = validation?.verification?.videoId || extractInlineVideoId(url);

  const loadLectures = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [lecRes, covRes] = await Promise.all([
        apiClient('/api/lectures?includeUnpublished=true'),
        apiClient('/api/lectures/coverage').catch(() => null)
      ]);
      if (lecRes?.success) setLectures(lecRes.lectures || []);
      if (covRes?.success) setCoverage(covRes.coverage || []);
    } catch (err) {
      setError(err.message || 'Failed to load lecture library.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLectures();
  }, [loadLectures]);

  const handleValidate = async () => {
    if (!url.trim()) return;
    setValidating(true);
    try {
      const res = await apiClient('/api/lectures/validate', {
        method: 'POST',
        body: JSON.stringify({ url: url.trim(), moduleId: moduleId.trim() })
      });
      if (res?.success) {
        setValidation(res);
        if (res.verification?.title && !title) setTitle(res.verification.title);
      }
    } catch (err) {
      showToast(err.message || 'Validation failed', 'error');
    } finally {
      setValidating(false);
    }
  };

  const handleAddLecture = async (e) => {
    e.preventDefault();
    if (!url.trim() || !moduleId.trim()) return;
    setSubmitting(true);
    try {
      const res = await apiClient('/api/lectures', {
        method: 'POST',
        body: JSON.stringify({
          url: url.trim(),
          subjectId,
          moduleId: moduleId.trim(),
          language,
          title: title.trim() || undefined,
          description: description.trim()
        })
      });
      if (res?.success) {
        showToast('Lecture added to review queue.', 'success');
        setUrl('');
        setTitle('');
        setDescription('');
        setValidation(null);
        await loadLectures();
      }
    } catch (err) {
      showToast(err.message || 'Failed to add lecture', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdate = async (id, patch) => {
    try {
      const res = await apiClient(`/api/lectures/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch)
      });
      if (res?.success) {
        showToast('Lecture updated.', 'success');
        await loadLectures();
      }
    } catch (err) {
      showToast(err.message || 'Update failed', 'error');
    }
  };

  const handleDelete = async (id) => {
    try {
      const res = await apiClient(`/api/lectures/${id}`, { method: 'DELETE' });
      if (res?.success) {
        showToast('Lecture removed.', 'info');
        await loadLectures();
      }
    } catch (err) {
      showToast(err.message || 'Delete failed', 'error');
    }
  };

  return (
    <section className="bg-white border border-[#E2DFD7] rounded-2xl p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Video className="w-5 h-5 text-[#12352E]" />
          <div>
            <h2 className="font-serif text-xl font-bold text-[#12352E]">
              Curriculum Video Lecture Manager
            </h2>
            <p className="text-xs text-[#525854]">
              Validate YouTube URLs, assign to modules, approve, and publish ({coverage.length} module(s) with curated entries).
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {canPublish && (
            <button
              type="button"
              disabled={seeding}
              onClick={async () => {
                setSeeding(true);
                try {
                  const res = await apiClient('/api/lectures/seed', { method: 'POST' });
                  if (res?.success) {
                    showToast('Verified curriculum lectures synced to review queue.', 'success');
                    await loadLectures();
                  }
                } catch (err) {
                  showToast(err.message || 'Seed failed', 'error');
                } finally {
                  setSeeding(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#12352E] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>{seeding ? 'Syncing...' : 'Seed Verified Catalog'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={loadLectures}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2DFD7] text-xs font-semibold text-[#12352E] hover:bg-[#F5F3ED] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <form onSubmit={handleAddLecture} className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-[#F5F3ED]/60 p-4 rounded-xl border border-[#E2DFD7] text-xs">
        <div className="md:col-span-6">
          <label className="block font-bold text-[#12352E] mb-1">YouTube URL or Video ID</label>
          <div className="flex gap-2">
            <input
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="flex-1 px-3 py-2 rounded-lg border border-[#E2DFD7] bg-white"
            />
            <button
              type="button"
              onClick={handleValidate}
              disabled={validating}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-white border border-[#E2DFD7] font-semibold text-[#12352E] hover:bg-[#EBF2EF] cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{validating ? 'Checking...' : 'Validate'}</span>
            </button>
          </div>
        </div>

        <div className="md:col-span-2">
          <label className="block font-bold text-[#12352E] mb-1">Subject</label>
          <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#E2DFD7] bg-white">
            {SUBJECTS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label className="block font-bold text-[#12352E] mb-1">Module ID</label>
          <input required value={moduleId} onChange={(e) => setModuleId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#E2DFD7] bg-white" />
        </div>

        <div className="md:col-span-2">
          <label className="block font-bold text-[#12352E] mb-1">Language</label>
          <select value={language} onChange={(e) => setLanguage(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#E2DFD7] bg-white">
            <option value="en">English</option>
            <option value="hi">Hindi</option>
            <option value="hinglish">Hinglish</option>
          </select>
        </div>

        <div className="md:col-span-5">
          <label className="block font-bold text-[#12352E] mb-1">Lecture Title</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Auto-filled from YouTube when verified" className="w-full px-3 py-2 rounded-lg border border-[#E2DFD7] bg-white" />
        </div>

        <div className="md:col-span-5">
          <label className="block font-bold text-[#12352E] mb-1">Educational Notes</label>
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Key learning takeaways..." className="w-full px-3 py-2 rounded-lg border border-[#E2DFD7] bg-white" />
        </div>

        <div className="md:col-span-2 flex items-end">
          <button type="submit" disabled={submitting} className="w-full py-2 px-3 rounded-lg bg-[#12352E] hover:bg-[#0D2822] text-white font-semibold cursor-pointer disabled:opacity-60">
            {submitting ? 'Adding...' : 'Add Lecture'}
          </button>
        </div>

        {(validation?.verification || inlinePreviewId) && (
          <div className="md:col-span-12 bg-white p-3 rounded-lg border border-[#E2DFD7] space-y-2.5">
            {validation?.verification && (
              <div className="text-[11px] flex flex-wrap items-center gap-3">
                <span className="font-bold text-[#12352E]">Status: {validation.verification.verificationStatus}</span>
                {validation.verification.channel && <span>Channel: {validation.verification.channel}</span>}
                {validation.verification.duration && <span>Duration: {validation.verification.duration}</span>}
                {validation.duplicateInModule && <span className="text-rose-700 font-bold">Duplicate in this module!</span>}
              </div>
            )}
            {inlinePreviewId && (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                <div className="sm:col-span-5 aspect-video rounded-lg overflow-hidden bg-black">
                  <iframe
                    title="YouTube Upload Preview"
                    src={`https://www.youtube.com/embed/${inlinePreviewId}?rel=0`}
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
                <div className="sm:col-span-7 text-[11px] text-[#525854] space-y-1">
                  <div className="font-bold text-[#12352E]">Live Upload Preview ({inlinePreviewId})</div>
                  <p>Verify playback and topic alignment above before clicking <strong>Add Lecture</strong>.</p>
                </div>
              </div>
            )}
          </div>
        )}
      </form>

      <AsyncStateBoundary
        loading={loading}
        error={error}
        empty={!loading && !error && lectures.length === 0}
        onRetry={loadLectures}
        emptyTitle="No curated lectures yet"
        emptyDescription="Add a verified YouTube lecture above to populate the module playlist."
        skeleton={<SkeletonTable rows={4} cols={5} />}
      >
        <AdaptiveTableWrapper>
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F5F3ED] text-[#12352E] border-b border-[#E2DFD7]">
              <tr>
                <th className="p-3 font-bold">Lecture</th>
                <th className="p-3 font-bold">Subject / Module</th>
                <th className="p-3 font-bold">Verification</th>
                <th className="p-3 font-bold">Approval</th>
                <th className="p-3 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2DFD7]">
              {lectures.map((lec) => (
                <tr key={lec._id} className="hover:bg-[#F5F3ED]/40">
                  <td className="p-3 font-semibold text-[#12352E]">
                    <div>{lec.title}</div>
                    <div className="text-[11px] text-[#525854] font-normal">{lec.channel || lec.youtubeVideoId} &bull; {lec.language}</div>
                  </td>
                  <td className="p-3">{lec.subjectId} / {lec.moduleId}</td>
                  <td className="p-3">{lec.verificationStatus}</td>
                  <td className="p-3">
                    {lec.approvalStatus} {lec.isPublished ? '(Published)' : '(Draft)'}
                  </td>
                  <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewLecture(lec);
                        setPreviewModuleId(lec.moduleId || '');
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#F5F3ED] text-[#12352E] font-semibold cursor-pointer"
                      title="Preview video &amp; edit module mapping"
                    >
                      <Eye className="w-3.5 h-3.5" /> Preview
                    </button>
                    {canPublish && lec.approvalStatus !== 'approved' && (
                      <button type="button" onClick={() => handleUpdate(lec._id, { approvalStatus: 'approved', isPublished: true })} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 text-emerald-700 font-semibold cursor-pointer">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Publish
                      </button>
                    )}
                    {canPublish && lec.approvalStatus === 'approved' && (
                      <button type="button" onClick={() => handleUpdate(lec._id, { isPublished: !lec.isPublished })} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#EBF2EF] text-[#12352E] font-semibold cursor-pointer">
                        <UploadCloud className="w-3.5 h-3.5" /> {lec.isPublished ? 'Unpublish' : 'Publish'}
                      </button>
                    )}
                    {canPublish && lec.approvalStatus === 'pending_review' && (
                      <button type="button" onClick={() => handleUpdate(lec._id, { approvalStatus: 'rejected' })} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-50 text-rose-700 font-semibold cursor-pointer">
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                    )}
                    <button type="button" onClick={() => handleDelete(lec._id)} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-neutral-100 text-neutral-700 cursor-pointer">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdaptiveTableWrapper>
      </AsyncStateBoundary>

      {previewLecture && (
        <div className="border border-[#12352E]/30 rounded-xl p-4 bg-[#F5F3ED]/60 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#12352E]">
              Faculty Preview: {previewLecture.title}
            </div>
            <button
              type="button"
              onClick={() => setPreviewLecture(null)}
              className="p-1 rounded hover:bg-white text-[#525854] cursor-pointer"
              aria-label="Close preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
            <div className="md:col-span-7 aspect-video rounded-lg overflow-hidden bg-black">
              <iframe
                title={previewLecture.title}
                src={`https://www.youtube.com/embed/${previewLecture.youtubeVideoId}?rel=0`}
                className="w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
            <div className="md:col-span-5 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-[#12352E] mb-1">Module Mapping</label>
                <div className="flex gap-2">
                  <input
                    value={previewModuleId}
                    onChange={(e) => setPreviewModuleId(e.target.value)}
                    className="flex-1 px-3 py-1.5 rounded-lg border border-[#E2DFD7] bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => handleUpdate(previewLecture._id, { moduleId: previewModuleId })}
                    className="px-3 py-1.5 rounded-lg bg-[#12352E] text-white font-semibold cursor-pointer"
                  >
                    Save Module
                  </button>
                </div>
              </div>
              <div className="text-[11px] text-[#525854]">
                Channel: <span className="font-semibold text-[#12352E]">{previewLecture.channel || 'Verified'}</span> &bull; Status: {previewLecture.verificationStatus}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default FacultyLectureManager;

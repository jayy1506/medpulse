import React, { useState, useEffect, useRef, useCallback } from 'react';
import { apiClient } from '../../api/client';
import { AdaptiveWorkspaceSplit, AsyncStateBoundary } from '../ui/AdaptiveLayout';
import { SkeletonVideoPlayer, SkeletonLecturePlaylist } from '../ui/Skeleton';
import {
  Play,
  CheckCircle2,
  Clock,
  Sparkles,
  ChevronRight,
  Video,
  Globe,
  ExternalLink,
  ChevronUp,
  ChevronDown
} from 'lucide-react';

let ytApiPromise = null;
const loadYouTubeIframeApi = () => {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') prevReady();
      resolve(window.YT);
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.async = true;
    document.head.appendChild(tag);
  });
  return ytApiPromise;
};

const LANG_LABELS = {
  en: 'English',
  hi: 'Hindi',
  hinglish: 'Hinglish',
  other: 'Other'
};

export const LectureWorkspacePanel = ({
  subjectId,
  moduleId,
  topicId = '',
  topicTitle = ''
}) => {
  const [lectures, setLectures] = useState([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [playerActive, setPlayerActive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [embedError, setEmbedError] = useState(false);
  const [mobileCollapsed, setMobileCollapsed] = useState(false);
  const [savingProgress, setSavingProgress] = useState(false);

  const playerHostRef = useRef(null);
  const ytPlayerRef = useRef(null);

  const fetchLectures = useCallback(async () => {
    if (!subjectId || !moduleId) {
      setLectures([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        subjectId: String(subjectId).toLowerCase(),
        moduleId: String(moduleId)
      });
      if (topicId) params.set('topicId', String(topicId));
      const res = await apiClient(`/api/lectures?${params.toString()}`);
      if (res?.success) {
        setLectures(res.lectures || []);
        setActiveIndex(0);
        setPlayerActive(false);
      } else {
        setError(res?.error || 'Failed to load video lectures.');
      }
    } catch (err) {
      setError(err.message || 'Failed to load video lectures.');
    } finally {
      setLoading(false);
    }
  }, [subjectId, moduleId, topicId]);

  useEffect(() => {
    fetchLectures();
  }, [fetchLectures]);

  const activeLecture = lectures[activeIndex] || null;

  const saveProgress = useCallback(
    async ({ lectureId, position = 0, explicitComplete = false }) => {
      if (!lectureId) return;
      if (explicitComplete) setSavingProgress(true);
      try {
        const res = await apiClient(`/api/lectures/${lectureId}/progress`, {
          method: 'POST',
          body: JSON.stringify({
            watchedSeconds: Math.round(position),
            lastPositionSeconds: Math.round(position),
            explicitComplete
          })
        });
        if (res?.success && res.progress) {
          setLectures((prev) =>
            prev.map((lec) =>
              lec._id === lectureId
                ? {
                  ...lec,
                  progress: {
                    ...lec.progress,
                    watchedSeconds: res.progress.watchedSeconds,
                    lastPositionSeconds: res.progress.lastPositionSeconds,
                    completed: Boolean(res.progress.completed),
                    completedAt: res.progress.completedAt
                  }
                }
                : lec
            )
          );
        }
      } catch {
        // Non-blocking progress sync
      } finally {
        if (explicitComplete) setSavingProgress(false);
      }
    },
    []
  );

  // Deferred YouTube IFrame Player API initialization (only when playerActive === true)
  useEffect(() => {
    if (!playerActive || !activeLecture || !playerHostRef.current) return;

    let cancelled = false;
    let progressInterval = null;

    loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !YT || !YT.Player || !playerHostRef.current) return;
      if (ytPlayerRef.current && typeof ytPlayerRef.current.destroy === 'function') {
        ytPlayerRef.current.destroy();
      }
      const startSeconds = Math.floor(activeLecture.progress?.lastPositionSeconds || 0);
      setEmbedError(false);
      ytPlayerRef.current = new YT.Player(playerHostRef.current, {
        videoId: activeLecture.youtubeVideoId,
        playerVars: {
          autoplay: 1,
          rel: 0,
          modestbranding: 1,
          ...(startSeconds > 5 ? { start: startSeconds } : {})
        },
        events: {
          onError: () => {
            setEmbedError(true);
          },
          onStateChange: (event) => {
            if (event.data === YT.PlayerState.PAUSED || event.data === YT.PlayerState.ENDED) {
              const current = ytPlayerRef.current?.getCurrentTime?.() || 0;
              saveProgress({ lectureId: activeLecture._id, position: current, explicitComplete: false });
            }
          }
        }
      });

      progressInterval = setInterval(() => {
        if (ytPlayerRef.current?.getPlayerState?.() === YT.PlayerState.PLAYING) {
          const current = ytPlayerRef.current.getCurrentTime?.() || 0;
          saveProgress({ lectureId: activeLecture._id, position: current, explicitComplete: false });
        }
      }, 15000);
    });

    return () => {
      cancelled = true;
      if (progressInterval) clearInterval(progressInterval);
      if (ytPlayerRef.current && typeof ytPlayerRef.current.destroy === 'function') {
        ytPlayerRef.current.destroy();
        ytPlayerRef.current = null;
      }
    };
  }, [playerActive, activeLecture, saveProgress]);

  const handleManualComplete = async () => {
    if (!activeLecture) return;
    const current = ytPlayerRef.current?.getCurrentTime?.() || activeLecture.progress?.lastPositionSeconds || 0;
    await saveProgress({ lectureId: activeLecture._id, position: current, explicitComplete: true });
  };

  const handleAskLexi = () => {
    const promptText = `Explain the key nursing & clinical concepts for "${topicTitle || activeLecture?.title || moduleId}" in ${subjectId}.`;
    window.dispatchEvent(
      new CustomEvent('nova_open_model_answer', {
        detail: {
          question: promptText,
          subject: subjectId,
          unit: topicTitle || moduleId,
          marks: 5
        }
      })
    );
  };

  return (
    <section
      aria-label="Curriculum Video Lectures"
      className="bg-white border border-[#E2DFD7] rounded-2xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#EBF2EF] text-[#12352E] flex items-center justify-center">
            <Video className="w-4 h-4" />
          </div>
          <h2 className="font-serif text-lg font-bold text-[#12352E]">
            Video Lectures
          </h2>
        </div>

        <button
          type="button"
          onClick={handleAskLexi}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EBF2EF] hover:bg-[#12352E] text-[#12352E] hover:text-white text-xs font-semibold transition-colors cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Ask Lexi about this topic</span>
        </button>
      </div>

      <AsyncStateBoundary
        loading={loading}
        error={error}
        empty={!loading && !error && lectures.length === 0}
        onRetry={fetchLectures}
        emptyTitle="No published lectures for this module yet"
        emptyDescription="This topic is flagged for faculty lecture curation in Faculty Studio. You can still study the curriculum notes or ask Lexi Intelligence."
        skeleton={
          <AdaptiveWorkspaceSplit
            primary={<SkeletonVideoPlayer />}
            secondary={<SkeletonLecturePlaylist items={3} />}
          />
        }
      >
        {activeLecture && (
          <AdaptiveWorkspaceSplit
            primary={
              <div className="lg:sticky lg:top-20 border border-[#E2DFD7] rounded-xl overflow-hidden bg-[#F5F3ED]/40">
                <div className="flex sm:hidden items-center justify-between px-3 py-2 bg-white border-b border-[#E2DFD7] text-xs font-semibold text-[#12352E]">
                  <span className="truncate">{activeLecture.title}</span>
                  <button
                    type="button"
                    onClick={() => setMobileCollapsed((c) => !c)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#12352E] cursor-pointer shrink-0"
                  >
                    {mobileCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                    <span>{mobileCollapsed ? 'Show Video' : 'Collapse'}</span>
                  </button>
                </div>

                {!mobileCollapsed && (
                  <div className="aspect-video w-full bg-[#12352E] relative">
                    {embedError ? (
                      <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-white space-y-2">
                        <p className="text-xs font-semibold">Embedded playback is restricted for this video.</p>
                        <a
                          href={activeLecture.originalUrl || `https://www.youtube.com/watch?v=${activeLecture.youtubeVideoId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C7B58A] text-[#12352E] text-xs font-bold"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Watch on YouTube</span>
                        </a>
                      </div>
                    ) : playerActive ? (
                      <div ref={playerHostRef} className="w-full h-full" />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPlayerActive(true)}
                        className="w-full h-full relative group cursor-pointer flex items-center justify-center"
                        aria-label={`Play lecture: ${activeLecture.title}`}
                      >
                        <img
                          src={activeLecture.thumbnailUrl || `https://i.ytimg.com/vi/${activeLecture.youtubeVideoId}/hqdefault.jpg`}
                          alt={activeLecture.title}
                          loading="lazy"
                          className="w-full h-full object-cover opacity-85 group-hover:opacity-100 transition-opacity"
                        />
                        <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                          <span className="w-14 h-14 rounded-full bg-[#12352E] text-white border-2 border-[#C7B58A] flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
                            <Play className="w-6 h-6 ml-0.5" />
                          </span>
                        </div>
                      </button>
                    )}
                  </div>
                )}

                <div className="p-4 bg-white space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm sm:text-base font-bold text-[#12352E] leading-snug">
                        {activeLecture.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#525854] mt-1">
                        {activeLecture.channel && <span className="font-semibold">{activeLecture.channel}</span>}
                        {activeLecture.duration && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" /> {activeLecture.duration}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EBF2EF] text-[#12352E] font-semibold">
                          <Globe className="w-3 h-3" /> {LANG_LABELS[activeLecture.language] || 'English'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleManualComplete}
                        disabled={savingProgress || activeLecture.progress?.completed}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          activeLecture.progress?.completed
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-[#12352E] hover:bg-[#0D2822] text-white'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{activeLecture.progress?.completed ? 'Completed' : 'Mark Completed'}</span>
                      </button>

                      {activeIndex < lectures.length - 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveIndex((i) => i + 1);
                            setPlayerActive(true);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E2DFD7] hover:bg-[#F5F3ED] text-[#12352E] text-xs font-semibold cursor-pointer"
                        >
                          <span>Next Lecture</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  {activeLecture.description && (
                    <p className="text-xs text-[#525854] leading-relaxed">{activeLecture.description}</p>
                  )}
                </div>
              </div>
            }
            secondary={
              <div className="border border-[#E2DFD7] rounded-xl p-3 bg-[#F5F3ED]/50 space-y-2">
                <div className="text-xs font-bold text-[#12352E] px-1">
                  Module Playlist ({lectures.length})
                </div>
                <div className="space-y-2 max-h-[26rem] overflow-y-auto pr-1">
                  {lectures.map((lec, idx) => {
                    const isSelected = idx === activeIndex;
                    return (
                      <button
                        key={lec._id}
                        type="button"
                        onClick={() => {
                          setActiveIndex(idx);
                          setPlayerActive(true);
                        }}
                        className={`w-full text-left flex items-center gap-2.5 p-2 rounded-lg border transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-white border-[#12352E] shadow-2xs'
                            : 'bg-white/70 border-[#E2DFD7] hover:bg-white'
                        }`}
                      >
                        <img
                          src={lec.thumbnailUrl || `https://i.ytimg.com/vi/${lec.youtubeVideoId}/default.jpg`}
                          alt=""
                          loading="lazy"
                          className="w-20 aspect-video rounded object-cover shrink-0 bg-[#12352E]/10"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-[#12352E] line-clamp-2">{lec.title}</div>
                          <div className="text-[10px] text-[#525854] flex items-center gap-2 mt-0.5">
                            <span>{lec.channel || 'Verified Educator'}</span>
                            {lec.duration && <span>&bull; {lec.duration}</span>}
                            {lec.progress?.completed && (
                              <span className="text-emerald-700 font-bold">&bull; Done</span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            }
          />
        )}
      </AsyncStateBoundary>
    </section>
  );
};

export default LectureWorkspacePanel;

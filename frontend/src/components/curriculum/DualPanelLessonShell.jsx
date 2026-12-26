import React, { useState, useRef, useEffect } from 'react';
import { GripVertical } from 'lucide-react';

/**
 * Resizable 55/45 Dual-Panel Learning Workspace:
 * - Desktop (>= lg): Left Notes/Quiz panel (flex-1) + Right Sticky Video/Media panel (45% default, draggable 32%-60%)
 * - Tablet/Mobile (< lg): flex-col-reverse so the Video panel stays above Notes
 */
export const DualPanelLessonShell = ({ leftPanel, rightPanel, className = '' }) => {
  const [videoPercent, setVideoPercent] = useState(44);
  const [dragging, setDragging] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((rect.right - e.clientX) / rect.width) * 100;
      setVideoPercent(Math.min(60, Math.max(30, Math.round(pct))));
    };
    const onUp = () => setDragging(false);

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragging]);

  return (
    <div
      ref={containerRef}
      className={`w-full flex flex-col-reverse lg:flex-row gap-4 lg:gap-0 items-start ${className}`}
    >
      {/* Left Side on Desktop: Academic Notes, Definitions, Clinical Pearls & Quizzes */}
      <div className="w-full lg:flex-1 min-w-0 lg:pr-2 space-y-6">
        {rightPanel}
      </div>

      {/* Draggable Divider */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize notes and video panels"
        tabIndex={0}
        onMouseDown={() => setDragging(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setVideoPercent((p) => Math.min(60, p + 3));
          if (e.key === 'ArrowRight') setVideoPercent((p) => Math.max(30, p - 3));
        }}
        className="hidden lg:flex items-center justify-center w-3 self-stretch cursor-col-resize select-none text-[#8E7C52] hover:text-[#12352E] transition-colors shrink-0"
        title="Drag or use Left/Right arrows to resize panels"
      >
        <GripVertical className="w-4 h-4" />
      </div>

      {/* Right Side on Desktop (Top on Mobile): Sticky Video & Media Panel */}
      <div
        className="w-full lg:w-[var(--video-pane)] lg:shrink-0 lg:sticky lg:top-20 lg:self-start lg:max-h-[calc(100vh-5.5rem)] lg:overflow-y-auto lg:pl-2 min-w-0"
        style={{ '--video-pane': `${videoPercent}%` }}
      >
        {leftPanel}
      </div>
    </div>
  );
};

export default DualPanelLessonShell;

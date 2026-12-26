import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import Navbar from '../../components/Navbar';
import { getSessionUser } from '../../utils/authSession';
import {
  getAssessmentByTopic,
  recordAssessmentAttempt,
  getStudentGatingStatus,
  formatDuration
} from '../../services/assessmentEngine';
import {
  ClipboardList,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Clock,
  Award,
  HelpCircle,
  BookOpen,
  Lock,
  ShieldAlert,
  ChevronRight,
  Bookmark,
  Stethoscope,
  XCircle,
  Zap
} from 'lucide-react';

export const QuizView = () => {
  const navigate = useNavigate();
  const { topicId } = useParams();

  // Load assessment data stably so questions and options remain completely constant across timer ticks and state updates
  const assessmentData = useMemo(() => getAssessmentByTopic(topicId), [topicId]);
  const questions = assessmentData?.questions || [];
  const subject = assessmentData?.subject || (
    topicId?.includes('phys') ? 'physiology' :
    (topicId?.includes('nut') ? 'nutrition' :
    (topicId?.includes('carb') || topicId?.includes('lipid') || topicId?.includes('protein') || topicId?.includes('enzyme') || topicId?.includes('biochem') ? 'biochemistry' : 'anatomy'))
  );

  // Gating status
  const gating = getStudentGatingStatus(subject);
  const isGrandFinal = assessmentData?.isGrandFinal || topicId?.includes('grand-final');
  const isLocked = isGrandFinal && !gating.isFinalUnlocked;

  const quizUser = getSessionUser() || {};
  const quizStateKey = `medpulse_quiz_state_${quizUser.uid || quizUser.id || 'anon'}_${topicId || 'default'}`;

  const [savedQuizState] = useState(() => {
    try {
      const raw = sessionStorage.getItem(quizStateKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const [currentIndex, setCurrentIndex] = useState(() => savedQuizState?.currentIndex || 0);
  const [selectedAnswers, setSelectedAnswers] = useState(() => savedQuizState?.selectedAnswers || {});
  const [flagged, setFlagged] = useState(() => savedQuizState?.flagged || {});
  const [mode, setMode] = useState('exam'); // 'exam' | 'practice'
  const [elapsedSeconds, setElapsedSeconds] = useState(() => savedQuizState?.elapsedSeconds || 0);
  const [timeLeft, setTimeLeft] = useState(() => savedQuizState?.timeLeft ?? (questions.length || 15) * 90);
  const [submitting, setSubmitting] = useState(false);

  // Persist active quiz state across accidental page refreshes
  useEffect(() => {
    if (isLocked || questions.length === 0 || submitting) return;
    try {
      sessionStorage.setItem(
        quizStateKey,
        JSON.stringify({ currentIndex, selectedAnswers, flagged, elapsedSeconds, timeLeft })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [quizStateKey, currentIndex, selectedAnswers, flagged, elapsedSeconds, timeLeft, isLocked, questions.length, submitting]);

  const submitQuizRef = React.useRef(null);

  // Stopwatch timer (time spent) & countdown
  useEffect(() => {
    if (isLocked || questions.length === 0) return;

    const timer = setInterval(() => {
      setElapsedSeconds(prev => prev + 1);
      setTimeLeft(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          submitQuizRef.current?.();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isLocked, questions.length]);

  const toggleFlag = (idx) => {
    setFlagged(prev => ({
      ...prev,
      [idx]: !prev[idx]
    }));
  };

  const handleSelectOption = (optIndex) => {
    setSelectedAnswers(prev => ({
      ...prev,
      [currentIndex]: optIndex
    }));
  };

  const currentQ = questions[currentIndex];

  // Keyboard navigation shortcuts ([A], [B], [C], [D], [F], [Left], [Right])
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

      const key = e.key.toUpperCase();
      if (['A', 'B', 'C', 'D'].includes(key)) {
        const idx = key.charCodeAt(0) - 65;
        if (currentQ?.options?.[idx] !== undefined) {
          setSelectedAnswers(prev => ({ ...prev, [currentIndex]: idx }));
        }
      } else if (['1', '2', '3', '4'].includes(key)) {
        const idx = parseInt(key) - 1;
        if (currentQ?.options?.[idx] !== undefined) {
          setSelectedAnswers(prev => ({ ...prev, [currentIndex]: idx }));
        }
      } else if (e.key === 'ArrowRight' && currentIndex < questions.length - 1) {
        setCurrentIndex(prev => prev + 1);
      } else if (e.key === 'ArrowLeft' && currentIndex > 0) {
        setCurrentIndex(prev => prev - 1);
      } else if (key === 'F') {
        toggleFlag(currentIndex);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentIndex, currentQ, questions.length]);

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const answeredCount = Object.keys(selectedAnswers).length;
  const flaggedCount = Object.values(flagged).filter(Boolean).length;
  const progressPercent = questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;
  const isTimeCritical = timeLeft < 120 && timeLeft > 0;

  const handleSubmitQuiz = async () => {
    if (submitting) return;
    setSubmitting(true);

    const totalQuestions = questions.length || 1;
    const savedUser = getSessionUser() || {};
    const studentName = savedUser.displayName || savedUser.name || 'Nursing Student';
    const studentEmail = savedUser.email || '';
    const studentId = savedUser.uid || savedUser.firebaseUid || savedUser.id || 'student-local';

    const submittedReview = questions.map((q, idx) => ({
      ...q,
      studentAnswer: selectedAnswers[idx]
    }));

    // Record attempt & receive authoritative server-side grade
    const graded = await recordAssessmentAttempt({
      studentId,
      studentName,
      studentEmail,
      topicId: topicId || 'assessment-quiz',
      topicTitle: assessmentData.title,
      subject,
      score: 0,
      totalQuestions,
      percentage: 0,
      passed: false,
      timeSpentSeconds: elapsedSeconds,
      reviewData: submittedReview
    });

    try {
      sessionStorage.removeItem(quizStateKey);
    } catch {
      // ignore
    }

    const finalReviewData = Array.isArray(graded?.reviewData) ? graded.reviewData : submittedReview;
    const finalCorrect = Number(graded?.score ?? 0);
    const finalPercentage = Number(graded?.percentage ?? Math.round((finalCorrect / totalQuestions) * 100));
    const finalPassed = Boolean(graded?.passed);

    // Navigate to results
    navigate('/student/results', {
      state: {
        score: finalPercentage,
        rawScore: finalCorrect,
        totalQuestions,
        correctCount: finalCorrect,
        incorrectCount: totalQuestions - finalCorrect,
        percentage: finalPercentage,
        passed: finalPassed,
        moduleName: assessmentData.title,
        assessmentKey: topicId,
        subject,
        timeSpentSeconds: elapsedSeconds,
        timeSpentFormatted: formatDuration(elapsedSeconds),
        reviewData: finalReviewData,
        completedAt: new Date().toISOString()
      }
    });
  };

  useEffect(() => {
    submitQuizRef.current = handleSubmitQuiz;
  });

  // If locked, render lock barrier
  if (isLocked) {
    return (
      <div className="min-h-screen bg-neutral-50 text-neutral-900 pb-16 font-sans">
        <Navbar />
        <div className="max-w-2xl mx-auto px-4 py-16 text-center">
          <div className="w-20 h-20 bg-neutral-100 text-neutral-900 rounded-3xl flex items-center justify-center mx-auto mb-6 shadow-inner ring-8 ring-neutral-400">
            <Lock className="w-10 h-10" />
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-neutral-100 border border-neutral-400 text-neutral-900 text-xs font-black uppercase tracking-wider mb-3">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Grand Final Assessment Locked</span>
          </span>

          <h1 className="text-2xl sm:text-3xl font-black text-neutral-900 tracking-tight mb-3">
            100% Course Completion Required
          </h1>

          <p className="text-neutral-600 text-xs sm:text-sm max-w-lg mx-auto leading-relaxed mb-6">
            Under official Indian Nursing Council (INC) CBME standards, the Comprehensive Grand Final is locked until you have completed and passed all {gating.totalUnits} units with minimum 75% score.
          </p>

          <div className="bg-white rounded-2xl border border-neutral-200 p-6 shadow-sm mb-8 text-left space-y-4">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-neutral-500">Your Current Progress</span>
              <span className="text-neutral-900 font-extrabold">{gating.completedCount} / {gating.totalUnits} Units Mastered ({gating.completionPercent}%)</span>
            </div>
            <div className="w-full bg-neutral-100 rounded-full h-3 overflow-hidden">
              <div
                className="bg-linear-to-r from-neutral-900 to-neutral-800 h-3 rounded-full transition-all duration-500"
                style={{ width: `${gating.completionPercent}%` }}
              />
            </div>
            <p className="text-[11px] text-neutral-500">
              Complete remaining <strong>{gating.remainingCount} modules</strong> to unlock the final examination.
            </p>
          </div>

          {(() => {
            const syllabusRoutes = {
              physiology: { path: '/physiology-syllabus', name: 'Physiology' },
              anatomy: { path: '/anatomy-syllabus', name: 'Anatomy' },
              biochemistry: { path: '/bio-chem-syllabus', name: 'Biochemistry' },
              nutrition: { path: '/nutrition-syllabus', name: 'Nutrition' }
            };
            const target = syllabusRoutes[subject] || { path: '/syllabus', name: 'Syllabus' };

            return (
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                <Link
                  to={target.path}
                  className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#159A91] hover:bg-[#123B50] text-white font-bold text-xs shadow-md transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Return to {target.name} Syllabus</span>
                  <ChevronRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/syllabus"
                  className="w-full sm:w-auto px-6 py-3 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-700 font-bold text-xs transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>All Syllabi Hub</span>
                </Link>
              </div>
            );
          })()}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#E9F5F3]/30 text-[#263746] pb-16 font-sans">
      <Navbar />

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        {/* Assessment Header Card */}
        <div className="bg-white border border-[#123B50]/15 rounded-3xl p-6 shadow-sm mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap mb-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E9F5F3] text-[#123B50] text-xs font-extrabold border border-[#159A91]/30">
                <ClipboardList className="w-3.5 h-3.5 text-[#159A91]" />
                <span>{questions.length}-Question Assessment Exam</span>
              </span>

              {/* Mode Toggle Switcher */}
              <div className="inline-flex items-center p-0.5 rounded-xl bg-[#E9F5F3] border border-[#123B50]/10 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setMode('exam')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                    mode === 'exam'
                      ? 'bg-[#123B50] text-white shadow-xs font-black'
                      : 'text-[#263746]/70 hover:text-[#123B50]'
                  }`}
                >
                  Exam Mode
                </button>
                <button
                  type="button"
                  onClick={() => setMode('practice')}
                  className={`px-2.5 py-1 rounded-lg transition-all flex items-center gap-1 cursor-pointer ${
                    mode === 'practice'
                      ? 'bg-[#159A91] text-white shadow-xs font-black'
                      : 'text-[#263746]/70 hover:text-[#123B50]'
                  }`}
                >
                  <Zap className="w-3 h-3 text-[#F2B66D]" />
                  <span>Practice Mode</span>
                </button>
              </div>
            </div>

            <h1 className="text-xl sm:text-2xl font-black text-[#123B50] tracking-tight">
              {assessmentData.title}
            </h1>
            <p className="text-xs sm:text-sm text-[#263746]/75 mt-1">
              {mode === 'practice'
                ? 'Clinical Practice Mode: Instant rationales revealed as you select options. Use keyboard [A-D] or [1-4].'
                : assessmentData.description}
            </p>
          </div>

          <div className="flex items-center gap-3 self-start md:self-auto shrink-0 flex-wrap">
            {/* Live Stopwatch / Remaining countdown with critical warning */}
            <div
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border font-mono font-bold text-xs transition-all ${
                isTimeCritical
                  ? 'bg-rose-50 border-rose-300 text-rose-700 animate-pulse'
                  : 'bg-[#E9F5F3] border-[#159A91]/30 text-[#123B50]'
              }`}
              title="Time Remaining / Elapsed"
            >
              <Clock className={`w-3.5 h-3.5 ${isTimeCritical ? 'text-rose-600' : 'text-[#159A91]'}`} />
              <span>{formatTime(timeLeft)} left</span>
            </div>

            <div className="px-3.5 py-2 rounded-xl bg-white border border-[#123B50]/15 text-[#123B50] font-bold text-xs flex items-center gap-2 shadow-2xs">
              <span>{answeredCount}/{questions.length} Answered</span>
              {flaggedCount > 0 && (
                <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#F2B66D]/20 text-[#123B50] text-[10px] font-black border border-[#F2B66D]/40">
                  <Bookmark className="w-2.5 h-2.5 fill-[#F2B66D] text-[#F2B66D]" />
                  <span>{flaggedCount}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="w-full bg-[#E9F5F3] rounded-full h-2.5 mb-6 overflow-hidden border border-[#159A91]/20">
          <div
            className="bg-gradient-to-r from-[#159A91] to-[#F2B66D] h-2.5 rounded-full transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {/* Question Selector Quick Grid with Flag Indicators */}
        <div className="flex flex-wrap gap-1.5 mb-6 p-3 bg-white border border-[#123B50]/15 rounded-2xl shadow-xs">
          {questions.map((_, i) => {
            const isAnswered = selectedAnswers[i] !== undefined;
            const isCurrent = i === currentIndex;
            const isFlagged = Boolean(flagged[i]);
            return (
              <button
                key={i}
                onClick={() => setCurrentIndex(i)}
                className={`w-7 h-7 rounded-lg text-xs font-bold transition-all cursor-pointer relative ${
                  isCurrent
                    ? 'bg-[#123B50] text-white shadow-sm ring-2 ring-[#159A91]'
                    : isAnswered
                    ? 'bg-[#E9F5F3] text-[#159A91] border border-[#159A91]/40 font-black'
                    : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                }`}
              >
                {i + 1}
                {isFlagged && (
                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-[#F2B66D] rounded-full ring-1 ring-white" />
                )}
              </button>
            );
          })}
        </div>

        {/* Active Question Box */}
        {currentQ && (
          <div className="bg-white rounded-3xl border border-[#123B50]/15 p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex items-center justify-between border-b border-[#123B50]/10 pb-4 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-black text-[#123B50] bg-[#E9F5F3] px-3.5 py-1.5 rounded-full border border-[#159A91]/30">
                  Question {currentIndex + 1} of {questions.length}
                </span>
                <span className="text-[11px] font-bold text-[#159A91] bg-white px-2.5 py-1 rounded-full border border-[#159A91]/20">
                  INC Benchmark: &ge; 75% to Pass
                </span>
              </div>

              {/* Bookmark / Flag question button */}
              <button
                type="button"
                onClick={() => toggleFlag(currentIndex)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                  flagged[currentIndex]
                    ? 'bg-[#F2B66D]/20 border-[#F2B66D] text-[#123B50] font-black'
                    : 'bg-white border-[#123B50]/15 text-[#263746]/70 hover:bg-[#E9F5F3]'
                }`}
                title="Mark this question to review later (Hotkey: F)"
              >
                <Bookmark className={`w-3.5 h-3.5 ${flagged[currentIndex] ? 'fill-[#F2B66D] text-[#F2B66D]' : 'text-[#263746]/40'}`} />
                <span>{flagged[currentIndex] ? 'Marked for Review' : 'Mark for Review'}</span>
                <span className="text-[10px] text-[#263746]/40 font-mono hidden sm:inline">[F]</span>
              </button>
            </div>

            <h2 className="text-base sm:text-lg font-black text-[#123B50] leading-relaxed">
              {currentQ.text}
            </h2>

            {/* Options List with Clean Tick Indicator */}
            <div className="space-y-3">
              {currentQ.options.map((opt, optIdx) => {
                const isSelected = selectedAnswers[currentIndex] === optIdx;
                const letter = String.fromCharCode(65 + optIdx); // A, B, C, D
                const isPracticeMode = mode === 'practice';
                const hasAnsweredCurrent = selectedAnswers[currentIndex] !== undefined;
                const isCorrectAnswer = optIdx === currentQ.correctAnswer;

                let optionStyles = 'bg-white hover:bg-[#E9F5F3]/50 border-[#123B50]/15 text-[#263746]';

                if (isPracticeMode && hasAnsweredCurrent) {
                  if (isCorrectAnswer) {
                    optionStyles = 'bg-emerald-50 border-emerald-500 text-emerald-950 font-bold ring-1 ring-emerald-500';
                  } else if (isSelected && !isCorrectAnswer) {
                    optionStyles = 'bg-rose-50 border-rose-400 text-rose-950 font-medium ring-1 ring-rose-400';
                  } else {
                    optionStyles = 'bg-white border-neutral-200 text-neutral-400 opacity-60';
                  }
                } else if (isSelected) {
                  optionStyles = 'bg-[#E9F5F3] border-[#159A91] text-[#123B50] font-bold shadow-xs ring-1 ring-[#159A91]';
                }

                return (
                  <button
                    key={optIdx}
                    onClick={() => handleSelectOption(optIdx)}
                    className={`w-full text-left p-4 rounded-2xl border text-xs sm:text-sm transition-all flex items-center justify-between gap-3 cursor-pointer ${optionStyles}`}
                  >
                    <div className="flex items-center gap-3 flex-1">
                      {/* Left Badge: Letter or Tick */}
                      <span
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0 transition-all ${
                          isPracticeMode && hasAnsweredCurrent
                            ? isCorrectAnswer
                              ? 'bg-emerald-600 text-white'
                              : isSelected
                              ? 'bg-rose-600 text-white'
                              : 'bg-neutral-200 text-neutral-500'
                            : isSelected
                            ? 'bg-[#159A91] text-white shadow-xs'
                            : 'bg-neutral-100 text-[#263746] border border-neutral-300'
                        }`}
                      >
                        {isSelected && !isPracticeMode ? '✓' : letter}
                      </span>
                      <span className="leading-snug flex-1">{opt}</span>
                    </div>

                    {/* Right Tick Indicator */}
                    <div className="flex items-center gap-2 shrink-0">
                      {isSelected ? (
                        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#159A91] text-white text-[11px] font-black shadow-2xs">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Selected</span>
                        </div>
                      ) : (
                        <div className="w-5 h-5 rounded-full border-2 border-neutral-300 hover:border-[#159A91]" />
                      )}

                      {/* Keyboard hint */}
                      <span className="text-[10px] font-mono text-[#263746]/40 px-1.5 py-0.5 rounded bg-neutral-100 border border-neutral-200 hidden sm:inline">
                        [{letter}]
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Instant Clinical Rationale in Practice Mode */}
            {mode === 'practice' && selectedAnswers[currentIndex] !== undefined && (
              <div className="p-4 rounded-2xl bg-[#E9F5F3] border border-[#159A91]/40 space-y-2 mt-4 animate-in fade-in duration-200">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#159A91] shrink-0" />
                  <span className="text-xs font-black text-[#123B50] uppercase tracking-wide">
                    Verified Clinical Rationale
                  </span>
                </div>
                <p className="text-xs text-[#263746] leading-relaxed font-medium">
                  {currentQ.rationale || `Competency standard: ${currentQ.options[currentQ.correctAnswer]} is the verified answer.`}
                </p>
              </div>
            )}

            {/* Navigation Footer: Previous, Progress Counter, Next */}
            <div className="flex items-center justify-between pt-6 border-t border-[#123B50]/10 flex-wrap gap-3">
              <button
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((prev) => prev - 1)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-[#123B50] bg-white hover:bg-[#E9F5F3] border border-[#123B50]/20 disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Previous Question [←]</span>
              </button>

              <div className="text-xs font-bold text-[#263746]/70 hidden sm:block">
                Question <span className="text-[#123B50] font-black">{currentIndex + 1}</span> of {questions.length}
              </div>

              <div className="flex items-center gap-2">
                {currentIndex < questions.length - 1 ? (
                  <button
                    onClick={() => setCurrentIndex((prev) => prev + 1)}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-extrabold bg-[#159A91] hover:bg-[#123B50] text-white shadow-md shadow-[#159A91]/20 transition-all cursor-pointer"
                  >
                    <span>Next Question [→]</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    onClick={handleSubmitQuiz}
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-7 py-2.5 rounded-xl text-xs font-extrabold bg-[#123B50] hover:bg-[#159A91] text-white shadow-lg shadow-[#123B50]/25 transition-all cursor-pointer"
                  >
                    <span className="text-[#F2B66D] font-black">{submitting ? 'Submitting...' : 'Submit Assessment'}</span>
                    <CheckCircle2 className="w-4 h-4 text-[#F2B66D]" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default QuizView;

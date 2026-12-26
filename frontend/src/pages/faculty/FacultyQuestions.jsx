import React, { useState, useEffect, useCallback } from 'react';
import Navbar from '../../components/Navbar';
import BackToDashboardBar from '../../components/layout/BackToDashboardBar';
import { apiClient } from '../../api/client';
import { PlusCircle, Trash2, HelpCircle, CheckCircle2, AlertCircle, Stethoscope } from 'lucide-react';

export const FacultyQuestions = () => {
  const [subjects, setSubjects] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [selectedModule, setSelectedModule] = useState('');
  const [showQuestionModal, setShowQuestionModal] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const [questionForm, setQuestionForm] = useState({
    moduleId: '',
    text: '',
    options: ['', '', '', ''],
    correctAnswer: 0,
    rationale: '',
    difficulty: 'medium'
  });

  const loadQuestionsForChapter = useCallback(async (chapterId, chapterName = 'Module') => {
    if (!chapterId) {
      setQuestions([]);
      return;
    }
    setLoading(true);
    try {
      const res = await apiClient(`/api/assessments/questions/chapter/${chapterId}`);
      if (res?.success && Array.isArray(res.questions)) {
        setQuestions(
          res.questions.map((q) => ({
            id: q._id || q.id,
            moduleId: chapterId,
            moduleName: chapterName,
            text: q.text,
            options: q.options || [],
            correctAnswer: typeof q.answer === 'number' ? q.answer : -1,
            rationale: q.explanation || '',
            difficulty: q.difficulty || 'medium'
          }))
        );
      } else {
        setQuestions([]);
      }
    } catch {
      setFeedback({ type: 'error', text: 'Failed to load questions from MongoDB.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiClient('/api/courses/hierarchy');
        if (cancelled) return;
        const chaps = (res?.chapters || []).map((c) => ({ id: c._id, name: c.title }));
        setSubjects(chaps);
        if (chaps.length > 0) {
          setSelectedModule(chaps[0].id);
          setQuestionForm((prev) => ({ ...prev, moduleId: chaps[0].id }));
          await loadQuestionsForChapter(chaps[0].id, chaps[0].name);
        } else {
          setLoading(false);
        }
      } catch {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [loadQuestionsForChapter]);

  const handleModuleChange = async (nextId) => {
    setSelectedModule(nextId);
    const mod = subjects.find((s) => s.id === nextId);
    await loadQuestionsForChapter(nextId, mod?.name || 'Module');
  };

  const handleSaveQuestion = async (e) => {
    e.preventDefault();
    if (!questionForm.text.trim() || questionForm.options.some((opt) => !opt.trim())) {
      setFeedback({ type: 'error', text: 'Please fill in question prompt and all 4 choices.' });
      return;
    }
    const targetModuleId = questionForm.moduleId || selectedModule;
    if (!targetModuleId) {
      setFeedback({ type: 'error', text: 'Please select a valid curriculum module.' });
      return;
    }

    setSaving(true);
    try {
      const res = await apiClient('/api/assessments/questions', {
        method: 'POST',
        body: JSON.stringify({
          scopeType: 'chapter',
          scopeId: targetModuleId,
          text: questionForm.text.trim(),
          options: questionForm.options.map((o) => o.trim()),
          answer: Number(questionForm.correctAnswer),
          explanation: questionForm.rationale.trim(),
          difficulty: String(questionForm.difficulty || 'medium').toLowerCase()
        })
      });
      if (!res?.success) {
        throw new Error(res?.error || 'Failed to save question.');
      }
      setShowQuestionModal(false);
      setQuestionForm({
        moduleId: targetModuleId,
        text: '',
        options: ['', '', '', ''],
        correctAnswer: 0,
        rationale: '',
        difficulty: 'medium'
      });
      setFeedback({ type: 'success', text: 'Question persisted to MongoDB question bank.' });
      const mod = subjects.find((s) => s.id === targetModuleId);
      await loadQuestionsForChapter(targetModuleId, mod?.name || 'Module');
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to save question.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteQuestion = async (qId) => {
    if (!window.confirm('Delete this question item from MongoDB?')) return;
    try {
      const res = await apiClient(`/api/assessments/questions/${qId}`, { method: 'DELETE' });
      if (res?.success) {
        setQuestions((prev) => prev.filter((q) => q.id !== qId));
        setFeedback({ type: 'success', text: 'Question removed from MongoDB.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Failed to delete question.' });
    }
  };

  const filtered = questions;

  return (
    <div className="min-h-screen bg-gradient-to-b bg-neutral-100 via-white to-green-50 text-neutral-900">
      <Navbar />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <BackToDashboardBar breadcrumbs={[{ label: 'Question Authoring' }]} />
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-extrabold text-neutral-900 tracking-tight flex items-center gap-2.5">
              <Stethoscope className="w-7 h-7 text-green-700" />
              <span>Faculty Question Authoring</span>
            </h1>
            <p className="text-neutral-600 text-xs sm:text-sm mt-1">
              Add and curate assessment items and clinical rationales for students.
            </p>
          </div>

          <button
            onClick={() => setShowQuestionModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#159A91] hover:bg-[#123B50] text-white rounded-xl text-xs font-bold shadow-md shadow-[#159A91]/20 transition-all cursor-pointer self-start sm:self-auto"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Add Question Item</span>
          </button>
        </div>

        {feedback.text && (
          <div
            className={`mb-6 p-4 rounded-2xl flex items-center gap-3 text-xs font-semibold ${
              feedback.type === 'success'
                ? 'bg-green-50 border border-green-100 text-green-700'
                : 'bg-neutral-100 border border-neutral-400 text-black dark:text-white'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-green-500" />
            ) : (
              <AlertCircle className="w-4 h-4 text-black dark:text-white" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Filter */}
        <div className="bg-white/90 border border-neutral-200 rounded-2xl p-4 shadow-sm mb-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-green-700" />
            <span className="text-xs font-bold text-neutral-700">Filter by Subject:</span>
          </div>
          <select
            value={selectedModule}
            onChange={(e) => handleModuleChange(e.target.value)}
            className="bg-neutral-50 border border-neutral-200 rounded-xl py-1.5 px-3 text-xs text-neutral-900 font-bold focus:outline-none focus:border-green-500 cursor-pointer"
          >
            {subjects.length === 0 && <option value="">No modules found</option>}
            {subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.name}
              </option>
            ))}
          </select>
        </div>

        {/* Questions list */}
        <div className="space-y-4">
          {loading ? (
            <div className="bg-white/95 border border-neutral-200 rounded-2xl p-8 text-center text-xs font-semibold text-neutral-500">
              Loading questions from MongoDB...
            </div>
          ) : filtered.length === 0 ? (
            <div className="bg-white/95 border border-dashed border-neutral-200 rounded-2xl p-8 text-center text-xs font-semibold text-neutral-500">
              No questions found for this module yet. Click &ldquo;New Question&rdquo; to add one.
            </div>
          ) : null}
          {filtered.map((q, idx) => (
            <div key={q.id} className="bg-white/95 border border-neutral-200 rounded-2xl p-5 shadow-sm">
              <div className="flex items-start justify-between gap-4 mb-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-neutral-100 text-green-700 text-xs font-bold flex items-center justify-center">
                    {idx + 1}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-neutral-100 text-neutral-700">
                    {q.moduleName}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-neutral-100 text-green-700">
                    {q.difficulty}
                  </span>
                </div>

                <button
                  onClick={() => handleDeleteQuestion(q.id)}
                  className="p-1.5 text-neutral-400 hover:text-black dark:text-white hover:bg-neutral-100 rounded-lg transition-colors cursor-pointer"
                  title="Remove Question"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <p className="text-sm font-bold text-neutral-900 mb-3">{q.text}</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
                {q.options.map((opt, optIdx) => (
                  <div
                    key={optIdx}
                    className={`p-2.5 rounded-xl text-xs font-medium border flex items-center gap-2 ${
                      optIdx === q.correctAnswer
                        ? 'bg-green-50 border-green-400 text-green-900 font-bold'
                        : 'bg-neutral-50 border-neutral-200 text-neutral-700'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center ${
                        optIdx === q.correctAnswer ? 'bg-green-500 text-white' : 'bg-neutral-200 text-neutral-600'
                      }`}
                    >
                      {String.fromCharCode(65 + optIdx)}
                    </span>
                    <span>{opt}</span>
                  </div>
                ))}
              </div>

              {q.rationale && (
                <div className="bg-neutral-100/70 border border-neutral-300 rounded-xl p-3 text-xs text-neutral-800">
                  <span className="font-bold">Rationale: </span>
                  <span>{q.rationale}</span>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Modal: Add Question */}
        {showQuestionModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 overflow-y-auto animate-in fade-in duration-200">
            <div className="bg-white rounded-3xl p-6 max-w-lg w-full shadow-2xl border border-neutral-200 my-8">
              <div className="flex justify-between items-center mb-5">
                <h3 className="text-base font-bold text-neutral-900 flex items-center gap-2">
                  <PlusCircle className="w-5 h-5 text-green-700" />
                  <span>Author Question Item</span>
                </h3>
                <button
                  onClick={() => setShowQuestionModal(false)}
                  className="p-1 rounded-lg text-neutral-400 hover:text-neutral-600 hover:bg-neutral-100 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveQuestion} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-neutral-700 mb-1">Select Module</label>
                  <select
                    value={questionForm.moduleId}
                    onChange={(e) => setQuestionForm({ ...questionForm, moduleId: e.target.value })}
                    className="w-full bg-neutral-50 border border-neutral-200 rounded-xl py-2 px-3 text-xs text-neutral-900 font-medium focus:outline-none focus:border-green-500 cursor-pointer"
                  >
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-neutral-700 mb-1">Question Prompt</label>
                  <textarea
                    rows="3"
                    required
                    value={questionForm.text}
                    onChange={(e) => setQuestionForm({ ...questionForm, text: e.target.value })}
                    placeholder="Enter question text..."
                    className="w-full bg-neutral-50 border border-neutral-200 rounded-xl py-2 px-3 text-xs text-neutral-900 font-medium focus:outline-none focus:border-green-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-neutral-700 mb-2">Options (Select Correct Choice)</label>
                  <div className="space-y-2">
                    {questionForm.options.map((opt, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="correctAnswer"
                          checked={questionForm.correctAnswer === idx}
                          onChange={() => setQuestionForm({ ...questionForm, correctAnswer: idx })}
                          className="w-4 h-4 text-green-500 focus:ring-green-500 cursor-pointer"
                          title="Correct Answer"
                        />
                        <span className="text-xs font-bold text-neutral-600 w-4">
                          {String.fromCharCode(65 + idx)}:
                        </span>
                        <input
                          type="text"
                          required
                          value={opt}
                          onChange={(e) => {
                            const newOpts = [...questionForm.options];
                            newOpts[idx] = e.target.value;
                            setQuestionForm({ ...questionForm, options: newOpts });
                          }}
                          placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                          className="flex-1 bg-neutral-50 border border-neutral-200 rounded-xl py-1.5 px-3 text-xs text-neutral-900 font-medium focus:outline-none focus:border-green-500"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-neutral-700 mb-1">Clinical Rationale</label>
                  <textarea
                    rows="2"
                    value={questionForm.rationale}
                    onChange={(e) => setQuestionForm({ ...questionForm, rationale: e.target.value })}
                    placeholder="Provide evidence-based clinical reasoning..."
                    className="w-full bg-neutral-50 border border-neutral-200 rounded-xl py-2 px-3 text-xs text-neutral-900 font-medium focus:outline-none focus:border-green-500"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-neutral-100">
                  <button
                    type="button"
                    onClick={() => setShowQuestionModal(false)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-neutral-600 hover:bg-neutral-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl text-xs font-bold bg-[#159A91] hover:bg-[#123B50] disabled:opacity-60 text-white shadow-md shadow-[#159A91]/20 cursor-pointer transition-colors"
                  >
                    {saving ? 'Saving...' : 'Add Question'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default FacultyQuestions;

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const KEYS_PATH = path.resolve(__dirname, '../data/officialAnswerKeys.json');

let cachedKeys = null;

export const getOfficialAnswerKeyMap = () => {
  if (cachedKeys) return cachedKeys;
  try {
    const raw = fs.readFileSync(KEYS_PATH, 'utf8');
    cachedKeys = JSON.parse(raw);
  } catch (err) {
    console.warn('[OfficialAnswerKeyService] Unable to load officialAnswerKeys.json:', err.message);
    cachedKeys = {};
  }
  return cachedKeys;
};

export const gradeOfficialQuestion = (questionId, selectedOption) => {
  const keys = getOfficialAnswerKeyMap();
  const entry = keys[String(questionId)];
  if (!entry) return null;
  const isCorrect = Number(selectedOption) === Number(entry.correctAnswer);
  return {
    questionId: String(questionId),
    selectedOption: typeof selectedOption === 'number' ? selectedOption : 0,
    correctOption: entry.correctAnswer,
    isCorrect,
    explanation: entry.rationale || '',
    questionText: entry.question || '',
    options: entry.options || []
  };
};

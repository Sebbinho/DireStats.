export const QUIZ_PROGRESS_KEY = 'direstats-quiz-progress-v1';
export const QUIZ_PROGRESS_UPDATED_EVENT = 'direstats-quiz-progress-updated';

export interface QuizProgress {
  completed: number;
  bestScoreByCategory: Record<string, number>;
  correctAnswers: number;
  answeredQuestions: number;
  perfectQuizzes: number;
  scoreBands: {
    excellent: number;
    good: number;
    practice: number;
  };
}

export const EMPTY_QUIZ_PROGRESS: QuizProgress = {
  completed: 0,
  bestScoreByCategory: {},
  correctAnswers: 0,
  answeredQuestions: 0,
  perfectQuizzes: 0,
  scoreBands: { excellent: 0, good: 0, practice: 0 }
};

function readCount(value: unknown, fallback: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error('I progressi dei quiz salvati non hanno un formato valido.');
  }
  return value;
}

export function readQuizProgress(): QuizProgress {
  const stored = localStorage.getItem(QUIZ_PROGRESS_KEY);
  if (!stored) return EMPTY_QUIZ_PROGRESS;
  const parsed: unknown = JSON.parse(stored);
  if (typeof parsed !== 'object' || parsed === null ||
      !('completed' in parsed) || !('bestScoreByCategory' in parsed)) {
    throw new Error('I progressi dei quiz salvati non hanno un formato valido.');
  }

  const raw = parsed as Record<string, unknown>;
  if (typeof raw.completed !== 'number' || !Number.isInteger(raw.completed) || raw.completed < 0 ||
      typeof raw.bestScoreByCategory !== 'object' || raw.bestScoreByCategory === null ||
      Array.isArray(raw.bestScoreByCategory)) {
    throw new Error('I progressi dei quiz salvati non hanno un formato valido.');
  }

  const bestScoreByCategory: Record<string, number> = {};
  for (const [category, score] of Object.entries(raw.bestScoreByCategory)) {
    if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 1) {
      throw new Error('I progressi dei quiz salvati non hanno un formato valido.');
    }
    bestScoreByCategory[category] = score;
  }

  const rawBands = typeof raw.scoreBands === 'object' && raw.scoreBands !== null
    ? raw.scoreBands as Record<string, unknown>
    : {};
  return {
    completed: raw.completed,
    bestScoreByCategory,
    correctAnswers: readCount(raw.correctAnswers, 0),
    answeredQuestions: readCount(raw.answeredQuestions, 0),
    perfectQuizzes: readCount(raw.perfectQuizzes, 0),
    scoreBands: {
      excellent: readCount(rawBands.excellent, 0),
      good: readCount(rawBands.good, 0),
      practice: readCount(rawBands.practice, 0)
    }
  };
}

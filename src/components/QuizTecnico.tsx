import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import rawQuestionText from '../data/domande-quiz.txt?raw';
import {
  EMPTY_QUIZ_PROGRESS,
  QUIZ_PROGRESS_KEY,
  QUIZ_PROGRESS_UPDATED_EVENT,
  readQuizProgress,
  type QuizProgress
} from '../lib/quizProgress';

export interface QuizQuestion {
  id: string;
  category: string;
  text: string;
  answers: string[];
  correctAnswer: number;
  explanation?: string;
}

const CATEGORIES = [
  { id: 'quiz-tecnico', name: 'Quiz Tecnico', description: 'Regole del Gioco, casistica e situazioni arbitrali' }
] as const;
const QUESTIONS_PER_QUIZ = 20;
const MIN_SECONDS_PER_QUESTION = 15;
const MAX_SECONDS_PER_QUESTION = 90;
const UNLIMITED_TIME_VALUE = MAX_SECONDS_PER_QUESTION + 1;
const DEFAULT_SECONDS_PER_QUESTION = 30;

function parseQuestionBank(source: string): QuizQuestion[] {
  const blocks = source.split(/(?=^\s*DOMANDA\s+\d+\s*:)/m).map(block => block.trim()).filter(Boolean);
  const questions = blocks.map((block): QuizQuestion => {
    const heading = /^DOMANDA\s+(\d+)\s*:\s*/.exec(block);
    const noteIndex = block.search(/\s+\(Nota:/i);
    const content = (noteIndex < 0 ? block : block.slice(0, noteIndex)).trimEnd();
    const correctMarker = /\(CORRETTA\)\s*([ABC])\s*$/i.exec(content);
    if (!heading || !correctMarker || correctMarker.index === undefined) {
      throw new Error(`La domanda ${heading?.[1] ?? 'senza numero'} non rispetta il formato atteso.`);
    }

    const correctMarkerIndex = correctMarker.index;
    const lastBIndex = content.lastIndexOf('(B)', correctMarkerIndex);
    const lastCIndex = content.lastIndexOf('(C)', correctMarkerIndex);
    const hasOptionC = lastCIndex > lastBIndex;
    const optionCIndex = hasOptionC ? lastCIndex : -1;
    const optionBIndex = hasOptionC ? content.lastIndexOf('(B)', optionCIndex) : lastBIndex;
    const optionAIndexes = Array.from(
      content.slice(0, optionBIndex).matchAll(/\(A\)/g),
      marker => marker.index ?? -1
    );
    const questionBoundaryIndex = optionAIndexes
      .filter(index => /[.!?…]\s*$/.test(content.slice(0, index)))
      .pop();
    const optionAIndex = questionBoundaryIndex ?? optionAIndexes.at(-1) ?? -1;
    if (optionAIndex < heading[0].length || optionBIndex <= optionAIndex ||
        (hasOptionC && optionCIndex <= optionBIndex)) {
      throw new Error(`La domanda ${heading[1]} non contiene alternative valide.`);
    }

    const question: QuizQuestion = {
      id: heading[1],
      category: 'quiz-tecnico',
      text: content.slice(heading[0].length, optionAIndex).trim(),
      answers: [
        content.slice(optionAIndex + 3, optionBIndex).trim(),
        content.slice(optionBIndex + 3, hasOptionC ? optionCIndex : correctMarkerIndex).trim(),
        ...(hasOptionC ? [content.slice(optionCIndex + 3, correctMarkerIndex).trim()] : [])
      ],
      correctAnswer: 'ABC'.indexOf(correctMarker[1].toUpperCase())
    };
    if (!question.text || question.answers.some(answer => !answer) || question.correctAnswer >= question.answers.length) {
      throw new Error(`La domanda ${heading[1]} ha testo o alternative vuote.`);
    }
    return question;
  });

  if (questions.length === 0 || new Set(questions.map(question => question.id)).size !== questions.length) {
    throw new Error('Il file delle domande è vuoto o contiene numeri di domanda duplicati.');
  }
  return questions;
}

const QUESTION_BANK = parseQuestionBank(rawQuestionText);

interface QuizTecnicoProps {
  theme: {
    text: string;
    muted: string;
    surface: string;
    border: string;
    accent: string;
    background: string;
  };
}

function estraiDomandeCasuali(questionBank: QuizQuestion[]): QuizQuestion[] {
  const shuffled = [...questionBank];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
  }
  return shuffled.slice(0, QUESTIONS_PER_QUIZ);
}

export function QuizTecnico({ theme }: QuizTecnicoProps) {
  const [initialProgressState] = useState(() => {
    try {
      return { progress: readQuizProgress(), error: '' };
    } catch (error) {
      console.error('Errore lettura progressi quiz:', error);
      return { progress: EMPTY_QUIZ_PROGRESS, error: 'Non è stato possibile leggere i progressi salvati.' };
    }
  });
  const [isOpen, setIsOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [secondsPerQuestion, setSecondsPerQuestion] = useState(DEFAULT_SECONDS_PER_QUESTION);
  const [hasStarted, setHasStarted] = useState(false);
  const [sessionQuestions, setSessionQuestions] = useState<QuizQuestion[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [answerLocked, setAnswerLocked] = useState(false);
  const [timeLeft, setTimeLeft] = useState(DEFAULT_SECONDS_PER_QUESTION);
  const [score, setScore] = useState(0);
  const [completed, setCompleted] = useState(false);
  const [storageError, setStorageError] = useState(initialProgressState.error);
  const [progress, setProgress] = useState<QuizProgress>(initialProgressState.progress);
  const answerLockedRef = useRef(false);
  const answerTransitionRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (answerTransitionRef.current !== null) window.clearTimeout(answerTransitionRef.current);
  }, []);

  const question = sessionQuestions[questionIndex];
  const startCategory = (categoryId: string) => {
    if (answerTransitionRef.current !== null) window.clearTimeout(answerTransitionRef.current);
    answerTransitionRef.current = null;
    answerLockedRef.current = false;
    setSelectedCategory(categoryId);
    setSessionQuestions(estraiDomandeCasuali(QUESTION_BANK));
    setQuestionIndex(0);
    setSelectedAnswer(null);
    setAnswerLocked(false);
    setTimeLeft(secondsPerQuestion <= MAX_SECONDS_PER_QUESTION ? secondsPerQuestion : 0);
    setScore(0);
    setCompleted(false);
    setHasStarted(true);
  };

  const answerQuestion = useCallback((answer: number | null) => {
    if (answerLockedRef.current || !question) return;
    answerLockedRef.current = true;
    setAnswerLocked(true);
    if (answer !== null) setSelectedAnswer(answer);

    const isCorrect = answer === question.correctAnswer;
    const nextScore = score + (isCorrect ? 1 : 0);
    answerTransitionRef.current = window.setTimeout(() => {
      answerTransitionRef.current = null;
      setScore(nextScore);
      if (questionIndex + 1 < sessionQuestions.length) {
        answerLockedRef.current = false;
        setQuestionIndex(index => index + 1);
        setSelectedAnswer(null);
        setAnswerLocked(false);
        setTimeLeft(secondsPerQuestion <= MAX_SECONDS_PER_QUESTION ? secondsPerQuestion : 0);
        return;
      }

      const nextProgress: QuizProgress = {
        completed: progress.completed + 1,
        bestScoreByCategory: {
          ...progress.bestScoreByCategory,
          [question.category]: Math.max(
            progress.bestScoreByCategory[question.category] ?? 0,
            nextScore / sessionQuestions.length
          )
        },
        correctAnswers: progress.correctAnswers + nextScore,
        answeredQuestions: progress.answeredQuestions + sessionQuestions.length,
        perfectQuizzes: progress.perfectQuizzes + (nextScore === sessionQuestions.length ? 1 : 0),
        scoreBands: {
          excellent: progress.scoreBands.excellent + (nextScore >= 18 ? 1 : 0),
          good: progress.scoreBands.good + (nextScore >= 14 && nextScore < 18 ? 1 : 0),
          practice: progress.scoreBands.practice + (nextScore < 14 ? 1 : 0)
        }
      };
      setProgress(nextProgress);
      try {
        localStorage.setItem(QUIZ_PROGRESS_KEY, JSON.stringify(nextProgress));
        window.dispatchEvent(new Event(QUIZ_PROGRESS_UPDATED_EVENT));
        setStorageError('');
      } catch (error) {
        console.error('Errore salvataggio progressi quiz:', error);
        setStorageError('Risultato completato, ma non è stato possibile salvare i progressi su questo dispositivo.');
      }
      setCompleted(true);
    }, 650);
  }, [progress, question, questionIndex, score, secondsPerQuestion, sessionQuestions]);

  const closeQuiz = () => {
    if (isClosing) return;
    if (answerTransitionRef.current !== null) window.clearTimeout(answerTransitionRef.current);
    answerTransitionRef.current = null;
    answerLockedRef.current = false;
    setAnswerLocked(false);
    setIsClosing(true);
  };

  useEffect(() => {
    if (!isOpen || isClosing || completed || answerLocked || !question ||
        secondsPerQuestion > MAX_SECONDS_PER_QUESTION) return;
    const deadline = Date.now() + secondsPerQuestion * 1000;
    const interval = window.setInterval(() => {
      const secondsRemaining = Math.max(0, (deadline - Date.now()) / 1000);
      setTimeLeft(secondsRemaining);
      if (secondsRemaining <= 0) {
        window.clearInterval(interval);
        answerQuestion(null);
      }
    }, 50);
    return () => window.clearInterval(interval);
  }, [answerLocked, answerQuestion, completed, isClosing, isOpen, question, secondsPerQuestion]);

  const accuracy = progress.answeredQuestions > 0
    ? progress.correctAnswers / progress.answeredQuestions
    : 0;
  const averageCorrect = progress.completed > 0
    ? progress.correctAnswers / progress.completed
    : 0;
  const percent = (value: number) => progress.completed > 0
    ? Math.round((value / progress.completed) * 100)
    : null;
  const percentText = (value: number) => {
    const result = percent(value);
    return result === null ? '—' : `${result}%`;
  };

  const buttonStyle: CSSProperties = {
    width: '100%',
    boxSizing: 'border-box',
    minWidth: 0,
    padding: '13px',
    textAlign: 'left',
    color: theme.text,
    background: theme.surface,
    border: 'none',
    borderRadius: 12,
    cursor: 'pointer'
  };

  return (
    <>
      <div style={{ display: 'grid', gap: 9, margin: '4px 0 20px' }}>
        <h2 style={{ margin: '4px 0 0', color: theme.text, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', fontSize: 34, fontWeight: 800, letterSpacing: '-1px', lineHeight: 1.08 }}>
          Quiz Tecnico<span style={{ color: theme.accent }}>.</span>
        </h2>
        <button
          type="button"
          onClick={() => { setCompleted(false); setHasStarted(false); setIsClosing(false); setIsOpen(true); }}
          style={{ width: '100%', minHeight: 56, padding: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, color: theme.text, background: theme.surface, border: 'none', borderRadius: 16, textAlign: 'left', cursor: 'pointer', transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)' }}
        >
          <span>
            <strong style={{ display: 'block', fontSize: 14 }}>{CATEGORIES[0].description}</strong>
            <span style={{ display: 'block', marginTop: 4, fontSize: 11, color: theme.muted }}>Quiz misto · 20 domande</span>
          </span>
        </button>

        <div style={{ marginTop: 4, color: theme.text, fontSize: 14, fontWeight: 800 }}>Statistiche quiz</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
          {[
            { label: 'Quiz completati', value: String(progress.completed) },
            { label: 'Quiz perfetti', value: percentText(progress.perfectQuizzes) },
            { label: 'Media corrette', value: progress.completed > 0 ? `${averageCorrect.toFixed(1)} / ${QUESTIONS_PER_QUIZ}` : '—' },
            { label: 'Accuracy', value: progress.answeredQuestions > 0 ? `${Math.round(accuracy * 100)}%` : '—' }
          ].map(stat => (
            <div key={stat.label} style={{ padding: 12, background: theme.surface, borderRadius: 13 }}>
              <div style={{ color: theme.muted, fontSize: 10, fontWeight: 700 }}>{stat.label}</div>
              <div style={{ marginTop: 3, color: theme.text, fontSize: 18, fontWeight: 900 }}>{stat.value}</div>
            </div>
          ))}
        </div>
        <div style={{ display: 'grid', gap: 7, padding: 12, background: theme.surface, borderRadius: 13 }}>
          {[
            { label: 'Eccellente · 18–20 corrette', value: progress.scoreBands.excellent },
            { label: 'Solido · 14–17 corrette', value: progress.scoreBands.good },
            { label: 'In allenamento · 0–13 corrette', value: progress.scoreBands.practice }
          ].map(band => (
            <div key={band.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, color: theme.muted, fontSize: 11 }}>
              <span>{band.label}</span>
              <strong style={{ color: theme.text }}>{percentText(band.value)}</strong>
            </div>
          ))}
        </div>
        {storageError && <div role="status" style={{ color: theme.muted, fontSize: 11 }}>{storageError}</div>}
      </div>

      {isOpen && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quiz-title"
          onClick={closeQuiz}
          className="direstats-quiz-modal-overlay"
          data-closing={isClosing}
          style={{ position: 'fixed', inset: 0, zIndex: 3000, display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 16, background: 'rgba(0,0,0,0.58)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)' }}
        >
          <section
            onClick={event => event.stopPropagation()}
            onAnimationEnd={event => {
              if (event.target !== event.currentTarget ||
                  !['direstatsQuizExit', 'direstatsQuizFadeOut'].includes(event.animationName)) return;
              setIsOpen(false);
              setIsClosing(false);
            }}
            className="direstats-quiz-modal-card"
            data-closing={isClosing}
            style={{ width: '100%', minWidth: 0, maxWidth: 520, maxHeight: '85vh', overflowY: 'auto', overflowX: 'hidden', padding: 20, boxSizing: 'border-box', color: theme.text, background: theme.background, border: 'none', borderRadius: 22 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <h2 id="quiz-title" style={{ margin: 0, color: theme.text, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', fontSize: 32, fontWeight: 800, letterSpacing: '-0.5px' }}>
                Quiz Tecnico<span style={{ color: theme.accent }}>.</span>
              </h2>
              <button type="button" onClick={closeQuiz} aria-label="Chiudi quiz" style={{ padding: '8px 12px', color: theme.text, background: theme.surface, border: 'none', borderRadius: 10, cursor: 'pointer' }}>Chiudi</button>
            </div>
            <p style={{ margin: '8px 0 18px', color: theme.muted, fontSize: 13 }}>
              20 domande casuali · {secondsPerQuestion > MAX_SECONDS_PER_QUESTION ? 'senza limite di tempo' : `${secondsPerQuestion} secondi per risposta`}
            </p>

            {completed ? (
              <div style={{ padding: 18, background: theme.surface, borderRadius: 16 }}>
                <strong>Quiz completato</strong>
                <p style={{ marginTop: 8, color: theme.muted }}>Risposte corrette: {score} su {sessionQuestions.length} ({Math.round(score / sessionQuestions.length * 100)}%).</p>
                {storageError && <p role="status" style={{ marginTop: 8, color: theme.muted }}>{storageError}</p>}
                <button type="button" onClick={() => startCategory(selectedCategory ?? CATEGORIES[0].id)} style={{ ...buttonStyle, marginTop: 14, textAlign: 'center' }}>Nuovo quiz</button>
              </div>
            ) : !hasStarted ? (
              <div style={{ padding: 18, background: theme.surface, borderRadius: 16 }}>
                <label htmlFor="quiz-time-limit" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, fontWeight: 700 }}>
                  <span>Tempo per ogni risposta</span>
                  <strong style={{ color: theme.accent, whiteSpace: 'nowrap' }}>
                    {secondsPerQuestion > MAX_SECONDS_PER_QUESTION ? 'Senza limite' : `${secondsPerQuestion} secondi`}
                  </strong>
                </label>
                <input
                  id="quiz-time-limit"
                  type="range"
                  min={MIN_SECONDS_PER_QUESTION}
                  max={UNLIMITED_TIME_VALUE}
                  step={1}
                  value={secondsPerQuestion}
                  onChange={event => setSecondsPerQuestion(Number(event.target.value))}
                  aria-valuetext={secondsPerQuestion > MAX_SECONDS_PER_QUESTION ? 'Senza limite' : `${secondsPerQuestion} secondi`}
                  style={{ display: 'block', width: '100%', margin: '18px 0 8px', accentColor: theme.accent, cursor: 'pointer' }}
                />
                <div aria-hidden="true" style={{ display: 'flex', justifyContent: 'space-between', gap: 8, color: theme.muted, fontSize: 11 }}>
                  <span>15 secondi</span>
                  <span>90 secondi</span>
                  <span>Senza limite</span>
                </div>
                <button
                  type="button"
                  onClick={() => startCategory(CATEGORIES[0].id)}
                  style={{ ...buttonStyle, marginTop: 20, textAlign: 'center', color: theme.background, background: theme.accent, fontWeight: 800 }}
                >
                  Inizia quiz
                </button>
              </div>
            ) : question ? (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, color: theme.muted, fontSize: 12 }}>
                  <span>Domanda {questionIndex + 1} di {sessionQuestions.length}</span>
                  {secondsPerQuestion <= MAX_SECONDS_PER_QUESTION && (
                    <strong style={{ color: timeLeft <= 5 ? '#ff6b6b' : theme.accent }}>{Math.ceil(timeLeft)}s</strong>
                  )}
                </div>
                {secondsPerQuestion <= MAX_SECONDS_PER_QUESTION && (
                  <div role="progressbar" aria-label="Tempo per rispondere" aria-valuemin={0} aria-valuemax={secondsPerQuestion} aria-valuenow={Math.ceil(timeLeft)} style={{ height: 7, marginBottom: 18, overflow: 'hidden', background: theme.surface, borderRadius: 99 }}>
                    <div style={{ width: `${(timeLeft / secondsPerQuestion) * 100}%`, height: '100%', background: theme.accent, borderRadius: 99 }} />
                  </div>
                )}
                <strong style={{ display: 'block', overflowWrap: 'anywhere' }}>{question.text}</strong>
                <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
                  {question.answers.map((answer, index) => {
                    const correct = answerLocked && index === question.correctAnswer;
                    const incorrect = answerLocked && selectedAnswer === index && index !== question.correctAnswer;
                    return (
                      <button
                        key={`${question.id}-${index}`}
                        type="button"
                        disabled={answerLocked}
                        onClick={() => answerQuestion(index)}
                        style={{
                          ...buttonStyle,
                          whiteSpace: 'normal',
                          textAlign: 'left',
                          overflowWrap: 'anywhere',
                          cursor: answerLocked ? 'default' : 'pointer',
                          borderColor: correct ? theme.accent : incorrect ? '#ff6b6b' : selectedAnswer === index ? theme.accent : theme.border,
                          background: correct ? 'rgba(103, 207, 33, 0.14)' : incorrect ? 'rgba(255, 107, 107, 0.12)' : theme.surface
                        }}
                      >
                        {answer}
                      </button>
                    );
                  })}
                </div>
                {answerLocked && selectedAnswer === null && <p style={{ marginTop: 12, color: theme.muted }}>Tempo scaduto.</p>}
              </div>
            ) : null}
          </section>
        </div>,
        document.body
      )}
    </>
  );
}

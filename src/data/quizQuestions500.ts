import { QUIZ_QUESTIONS_PART_1, type QuizQuestionSeed } from './quizQuestionsPart1.ts';
import { QUIZ_QUESTIONS_PART_2 } from './quizQuestionsPart2.ts';

export type { QuizQuestionSeed };

export const QUIZ_BANK_500: QuizQuestionSeed[] = [
  ...QUIZ_QUESTIONS_PART_1,
  ...QUIZ_QUESTIONS_PART_2,
];

export const QUIZ_BANK_CATEGORIES = [
  'Geografia',
  'História',
  'Ciência',
  'Cultura Pop',
  'Esportes',
  'Conhecimentos Gerais',
  'Natureza e Animais',
  'Tecnologia',
  'Música e Artes',
  'Gastronomia',
] as const;

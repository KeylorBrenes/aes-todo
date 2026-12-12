import { appTexts } from './es/app';
import { createAccountTexts } from './es/createAccount';
import { labelsTexts } from './es/labels';
import { sharedTexts } from './es/shared';
import { signInTexts } from './es/signIn';
import { tasksTexts } from './es/tasks';

export const catalogs = [
  sharedTexts,
  appTexts,
  createAccountTexts,
  signInTexts,
  labelsTexts,
  tasksTexts,
] as const;

export const texts = {
  ...sharedTexts,
  ...appTexts,
  ...createAccountTexts,
  ...signInTexts,
  ...labelsTexts,
  ...tasksTexts,
} as const;

import type { FormState } from './form';

export interface SavedJob {
  id: string;
  savedAt: string;
  form: FormState;
}

const KEY = 'scaffmate.jobs.v1';

export function loadJobs(): SavedJob[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as SavedJob[]) : [];
  } catch {
    return [];
  }
}

export function saveJobs(jobs: SavedJob[]) {
  localStorage.setItem(KEY, JSON.stringify(jobs));
}

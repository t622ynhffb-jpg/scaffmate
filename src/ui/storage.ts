import { normalizeForm, type FormState } from './form';

export interface SavedJob {
  id: string;
  savedAt: string;
  form: FormState;
}

const KEY = 'scaffmate.jobs.v1';

export function loadJobs(): SavedJob[] {
  try {
    const raw = localStorage.getItem(KEY);
    const jobs = raw ? (JSON.parse(raw) as SavedJob[]) : [];
    return Array.isArray(jobs) ? jobs.map((j) => ({ ...j, form: normalizeForm(j.form) })) : [];
  } catch {
    return [];
  }
}

/** Returns false if the browser refused (usually storage full because of large drawings). */
export function saveJobs(jobs: SavedJob[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(jobs));
    return true;
  } catch {
    return false;
  }
}

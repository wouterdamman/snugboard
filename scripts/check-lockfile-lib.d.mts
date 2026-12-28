export interface LockProblem {
  line: number;
  rule: string;
  message: string;
}

export function checkPnpmLock(text: string): LockProblem[];
export function checkUvLock(text: string): LockProblem[];

export interface WorkflowProblem {
  file: string;
  line: number;
  rule: string;
  message: string;
}

export function splitComment(line: string): { code: string; comment: string };
export function checkWorkflow(file: string, text: string): WorkflowProblem[];

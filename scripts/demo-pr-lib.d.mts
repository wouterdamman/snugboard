export const ARTIFACT: string;
export function parseNumber(arg: string | undefined): number;
export function pickRun(
  pr: { isCrossRepository: boolean; headRefOid: string },
  runs: {
    id: number;
    head_sha: string;
    event: string;
    conclusion: string | null;
    head_repository: { full_name: string } | null;
  }[],
  repo: string,
): number;
export function readDemo(dir: string): {
  html: Buffer;
  js: Buffer;
  chunks: Map<string, Buffer>;
};

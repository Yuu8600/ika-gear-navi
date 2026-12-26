export interface AuditViolation {
  file: string;
  line: number | null;
  rule: string;
  detail: string;
}

export interface CleanAuditResult {
  ok: boolean;
  violations: AuditViolation[];
  checkedSrcFilesCount: number;
  checkedDist: boolean;
}

export const REQUIRED_DIST_FILES: readonly string[];

export function runCleanAudit(options?: {
  rootDir?: string;
  checkDist?: boolean;
}): CleanAuditResult;

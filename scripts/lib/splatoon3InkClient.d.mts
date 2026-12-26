export const SPLATOON3_INK_BASE_URL: string;
export const DEFAULT_USER_AGENT: string;

export function getUserAgent(): string;
export function fetchSplatoon3InkJson(relativePath: string): Promise<unknown>;
export function assertNoForbiddenContent(serializedJson: string): void;

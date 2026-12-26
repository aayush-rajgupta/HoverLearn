import { basename } from 'node:path';

export function allowedFile(path: string, scheme: string): boolean {
  if (!['file', 'untitled', 'vscode-remote'].includes(scheme)) return false;
  const file = basename(path).toLowerCase();
  return (
    !/(?:^|[._-])(?:env|credentials?|secrets?|passwords?|private[_-]?keys?|service[-_]?account|id_(?:rsa|ed25519|ecdsa)|npmrc|netrc|pem|pfx|p12|key|keystore)(?:[._-]|$)/i.test(
      file,
    ) && !/(?:^|[/\\])\.(?:ssh|aws|gnupg|kube|azure|docker)(?:[/\\]|$)/i.test(path)
  );
}

// Fail closed. This filter supplements literal masking and never logs a match.
const patterns = [
  /[A-Za-z0-9_+/=-]{36,}/,
  /-----BEGIN [\w ]*PRIVATE KEY-----/i,
  /(?:password|passwd|passphrase|secret|api[-_]?key|auth(?:orization)?|access[-_]?token|token|private[-_]?key|client[-_]?secret)\b["']?\s*[:=]\s*[^\s,}]/i,
  /(?:[a-z][\w+.-]{0,30}:\/\/[^\s/]+:[^\s/]*@|\bbearer\s+\S+)/i,
  /(?:gh[pousr]_|github_pat_|sk-[a-z0-9_-]{8}|xox[baprs]-|AIza[\w-]{20}|(?:AKIA|ASIA)[A-Z0-9]{16}|eyJ[\w-]+\.[\w-]+\.)/i,
  /(?:\/Users\/|\/home\/|[a-z]:\\Users\\)/i,
  /[\w.+-]{1,64}@[\w.-]{1,255}\.[a-z]{2,}/i,
];
export function sensitive(value: string): boolean {
  return patterns.some((pattern) => pattern.test(value));
}

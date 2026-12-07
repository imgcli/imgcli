import type { ImgcliError } from "./errors.js";

export interface OutputOptions {
  json?: boolean;
  human?: boolean;
  quiet?: boolean;
}

export interface SuccessEnvelope<T> {
  ok: true;
  command: string;
  data: T;
  warnings: string[];
}

export interface ErrorEnvelope {
  ok: false;
  command: string;
  error: {
    code: string;
    message: string;
    hint?: string;
  };
}

export function isJsonMode(opts: OutputOptions = {}): boolean {
  if (opts.json) {
    return true;
  }
  if (opts.human) {
    return false;
  }
  const envMode = process.env.IMGCLI_OUTPUT?.trim().toLowerCase();
  if (envMode === "json") {
    return true;
  }
  if (envMode === "human") {
    return false;
  }
  return !process.stdout.isTTY;
}

export function emitSuccess<T>(
  command: string,
  data: T,
  opts: OutputOptions,
  formatHuman: (data: T) => string,
  warnings: string[] = [],
): void {
  if (isJsonMode(opts)) {
    const envelope: SuccessEnvelope<T> = {
      ok: true,
      command,
      data,
      warnings,
    };
    process.stdout.write(`${JSON.stringify(envelope)}\n`);
    return;
  }

  if (!opts.quiet) {
    const text = formatHuman(data);
    if (text.length > 0) {
      process.stdout.write(`${text}\n`);
    }
    for (const warning of warnings) {
      process.stderr.write(`! ${warning}\n`);
    }
  }
}

export function emitError(command: string, error: ImgcliError, opts: OutputOptions = {}): void {
  if (isJsonMode(opts)) {
    const envelope: ErrorEnvelope = {
      ok: false,
      command,
      error: {
        code: error.code,
        message: error.message,
        ...(error.hint ? { hint: error.hint } : {}),
      },
    };
    process.stdout.write(`${JSON.stringify(envelope)}\n`);
    return;
  }

  process.stderr.write(`✗ [${error.code}] ${error.message}\n`);
  if (error.hint) {
    process.stderr.write(`  hint: ${error.hint}\n`);
  }
}

export function logProgress(message: string, opts: OutputOptions = {}): void {
  if (opts.quiet) {
    return;
  }
  process.stderr.write(`• ${message}\n`);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const EXIT_OK = 0;
export const EXIT_RUNTIME = 1;
export const EXIT_VALIDATION = 2;
export const EXIT_AUTH = 3;

export type ExitCode =
  | typeof EXIT_OK
  | typeof EXIT_RUNTIME
  | typeof EXIT_VALIDATION
  | typeof EXIT_AUTH;

export class ImgcliError extends Error {
  readonly code: string;
  readonly exitCode: ExitCode;
  readonly hint?: string;

  constructor(options: {
    code: string;
    message: string;
    exitCode?: ExitCode;
    hint?: string;
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = "ImgcliError";
    this.code = options.code;
    this.exitCode = options.exitCode ?? EXIT_RUNTIME;
    this.hint = options.hint;
  }
}

export function validationError(
  message: string,
  hint?: string,
  code = "INVALID_ARGUMENT",
): ImgcliError {
  return new ImgcliError({ code, message, exitCode: EXIT_VALIDATION, hint });
}

export function authError(message: string, hint?: string, code = "MISSING_AUTH"): ImgcliError {
  return new ImgcliError({ code, message, exitCode: EXIT_AUTH, hint });
}

export function runtimeError(
  message: string,
  hint?: string,
  code = "RUNTIME_ERROR",
  cause?: unknown,
): ImgcliError {
  return new ImgcliError({ code, message, exitCode: EXIT_RUNTIME, hint, cause });
}

export function toImgcliError(error: unknown): ImgcliError {
  if (error instanceof ImgcliError) {
    return error;
  }
  if (error instanceof Error) {
    return new ImgcliError({
      code: "RUNTIME_ERROR",
      message: error.message,
      exitCode: EXIT_RUNTIME,
      cause: error,
    });
  }
  return new ImgcliError({
    code: "RUNTIME_ERROR",
    message: String(error),
    exitCode: EXIT_RUNTIME,
  });
}

import { existsSync, realpathSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
  GhGitHubReader,
  WatcherQueryError,
  discoverStack,
  resolveContext,
} from "./github.ts";
import {
  runQueued,
  runSimple,
  statusQueryVerdict,
  verdictFactory,
  type WatchClock,
} from "./policy.ts";
import { renderJson, renderPretty } from "./render.ts";
import type * as T from "./types.ts";
import { nonEmpty, parsePrNumber } from "./types.ts";

export interface CliOptions {
  readonly owner: string | null;
  readonly repo: string | null;
  readonly pr: T.PrNumber | null;
  readonly mode: T.WatchMode;
  readonly stackPrs: readonly T.PrNumber[];
  readonly statusOnly: boolean;
  readonly pretty: boolean;
  readonly polling: T.PollingOptions;
}

class CliExitError extends Error {
  readonly exitCode: 0 | 64;
  constructor(exitCode: 0 | 64, message = "") {
    super(message);
    this.name = "CliExitError";
    this.exitCode = exitCode;
  }
}

const HELP_TEXT = `Usage: watch-pr [options]

Watch one pull request, a connected stack, or an immutable queued stack.
JSON (NDJSON while polling) is the default; --pretty renders human text.

Options:
  --owner <owner>             GitHub repository owner
  --repo <repo>               GitHub repository name
  --pr <number>               pull request number
  --stack                     watch the connected open stack
  --queued-stack              watch the captured stack until all PRs merge
  --stack-prs <n,...>         frozen bottom-to-top queue (queued mode only)
  --interval <seconds>        poll interval (default: 60)
  --sweep-interval <seconds>  whole-stack sweep interval (default: 300)
  --timeout <seconds>         deadline; 0 disables it (default: 0)
  --max-query-errors <count>  consecutive query-error budget (default: 5)
  --status-only               print one status table and exit 0
  --allow-draft               do not treat a draft as a merge gate
  --settle <seconds>          hold READY until other accounts' review activity has been quiet this long (default: 300)
  --pretty                    render human text instead of JSON
  -h, --help                  display help for command
`;

function positiveNumber(value: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0)
    throw new Error("must be greater than zero");
  return parsed;
}
function nonNegativeNumber(value: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0)
    throw new Error("must be zero or greater");
  return parsed;
}
function positiveInteger(value: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0)
    throw new Error("must be a positive integer");
  return parsed;
}
function prNumber(value: string): T.PrNumber {
  try {
    return parsePrNumber(Number(value.replace(/^#/, "")));
  } catch {
    throw new Error("must be a positive integer");
  }
}
function stackPrList(value: string): T.NonEmpty<T.PrNumber> {
  const numbers = value.split(",").map((part) => prNumber(part.trim()));
  if (new Set(numbers).size !== numbers.length)
    throw new Error("contains a duplicate PR");
  const parsed = nonEmpty(numbers);
  if (parsed === null) throw new Error("cannot be empty");
  return parsed;
}

export function parseArgs(
  argv: readonly string[],
  io: Pick<CliRuntime, "stdout" | "stderr">
): CliOptions {
  const usageError = (message: string): never => {
    io.stderr(`error: ${message}\n`);
    throw new CliExitError(64, message);
  };
  const parseValue = <V>(
    spec: string,
    rawVal: string | undefined,
    fn: (v: string) => V
  ): V => {
    if (rawVal === undefined) usageError(`option '${spec}' argument missing`);
    try {
      return fn(rawVal);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      return usageError(
        `option '${spec}' argument '${rawVal}' is invalid. ${reason}`
      );
    }
  };

  let owner: string | null = null;
  let repo: string | null = null;
  let pr: T.PrNumber | null = null;
  let stack = false;
  let queuedStack = false;
  let stackPrs: T.NonEmpty<T.PrNumber> | undefined;
  let interval = 60;
  let sweepInterval = 300;
  let timeout = 0;
  let maxQueryErrors = 5;
  let statusOnly = false;
  let allowDraft = false;
  let settle = 300;
  let pretty = false;

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "-h" || token === "--help") {
      io.stdout(HELP_TEXT);
      throw new CliExitError(0);
    }
    if (!token.startsWith("-")) {
      usageError(`too many arguments: '${token}'`);
    }
    const eqIdx = token.indexOf("=");
    const flag = eqIdx >= 0 ? token.slice(0, eqIdx) : token;
    const takeVal = (): string | undefined =>
      eqIdx >= 0 ? token.slice(eqIdx + 1) : argv[++i];
    const ensureNoInlineValue = (): void => {
      if (eqIdx >= 0)
        usageError(`option '${flag}' does not take an argument`);
    };

    switch (flag) {
      case "--owner":
        owner = parseValue("--owner <owner>", takeVal(), (v) => v);
        break;
      case "--repo":
        repo = parseValue("--repo <repo>", takeVal(), (v) => v);
        break;
      case "--pr":
        pr = parseValue("--pr <number>", takeVal(), prNumber);
        break;
      case "--stack":
        ensureNoInlineValue();
        stack = true;
        break;
      case "--queued-stack":
        ensureNoInlineValue();
        queuedStack = true;
        break;
      case "--stack-prs":
        stackPrs = parseValue(
          "--stack-prs <n,...>",
          takeVal(),
          stackPrList
        );
        break;
      case "--interval":
        interval = parseValue(
          "--interval <seconds>",
          takeVal(),
          positiveNumber
        );
        break;
      case "--sweep-interval":
        sweepInterval = parseValue(
          "--sweep-interval <seconds>",
          takeVal(),
          positiveNumber
        );
        break;
      case "--timeout":
        timeout = parseValue(
          "--timeout <seconds>",
          takeVal(),
          nonNegativeNumber
        );
        break;
      case "--max-query-errors":
        maxQueryErrors = parseValue(
          "--max-query-errors <count>",
          takeVal(),
          positiveInteger
        );
        break;
      case "--status-only":
        ensureNoInlineValue();
        statusOnly = true;
        break;
      case "--allow-draft":
        ensureNoInlineValue();
        allowDraft = true;
        break;
      case "--settle":
        settle = parseValue(
          "--settle <seconds>",
          takeVal(),
          nonNegativeNumber
        );
        break;
      case "--pretty":
        ensureNoInlineValue();
        pretty = true;
        break;
      default:
        usageError(`unknown option '${flag}'`);
    }
  }

  if (stack && queuedStack) {
    usageError(
      "option '--stack' cannot be used with option '--queued-stack'"
    );
  }
  if (stackPrs !== undefined && !queuedStack) {
    usageError("--stack-prs requires --queued-stack");
  }

  return {
    owner,
    repo,
    pr,
    mode: queuedStack ? "queued-stack" : stack ? "stack" : "single",
    stackPrs: stackPrs ?? [],
    statusOnly,
    pretty,
    polling: {
      interval,
      sweepInterval,
      timeout,
      maxQueryErrors,
      allowDraft,
      settle,
    },
  };
}

export interface CliRuntime {
  readonly reader: T.GitHubReader;
  readonly clock: WatchClock;
  readonly stdout: (value: string) => void;
  readonly stderr: (value: string) => void;
}
function realRuntime(): CliRuntime {
  return {
    reader: new GhGitHubReader(),
    clock: {
      now: () => performance.now() / 1_000,
      observedAt: () => new Date().toISOString(),
      sleep: async (seconds) => {
        await delay(seconds * 1_000);
      },
    },
    stdout: (value) => process.stdout.write(value),
    stderr: (value) => process.stderr.write(value),
  };
}
export async function main(
  argv: readonly string[],
  runtime: CliRuntime = realRuntime()
): Promise<number> {
  let options: CliOptions;
  try {
    options = parseArgs(argv, runtime);
  } catch (error) {
    if (!(error instanceof CliExitError)) throw error;
    return error.exitCode;
  }
  const render = options.pretty ? renderPretty : renderJson;
  const emit = (verdict: T.ProgressVerdict): void =>
    runtime.stdout(render(verdict));
  let contexts: T.NonEmpty<T.PrContext>;
  try {
    const seed = await resolveContext({
      reader: runtime.reader,
      owner: options.owner,
      repo: options.repo,
      pr: options.pr ?? options.stackPrs[0] ?? null,
    });
    contexts =
      nonEmpty(options.stackPrs.map((number) => ({ ...seed, number }))) ??
      (options.mode === "single"
        ? [seed]
        : await discoverStack(runtime.reader, seed));
  } catch (error) {
    if (!(error instanceof WatcherQueryError)) throw error;
    const verdict = statusQueryVerdict(
      verdictFactory(runtime.clock, options.mode),
      1,
      error.failure
    );
    runtime.stdout(render(verdict));
    return verdict.exitCode;
  }
  const dependencies = { reader: runtime.reader, clock: runtime.clock, emit };
  const verdict =
    options.mode === "queued-stack" && !options.statusOnly
      ? await runQueued({ dependencies, contexts, options: options.polling })
      : await runSimple({
          dependencies,
          contexts,
          mode: options.mode,
          statusOnly: options.statusOnly,
          options: options.polling,
        });
  runtime.stdout(render(verdict));
  return verdict.exitCode;
}

const invoked =
  process.argv[1] && existsSync(process.argv[1])
    ? realpathSync(process.argv[1])
    : null;
if (invoked === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}

import assert from "node:assert/strict";
import { inspect } from "node:util";
import type {
  Check,
  ChecksFastPath,
  CommitRollup,
  GitHubReader,
  OpenPullRequest,
  PrContext,
  PullRequestFacts,
  Repository,
  RawReviewThread,
  ReviewThread,
  ReviewThreadPage,
  RollupPage,
} from "./types.ts";
import { parsePrNumber } from "./types.ts";
import type { ReviewActivity } from "./settle.ts";

function matchesSubset(actual: unknown, expected: unknown): boolean {
  if (Object.is(actual, expected)) return true;
  if (
    expected === null ||
    typeof expected !== "object" ||
    actual === null ||
    typeof actual !== "object"
  ) {
    return false;
  }
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((item, idx) => matchesSubset(actual[idx], item))
    );
  }
  const actualRecord = actual as Record<PropertyKey, unknown>;
  const expectedRecord = expected as Record<PropertyKey, unknown>;
  return Reflect.ownKeys(expectedRecord).every((key) =>
    expectedRecord[key] === undefined
      ? actualRecord[key] === undefined
      : key in actualRecord &&
        matchesSubset(actualRecord[key], expectedRecord[key])
  );
}

type ErrorCtor = abstract new (...args: never[]) => unknown;
type ThrowPattern = string | RegExp | ErrorCtor;

function checkThrown(error: unknown, pattern?: ThrowPattern): void {
  if (pattern === undefined) return;
  if (typeof pattern === "function") {
    assert.ok(
      error instanceof pattern,
      `Expected ${inspect(error)} to be an instance of ${pattern.name}`
    );
    return;
  }
  const message = error instanceof Error ? error.message : String(error);
  if (typeof pattern === "string") {
    assert.ok(
      message.includes(pattern),
      `Expected error message ${JSON.stringify(message)} to include ${JSON.stringify(pattern)}`
    );
  } else {
    assert.match(message, pattern);
  }
}

export interface ExpectChain {
  toBe(expected: unknown): void;
  toEqual(expected: unknown): void;
  toBeNull(): void;
  toBeUndefined(): void;
  toBeInstanceOf(ctor: ErrorCtor): void;
  toContain(item: unknown): void;
  toHaveLength(length: number): void;
  toMatchObject(subset: Record<string, unknown> | readonly unknown[]): void;
  toThrow(pattern?: ThrowPattern): void;
  readonly not: {
    toContain(item: unknown): void;
  };
  readonly rejects: {
    toBe(expected: unknown): Promise<void>;
    toBeInstanceOf(ctor: ErrorCtor): Promise<void>;
    toMatchObject(subset: Record<string, unknown>): Promise<void>;
    toThrow(pattern?: ThrowPattern): Promise<void>;
  };
}

// Minimal node:assert-backed expect helper so watch-pr tests run on Node without Bun.
export function expect(actual: unknown): ExpectChain {
  const captureRejection = async (): Promise<unknown> => {
    try {
      await (actual as Promise<unknown>);
    } catch (error) {
      return error;
    }
    assert.fail("Expected promise to reject, but it resolved");
  };

  return {
    toBe(expected) {
      assert.equal(actual, expected);
    },
    toEqual(expected) {
      assert.deepEqual(actual, expected);
    },
    toBeNull() {
      assert.equal(actual, null);
    },
    toBeUndefined() {
      assert.equal(actual, undefined);
    },
    toBeInstanceOf(ctor) {
      assert.ok(
        actual instanceof ctor,
        `Expected ${inspect(actual)} to be an instance of ${ctor.name}`
      );
    },
    toContain(item) {
      if (typeof actual === "string" && typeof item === "string") {
        assert.ok(
          actual.includes(item),
          `Expected ${JSON.stringify(actual)} to contain ${JSON.stringify(item)}`
        );
        return;
      }
      if (Array.isArray(actual)) {
        assert.ok(
          actual.includes(item),
          `Expected ${inspect(actual)} to contain ${inspect(item)}`
        );
        return;
      }
      assert.fail(`toContain expects string or array, got ${inspect(actual)}`);
    },
    toHaveLength(length) {
      assert.equal((actual as { readonly length: number }).length, length);
    },
    toMatchObject(subset) {
      assert.ok(
        matchesSubset(actual, subset),
        `Expected ${inspect(actual, { depth: 6 })} to match subset ${inspect(subset, { depth: 6 })}`
      );
    },
    toThrow(pattern) {
      let caught: unknown;
      let threw = false;
      try {
        (actual as () => unknown)();
      } catch (error) {
        threw = true;
        caught = error;
      }
      assert.ok(threw, "Expected function to throw");
      checkThrown(caught, pattern);
    },
    not: {
      toContain(item) {
        if (typeof actual === "string" && typeof item === "string") {
          assert.ok(
            !actual.includes(item),
            `Expected ${JSON.stringify(actual)} not to contain ${JSON.stringify(item)}`
          );
          return;
        }
        if (Array.isArray(actual)) {
          assert.ok(
            !actual.includes(item),
            `Expected ${inspect(actual)} not to contain ${inspect(item)}`
          );
          return;
        }
        assert.fail(
          `not.toContain expects string or array, got ${inspect(actual)}`
        );
      },
    },
    rejects: {
      async toBe(expected) {
        assert.equal(await captureRejection(), expected);
      },
      async toBeInstanceOf(ctor) {
        const err = await captureRejection();
        assert.ok(
          err instanceof ctor,
          `Expected rejected ${inspect(err)} to be an instance of ${ctor.name}`
        );
      },
      async toMatchObject(subset) {
        const err = await captureRejection();
        assert.ok(
          matchesSubset(err, subset),
          `Expected rejected ${inspect(err, { depth: 6 })} to match ${inspect(subset, { depth: 6 })}`
        );
      },
      async toThrow(pattern) {
        checkThrown(await captureRejection(), pattern);
      },
    },
  };
}

export interface FakeReaderOptions {
  readonly facts?: Partial<Omit<PullRequestFacts, "context">>;
  readonly fastPath?: ChecksFastPath;
  readonly rollupPages?: readonly RollupPage[];
  readonly threads?: readonly ReviewThread[];
  readonly threadPages?: readonly ReviewThreadPage[];
  readonly commitRollups?: readonly CommitRollup[];
  readonly openPullRequests?: readonly OpenPullRequest[];
  readonly origin?: Repository | null;
  readonly current?: PrContext;
  readonly reviewActivity?: ReviewActivity;
}

function toRawThread(thread: ReviewThread): RawReviewThread {
  return { id: thread.id, firstComment: thread.firstComment, resolved: false };
}

export function passingCheck(name = "ci"): Check {
  return {
    kind: "passed",
    name,
    reportedState: "SUCCESS",
    description: "",
    link: "",
    workflow: "",
  };
}

export function pendingCheck(name = "ci"): Check {
  return {
    kind: "pending",
    name,
    reportedState: "PENDING",
    description: "",
    link: "",
    workflow: "",
  };
}

export function failedCheck(name = "ci"): Check {
  return {
    kind: "failed",
    name,
    reportedState: "FAILURE",
    description: "",
    link: "",
    workflow: "",
  };
}

export function fakeReader(
  options: FakeReaderOptions = {}
): GitHubReader & { readonly calls: readonly string[] } {
  const calls: string[] = [];
  const context = options.current ?? {
    owner: "owner",
    repo: "repo",
    number: parsePrNumber(1),
  };
  const defaults: PullRequestFacts = {
    context,
    mergeable: "MERGEABLE",
    mergeStateStatus: "CLEAN",
    reviewDecision: "APPROVED",
    headRefOid: "head",
    headRefName: "feature",
    baseRefName: "main",
    state: "OPEN",
    mergedAt: null,
    isDraft: false,
  };
  let page = 0;
  let threadPage = 0;
  return {
    calls,
    async originRepo() {
      calls.push("originRepo");
      return options.origin === undefined
        ? { owner: "owner", repo: "repo" }
        : options.origin;
    },
    async currentPr(pr) {
      calls.push("currentPr");
      return { ...context, number: pr ?? context.number };
    },
    async pullRequest(requested) {
      calls.push("pullRequest");
      return { ...defaults, ...options.facts, context: requested };
    },
    async openPullRequests() {
      calls.push("openPullRequests");
      return options.openPullRequests ?? [];
    },
    async checksFastPath() {
      calls.push("checksFastPath");
      return options.fastPath ?? { kind: "checks", checks: [passingCheck()] };
    },
    async checkRollupPage(_requested, after) {
      calls.push(`checkRollupPage:${after ?? "null"}`);
      return options.rollupPages?.[page++] ?? { checks: [], endCursor: null };
    },
    async reviewThreadPage(_requested, after) {
      calls.push(`reviewThreadPage:${after ?? "null"}`);
      return options.threadPages?.[threadPage++] ?? {
        threads: (options.threads ?? []).map(toRawThread),
        endCursor: null,
      };
    },
    async commitRollups() {
      calls.push("commitRollups");
      return options.commitRollups ?? [{ oid: "head", state: "SUCCESS" }];
    },
    async reviewActivity() {
      calls.push("reviewActivity");
      return options.reviewActivity ?? {
        authorLogin: "author",
        viewerLogin: "viewer",
        openedAt: "2026-01-01T00:00:00Z",
        readyAt: null,
        headPushedAt: "2026-01-01T00:00:00Z",
        items: [],
      };
    },
  };
}

/**
 * Generic exhaustive bounded BFS state-space model checker used by the
 * executable mirrors of verification/formal/*.tla.
 */

export interface ModelCheckResult {
  readonly modelId: string;
  readonly defective: boolean;
  readonly passed: boolean;
  readonly statesExplored: number;
  readonly transitionsExplored: number;
  readonly violatedInvariant: string | null;
  readonly counterexampleTrace: readonly string[];
}

export interface StateMachineSpec<S> {
  readonly id: string;
  readonly defective: boolean;
  readonly initial: S;
  readonly serialize: (state: S) => string;
  readonly nextStates: (
    state: S,
  ) => ReadonlyArray<{ action: string; state: S }>;
  readonly invariants: ReadonlyArray<{
    readonly name: string;
    readonly check: (state: S) => boolean;
  }>;
}

export function exploreBfs<S>(spec: StateMachineSpec<S>): ModelCheckResult {
  const visited = new Set<string>();
  const queue: Array<{ state: S; trace: readonly string[] }> = [
    { state: spec.initial, trace: ["Init"] },
  ];
  visited.add(spec.serialize(spec.initial));

  let statesExplored = 0;
  let transitionsExplored = 0;

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    statesExplored++;

    for (const inv of spec.invariants) {
      if (!inv.check(current.state)) {
        return {
          modelId: spec.id,
          defective: spec.defective,
          passed: false,
          statesExplored,
          transitionsExplored,
          violatedInvariant: inv.name,
          counterexampleTrace: current.trace,
        };
      }
    }

    for (const step of spec.nextStates(current.state)) {
      transitionsExplored++;
      const key = spec.serialize(step.state);
      if (!visited.has(key)) {
        visited.add(key);
        queue.push({
          state: step.state,
          trace: [...current.trace, step.action],
        });
      }
    }
  }

  return {
    modelId: spec.id,
    defective: spec.defective,
    passed: true,
    statesExplored,
    transitionsExplored,
    violatedInvariant: null,
    counterexampleTrace: [],
  };
}

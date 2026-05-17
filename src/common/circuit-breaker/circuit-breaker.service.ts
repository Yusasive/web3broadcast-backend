import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";

export enum CircuitState {
  CLOSED = "CLOSED",
  OPEN = "OPEN",
  HALF_OPEN = "HALF_OPEN",
}

export interface CircuitBreakerOptions {
  failureThreshold?: number;
  successThreshold?: number;
  timeoutMs?: number;
  fallback?: () => unknown | Promise<unknown>;
}

export interface CircuitStats {
  name: string;
  state: CircuitState;
  failures: number;
  successes: number;
  lastFailureAt: string | null;
  lastOpenedAt: string | null;
}

class Circuit {
  state: CircuitState = CircuitState.CLOSED;
  failures = 0;
  successes = 0;
  lastFailureAt: number | null = null;
  lastOpenedAt: number | null = null;

  constructor(
    public readonly name: string,
    public readonly failureThreshold: number,
    public readonly successThreshold: number,
    public readonly timeoutMs: number,
  ) {}

  shouldPassThrough(): boolean {
    if (this.state === CircuitState.OPEN) {
      if (Date.now() - (this.lastOpenedAt ?? 0) >= this.timeoutMs) {
        this.state = CircuitState.HALF_OPEN;
        this.successes = 0;
        return true;
      }
      return false;
    }
    return true;
  }

  recordSuccess(): void {
    this.failures = 0;
    if (this.state === CircuitState.HALF_OPEN) {
      this.successes++;
      if (this.successes >= this.successThreshold) {
        this.state = CircuitState.CLOSED;
        this.successes = 0;
      }
    }
  }

  recordFailure(): void {
    this.failures++;
    this.lastFailureAt = Date.now();
    if (
      this.state === CircuitState.HALF_OPEN ||
      this.failures >= this.failureThreshold
    ) {
      this.state = CircuitState.OPEN;
      this.lastOpenedAt = Date.now();
    }
  }

  getStats(): CircuitStats {
    return {
      name: this.name,
      state: this.state,
      failures: this.failures,
      successes: this.successes,
      lastFailureAt: this.lastFailureAt
        ? new Date(this.lastFailureAt).toISOString()
        : null,
      lastOpenedAt: this.lastOpenedAt
        ? new Date(this.lastOpenedAt).toISOString()
        : null,
    };
  }
}

@Injectable()
export class CircuitBreakerService {
  private readonly logger = new Logger(CircuitBreakerService.name);
  private readonly circuits = new Map<string, Circuit>();

  private getOrCreate(name: string, options?: CircuitBreakerOptions): Circuit {
    if (!this.circuits.has(name)) {
      this.circuits.set(
        name,
        new Circuit(
          name,
          options?.failureThreshold ?? 5,
          options?.successThreshold ?? 2,
          options?.timeoutMs ?? 30_000,
        ),
      );
    }
    return this.circuits.get(name)!;
  }

  async execute<T>(
    name: string,
    fn: () => Promise<T>,
    options?: CircuitBreakerOptions & { fallback?: () => T | Promise<T> },
  ): Promise<T> {
    const circuit = this.getOrCreate(name, options);

    if (!circuit.shouldPassThrough()) {
      this.logger.warn(`[${name}] OPEN — fast-failing`);
      if (options?.fallback)
        return (options.fallback as () => T | Promise<T>)();
      throw new ServiceUnavailableException(
        `${name} is temporarily unavailable (circuit open)`,
      );
    }

    try {
      const result = await fn();
      circuit.recordSuccess();
      if (circuit.state === CircuitState.HALF_OPEN) {
        this.logger.log(
          `[${name}] Probe succeeded (${circuit.successes}/${circuit.successThreshold})`,
        );
      }
      return result;
    } catch (err) {
      circuit.recordFailure();
      this.logger.error(
        `[${name}] Failure #${circuit.failures}/${circuit.failureThreshold}: ${err.message}`,
      );
      if (options?.fallback) {
        this.logger.warn(`[${name}] Using fallback`);
        return (options.fallback as () => T | Promise<T>)();
      }
      throw err;
    }
  }

  getAllStats(): CircuitStats[] {
    return Array.from(this.circuits.values()).map((c) => c.getStats());
  }

  getStats(name: string): CircuitStats | null {
    return this.circuits.get(name)?.getStats() ?? null;
  }

  reset(name: string): void {
    const circuit = this.circuits.get(name);
    if (circuit) {
      circuit.state = CircuitState.CLOSED;
      circuit.failures = 0;
      circuit.successes = 0;
      this.logger.log(`[${name}] Manually reset`);
    }
  }
}

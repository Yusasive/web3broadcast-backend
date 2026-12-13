import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Observable } from "rxjs";

const KEY_FIELD = /Keys?$/;

@Injectable()
export class StorageKeyInterceptor implements NestInterceptor {
  private readonly prefixes: string[];

  constructor(config: ConfigService) {
    const trim = (v?: string) => (v ?? "").trim().replace(/\/+$/, "");
    const bucket = trim(config.get<string>("S3_BUCKET", "web3broadcast-media"));
    let endpoint = trim(config.get<string>("S3_ENDPOINT"));
    while (endpoint.endsWith(`/${bucket}`))
      endpoint = endpoint.slice(0, -(bucket.length + 1));
    this.prefixes = [
      trim(config.get<string>("CDN_BASE_URL")),
      endpoint && `${endpoint}/${bucket}`,
    ]
      .filter(Boolean)
      .map((p) => `${p}/`);
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (this.prefixes.length && context.getType() === "http") {
      const req = context.switchToHttp().getRequest();
      if (req.body && typeof req.body === "object") this.walk(req.body);
    }
    return next.handle();
  }

  toKey(value: string): string {
    let v = value.trim();
    for (let changed = true; changed; ) {
      changed = false;
      for (const p of this.prefixes) {
        if (v.startsWith(p)) {
          v = v.slice(p.length);
          changed = true;
        }
      }
    }
    return v;
  }

  private walk(node: unknown): void {
    if (Array.isArray(node)) {
      node.forEach((n) => this.walk(n));
      return;
    }
    if (!node || typeof node !== "object") return;
    const obj = node as Record<string, unknown>;
    for (const [k, v] of Object.entries(obj)) {
      if (KEY_FIELD.test(k) && typeof v === "string") obj[k] = this.toKey(v);
      else if (KEY_FIELD.test(k) && Array.isArray(v))
        obj[k] = v.map((x) => (typeof x === "string" ? this.toKey(x) : x));
      else this.walk(v);
    }
  }
}

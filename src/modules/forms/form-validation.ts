import { Form } from "@prisma/client";
import { FIELD_TYPES } from "./dto/forms.dto";

type Obj = Record<string, any>;
const CHOICE = ["multiple_choice", "checkbox", "dropdown", "true_false"];

/** Everything that blocks publishing, as readable messages (mirrors the wizard steps). */
export function publishIssues(f: Form): string[] {
  const out: string[] = [];
  const fields = (f.fields as Obj[]) ?? [];
  const s = (f.settings as Obj) ?? {};
  const reward = f.reward as Obj | null;
  const social = f.socialTasks as Obj | null;

  if (!f.title.trim()) out.push("Title is required");
  if (!f.slug) out.push("A slug is required");
  if (f.startAt && f.endAt && f.endAt <= f.startAt)
    out.push("End must be after start");
  if (f.endAt && f.endAt.getTime() <= Date.now())
    out.push("End date is in the past");

  fields.forEach((q, i) => {
    const n = `${f.type === "QUIZ" ? "Question" : "Field"} ${i + 1}`;
    if (!q.label || !String(q.label).trim())
      out.push(`${n}: label is required`);
    if (!FIELD_TYPES.includes(q.type)) out.push(`${n}: unknown type`);
    if (["multiple_choice", "checkbox", "dropdown"].includes(q.type)) {
      const opts = Array.isArray(q.options)
        ? q.options.filter((o: unknown) => String(o ?? "").trim())
        : [];
      if (opts.length < 2) out.push(`${n}: needs at least 2 options`);
    }
    if (
      f.type === "QUIZ" &&
      (CHOICE.includes(q.type) || q.type === "short_text")
    ) {
      const c = q.correct;
      const ok = Array.isArray(c)
        ? c.length > 0
        : c !== undefined && c !== null && c !== "";
      if (!ok) out.push(`${n}: mark the correct answer`);
    }
  });

  if (f.type === "QUIZ") {
    if (!fields.length) out.push("Add at least one question");
    const p = Number(s.passingScore ?? 60);
    if (!(p >= 1 && p <= 100))
      out.push("Passing score must be between 1 and 100");
  } else if (f.type === "GOVERNANCE") {
    const opts = Array.isArray(s.options)
      ? s.options.filter((o: unknown) => String(o ?? "").trim())
      : [];
    if (opts.length < 2) out.push("A proposal needs at least 2 options");
    if (
      new Set(opts.map((o: string) => o.trim().toLowerCase())).size !==
      opts.length
    )
      out.push("Proposal options must be unique");
    const q = Number(s.quorumPct);
    if (!(q >= 1 && q <= 100)) out.push("Quorum must be between 1 and 100%");
    if (!["STAKED", "TOKEN_BALANCE", "NFT"].includes(s.votingPowerSource))
      out.push("Choose a voting power source");
  } else if (f.type === "BOUNTY") {
    const tiers = Array.isArray(s.severityTiers)
      ? s.severityTiers.filter((t: Obj) => t?.severity && t?.payout)
      : [];
    if (!tiers.length) out.push("Add at least one severity & payout tier");
    if (!fields.length) out.push("Add at least one field");
  } else if (!fields.length) {
    out.push("Add at least one field");
  }

  if (reward?.enabled) {
    if (!["TOKEN", "NFT", "POINTS"].includes(reward.type as string))
      out.push("Choose a reward type");
    if (!String(reward.pool ?? "").trim())
      out.push("Reward pool / amount is required");
    if (!["AUTOMATIC", "MANUAL"].includes(reward.distribution as string))
      out.push("Choose how the reward is distributed");
  }
  if (
    social?.enabled &&
    !["telegram", "twitter", "linkedin"].some((k) =>
      String(social[k] ?? "").trim(),
    )
  ) {
    out.push("Add at least one social link");
  }
  for (const [k, host] of [
    ["telegram", "t.me"],
    ["twitter", "x.com"],
    ["linkedin", "linkedin.com"],
  ] as const) {
    const v = String(social?.[k] ?? "").trim();
    if (social?.enabled && v && !/^https:\/\//i.test(v))
      out.push(`${k} link must start with https://`);
    void host;
  }
  return out;
}

// ─── Answer validation for public submissions ────────────────────────────────

import { validateAddress } from "../multi-token-sender/sender-addresses";

const anyWallet = (a: string) =>
  validateAddress("ETH", a) ??
  validateAddress("SOLANA", a) ??
  validateAddress("TRON", a) ??
  validateAddress("TON", a);

/** Returns {errors by field id, cleaned answers}. Unknown field ids are dropped. */
export function validateAnswers(
  fields: Obj[],
  raw: Record<string, unknown>,
  requireAll: boolean,
) {
  const errors: Record<string, string> = {};
  const clean: Record<string, unknown> = {};
  for (const f of fields) {
    const v = raw[f.id];
    const empty =
      v === undefined ||
      v === null ||
      v === "" ||
      (Array.isArray(v) && !v.length);
    if (empty) {
      if (requireAll && f.required) errors[f.id] = "This field is required";
      continue;
    }
    const str = Array.isArray(v) ? v.map(String) : String(v).trim();
    const one = Array.isArray(str) ? "" : str;
    const opts: string[] =
      f.type === "true_false" ? ["True", "False"] : (f.options ?? []);
    let err: string | null = null;
    switch (f.type) {
      case "email":
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(one))
          err = "Enter a valid email";
        break;
      case "phone":
        if (!/^\+?[\d\s().-]{6,20}$/.test(one))
          err = "Enter a valid phone number";
        break;
      case "number":
        if (!one || Number.isNaN(Number(one))) err = "Enter a number";
        break;
      case "wallet":
        if (!anyWallet(one)) err = "Enter a valid wallet address";
        break;
      case "date":
        if (Number.isNaN(Date.parse(one))) err = "Enter a valid date";
        break;
      case "rating": {
        const n = Number(one);
        if (!Number.isInteger(n) || n < 1 || n > Number(f.max ?? 5))
          err = `Pick 1 to ${f.max ?? 5}`;
        break;
      }
      case "multiple_choice":
      case "dropdown":
      case "true_false":
        if (!opts.includes(one)) err = "Pick one of the options";
        break;
      case "checkbox":
        if (!Array.isArray(str) || !str.every((x) => opts.includes(x)))
          err = "Pick from the options";
        break;
      case "file":
        if (!/^[\w./-]{1,300}$/.test(one)) err = "Invalid file";
        break;
      default:
        if (one.length > 5000) err = "Too long (max 5000 characters)";
    }
    if (err) errors[f.id] = err;
    else
      clean[f.id] =
        f.type === "wallet"
          ? (anyWallet(one) as string)
          : f.type === "checkbox"
            ? str
            : f.type === "number"
              ? Number(one)
              : f.type === "rating"
                ? Number(one)
                : one;
  }
  return { errors, clean };
}

/**
 * Maps a country to the six coverage regions and the finer label shown on applicant cards,
 * so labels are consistent instead of whatever each applicant typed.
 */
export type RegionInfo = { region: string; subRegion: string };

const list = (s: string) => s.trim().split(/\s+/);

const NORTH_AMERICA = list("US CA BM GL PM");
const MENA = list(
  "AE SA QA KW BH OM JO LB IQ IR IL PS SY YE EG LY TN DZ MA SD TR",
);
const EUROPE = list(
  "AD AL AT AX BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SJ SK SM UA VA XK",
);
const APAC = list(
  "AF AS AU BD BN BT CC CK CN CX FJ FM GU HK ID IN JP KG KH KI KP KR KZ LA LK MH MM MN MO MP MV MY NC NF NP NR NU NZ PF PG PH PK PN PW SB SG TH TJ TL TK TM TO TV TW UZ VN VU WF WS",
);
const AFRICA = list(
  "AO BF BI BJ BW CD CF CG CI CM CV DJ ER ET GA GH GM GN GQ GW KE KM LR LS MG ML MR MU MW MZ NA NE NG RE RW SC SL SN SO SS ST SZ TD TG TZ UG YT ZA ZM ZW",
);
const AMERICAS_OTHER = list(
  "AG AI AR AW BB BL BO BR BS BZ CL CO CR CU CW DM DO EC FK GD GF GP GT GY HN HT JM KN KY LC MF MQ MS MX NI PA PE PR PY SR SV SX TC TT UY VC VE VG VI",
);

const TABLE = new Map<string, RegionInfo>();
for (const c of NORTH_AMERICA)
  TABLE.set(c, { region: "AMERICAS", subRegion: "North America" });
for (const c of AMERICAS_OTHER)
  TABLE.set(c, { region: "AMERICAS", subRegion: "LATAM" });
for (const c of MENA) TABLE.set(c, { region: "MENA", subRegion: "MENA" });
for (const c of EUROPE) TABLE.set(c, { region: "EUROPE", subRegion: "EMEA" });
for (const c of APAC) TABLE.set(c, { region: "APAC", subRegion: "APAC" });
for (const c of AFRICA)
  TABLE.set(c, { region: "AFRICA", subRegion: "Sub-Saharan" });

// Country name -> ISO code, built once from the runtime's own region names.
let NAME_TO_CODE: Map<string, string> | null = null;
function nameIndex() {
  if (NAME_TO_CODE) return NAME_TO_CODE;
  NAME_TO_CODE = new Map();
  try {
    const dn = new Intl.DisplayNames(["en"], { type: "region" });
    const A = 65;
    for (let i = 0; i < 26; i++) {
      for (let j = 0; j < 26; j++) {
        const code = String.fromCharCode(A + i, A + j);
        const name = dn.of(code);
        if (name && name !== code) NAME_TO_CODE.set(name.toLowerCase(), code);
      }
    }
  } catch {
    // Without Intl region names only ISO codes are accepted.
  }
  const alias: Record<string, string> = {
    uk: "GB",
    "united kingdom": "GB",
    usa: "US",
    "united states": "US",
    uae: "AE",
    "south korea": "KR",
    russia: "RU",
    "ivory coast": "CI",
    "czech republic": "CZ",
  };
  for (const [k, v] of Object.entries(alias)) NAME_TO_CODE.set(k, v);
  return NAME_TO_CODE;
}

/** Accepts an ISO-3166 alpha-2 code or an English country name. */
export function normalizeCountry(input?: string | null): string | null {
  const v = input?.trim();
  if (!v) return null;
  if (/^[A-Za-z]{2}$/.test(v)) {
    const raw = v.toUpperCase();
    const code = raw === "UK" ? "GB" : raw;
    return TABLE.has(code) ? code : null;
  }
  const code = nameIndex().get(v.toLowerCase());
  return code && TABLE.has(code) ? code : null;
}

export function regionOfCountry(code: string): RegionInfo | null {
  return TABLE.get(code) ?? null;
}

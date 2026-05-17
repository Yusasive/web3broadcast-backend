import slugify from "slugify";

export async function generateUniqueSlug(
  title: string,
  findUnique: (slug: string) => Promise<unknown>,
): Promise<string> {
  const base = slugify(title, { lower: true, strict: true });
  let slug = base;
  let counter = 1;
  while (await findUnique(slug)) {
    slug = `${base}-${counter++}`;
  }
  return slug;
}

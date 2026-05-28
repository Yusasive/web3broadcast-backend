export function paginate<T>(
  items: T[],
  total: number,
  query: { page?: number; limit?: number },
) {
  const limit = query.limit ?? 12;
  return {
    data: items,
    meta: {
      page: query.page ?? 1,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/** True for MongoDB duplicate-key write errors (code 11000). */
export const isDuplicateKeyError = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null) return false;
  return (error as { code?: unknown }).code === 11000;
};

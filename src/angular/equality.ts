/** Angular's == operator also compares numeric strings and empty arrays to numbers. */
export function angularEqual(left: unknown, right: unknown): boolean {
  // oxlint-disable-next-line eqeqeq -- Compiled Angular equality must use JavaScript's abstract equality.
  return left == right;
}

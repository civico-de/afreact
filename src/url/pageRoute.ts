/** A full-page Afform reads Angular's $location.search() in its layout expressions. */
type Part = string | true | undefined;
export type ExpressionParams = Record<string, Part | Part[]>;

const ROUTE = /^([^?#]*)(?:\?([^#]*))?(#.*)?$/s;

/** Angular splits its part of the address into a path, query and inner anchor. */
export function pageHashParts(hash: string) {
  const [, path = "", query = "", anchor = ""] = ROUTE.exec(hash.replace(/^#/, "")) ?? [];
  return { path, query, anchor };
}

/** A popup reads all text after its first question mark, including literal hashes in values. */
export function popupHash(hash: string): string {
  const question = hash.indexOf("?");
  const query = question < 0 ? "" : hash.slice(question + 1);
  return query ? "#?" + query.replaceAll("#", "%23") : "";
}

function decode(part: string): string | undefined {
  try {
    return decodeURIComponent(part.replace(/\+/g, " "));
  } catch {
    return undefined;
  }
}

/** Angular's parseKeyValue skips malformed keys and keeps repeated values in their original order. */
export function pageRoute(hash: string): ExpressionParams {
  const values = new Map<string, Part | Part[]>();
  const { query } = pageHashParts(hash);
  for (const pair of query.split("&")) {
    if (!pair) continue;
    const equals = pair.indexOf("=");
    const key = decode(equals < 0 ? pair : pair.slice(0, equals));
    if (key === undefined) continue;
    const value = equals < 0 ? true : decode(pair.slice(equals + 1));
    const previous = values.get(key);
    if (Array.isArray(previous)) previous.push(value);
    else values.set(key, values.has(key) ? [previous, value] : value);
  }
  return Object.fromEntries(values);
}

/** URLSearchParams serializes both a bare flag and an empty value as "key=". */
export function retainPageFlags(query: string, previousHash: string): string {
  const previous = new Map(
    Object.entries(pageRoute(previousHash)).map(([key, value]) => [
      key,
      Array.isArray(value) ? value : [value],
    ]),
  );
  return query.replace(
    /([?&])([^=&]*)=([^&]*)/g,
    (pair, separator: string, key: string, value: string) => {
      const prior = previous.get(decode(key) ?? "")?.shift();
      return prior === true && value === "" ? separator + key : pair;
    },
  );
}

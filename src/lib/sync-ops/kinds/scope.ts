// Kapsam metni: "tur:kimlik" (ornek "section:abc", "sku:abc", "profile:abc"). Bos = tumu.
export type ParsedScope = { type: string; id: string } | null;

export function parseScope(scope: string | undefined, allowed: readonly string[]): ParsedScope {
  if (!scope) return null;
  const i = scope.indexOf(":");
  const type = i < 0 ? allowed[0] : scope.slice(0, i);
  const id = i < 0 ? scope : scope.slice(i + 1);
  if (!allowed.includes(type) || !id) return null;
  return { type, id };
}

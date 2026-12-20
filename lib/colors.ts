export const palette = [
  ["블루", "#355bb5"],
  ["민트", "#147468"],
  ["바이올렛", "#7343ae"],
  ["로즈", "#aa3566"],
  ["코랄", "#b14038"],
  ["오렌지", "#a14e13"],
  ["머스터드", "#876214"],
  ["그린", "#347034"],
  ["스카이", "#12688b"],
  ["슬레이트", "#505e75"],
] as const;
export type Colors = { personal: number; shared: number };
export function isColorIndex(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < palette.length;
}
export function validColors(value: unknown): value is Colors {
  if (!value || typeof value !== "object" || !("personal" in value) || !("shared" in value)) return false;
  return isColorIndex(value.personal) && isColorIndex(value.shared);
}

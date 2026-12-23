// 일정별로 고를 수 있는 10색. DB의 events.color에는 이 배열의 번호(0~9)를 저장한다.
// 이전 팔레트(블루, 민트, 바이올렛, 로즈, 코랄, 오렌지, 머스터드, 그린, 스카이, 슬레이트)와 같은 번호에
// 비슷한 계열을 두어, 이미 색을 고른 일정이 크게 달라 보이지 않게 했다.
// fill: 점과 견본, ink: 흰 배경 위 글자(명도 대비 4.5:1 이상), night: 다크 모드 배경 위 글자, mark: 견본 위 선택 표시.
export const palette = [
  { name: "블루", fill: "#3e63dd", ink: "#3451b2", night: "#9eb1ff", mark: "#ffffff" },
  { name: "민트", fill: "#12a594", ink: "#0b7568", night: "#0bd8b6", mark: "#1c2024" },
  { name: "라벤더", fill: "#a78bfa", ink: "#6e56cf", night: "#baa7ff", mark: "#1c2024" },
  { name: "핑크", fill: "#f472b6", ink: "#be2a7d", night: "#ff8dcc", mark: "#1c2024" },
  { name: "레드", fill: "#e5484d", ink: "#ce2c31", night: "#ff9592", mark: "#1c2024" },
  { name: "피치", fill: "#ffb38a", ink: "#b5461a", night: "#ffa057", mark: "#1c2024" },
  { name: "옐로", fill: "#ffd60a", ink: "#8a5c00", night: "#f5e147", mark: "#1c2024" },
  { name: "그린", fill: "#30a46c", ink: "#18794e", night: "#3dd68c", mark: "#1c2024" },
  { name: "화이트", fill: "#ffffff", ink: "#60646c", night: "#edeef0", mark: "#1c2024" },
  { name: "블랙", fill: "#1c2024", ink: "#1c2024", night: "#b0b4ba", mark: "#ffffff" },
] as const;

// 일정에 색을 고르지 않으면 공간의 고정색을 쓴다. 공간 색상 설정 기능은 없앴다(docs/decisions.md).
export const spaceColor = { personal: 0, shared: 1 } as const;

// 배경과 같은 계열이라 묻히는 색에 얇은 테두리를 준다. 화이트는 밝은 화면, 블랙은 다크 모드에서 필요하다.
export function colorRing(index: number | null | undefined): string | undefined {
  if (index == null) return undefined;
  if (palette[index].fill === "#ffffff") return "inset 0 0 0 1px #bec8d7";
  if (palette[index].fill === "#1c2024") return "inset 0 0 0 1px light-dark(transparent, #6b7486)";
  return undefined;
}

export function isColorIndex(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < palette.length;
}

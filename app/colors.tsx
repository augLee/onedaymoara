"use client";
import { colorRing, palette } from "../lib/colors";

export function Swatches({
  name,
  selected,
  choose,
}: {
  name: string;
  selected: number | null;
  choose: (i: number) => void;
}) {
  return (
    <div className="swatches">
      {palette.map(({ name: label, fill, mark }, i) => (
        <button
          type="button"
          key={label}
          aria-label={name + " " + label}
          aria-pressed={selected === i}
          title={label}
          style={{ backgroundColor: fill, color: mark, boxShadow: colorRing(i) }}
          onClick={() => choose(i)}
        >
          {selected === i ? "✓" : ""}
        </button>
      ))}
    </div>
  );
}

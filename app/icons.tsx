const paths = {
  cal: "M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1",
  task: "M19 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h9M8 11l4 4 9-11",
  note: "M5 3h14a1 1 0 0 1 1 1v11l-6 6H5a1 1 0 0 1-1-1V4q0-1 1-1M14 21v-6h6M8 8h8m-8 4h5",
  plus: "M12 5v14M5 12h14",
  left: "m15 6-6 6 6 6",
  right: "m9 6 6 6-6 6",
  find: "M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6",
  comment: "M4 4h16v13H9l-5 4zM8 9h8m-8 4h5",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2",
  box: "M3 13l3-9h12l3 9v7H3zM3 13h6l1 3h4l1-3h6",
  all: "M4 6h16M4 12h16M4 18h16",
  today: "M12 3l2.8 6 6.5.8-4.8 4.6 1.2 6.6-5.7-3.1L6.3 21l1.2-6.6-4.8-4.6L9.2 9z",
  someday: "M20 14A9 9 0 0 1 10 4a9 9 0 1 0 10 10Z",
};
export function Icon({ name, size = 20 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function Brand() {
  return (
    <>
      <svg aria-hidden="true" width="34" height="34" viewBox="0 0 32 32">
        <rect width="32" height="32" rx="10" fill="var(--accent)" />
        <path
          d="M6 18a10 10 0 0 1 20 0M5 19h22M10 24h12"
          fill="none"
          stroke="var(--on-accent)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
      하루모아
    </>
  );
}

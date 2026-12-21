import { useLayoutEffect, useRef, type ComponentProps } from "react";

function fit(field: HTMLTextAreaElement) {
  field.style.height = "auto";
  field.style.height = field.scrollHeight + 2 + "px";
}

export function TaskTitle(props: ComponentProps<"textarea">) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const field = ref.current!;
    let width = -1;
    const observer = new ResizeObserver(() => {
      if (width !== field.clientWidth) {
        width = field.clientWidth;
        fit(field);
      }
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, []);
  return (
    <textarea
      {...props}
      ref={ref}
      rows={1}
      required
      maxLength={120}
      name="title"
      onInput={(event) => fit(event.currentTarget)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing && !event.shiftKey) {
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }
      }}
    />
  );
}

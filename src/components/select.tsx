/** 下拉选择：全站统一的单选列表，支持方向键、Home、End、Enter 与 Esc */
"use client";

import { Check, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { usePopover } from "./popover";

export interface SelectOption<T> {
  value: T;
  label: string;
  /** 次要说明，显示在文字右侧 */
  hint?: string;
}

const LIST_HEIGHT = 256;

export function Select<T extends string | number | null>({
  id,
  label,
  value,
  options,
  onChange,
  placeholder,
  icon,
  size = "md",
  bare = false,
  className = "",
}: {
  id?: string;
  /** 没有可见标签时提供 */
  label?: string;
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  /** 选中值为空时按占位样式显示 */
  placeholder?: string;
  icon?: ReactNode;
  size?: "sm" | "md";
  /** 嵌在其他控件里时去掉边框 */
  bare?: boolean;
  className?: string;
}) {
  const { open, setOpen, close, root, trigger } = usePopover();
  const list = useRef<HTMLUListElement>(null);
  const [above, setAbove] = useState(false);
  const current = options.find((option) => option.value === value);
  const empty = value === null || value === "" || !current;

  useEffect(() => {
    if (!open || !list.current) {
      return;
    }
    const selected =
      list.current.querySelector<HTMLElement>('[aria-selected="true"]') ??
      list.current.querySelector<HTMLElement>('[role="option"]');
    selected?.focus({ preventScroll: true });
    if (selected) {
      list.current.scrollTop = selected.offsetTop - LIST_HEIGHT / 2 + 20;
    }
  }, [open]);

  const show = () => {
    const box = trigger.current?.getBoundingClientRect();
    setAbove(
      box
        ? innerHeight - box.bottom < Math.min(LIST_HEIGHT, options.length * 38) + 16 &&
            box.top > LIST_HEIGHT
        : false,
    );
    setOpen(true);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const items = [
      ...(list.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? []),
    ];
    const index = items.indexOf(document.activeElement as HTMLElement);
    const target = {
      ArrowDown: Math.min(items.length - 1, index + 1),
      ArrowUp: Math.max(0, index - 1),
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (target !== undefined) {
      event.preventDefault();
      items[target]?.focus();
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      items[index]?.click();
    } else if (event.key === "Tab") {
      close(false);
    }
  };

  const frame = bare
    ? "h-7 text-base"
    : `rounded-md border bg-card text-sm ${size === "sm" ? "h-9 px-3" : "h-11 px-3.5"} ${
        open ? "border-pine ring-2 ring-pine-soft" : "border-line hover:border-ink-faint"
      }`;
  return (
    <div ref={root} className={`relative ${className}`}>
      <button
        id={id}
        ref={trigger}
        type="button"
        aria-label={
          label ? `${label}：${current?.label ?? placeholder ?? ""}` : undefined
        }
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? close() : show())}
        onKeyDown={(event) => {
          if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            show();
          }
        }}
        className={`flex w-full items-center gap-2.5 text-left transition-colors ${frame}`}
      >
        {icon ? <span className="shrink-0 text-pine">{icon}</span> : null}
        <span
          className={`min-w-0 flex-1 truncate ${empty && placeholder ? "text-ink-faint" : "text-ink"}`}
        >
          {empty && placeholder ? placeholder : current?.label}
          {current?.hint && !empty ? (
            <span className="ml-1.5 text-xs text-ink-faint">{current.hint}</span>
          ) : null}
        </span>
        <ChevronDown
          size={16}
          aria-hidden
          className={`shrink-0 text-ink-faint transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open ? (
        <ul
          ref={list}
          role="listbox"
          aria-label={label ?? placeholder}
          onKeyDown={onKeyDown}
          style={{ maxHeight: LIST_HEIGHT }}
          className={`absolute left-0 z-40 w-full min-w-max animate-rise overflow-y-auto rounded-lg border border-line bg-card p-1.5 shadow-float ${
            above ? "bottom-[calc(100%+6px)]" : "top-[calc(100%+6px)]"
          }`}
        >
          {options.map((option) => {
            const selected = option.value === value;
            return (
              <li
                key={String(option.value)}
                role="option"
                tabIndex={-1}
                aria-selected={selected}
                onClick={() => {
                  onChange(option.value);
                  close();
                }}
                className={`flex h-9 items-center gap-2 rounded-sm px-3 text-sm outline-none hover:bg-paper-deep focus:bg-paper-deep ${
                  selected ? "font-medium text-pine-deep" : "text-ink"
                }`}
              >
                <span className="tabular">{option.label}</span>
                {option.hint ? (
                  <span className="text-xs font-normal text-ink-faint">
                    {option.hint}
                  </span>
                ) : null}
                {selected ? (
                  <Check size={15} aria-hidden className="ml-auto shrink-0" />
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

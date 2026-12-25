/**
 * 基础交互组件：按钮、可选标签、分段选择、步进器、字段外壳、语音按钮。
 * 全部基于原生元素，保证键盘可达与读屏语义；样式只引用 globals.css 中的设计变量。
 */
"use client";

import { Mic, MicOff, Minus, Plus } from "lucide-react";
import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
export { inputClass, tabClass, textareaClass, tileClass } from "./styles";
import { useSpeechInput, useSpeechSupport } from "@/features/voice/speech";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "light" | "glass";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-pine text-on-pine hover:bg-pine-deep disabled:bg-ink-faint",
  secondary: "bg-card text-ink border border-line hover:border-ink-faint",
  ghost: "text-ink-soft hover:bg-paper-deep hover:text-ink",
  danger: "bg-card text-danger border border-line hover:border-danger",
  // 放在照片上的两种：实底与半透明
  light: "bg-white text-ink hover:bg-paper-deep",
  glass: "border border-white/45 bg-black/25 text-white hover:bg-white hover:text-ink",
};
const SIZES: Record<Size, string> = {
  sm: "h-9 px-3.5 text-sm gap-1.5",
  md: "h-11 px-5 text-sm gap-2",
  lg: "h-13 px-7 text-base gap-2",
};

interface ButtonStyle {
  variant?: Variant;
  size?: Size;
  className?: string;
}

function buttonClass({ variant = "primary", size = "md", className = "" }: ButtonStyle) {
  return `inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-md font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60 ${SIZES[size]} ${VARIANTS[variant]} ${className}`;
}

export function Button({
  variant,
  size,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & ButtonStyle) {
  return (
    <button
      type="button"
      className={buttonClass({ variant, size, className })}
      {...props}
    >
      {children}
    </button>
  );
}

/** 外观与按钮一致的链接；站外地址与下载使用原生链接 */
export function ButtonLink({
  variant,
  size,
  className,
  children,
  href,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & ButtonStyle & { href: string }) {
  const look = buttonClass({ variant, size, className });
  return href.startsWith("/") ? (
    <Link href={href} className={look} {...props}>
      {children}
    </Link>
  ) : (
    <a href={href} className={look} {...props}>
      {children}
    </a>
  );
}

/** 只有图标的按钮，必须提供 aria-label */
export function IconButton({
  tone = "plain",
  className = "",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  "aria-label": string;
  tone?: "plain" | "danger" | "solid";
}) {
  const tones = {
    plain: "text-ink-soft hover:bg-paper-deep hover:text-ink",
    danger: "text-ink-soft hover:bg-paper-deep hover:text-danger",
    solid:
      "bg-pine text-on-pine hover:bg-pine-deep disabled:bg-line disabled:text-ink-faint",
  };
  return (
    <button
      type="button"
      className={`grid size-9 shrink-0 place-items-center rounded-md transition-colors duration-150 disabled:opacity-40 ${tones[tone]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Chip({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`h-9 rounded-full border px-3.5 text-sm transition-colors duration-150 ${
        selected
          ? "border-pine bg-pine-soft font-medium text-pine-deep"
          : "border-line bg-card text-ink-soft hover:border-ink-faint hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex flex-wrap gap-1 rounded-md bg-paper-deep p-1"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={`h-9 flex-1 whitespace-nowrap rounded-sm px-3 text-sm transition-all duration-150 ${
            value === option.value
              ? "bg-card font-medium text-ink shadow-raised"
              : "text-ink-soft hover:text-ink"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper({
  value,
  min,
  max,
  onChange,
  label,
  unit,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
  unit: string;
}) {
  return (
    <div className="flex h-11 items-center justify-between rounded-md border border-line bg-card">
      <button
        type="button"
        aria-label={`减少${label}`}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
        className="grid h-full w-11 place-items-center text-ink-soft hover:text-ink disabled:opacity-30"
      >
        <Minus size={16} />
      </button>
      <output aria-live="polite" className="tabular text-sm font-medium">
        {value}
        <span className="ml-0.5 text-sm font-normal text-ink-soft">{unit}</span>
      </output>
      <button
        type="button"
        aria-label={`增加${label}`}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
        className="grid h-full w-11 place-items-center text-ink-soft hover:text-ink disabled:opacity-30"
      >
        <Plus size={16} />
      </button>
    </div>
  );
}

export function Field({
  label,
  hint,
  htmlFor,
  children,
  className = "",
}: {
  label: string;
  hint?: string;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <label htmlFor={htmlFor} className="text-sm font-medium text-ink">
          {label}
        </label>
        {hint ? <span className="text-xs text-ink-faint">{hint}</span> : null}
      </div>
      {children}
    </div>
  );
}

/** 语音输入按钮：识别中的文字实时回传，结束后保留在输入框由用户确认 */
export function MicButton({
  onText,
  className = "",
}: {
  onText: (text: string, final: boolean) => void;
  className?: string;
}) {
  const { recognition } = useSpeechSupport();
  const { listening, error, start, stop } = useSpeechInput(onText);
  if (!recognition) {
    return null;
  }
  return (
    <button
      type="button"
      onClick={listening ? stop : start}
      aria-label={listening ? "停止语音输入" : "语音输入"}
      title={error ?? (listening ? "正在聆听，点击结束" : "语音输入")}
      className={`relative grid size-9 place-items-center rounded-full transition-colors ${
        listening
          ? "bg-clay text-white"
          : "text-ink-soft hover:bg-paper-deep hover:text-ink"
      } ${className}`}
    >
      {listening ? <MicOff size={17} /> : <Mic size={17} />}
      {listening ? (
        <span
          className="absolute inset-0 animate-ping rounded-full bg-clay/30"
          aria-hidden
        />
      ) : null}
    </button>
  );
}

/** 标题按标点分组换行，避免把词语从中间断开 */
export function Phrases({ text }: { text: string }) {
  return text
    .split(/(?<=[，。：；、！？])/u)
    .filter(Boolean)
    .map((part, index) => (
      <span key={index} className="inline-block">
        {part}
      </span>
    ));
}

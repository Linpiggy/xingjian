/** 多处共用的样式类；单独成文件，服务端组件也可以引用 */

/** 一组互斥选项里的单项，例如切换天数 */
export function tabClass(active: boolean): string {
  return `h-9 shrink-0 whitespace-nowrap rounded-md px-3.5 text-sm transition-colors duration-150 ${
    active
      ? "bg-pine-soft font-medium text-pine-deep"
      : "text-ink-soft hover:bg-paper-deep hover:text-ink"
  }`;
}

/** 带边框的选项块，例如突发情况、模拟情景 */
export function tileClass(active: boolean): string {
  return `rounded-md border text-sm transition-colors duration-150 ${
    active
      ? "border-pine bg-pine-soft font-medium text-pine-deep"
      : "border-line bg-card text-ink hover:border-ink-faint"
  }`;
}

const fieldClass =
  "w-full rounded-md border border-line bg-card px-3.5 text-sm text-ink placeholder:text-ink-faint transition-colors hover:border-ink-faint focus:border-pine focus:outline-none focus:ring-2 focus:ring-pine-soft";
export const inputClass = `${fieldClass} h-11`;
export const textareaClass = `${fieldClass} resize-none py-2.5 leading-relaxed`;

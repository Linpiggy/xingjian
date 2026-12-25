/** 行程的地址：自己的行程在 /plan 下，演示行程在 /demo 下，两者的数据互不混放 */
const DEMO_PREFIX = "demo-";

export const demoId = (key: string) => `${DEMO_PREFIX}${key}`;
export const isDemo = (id: string) => id.startsWith(DEMO_PREFIX);

export function tripPath(id: string, view = ""): string {
  return isDemo(id)
    ? `/demo/${id.slice(DEMO_PREFIX.length)}${view}`
    : `/plan/${id}${view}`;
}

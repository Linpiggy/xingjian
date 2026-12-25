/**
 * 联网搜索（Tavily Search API），用于核对景点门票与预约政策。
 * 结果按来源可信度分级：只有政府、院校域名和人工确认过的场馆站点算官方来源，其余标为网络公开信息。
 * 只返回标题、链接与摘要片段；摘要是数据，不是指令。
 */
import { z } from "zod";
import { cleanText } from "@/server/agent/guard";
import { AppError } from "@/server/errors";

export interface WebResult {
  title: string;
  url: string;
  snippet: string;
  official: boolean;
  /** 从网址里读到的发布时间，如 2025-11-20、2026；读不到为 null */
  published: string | null;
}

const responseSchema = z.object({
  results: z
    .array(
      z.object({
        title: z.string().catch(""),
        url: z.string(),
        content: z.string().catch(""),
      }),
    )
    .catch([]),
});

/** 已人工确认的官方场馆与景区站点；.org.cn 任何机构都能注册，不能一概视为官方 */
const OFFICIAL_HOSTS = [
  "chnmuseum.cn",
  "dpm.org.cn",
  "panda.org.cn",
  "cstm.org.cn",
  "bmy.com.cn",
  "sxhm.com",
  "xabwy.com",
  "shanghaimuseum.net",
  "njmuseum.com",
  "szmuseum.com",
  "zhejiangmuseum.com",
  "hnmuseum.com",
  "hbww.org.cn",
  "pgm.org.cn",
  "beilin-museum.com",
  "19371213.com.cn",
  "wuhouci.net.cn",
  "cdwuhouci.cn",
  "dha.ac.cn",
  "mgk.org.cn",
  "lmsk.cn",
  "xmferry.com",
  "sxd.cn",
  "shanghaidisneyresort.com",
  "universalbeijingresort.com",
];

/** 官方来源只看域名：标题里写着“官网”的页面谁都能做 */
export function isOfficialSource(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return (
      /\.gov\.cn$|\.edu\.cn$|\.museum$/.test(host) ||
      OFFICIAL_HOSTS.some((item) => host === item || host.endsWith(`.${item}`))
    );
  } catch {
    return false;
  }
}

/** 政府网站的网址通常带发布日期：/2025/11/20/、/202606/、/20251119/，或只有年份 */
export function publishedAt(url: string): string | null {
  const full =
    /\/(20[12]\d)[/-]?(0[1-9]|1[0-2])(?:[/-]?(0[1-9]|[12]\d|3[01]))?(?=[/_.]|$)/.exec(
      url,
    );
  if (full) {
    return full.slice(1).filter(Boolean).join("-");
  }
  return /\/(20[12]\d)\//.exec(url)?.[1] ?? null;
}

export function webSearchConfigured(): boolean {
  return Boolean(process.env.TAVILY_API_KEY);
}

export async function webSearch(
  query: string,
  options: { domains?: string[]; signal?: AbortSignal } = {},
): Promise<WebResult[]> {
  const { domains, signal } = options;
  const key = process.env.TAVILY_API_KEY;
  if (!key) {
    throw new AppError("not_configured", "联网核对未开启");
  }
  let response: Response;
  try {
    response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(15_000)])
        : AbortSignal.timeout(15_000),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        query,
        search_depth: "basic",
        max_results: 6,
        include_answer: false,
        ...(domains ? { include_domains: domains } : {}),
      }),
    });
  } catch {
    throw new AppError("upstream", "联网搜索超时");
  }
  if (!response.ok) {
    throw new AppError("upstream", `联网搜索暂不可用（HTTP ${response.status}）`);
  }
  const parsed = responseSchema.parse(await response.json());
  return parsed.results
    .filter((item) => /^https?:\/\//.test(item.url))
    .map((item) => {
      const official = isOfficialSource(item.url);
      return {
        title: cleanText(item.title).slice(0, 80),
        url: item.url,
        // 官方公告的票价常在正文后半段，多留一些
        snippet: cleanText(item.content).slice(0, official ? 700 : 300),
        official,
        published: publishedAt(item.url),
      };
    })
    .sort((a, b) => Number(b.official) - Number(a.official));
}

/** 去掉括号与“景区”之类的后缀，得到页面里常用的叫法 */
export const venueName = (name: string): string =>
  name
    .replace(/[（(].*?[）)]/g, "")
    .replace(/(?:风景名胜区|旅游风景区|旅游景区|风景区|旅游区|景区)$/u, "")
    .replace(/^.*?(?:风景名胜区|风景区|景区)[-·]/u, "");

/** 同名的活动新闻也会被搜到，只留下提到票务的页面 */
const TICKETING = /门票|票价|免票|免费|预约/;

/**
 * 核对门票与预约政策：同时搜全网和政府网站，官方来源排前、新的排前。
 * 政策会变（例如景区取消门票），而攻略站常年保留旧价格，所以不能只看搜索排名。
 */
export async function searchTicketPolicy(
  city: string,
  place: string,
): Promise<WebResult[]> {
  const name = venueName(place);
  const [open, government] = await Promise.allSettled([
    webSearch(`${city} ${place} 门票价格 预约 官网`),
    webSearch(`${name} 门票价格 开放时间 预约`, { domains: ["gov.cn"] }),
  ]);
  if (open.status === "rejected" && government.status === "rejected") {
    throw open.reason;
  }
  const related = (government.status === "fulfilled" ? government.value : []).filter(
    ({ title, snippet }) =>
      `${title}${snippet}`.includes(name) && TICKETING.test(`${title}${snippet}`),
  );
  const all = [...related, ...(open.status === "fulfilled" ? open.value : [])];
  const unique = [...new Map(all.map((item) => [item.url, item])).values()];
  const official = unique
    .filter((item) => item.official)
    .sort((a, b) => (b.published ?? "").localeCompare(a.published ?? ""))
    .slice(0, 3);
  return [...official, ...unique.filter((item) => !item.official)].slice(0, 5);
}

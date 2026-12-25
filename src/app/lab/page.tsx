import { redirect } from "next/navigation";

/** 观测台的公开入口：打开演示行程中录制好的一次运行 */
export default function Page() {
  redirect("/demo/hangzhou/lab");
}

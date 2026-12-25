/** 走得通的比例：播放时随时刻变化，播放结束停在最终结果 */
"use client";

import { useEffect, useRef } from "react";
import { percent } from "@/lib/format";
import { isSteady } from "@/lib/simulate";
import { survivingRate, useRehearsal } from "@/store/rehearsal";

export function LiveRate({ success }: { success: number }) {
  const node = useRef<HTMLParagraphElement>(null);
  const running = useRehearsal(
    (state) => state.tracks.length > 0 && state.minute < state.end,
  );
  useEffect(() => {
    const paint = () => {
      const { tracks, minute, end } = useRehearsal.getState();
      const rate = tracks[0] && minute < end ? survivingRate(tracks[0], minute) : success;
      if (node.current) {
        node.current.textContent = percent(rate);
        node.current.dataset.low = String(!isSteady(rate));
      }
    };
    paint();
    return useRehearsal.subscribe(paint);
  }, [success]);
  return (
    <div>
      <p
        ref={node}
        data-testid="success-rate"
        data-final={percent(success)}
        className="tabular font-display text-6xl leading-none text-pine transition-colors duration-500 data-[low=true]:text-clay"
      />
      <p className="mt-2 text-sm text-ink-soft">
        {running ? "到此刻还走得通的比例" : "这一天走得通的概率"}
      </p>
    </div>
  );
}

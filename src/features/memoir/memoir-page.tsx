/**
 * 旅行回忆录：照片由视觉模型对应到站点（可手动改），再依据站点、图说和旅途记录写成游记。
 * 照片只在识别时上传一次，本身保存在浏览器的 IndexedDB 中。
 */
"use client";

import { Download, ImagePlus, Loader2, PenLine, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Field, IconButton, textareaClass } from "@/components/ui";
import { compressImage } from "@/features/media/compress";
import {
  deletePhoto,
  loadPhotos,
  prunePhotos,
  savePhoto,
} from "@/features/media/photo-store";
import { TripGate } from "@/features/trip/trip-gate";
import type { Memoir, MemoirPhoto, MemoirText, WriteInput } from "@/lib/companion";
import { destinationFor } from "@/lib/destinations";
import { shortPlace } from "@/lib/format";
import type { Trip } from "@/lib/schema";
import { formatDateLabel } from "@/lib/time";
import { useTrips, type TripRecord } from "@/store/trips";
import { renderMemoir } from "./memoir-poster";
import { Select } from "@/components/select";
import { Split } from "@/components/split";

const MAX_PHOTOS = 9;
const EMPTY: Memoir = { photos: [], note: "", text: null };

async function post<T>(payload: unknown): Promise<T> {
  const response = await fetch("/api/memoir", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = (await response.json()) as T & { message?: string };
  if (!response.ok) {
    throw new Error(body.message ?? "请求失败，请稍后重试");
  }
  return body;
}

export function MemoirPage({ id }: { id: string }) {
  return <TripGate id={id}>{(record) => <MemoirView record={record} />}</TripGate>;
}

function MemoirView({ record }: { record: TripRecord & { trip: Trip } }) {
  const { id, trip, request } = record;
  const destination = destinationFor(request.city);
  const setMemoir = useTrips((state) => state.setMemoir);
  const memoir = record.memoir ?? EMPTY;
  const [images, setImages] = useState<Map<string, string>>(new Map());
  const [progress, setProgress] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const stops = useMemo(
    () =>
      trip.days.flatMap((day) =>
        day.stops.map((stop, index) => ({
          key: `${day.day}-${index}`,
          day: day.day,
          name: shortPlace(stop.place.name),
        })),
      ),
    [trip],
  );

  // 首次进入时读取已保存的照片，并清理已删除行程留下的照片
  useEffect(() => {
    let active = true;
    const saved = useTrips.getState().records[id]?.memoir?.photos ?? [];
    const used = Object.values(useTrips.getState().records).flatMap((item) =>
      (item.memoir?.photos ?? []).map((photo) => `${item.id}/${photo.id}`),
    );
    void prunePhotos(used)
      .then(() => loadPhotos(saved.map((photo) => `${id}/${photo.id}`)))
      .then((loaded) => {
        if (active) {
          setImages((current) => new Map([...loaded, ...current]));
        }
      })
      .catch(() => {
        if (active) {
          setError("读取不到已保存的照片，浏览器可能禁用了本地存储");
        }
      });
    return () => {
      active = false;
    };
  }, [id]);

  const photoOf = (photo: MemoirPhoto) => photo.src ?? images.get(`${id}/${photo.id}`);
  const latest = () => useTrips.getState().records[id]?.memoir ?? EMPTY;
  const update = (patch: Partial<Memoir>) => setMemoir(id, { ...latest(), ...patch });
  const updatePhoto = (photoId: string, patch: Partial<MemoirPhoto>) =>
    update({
      photos: latest().photos.map((photo) =>
        photo.id === photoId ? { ...photo, ...patch } : photo,
      ),
    });

  const addPhotos = async (files: File[]) => {
    const picked = files.slice(0, MAX_PHOTOS - latest().photos.length);
    setError(null);
    for (const [index, item] of picked.entries()) {
      setProgress(`正在看第 ${index + 1} 张，共 ${picked.length} 张`);
      try {
        const data = await compressImage(item, 1080);
        const photoId = crypto.randomUUID();
        await savePhoto(`${id}/${photoId}`, data);
        setImages((current) => new Map(current).set(`${id}/${photoId}`, data));
        update({
          photos: [...latest().photos, { id: photoId, stop: null, caption: "" }],
        });
        const { note } = await post<{
          note: { stopIndex: number | null; caption: string };
        }>({
          mode: "describe",
          image: data,
          city: request.city,
          stops: stops.map((stop) => stop.name),
        });
        updatePhoto(photoId, {
          stop: note.stopIndex === null ? null : (stops[note.stopIndex]?.key ?? null),
          caption: note.caption,
        });
      } catch (cause) {
        // 识别失败的照片仍然保留，可以手动选择站点
        setError(cause instanceof Error ? cause.message : "这张照片没有处理成功");
      }
    }
    setProgress(null);
    if (file.current) {
      file.current.value = "";
    }
  };

  const removePhoto = (photoId: string) => {
    update({ photos: latest().photos.filter((photo) => photo.id !== photoId) });
    void deletePhoto(`${id}/${photoId}`).catch(() => undefined);
  };

  const write = async () => {
    setWriting(true);
    setError(null);
    try {
      const payload: WriteInput = {
        mode: "write",
        city: request.city,
        days: trip.days.map((day) => ({
          day: day.day,
          date: day.date,
          theme: day.theme.slice(0, 60),
          weather: day.weather?.dayWeather ?? null,
          stops: day.stops.map((stop) =>
            `${stop.start} ${shortPlace(stop.place.name)}`.slice(0, 60),
          ),
          photos: memoir.photos.flatMap((photo) => {
            const stop = stops.find((item) => item.key === photo.stop);
            return stop?.day === day.day
              ? [{ stop: stop.name.slice(0, 60), caption: photo.caption }]
              : [];
          }),
        })),
        events: (record.journey?.log ?? []).map((item) =>
          `${item.at} ${item.text}`.slice(0, 120),
        ),
        note: memoir.note,
      };
      const { text } = await post<{ text: MemoirText }>(payload);
      update({ text });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "这次没写好，请再试一次");
    } finally {
      setWriting(false);
    }
  };

  const exportImage = async () => {
    if (!memoir.text) {
      return;
    }
    setExporting(true);
    setError(null);
    try {
      const blob = await renderMemoir(
        memoir.text,
        `${request.city}，${formatDateLabel(request.startDate)}起 ${request.days} 天。由行间生成`,
        memoir.photos.flatMap((photo) => {
          const data = photoOf(photo);
          return data
            ? [
                {
                  day: Number(photo.stop?.split("-")[0] ?? 0),
                  caption: photo.caption,
                  data,
                },
              ]
            : [];
        }),
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${memoir.text.title}.jpg`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "长图导出失败");
    } finally {
      setExporting(false);
    }
  };

  const unmatched = memoir.photos.filter((photo) => photo.stop === null);
  const setChapter = (day: number, value: string) => {
    const { text } = latest();
    if (text) {
      update({
        text: {
          ...text,
          chapters: text.chapters.map((chapter) =>
            chapter.day === day ? { ...chapter, text: value.slice(0, 900) } : chapter,
          ),
        },
      });
    }
  };

  return (
    <>
      <main id="main" className="mx-auto max-w-7xl px-5 pb-24 sm:px-8">
        <div className="no-print">
          <h1 className="font-display text-2xl text-ink sm:text-3xl">旅行回忆录</h1>
          <p className="mt-3 max-w-2xl text-ink-soft">
            放进几张照片，行间认出它们拍在哪一站，再和你走过的路线一起写成一篇游记。
          </p>
        </div>

        <div className="mt-8">
          <Split
            name="memoir"
            label="调整素材与游记的宽度"
            initial={380}
            min={280}
            max={560}
            left={
              <section aria-label="素材" className="no-print space-y-5">
                <input
                  ref={file}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  aria-label="添加旅行照片"
                  className="sr-only"
                  onChange={(event) => void addPhotos([...(event.target.files ?? [])])}
                />
                <Button
                  variant="secondary"
                  className="w-full"
                  disabled={progress !== null || memoir.photos.length >= MAX_PHOTOS}
                  onClick={() => file.current?.click()}
                >
                  {progress ? (
                    <Loader2 size={17} className="animate-spin" aria-hidden />
                  ) : (
                    <ImagePlus size={17} aria-hidden />
                  )}
                  {progress ?? `添加照片（${memoir.photos.length}/${MAX_PHOTOS}）`}
                </Button>
                <p className="text-xs text-ink-soft">
                  照片去掉定位信息后上传一次用于识别，之后只保存在这台设备的浏览器里。
                  {memoir.photos.some((photo) => photo.src) ? (
                    <>
                      演示照片来自 Wikimedia Commons，见
                      <Link href="/credits" className="text-pine hover:underline">
                        图片来源
                      </Link>
                      。
                    </>
                  ) : null}
                </p>

                <ul className="space-y-4">
                  {memoir.photos.map((photo, index) => (
                    <li key={photo.id} className="flex gap-3">
                      {photoOf(photo) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={photoOf(photo)}
                          alt={photo.caption || `照片 ${index + 1}`}
                          className="size-24 shrink-0 rounded-md object-cover"
                        />
                      ) : (
                        <span className="grid size-24 shrink-0 place-items-center rounded-md bg-paper-deep text-xs text-ink-soft">
                          照片已丢失
                        </span>
                      )}
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex gap-1">
                          <Select
                            size="sm"
                            label={`照片 ${index + 1} 的拍摄地点`}
                            value={photo.stop ?? ""}
                            options={[
                              { value: "", label: "不确定在哪拍的" },
                              ...stops.map((stop) => ({
                                value: stop.key,
                                label: `${stop.name}（第 ${stop.day} 天）`,
                              })),
                            ]}
                            onChange={(stop) =>
                              updatePhoto(photo.id, { stop: stop || null })
                            }
                            className="min-w-0 flex-1"
                          />
                          <IconButton
                            tone="danger"
                            aria-label={`移除照片 ${index + 1}`}
                            onClick={() => removePhoto(photo.id)}
                          >
                            <X size={16} aria-hidden />
                          </IconButton>
                        </div>
                        <textarea
                          aria-label={`照片 ${index + 1} 的图说`}
                          rows={2}
                          maxLength={80}
                          value={photo.caption}
                          onChange={(event) =>
                            updatePhoto(photo.id, { caption: event.target.value })
                          }
                          className={`${textareaClass} [field-sizing:content]`}
                        />
                      </div>
                    </li>
                  ))}
                </ul>

                <Field label="还想记下什么" htmlFor="memoir-note">
                  <textarea
                    id="memoir-note"
                    rows={4}
                    maxLength={500}
                    value={memoir.note}
                    placeholder="例如：第一天在寺门口迷了路，第二天日落很好看"
                    onChange={(event) => update({ note: event.target.value })}
                    className={textareaClass}
                  />
                </Field>
                <Button
                  className="w-full"
                  disabled={writing || progress !== null}
                  onClick={() => void write()}
                >
                  {writing ? (
                    <Loader2 size={17} className="animate-spin" aria-hidden />
                  ) : (
                    <PenLine size={17} aria-hidden />
                  )}
                  {writing ? "正在写" : memoir.text ? "重新写一篇" : "写成游记"}
                </Button>
                {error ? (
                  <p role="alert" className="text-sm text-danger">
                    {error}
                  </p>
                ) : null}
              </section>
            }
            right={
              <>
                {memoir.text ? (
                  <article aria-label="游记" className="@container min-w-0 max-w-3xl">
                    <div className="flex items-start justify-between gap-4">
                      <h2 className="font-story text-4xl font-medium leading-tight text-ink sm:text-5xl">
                        {memoir.text.title}
                      </h2>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="no-print mt-2"
                        disabled={exporting}
                        onClick={() => void exportImage()}
                      >
                        {exporting ? (
                          <Loader2 size={15} className="animate-spin" aria-hidden />
                        ) : (
                          <Download size={15} aria-hidden />
                        )}
                        导出长图
                      </Button>
                    </div>
                    <p className="mt-5 text-base text-ink-soft">{memoir.text.opening}</p>
                    {unmatched.map((photo) => (
                      <Figure
                        key={photo.id}
                        src={photoOf(photo)}
                        caption={photo.caption}
                      />
                    ))}
                    {memoir.text.chapters.map((chapter) => (
                      <section key={chapter.day} className="mt-10">
                        <h3 className="font-display text-2xl text-pine">
                          第 {chapter.day} 天
                        </h3>
                        <textarea
                          aria-label={`第 ${chapter.day} 天正文，可直接修改`}
                          value={chapter.text}
                          onChange={(event) =>
                            setChapter(chapter.day, event.target.value)
                          }
                          className="mt-3 [field-sizing:content] min-h-40 w-full resize-none rounded-sm bg-transparent font-story text-lg leading-loose text-ink focus:bg-card focus:outline-none"
                        />
                        {memoir.photos
                          .filter((photo) => photo.stop?.startsWith(`${chapter.day}-`))
                          .map((photo) => (
                            <Figure
                              key={photo.id}
                              src={photoOf(photo)}
                              caption={photo.caption}
                            />
                          ))}
                      </section>
                    ))}
                    <p className="mt-10 text-base text-ink-soft">{memoir.text.closing}</p>
                  </article>
                ) : (
                  <div className="relative flex min-h-[460px] flex-col justify-end overflow-hidden rounded-lg bg-pine-deep p-7 text-white sm:p-10">
                    {destination ? (
                      <>
                        <Image
                          src={destination.photo}
                          alt=""
                          fill
                          sizes="(min-width: 1024px) 65vw, 100vw"
                          className="object-cover"
                        />
                        <span className="absolute inset-0 bg-gradient-to-t from-black/80 to-black/15" />
                      </>
                    ) : null}
                    <p className="relative font-display text-2xl sm:text-3xl">
                      {request.city}的故事还没写
                    </p>
                    <p className="relative mt-3 max-w-lg text-base text-white/90">
                      没有照片也能写，只是会简短一些。写好后可以直接在正文上修改。
                    </p>
                  </div>
                )}
              </>
            }
          />
        </div>
      </main>
    </>
  );
}

function Figure({ src, caption }: { src: string | undefined; caption: string }) {
  if (!src) {
    return null;
  }
  return (
    <figure className="mt-5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={caption}
        className="max-h-[560px] w-full rounded-md object-cover"
      />
      {caption ? (
        <figcaption className="mt-2 text-sm text-ink-soft">{caption}</figcaption>
      ) : null}
    </figure>
  );
}

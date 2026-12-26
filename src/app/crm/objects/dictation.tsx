"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Note } from "@/components/ui";
import type { Dict } from "@/i18n";
import type { Heard } from "@/lib/dictation";
import type { Deal } from "@/lib/object";
import { MAX_BYTES, MAX_SECONDS } from "@/lib/voice-limits";
import type { DictateAnswer, DictateFail } from "./dictate/route";

type Texts = Dict["object"]["voice"];
type Fail = DictateFail | "network" | "mic";
type Stage = "closed" | "wait" | "recording" | "ended" | "sending" | Fail;

const BARS = 21;
const SILENT = Array<number>(BARS).fill(0);
const FAILS: Stage[] = ["access", "quota", "empty", "service", "network", "mic"];
const isFail = (stage: Stage): stage is Fail => FAILS.includes(stage);

/** Микрофон, запись и громкость одной попытки. */
type Take = { recorder: MediaRecorder; release: () => void; level: () => number };

function stopwatch() {
  const started = Date.now();
  return () => Math.floor((Date.now() - started) / 1000);
}

async function openTake(): Promise<Take> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  try {
    return await prepare(stream);
  } catch (error) {
    for (const track of stream.getTracks()) track.stop();
    throw error;
  }
}

async function prepare(stream: MediaStream): Promise<Take> {
  const mimeType = ["audio/webm;codecs=opus", "audio/mp4"].find((type) => MediaRecorder.isTypeSupported(type));
  // Речи хватает 32 кбит/с: пять минут весят чуть больше мегабайта.
  const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 });
  const audio = new AudioContext();
  const analyser = audio.createAnalyser();
  audio.createMediaStreamSource(stream).connect(analyser);
  const samples = new Uint8Array(analyser.fftSize);
  // Погасший экран оборвал бы запись на телефоне.
  const lock = await navigator.wakeLock?.request("screen").catch(() => null);
  return {
    recorder,
    level: () => {
      analyser.getByteTimeDomainData(samples);
      return Math.min(1, Math.max(...samples.map((x) => Math.abs(x - 128))) / 90);
    },
    release: () => {
      for (const track of stream.getTracks()) track.stop();
      void audio.close();
      void lock?.release();
    },
  };
}

export function Dictation({ t, deal, again, disabled, onHeard }: { t: Texts; deal: Deal; again: boolean; disabled: boolean; onHeard: (text: string, heard: Heard) => Promise<void> }) {
  const [stage, setStage] = useState<Stage>("closed");
  const [seconds, setSeconds] = useState(0);
  const [bars, setBars] = useState(SILENT);
  const dialog = useRef<HTMLDialogElement>(null);
  const take = useRef<Take>(null);
  const voice = useRef<Blob>(null);
  const open = useRef(false);
  /** Номер попытки: всё, что пришло от прошлой, не нужно. */
  const attempt = useRef(0);

  function drop() {
    attempt.current += 1;
    take.current?.release();
    take.current = null;
  }
  useEffect(() => drop, []);

  function close() {
    drop();
    voice.current = null;
    setStage("closed");
    open.current = false;
    dialog.current?.close();
  }

  async function record() {
    drop();
    const mine = attempt.current;
    voice.current = null;
    setSeconds(0);
    setBars(SILENT);
    setStage("wait");
    open.current = true;
    if (!dialog.current?.open) dialog.current?.showModal();
    let opened: Take;
    try {
      opened = await openTake();
    } catch {
      if (mine === attempt.current) setStage("mic");
      return;
    }
    // Пока браузер спрашивал про микрофон, окно закрыли.
    if (mine !== attempt.current) return opened.release();
    take.current = opened;
    const { recorder } = opened;
    const chunks: Blob[] = [];
    let size = 0;
    const passed = stopwatch();
    const timer = setInterval(() => {
      setSeconds(passed());
      setBars((now) => [...now.slice(1), opened.level()]);
      if ((passed() >= MAX_SECONDS || size > MAX_BYTES - 200_000) && recorder.state === "recording") recorder.stop();
    }, 100);
    recorder.ondataavailable = ({ data }) => {
      chunks.push(data);
      size += data.size;
    };
    // Останавливает человек, предел времени или сам телефон, например звонком.
    recorder.onstop = () => {
      clearInterval(timer);
      opened.release();
      if (mine !== attempt.current) return;
      take.current = null;
      voice.current = new Blob(chunks, { type: recorder.mimeType });
      setStage((now) => (now === "sending" ? now : "ended"));
      if (finish.current) void send();
    };
    finish.current = false;
    recorder.start(1000);
    setStage("recording");
  }
  /** Нажали «Готово»: отправить, как только запись соберётся. */
  const finish = useRef(false);

  async function send() {
    const mine = attempt.current;
    if (!voice.current) return;
    setStage("sending");
    let result: DictateAnswer;
    try {
      const body = new FormData();
      body.append("audio", voice.current);
      body.append("deal", deal);
      const response = await fetch("/crm/objects/dictate", { method: "POST", body, signal: AbortSignal.timeout(120_000) });
      result = await response.json().catch(() => ({ error: "service" }));
    } catch {
      result = { error: "network" as DictateFail };
    }
    if (mine !== attempt.current) return;
    if ("error" in result) return setStage(result.error);
    await onHeard(result.text, result.heard).catch(() => undefined);
    close();
  }

  function done() {
    if (stage === "ended") return void send();
    finish.current = true;
    setStage("sending");
    take.current?.recorder.stop();
  }

  const failed = isFail(stage);
  const title = failed ? (stage === "mic" ? t.micFailed : t.failed) : stage === "sending" ? t.working : t.title;
  return (
    <>
      <button type="button" className="btn line sm" style={{ alignSelf: "flex-start" }} disabled={disabled} onClick={() => void record()}><Icon name="mic" />{again ? t.again : t.start}</button>
      {/* Случайный Esc или «Назад» не должны стереть наговоренное: закрывает только кнопка. Повторный Esc браузер отменить не даёт, тогда открываем снова. */}
      <dialog ref={dialog} className="talk" aria-labelledby="talk" onCancel={(event) => event.preventDefault()} onClose={() => { if (open.current) dialog.current?.showModal(); }}>
        <div className={failed || stage === "sending" ? undefined : "tall"}>
          <div className="row between">
            <h2 id="talk" aria-live="polite">{title}</h2>
            <button type="button" className="btn icon line" aria-label={t.close} onClick={close}><Icon name="x" /></button>
          </div>
          {failed ? (
            <>
              <Note icon="warn" tone="warn"><p>{t.why[stage]}</p></Note>
              {stage === "access" && <a className="btn line wide" href="/login" target="_blank" rel="noreferrer">{t.login}</a>}
              {(stage === "network" || stage === "service" || stage === "access") && <button type="button" className="btn wide" onClick={() => void send()}>{t.retry}</button>}
              {(stage === "mic" || stage === "empty") && <button type="button" className="btn wide" onClick={() => void record()}>{stage === "mic" ? t.micRetry : t.restart}</button>}
              <button type="button" className="btn line wide" onClick={close}><Icon name="edit" />{t.manual}</button>
            </>
          ) : stage === "sending" ? <p>{t.workingText}</p> : (
            <>
              <p>{t.any}</p>
              <div className="remind stack">
                <p className="strong">{t.remind}</p>
                <ul className="stack" style={{ gap: 8 }}>{(deal === "rent" ? t.listRent : t.list).map((item) => <li key={item}>{item}</li>)}</ul>
              </div>
              <div className="bars" aria-hidden="true">{bars.map((level, i) => <span key={i} style={{ height: `${Math.round(level * 100)}%` }} />)}</div>
              <p className="price num center time" role="timer">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</p>
              <p className="muted center">{stage === "ended" ? t.ended : stage === "wait" ? t.wait : `${t.limit}. ${t.kept}`}</p>
              <button type="button" className="btn wide" disabled={stage === "wait"} onClick={done}><Icon name="stop" />{t.done}</button>
              <button type="button" className="btn line wide" disabled={stage === "wait"} onClick={() => void record()}>{t.restart}</button>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}

import type { Color, PieceSymbol, Square } from "./types";

export interface AudibleMove {
  color: Color;
  piece: PieceSymbol;
  from: Square;
  to: Square;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
  isCheck: boolean;
  fenBefore: string;
}

const SOUNDS = {
  move: "move-self",
  opponent: "move-opponent",
  capture: "capture",
  castle: "castle",
  promote: "promote",
} as const;

type Cue = keyof typeof SOUNDS;

const SOUND_KEY = "chesslab-move-sounds";
const SOUND_EVENT = "chesslab:sound";
let preferred: boolean | undefined;
let audio: AudioContext | undefined;
let resumed: Promise<void> | undefined;
let lastRequest = 0;
const playing = new Set<AudioBufferSourceNode>();
const clips = new Map<Cue, Promise<AudioBuffer | null>>();

function loadClip(context: AudioContext, cue: Cue) {
  let clip = clips.get(cue);
  if (!clip) {
    clip = fetch(`/sounds/${SOUNDS[cue]}.mp3`).then(async (response) => {
      if (!response.ok) throw new Error("Move sound unavailable");
      return context.decodeAudioData(await response.arrayBuffer());
    }).catch(() => {
      clips.delete(cue);
      return null;
    });
    clips.set(cue, clip);
  }
  return clip;
}

export function moveSoundsEnabled(): boolean {
  if (preferred !== undefined) return preferred;
  try {
    const saved = localStorage.getItem(SOUND_KEY);
    return saved === "on" || Number(saved) > 0;
  } catch {
    return false;
  }
}

export function setMoveSounds(enabled: boolean) {
  preferred = enabled;
  try {
    localStorage.setItem(SOUND_KEY, enabled ? "on" : "off");
  } catch {
    /* Keep this session's choice when storage is unavailable. */
  }
  if (enabled) unlockMoveSounds();
  else for (const source of playing) source.stop();
  window.dispatchEvent(new Event(SOUND_EVENT));
}

export function subscribeMoveSounds(update: () => void) {
  window.addEventListener(SOUND_EVENT, update);
  return () => window.removeEventListener(SOUND_EVENT, update);
}

/** Run from a click, keypress or completed pointer gesture so iOS can enable sound. */
export function unlockMoveSounds() {
  if (!moveSoundsEnabled() || typeof AudioContext === "undefined") return;
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") resumed = audio.resume().catch(() => undefined);
    for (const cue of Object.keys(SOUNDS) as Cue[]) void loadClip(audio, cue);
  } catch {
    /* Audio is optional. */
  }
}

export function moveSound(move: AudibleMove, perspective: Color): Cue {
  if (move.promotion) return "promote";
  if (move.piece === "k" && Math.abs(move.from.charCodeAt(0) - move.to.charCodeAt(0)) === 2) return "castle";
  if (move.captured) return "capture";
  return move.color === perspective ? "move" : "opponent";
}

export function playMoveSound(move: AudibleMove, perspective: Color) {
  const context = audio;
  if (!context || !moveSoundsEnabled()) return;
  const request = ++lastRequest;
  const cue = moveSound(move, perspective);
  const clip = loadClip(context, cue);
  const accent = move.isCheck ? loadClip(context, "move") : null;
  void Promise.all([clip, accent, resumed]).then(([buffer, check]) => {
    if (!buffer || request !== lastRequest || context.state !== "running" || !moveSoundsEnabled()) return;
    for (const source of playing) source.stop();
    const start = context.currentTime;
    const play = (sample: AudioBuffer, delay: number, rate: number, gain: number) => {
      const source = context.createBufferSource();
      const volume = context.createGain();
      source.buffer = sample;
      source.playbackRate.value = rate;
      volume.gain.value = gain;
      source.connect(volume).connect(context.destination);
      source.onended = () => {
        source.disconnect();
        volume.disconnect();
        playing.delete(source);
      };
      source.start(start + delay);
      playing.add(source);
    };
    play(buffer, 0, 1, check ? .85 : .98);
    if (check) play(check, .072, 1.4, .73);
  });
}

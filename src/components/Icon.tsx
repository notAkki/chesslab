import {
  ArrowDownUp, Check, ChevronLeft, ChevronRight, ClipboardList, Cpu, GitBranch, Grid3X3, Link,
  LoaderCircle, Microscope, Pause, Play, CornerUpLeft, Settings, SkipBack, SkipForward,
} from "lucide-react";

const icons = {
  first: SkipBack,
  previous: ChevronLeft,
  next: ChevronRight,
  last: SkipForward,
  play: Play,
  pause: Pause,
  overview: ClipboardList,
  start: Grid3X3,
  return: CornerUpLeft,
  flip: ArrowDownUp,
  analysis: Microscope,
  engine: Cpu,
  variation: GitBranch,
  settings: Settings,
  share: Link,
  loading: LoaderCircle,
  check: Check,
} as const;

export function Icon({ name }: { name: keyof typeof icons }) {
  const Glyph = icons[name];
  return <Glyph size={17} strokeWidth={2} aria-hidden="true" />;
}

import {
  ArrowDownUp, Check, ChevronLeft, ChevronRight, ClipboardList, CornerUpLeft, Cpu, Ellipsis, GitBranch, Grid3X3, Link,
  House, LoaderCircle, Microscope, Pause, Play, Settings, SkipBack, SkipForward,
} from "lucide-react";

const icons = {
  first: SkipBack,
  previous: ChevronLeft,
  next: ChevronRight,
  last: SkipForward,
  play: Play,
  pause: Pause,
  overview: ClipboardList,
  home: House,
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
  more: Ellipsis,
} as const;

export function Icon({ name }: { name: keyof typeof icons }) {
  const Glyph = icons[name];
  return <Glyph size={17} strokeWidth={2} aria-hidden="true" />;
}

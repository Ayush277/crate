import { CalendarRange, ChartColumn, CircleHelp, ClipboardCheck, Eraser, FileInput, GitCompareArrows, Languages, Lightbulb, ListChecks, ListTree, Mic2, PenLine, Presentation, ReceiptText, ScanText, Scissors, SpellCheck2, Sparkles, Table2, Users, type LucideIcon } from "lucide-react";
import type { Ready } from "@/lib/ai/ready";

const ICONS: Record<string, LucideIcon> = {
  "Explain this": Lightbulb,
  "Explain in Hindi": Languages,
  "Translate it": Languages,
  "Total by month": CalendarRange,
  "Dates and amounts": CalendarRange,
  "Warn me before it ends": CalendarRange,
  "Check before I send it": ClipboardCheck,
  "Find mistakes": ClipboardCheck,
  "Draw a chart": ChartColumn,
  "Clean it up": Eraser,
  "Make slides from it": Presentation,
  "What changed?": GitCompareArrows,
  "What doesn't match?": GitCompareArrows,
  "Fix the spelling": SpellCheck2,
  "Make it shorter": Scissors,
  "Shorter bullets": Scissors,
  "Make it more formal": PenLine,
  "Find the tasks": ListChecks,
  "What do I have to do?": ListChecks,
  "What to say": Mic2,
  "Short summary": ListTree,
  "What should I ask?": CircleHelp,
  "Fill it in for me": FileInput,
  "Put this bill in Excel": ReceiptText,
  "What does it say?": ScanText,
  "Make it a table": Table2,
  "Who is who?": Users,
};

export function JobIcon({ job, size = 15, className }: { job: Ready; size?: number; className?: string }) {
  const Icon = ICONS[job.label] ?? Sparkles;
  return <Icon size={size} aria-hidden className={className} />;
}

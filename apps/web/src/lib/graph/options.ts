import { z } from "zod";

/** How the graph looks and moves. Sliders are 0 to 1 with the usual value in the middle, apart from names. */
export const graphSchema = z.object({
  folders: z.boolean().catch(true),
  tags: z.boolean().catch(true),
  similar: z.boolean().catch(true),
  missing: z.boolean().catch(false),
  alone: z.boolean().catch(true),
  /** What gives a dot its colour, when no group does. */
  colour: z.enum(["kind", "folder"]).catch("kind"),
  groups: z.array(z.object({ find: z.string().max(120), colour: z.string().regex(/^#[0-9a-f]{6}$/i) })).max(20).catch([]),
  arrows: z.boolean().catch(true),
  /** 1 shows names however far out you zoom; lower values fade them sooner. */
  names: z.number().min(0).max(1).catch(1),
  size: z.number().min(0).max(1).catch(0.5),
  thick: z.number().min(0).max(1).catch(0.5),
  center: z.number().min(0).max(1).catch(0.5),
  repel: z.number().min(0).max(1).catch(0.5),
  pull: z.number().min(0).max(1).catch(0.5),
  distance: z.number().min(0).max(1).catch(0.5),
});
export type GraphOptions = z.infer<typeof graphSchema>;

export const defaultGraph: GraphOptions = {
  folders: true,
  tags: true,
  similar: true,
  missing: false,
  alone: true,
  colour: "kind",
  groups: [],
  arrows: true,
  names: 1,
  size: 0.5,
  thick: 0.5,
  center: 0.5,
  repel: 0.5,
  pull: 0.5,
  distance: 0.5,
};

/** A slider as a multiplier: a quarter at one end, one in the middle, four times at the other. */
export const times = (slider: number) => 4 ** (slider * 2 - 1);

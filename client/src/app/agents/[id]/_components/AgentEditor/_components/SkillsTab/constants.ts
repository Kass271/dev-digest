import type { ReviewStrategy } from "@devdigest/shared";

/** Strategies that may send the skills block once per changed file. */
export const PER_FILE_STRATEGIES: readonly ReviewStrategy[] = ["map-reduce", "auto"];

/** Drag-and-drop payload type for reordering. */
export const DRAG_MIME = "text/x-devdigest-skill-id";

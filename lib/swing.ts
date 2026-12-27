import type { Analysis } from "./analysis";
import type { ClubAnalysis } from "./club";
import type { Still } from "./library";
import type { Extraction, SwingWindow } from "./pose";

/** One swing on screen: fresh from a clip, reopened from the library, or a sample. */
export type SwingResult = {
  id: string;
  src: string; // "" when there is no video to play (reopened, or a sample)
  fileName: string;
  win: SwingWindow;
  extraction: Extraction;
  analysis: Analysis;
  club: ClubAnalysis | null;
  stills: Still[];
  saved?: boolean; // already in the library this session
  demo?: boolean; // made-up sample numbers
};

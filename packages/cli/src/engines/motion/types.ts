export type MotionCategory = "launch" | "terminal" | "metrics" | "changelog" | "mockup";
export type MotionOutputFormat = "mp4" | "webm" | "gif" | "webp";

export interface MotionParamSpec {
  flag: string;
  required?: boolean;
  description: string;
  defaultValue?: string;
}

export interface MotionTemplateMeta {
  id: string;
  name: string;
  category: MotionCategory;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  summary: string;
  example: string;
  params: MotionParamSpec[];
}

export interface MakeMotionOptions {
  template: string;
  output?: string;
  format?: MotionOutputFormat;
  fps?: number;
  duration?: number;
  width?: number;
  height?: number;
  poster?: string;
  exportRemotion?: string;
  brand?: string;
  title?: string;
  subtitle?: string;
  tag?: string;
  footer?: string;
  cmd?: string;
  outputText?: string;
  stats?: string;
  bullets?: string;
  release?: string;
  url?: string;
  input?: string;
  bg?: string;
  accent?: string;
  theme?: "dark" | "light";
  font?: string;
}

export interface MotionRenderResult {
  template: string;
  output: string;
  format: MotionOutputFormat;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  frames: number;
  bytes: number;
  encoder: "ffmpeg-h264" | "ffmpeg-vp9" | "ffmpeg-gif" | "sharp-animated-webp";
  poster?: string;
  remotionFile?: string;
  renderMs: number;
}

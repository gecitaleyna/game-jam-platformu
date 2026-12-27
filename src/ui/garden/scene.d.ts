export type FlowerInput = { colors: [string, string]; concepts: [string, string] }
export function mountGarden(options: {
  canvas: HTMLCanvasElement
  secs: HTMLElement[]
  jars: [string, string, string, string]
  flower: FlowerInput
  paused: boolean
  signal: AbortSignal
  onPollen(got: number, total: number): void
  onChapter(index: number): void
  onInside(inside: boolean): void
}): Promise<{ setFlower(next: FlowerInput): void; setPaused(next: boolean): void }>

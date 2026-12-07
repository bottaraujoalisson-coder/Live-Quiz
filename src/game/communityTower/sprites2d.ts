import { buildProceduralBrickCanvas } from './pixelArtEngine';
import { TOWER_STAGES } from './types';

export interface ProcessedSprite {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

/**
 * Synchronous procedural pixel-art sprite bank: builds stage bricks cleanly in memory
 * and loads remote TikTok viewer avatars for drones/vehicles without touching any static asset photos.
 */
export class CommunityTowerSpriteBank {
  private brickStages: ProcessedSprite[] = [];
  private avatars = new Map<string, HTMLImageElement | null>();
  private initialized = false;

  public loadAll(onProgress?: () => void): Promise<void> {
    if (!this.initialized && typeof document !== 'undefined') {
      this.brickStages = TOWER_STAGES.map((stage) => {
        const canvas = buildProceduralBrickCanvas(stage.index);
        return { canvas, width: canvas.width, height: canvas.height };
      });
      this.initialized = true;
      onProgress?.();
    }
    return Promise.resolve();
  }

  public getBrickForStage(stageIndex: number): ProcessedSprite | null {
    if (!this.initialized && typeof document !== 'undefined') {
      void this.loadAll();
    }
    return this.brickStages[stageIndex] ?? this.brickStages[0] ?? null;
  }

  public getOrLoadAvatar(url: string): HTMLImageElement | null {
    if (!url || typeof url !== 'string') return null;
    if (this.avatars.has(url)) {
      return this.avatars.get(url) ?? null;
    }
    this.avatars.set(url, null);
    if (typeof Image === 'undefined') return null;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      this.avatars.set(url, img);
    };
    img.onerror = () => {
      this.avatars.set(url, null);
    };
    img.src = url;
    return null;
  }
}

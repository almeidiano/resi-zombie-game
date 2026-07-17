export type ProgressCallback = (ratio: number, label: string) => void;

/**
 * Async loading pipeline with progress reporting.
 * Ready for GLTF/audio workers — currently simulates asset prep
 * and will load the condo model when placed at /models/condo.glb.
 */
export class AssetLoader {
  private labels = [
    'Inicializando engine…',
    'Preparando shaders…',
    'Carregando esqueleto e animações…',
    'Carregando texturas atlas…',
    'Preparando sistema de áudio…',
    'Aguardando modelo do condomínio…',
    'Finalizando…',
  ];

  async load(onProgress: ProgressCallback): Promise<void> {
    for (let i = 0; i < this.labels.length; i++) {
      onProgress(i / this.labels.length, this.labels[i]);
      await this.delay(120 + Math.random() * 160);
    }

    // Optional condo model probe — non-blocking if missing.
    try {
      const res = await fetch('/models/condo.glb', { method: 'HEAD' });
      if (res.ok) {
        onProgress(0.92, 'Modelo do condomínio encontrado…');
        // Actual GLTF load happens in Environment when available.
      } else {
        onProgress(0.92, 'Usando ambiente placeholder (coloque condo.glb em /public/models/)…');
      }
    } catch {
      onProgress(0.92, 'Usando ambiente placeholder…');
    }

    onProgress(1, 'Pronto!');
    await this.delay(200);
  }

  private delay(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms));
  }
}

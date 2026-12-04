/*
 * ============================================================
 *  TUS PRESETS  —  edita este archivo para poner los tuyos
 * ============================================================
 *
 * Cada preset puede funcionar de dos formas:
 *
 *  1) Con un LUT (.cube) exportado desde Lightroom/Photoshop  ← más fiel
 *       lut: "luts/mi-preset.cube"
 *     Copia el archivo .cube dentro de la carpeta /luts.
 *
 *  2) Con ajustes manuales (valores aproximados de tu preset):
 *       exposure     -1 … 1     (pasos de exposición)
 *       contrast     -1 … 1
 *       highlights   -1 … 1     (negativo = recupera altas luces)
 *       shadows      -1 … 1     (positivo = abre sombras)
 *       temperature  -1 … 1     (negativo = frío / positivo = cálido)
 *       tint         -1 … 1     (negativo = verde / positivo = magenta)
 *       saturation   -1 … 1     (-1 = blanco y negro)
 *       fade          0 … 1     (negros lavados / efecto mate)
 *       shadowTint   [r,g,b]  + shadowTintAmount    0 … 1   (color en sombras)
 *       highlightTint[r,g,b]  + highlightTintAmount 0 … 1   (color en luces)
 *       vignette      0 … 1
 *       grain         0 … 1
 *
 *  Puedes combinar ambos: los ajustes se aplican primero y el LUT después.
 */
window.PRESETS = [
  { id: "golden", name: "Golden Hour",
    exposure: 0.1, contrast: 0.15, temperature: 0.45, tint: 0.05, saturation: 0.1,
    highlights: -0.2, shadows: 0.15,
    highlightTint: [255, 190, 120], highlightTintAmount: 0.15, vignette: 0.25 },

  { id: "moody", name: "Moody Teal",
    exposure: -0.15, contrast: 0.25, temperature: -0.15, saturation: -0.2,
    highlights: -0.3, fade: 0.08,
    shadowTint: [20, 90, 100], shadowTintAmount: 0.3,
    highlightTint: [255, 180, 130], highlightTintAmount: 0.12, vignette: 0.4 },

  { id: "film", name: "Film 35mm",
    contrast: 0.1, temperature: 0.1, saturation: -0.1, fade: 0.12,
    shadowTint: [40, 60, 90], shadowTintAmount: 0.15, grain: 0.35, vignette: 0.2 },

  { id: "bw", name: "B&N Clásico",
    contrast: 0.35, saturation: -1, highlights: -0.1, shadows: 0.05, grain: 0.2, vignette: 0.3 },

  { id: "airy", name: "Airy Bright",
    exposure: 0.3, contrast: -0.15, shadows: 0.35, highlights: -0.15,
    temperature: 0.05, tint: 0.05, saturation: -0.1, fade: 0.06 },

  { id: "cinema", name: "Cinemático",
    contrast: 0.3, saturation: -0.1, highlights: -0.25,
    shadowTint: [0, 80, 110], shadowTintAmount: 0.35,
    highlightTint: [255, 160, 80], highlightTintAmount: 0.25, vignette: 0.35 },

  { id: "vintage", name: "Vintage",
    contrast: -0.05, temperature: 0.3, tint: 0.1, saturation: -0.3, fade: 0.2,
    highlightTint: [255, 220, 170], highlightTintAmount: 0.2, grain: 0.3, vignette: 0.3 },

  { id: "vivid", name: "Vivid Pop",
    exposure: 0.05, contrast: 0.3, saturation: 0.45, shadows: 0.1, highlights: -0.1 },

  { id: "matte", name: "Matte Soft",
    contrast: -0.1, saturation: -0.15, fade: 0.18, temperature: 0.05,
    shadowTint: [60, 50, 80], shadowTintAmount: 0.12 },

  { id: "cold", name: "Nordic Cold",
    exposure: 0.05, contrast: 0.1, temperature: -0.45, tint: -0.05, saturation: -0.25,
    highlights: -0.15, shadowTint: [40, 70, 110], shadowTintAmount: 0.2, vignette: 0.15 },
];

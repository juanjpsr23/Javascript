# LUTs (.cube)

Pon aquí tus presets exportados como LUT 3D (`.cube`) y referencia el archivo en `presets.js`:

```js
{ id: "mipreset", name: "Mi Preset", lut: "luts/mi-preset.cube" }
```

**Cómo convertir un preset de Lightroom a LUT:** aplica el preset a una imagen "HALD" (identidad) en Lightroom,
expórtala y conviértela a `.cube` (por ejemplo con Photoshop → Exportar → Tablas de consulta de color, o con
herramientas gratuitas de conversión HALD → CUBE). Nota: los LUT reproducen color y tono, pero no efectos locales
como viñeta, grano o nitidez; esos puedes añadirlos con los ajustes `vignette` y `grain` del mismo preset.

/*
 * Presets del editor de fotos.
 * Se editan desde la propia página: abre editor-presets/#admin (ver ADMIN.md).
 * Formatos por preset: lr {...} (valores estilo Lightroom), lut "luts/x.cube" o ajustes sencillos.
 */
window.PRESETS = [
  {
    "id": "preset-01",
    "name": "BASKETBALL",
    "lr": {
      "Temperature": 4100,
      "Tint": 25,
      "Exposure2012": 0.5,
      "Contrast2012": -19,
      "Highlights2012": 26,
      "Shadows2012": -37,
      "Whites2012": 10,
      "Blacks2012": 6,
      "Texture": 94,
      "Clarity2012": 31,
      "Dehaze": 13,
      "Vibrance": 0,
      "Saturation": 0,
      "Sharpness": 63,
      "GrainAmount": 25,
      "GrainSize": 25,
      "PostCropVignetteAmount": -17,
      "PostCropVignetteMidpoint": 50,
      "PostCropVignetteFeather": 50,
      "PostCropVignetteRoundness": 0,
      "SplitToningShadowHue": 238,
      "SplitToningShadowSaturation": 29,
      "SplitToningHighlightHue": 352,
      "SplitToningHighlightSaturation": 49,
      "SplitToningBalance": 0,
      "ColorGradeMidtoneHue": 209,
      "ColorGradeMidtoneSat": 92,
      "ColorGradeGlobalHue": 0,
      "ColorGradeGlobalSat": 0,
      "ColorGradeShadowLum": 0,
      "ColorGradeMidtoneLum": 0,
      "ColorGradeHighlightLum": 0,
      "ColorGradeBlending": 50,
      "HSLHue": [
        0,
        0,
        -21,
        0,
        0,
        0,
        0,
        0
      ],
      "HSLSaturation": [
        0,
        -8,
        21,
        0,
        0,
        0,
        0,
        0
      ],
      "HSLLuminance": [
        16,
        38,
        0,
        0,
        0,
        0,
        0,
        0
      ],
      "WhiteBalance": "Custom",
      "ToneCurve": [
        [
          0,
          0
        ],
        [
          75,
          57
        ],
        [
          123,
          129
        ],
        [
          196,
          188
        ],
        [
          255,
          242
        ]
      ]
    }
  },
  {
    "id": "preset-02",
    "name": "GOLDEN HOUR",
    "lr": {
      "Temperature": 5700, "Tint": 6,
      "Exposure2012": 0.45, "Contrast2012": 12,
      "Highlights2012": -35, "Shadows2012": 30,
      "Whites2012": 5, "Blacks2012": -8,
      "Texture": 10, "Clarity2012": 8, "Dehaze": 4,
      "Vibrance": 20, "Saturation": 6,
      "HSLHue": [0, 6, 10, -12, 0, 0, 0, 0],
      "HSLSaturation": [0, 8, -5, 10, 0, 0, 0, 0],
      "HSLLuminance": [6, 10, 6, 8, 0, 0, 0, 0],
      "WhiteBalance": "Custom"
    }
  },
  {
    "id": "golden",
    "name": "Golden Hour",
    "exposure": 0.1,
    "contrast": 0.15,
    "temperature": 0.45,
    "tint": 0.05,
    "saturation": 0.1,
    "highlights": -0.2,
    "shadows": 0.15,
    "highlightTint": [
      255,
      190,
      120
    ],
    "highlightTintAmount": 0.15,
    "vignette": 0.25
  },
  {
    "id": "moody",
    "name": "Moody Teal",
    "exposure": -0.15,
    "contrast": 0.25,
    "temperature": -0.15,
    "saturation": -0.2,
    "highlights": -0.3,
    "fade": 0.08,
    "shadowTint": [
      20,
      90,
      100
    ],
    "shadowTintAmount": 0.3,
    "highlightTint": [
      255,
      180,
      130
    ],
    "highlightTintAmount": 0.12,
    "vignette": 0.4
  },
  {
    "id": "film",
    "name": "Film 35mm",
    "contrast": 0.1,
    "temperature": 0.1,
    "saturation": -0.1,
    "fade": 0.12,
    "shadowTint": [
      40,
      60,
      90
    ],
    "shadowTintAmount": 0.15,
    "grain": 0.35,
    "vignette": 0.2
  },
  {
    "id": "bw",
    "name": "B&N Clásico",
    "contrast": 0.35,
    "saturation": -1,
    "highlights": -0.1,
    "shadows": 0.05,
    "grain": 0.2,
    "vignette": 0.3
  },
  {
    "id": "airy",
    "name": "Airy Bright",
    "exposure": 0.3,
    "contrast": -0.15,
    "shadows": 0.35,
    "highlights": -0.15,
    "temperature": 0.05,
    "tint": 0.05,
    "saturation": -0.1,
    "fade": 0.06
  },
  {
    "id": "cinema",
    "name": "Cinemático",
    "contrast": 0.3,
    "saturation": -0.1,
    "highlights": -0.25,
    "shadowTint": [
      0,
      80,
      110
    ],
    "shadowTintAmount": 0.35,
    "highlightTint": [
      255,
      160,
      80
    ],
    "highlightTintAmount": 0.25,
    "vignette": 0.35
  },
  {
    "id": "vintage",
    "name": "Vintage",
    "contrast": -0.05,
    "temperature": 0.3,
    "tint": 0.1,
    "saturation": -0.3,
    "fade": 0.2,
    "highlightTint": [
      255,
      220,
      170
    ],
    "highlightTintAmount": 0.2,
    "grain": 0.3,
    "vignette": 0.3
  },
  {
    "id": "vivid",
    "name": "Vivid Pop",
    "exposure": 0.05,
    "contrast": 0.3,
    "saturation": 0.45,
    "shadows": 0.1,
    "highlights": -0.1
  },
  {
    "id": "matte",
    "name": "Matte Soft",
    "contrast": -0.1,
    "saturation": -0.15,
    "fade": 0.18,
    "temperature": 0.05,
    "shadowTint": [
      60,
      50,
      80
    ],
    "shadowTintAmount": 0.12
  },
  {
    "id": "cold",
    "name": "Nordic Cold",
    "exposure": 0.05,
    "contrast": 0.1,
    "temperature": -0.45,
    "tint": -0.05,
    "saturation": -0.25,
    "highlights": -0.15,
    "shadowTint": [
      40,
      70,
      110
    ],
    "shadowTintAmount": 0.2,
    "vignette": 0.15
  }
];

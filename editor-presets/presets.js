/*
 * Presets del editor de fotos.
 * Se editan desde la propia página: abre editor-presets/#admin (ver ADMIN.md).
 * Formatos por preset: lr {...} (valores estilo Lightroom), lut "luts/x.cube" o ajustes sencillos.
 */
window.PRESETS = [
  {
    "id": "preset-01",
    "name": "Basketball",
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
    "name": "Golden Hour",
    "lr": {
      "Temperature": 5700,
      "Tint": 6,
      "Exposure2012": 0.45,
      "Contrast2012": 12,
      "Highlights2012": -35,
      "Shadows2012": 30,
      "Whites2012": 5,
      "Blacks2012": -8,
      "Texture": 10,
      "Clarity2012": 8,
      "Dehaze": 4,
      "Vibrance": 20,
      "Saturation": 6,
      "HSLHue": [
        0,
        6,
        10,
        -12,
        0,
        0,
        0,
        0
      ],
      "HSLSaturation": [
        0,
        8,
        -5,
        10,
        0,
        0,
        0,
        0
      ],
      "HSLLuminance": [
        6,
        10,
        6,
        8,
        0,
        0,
        0,
        0
      ],
      "WhiteBalance": "Custom"
    }
  },
  {
    "id": "preset-03",
    "name": "Stage",
    "lr": {
      "Temperature": 5900,
      "Tint": 8,
      "Exposure2012": 0.1,
      "Contrast2012": 22,
      "Highlights2012": -20,
      "Shadows2012": 10,
      "Whites2012": 10,
      "Blacks2012": 18,
      "Clarity2012": 12,
      "Dehaze": -8,
      "Vibrance": 10,
      "Saturation": -12,
      "SplitToningShadowHue": 200,
      "SplitToningShadowSaturation": 35,
      "SplitToningHighlightHue": 35,
      "SplitToningHighlightSaturation": 45,
      "SplitToningBalance": 10,
      "HSLSaturation": [
        0,
        10,
        -10,
        -30,
        -20,
        0,
        0,
        0
      ],
      "GrainAmount": 18,
      "GrainSize": 25,
      "PostCropVignetteAmount": -20,
      "PostCropVignetteMidpoint": 45,
      "PostCropVignetteFeather": 60,
      "WhiteBalance": "Custom"
    }
  },
  {
    "id": "preset-04",
    "name": "Film Noche",
    "lr": {
      "Temperature": 4900,
      "Tint": 4,
      "Exposure2012": 0.05,
      "Contrast2012": 30,
      "Highlights2012": -30,
      "Shadows2012": -15,
      "Whites2012": 15,
      "Blacks2012": -10,
      "Texture": 0,
      "Clarity2012": 0,
      "Dehaze": 10,
      "Vibrance": 15,
      "Saturation": -5,
      "ToneCurve": [
        [
          0,
          14
        ],
        [
          50,
          34
        ],
        [
          128,
          128
        ],
        [
          200,
          214
        ],
        [
          255,
          246
        ]
      ],
      "SplitToningShadowHue": 215,
      "SplitToningShadowSaturation": 25,
      "SplitToningHighlightHue": 40,
      "SplitToningHighlightSaturation": 15,
      "HSLSaturation": [
        10,
        5,
        -15,
        -10,
        0,
        10,
        0,
        0
      ],
      "GrainAmount": 55,
      "GrainSize": 40,
      "PostCropVignetteAmount": -25,
      "PostCropVignetteMidpoint": 40,
      "PostCropVignetteFeather": 70,
      "WhiteBalance": "Custom"
    }
  },
  {"id": "lut-nocturna", "name": "Visión Nocturna", "category": "LUTs JayP", "lut": "luts/nocturna.cube"},
  {"id": "lut-vintage-cocina", "name": "Vintage Cocina", "category": "LUTs JayP", "lut": "luts/vintage_cocina.cube"},
  {"id": "lut-show-omar-courts", "name": "Show Omar Courts", "category": "LUTs JayP", "lut": "luts/show_omar_courts.cube"},
  {"id": "lut-street-fighters-flash", "name": "Street Fighters Flash", "category": "LUTs JayP", "lut": "luts/street_fighters_flash.cube"}
];

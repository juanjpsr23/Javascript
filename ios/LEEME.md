# JayP para iPhone (app nativa)

La app es una "cáscara" que carga el mismo JayP de GitHub Pages. Todo lo del editor (presets, ajustes,
efectos, En vivo, entregas) **se actualiza solo**. Solo vuelves a Xcode si cambiamos algo de esta carpeta `ios/`.

Lo nativo que agrega:
- **En vivo › Automático**: vigila tu galería; cada foto que llega (p. ej. con la transferencia automática
  de la Creators' App de Sony) aparece sola en la sesión, con el RAW original si lo hay.
- **Descargar** guarda directo en Fotos.
- Ventanas de confirmar / nombre de preset, enlaces de WhatsApp, etc.

## Instalar (la primera vez, ~15 min)

1. **Xcode**: instálalo desde la App Store del Mac y ábrelo una vez (acepta e instala lo que pida).
2. **Homebrew** (si no lo tienes), en la Terminal:
   `/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"`
3. **XcodeGen**: `brew install xcodegen`
4. **Descargar el proyecto**:
   ```
   git clone -b claude/photo-editor-presets-platform-jgx7vs https://github.com/juanjpsr23/Javascript.git
   cd Javascript/ios
   xcodegen
   open JayP.xcodeproj
   ```
5. En Xcode: clic en **JayP** (arriba a la izquierda) › pestaña **Signing & Capabilities**:
   - **Team**: elige tu Apple ID (si no aparece: *Add Account…* e inicia sesión).
   - **Bundle Identifier**: cámbialo por algo único, p. ej. `com.tunombre.jayp`.
6. Conecta el iPhone por cable, desbloquéalo y toca **Confiar**. Elígelo arriba en Xcode (al lado de ▶).
7. En el iPhone: **Ajustes › Privacidad y seguridad › Modo de desarrollador** › activar (se reinicia).
8. En Xcode pulsa **▶**. La primera vez el iPhone dirá "desarrollador no confiable":
   **Ajustes › General › VPN y gestión de dispositivos** › tu Apple ID › **Confiar**. Abre JayP.

## Usarlo en el concierto
1. Cámara Sony + **Creators' App**: activa **Transferencia automática al smartphone**.
2. JayP › **En vivo** › activa **Automático** y permite el acceso a **Todas las fotos**.
3. Dispara: cada foto aparece en la sesión con la etiqueta "Nueva". Tócala → se abre en tus presets.

## Actualizar
- **Editor, presets, efectos…**: nada que hacer. Abre la app con internet.
- **Cambios en `ios/`** (te lo diré): en la Terminal
  `cd Javascript && git pull && cd ios && xcodegen` y luego **▶** en Xcode.
- Con Apple ID **gratis** la app caduca a los **7 días**: conecta el iPhone y pulsa **▶** otra vez.
  Con la cuenta de desarrollador (99 USD/año) dura 1 año y puedes usar TestFlight.

## Si algo falla
- Depurar: en el Mac, Safari › Ajustes › Avanzado › "Mostrar funciones para desarrolladores";
  con el iPhone conectado: menú **Desarrollo › (tu iPhone) › JayP** para ver la consola.
- Si una foto llega pero no se abre, copia el error de esa consola y pégamelo.

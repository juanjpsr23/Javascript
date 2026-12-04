# Panel de ajustes (solo para ti)

Abre el editor con `#admin` al final de la dirección:

**https://juanjpsr23.github.io/Javascript/editor-presets/#admin**

1. Sube una foto de prueba y elige el preset que quieres ajustar.
2. Mueve los controles (exposición, contraste, color, textura…). Ves el resultado en vivo.
   Doble clic en un control lo vuelve a cero.
3. Pulsa **Guardar para todos**. En 1–2 minutos la página pública se actualiza.
   (Si no ves el cambio, recarga la página con Ctrl+F5: el navegador a veces guarda la versión anterior.)

## La clave de GitHub (se hace una sola vez)

Para que la página pueda guardar en tu repositorio necesita una clave (token) con permiso solo sobre este repositorio:

1. Entra a https://github.com/settings/personal-access-tokens/new
2. **Token name:** `Editor de presets`
3. **Expiration:** la que prefieras (por ejemplo 1 año).
4. **Repository access:** *Only select repositories* → elige **Javascript**.
5. **Permissions → Repository permissions → Contents:** **Read and write**.
6. Pulsa **Generate token** y copia la clave (empieza por `github_pat_`).
7. En el panel, pulsa **Guardar para todos**, pega la clave y pulsa **Usar esta clave y guardar**.

La clave queda guardada **solo en tu navegador** (no se sube a ningún lado más que a GitHub).
No la compartas con nadie: quien la tenga puede modificar ese repositorio.
Si la pierdes o crees que alguien la vio, bórrala en https://github.com/settings/personal-access-tokens
y crea otra. En el panel, *Más opciones → Olvidar la clave de GitHub* la quita de ese navegador.

**Nota:** el botón de guardar funciona en tu página de GitHub Pages; dentro de Claude no puede conectarse a GitHub.

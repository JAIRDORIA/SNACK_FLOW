import { useEffect } from 'react'

/**
 * Publica el alto REAL del viewport visible en variables CSS:
 *
 *   --app-vv-height   alto en px del viewport visual (o `innerHeight` si el
 *                     navegador no soporta `visualViewport`).
 *   --app-kb-offset   alto en px del teclado virtual (0 cuando no hay teclado).
 *
 * ¿Por qué? `100vh` en iOS es el viewport GRANDE (sin barras) y `100dvh` no
 * existe en Safari < 15.4: con cualquiera de los dos un modal puede quedar más
 * alto que la pantalla y su pie (totales / botón) termina fuera de alcance,
 * porque el overlay es `fixed` y no scrollea. Además, en iOS el teclado NO
 * encoge el viewport de layout, así que el pie queda detrás del teclado.
 *
 * Con estas variables `index.css` calcula el alto de `.modal-card` y sube la
 * tarjeta lo necesario cuando el teclado está abierto, en todos los modales a
 * la vez (sin tocar cada overlay).
 *
 * Se monta una sola vez (App).
 */
const UMBRAL_TECLADO = 120 // px: por debajo de esto es la barra del navegador, no el teclado

export default function useViewportHeight() {
  useEffect(() => {
    const root = document.documentElement
    const vv = window.visualViewport

    const aplicar = () => {
      const altoLayout = window.innerHeight || 0
      const altoVisible = vv ? vv.height : altoLayout
      // Teclado = diferencia entre el alto de layout y el visible. En Android
      // el teclado redimensiona el layout (diferencia ≈ 0) y no hace falta
      // compensar; en iOS la diferencia sí es el teclado.
      const diferencia = Math.max(0, Math.round(altoLayout - altoVisible))
      const teclado = diferencia > UMBRAL_TECLADO ? diferencia : 0

      root.style.setProperty('--app-vv-height', `${Math.round(altoVisible)}px`)
      root.style.setProperty('--app-kb-offset', `${teclado}px`)
    }

    aplicar()

    // `visualViewport` avisa del teclado (resize) y del scroll del viewport
    // visual; window cubre rotación y cambios de la barra del navegador.
    vv?.addEventListener('resize', aplicar)
    vv?.addEventListener('scroll', aplicar)
    window.addEventListener('resize', aplicar)
    window.addEventListener('orientationchange', aplicar)

    return () => {
      vv?.removeEventListener('resize', aplicar)
      vv?.removeEventListener('scroll', aplicar)
      window.removeEventListener('resize', aplicar)
      window.removeEventListener('orientationchange', aplicar)
      root.style.removeProperty('--app-vv-height')
      root.style.removeProperty('--app-kb-offset')
    }
  }, [])
}

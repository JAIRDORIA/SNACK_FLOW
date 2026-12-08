import { Component } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'

/**
 * Barrera de errores de React.
 *
 * Sin una barrera, cualquier excepción durante el render (p. ej. un `Intl` /
 * `toLocaleString` que falla en un WebView viejo) desmonta TODO el árbol y deja
 * una pantalla en blanco sin explicación. Aquí se muestra un mensaje, el
 * detalle técnico y un botón para recargar.
 *
 * Ojo: no captura errores de manejadores de eventos ni promesas rechazadas
 * (`window.onerror` / `unhandledrejection` son otra cosa); cubre el caso más
 * frecuente, que es el que deja la pantalla en blanco.
 *
 * Uso: envolver la app en `main.jsx`.
 */
export default class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    // Queda en la consola del dispositivo (chrome://inspect / Safari > Desarrollar)
    // para poder diagnosticarlo sin telemetría remota.
    console.error('Error no controlado en el render:', error, info?.componentStack)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <div className="min-h-app flex items-center justify-center bg-slate-50 p-4">
        <div
          role="alert"
          aria-live="assertive"
          className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
        >
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-rose-50">
              <AlertTriangle size={22} className="text-rose-600" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h1 className="m-0 text-lg font-bold text-slate-800">Algo salió mal</h1>
              <p className="m-0 mt-1 text-sm text-slate-600">
                Esta pantalla no pudo mostrarse. Recarga la aplicación; si el
                problema sigue, envía el detalle técnico a soporte.
              </p>
            </div>
          </div>

          <details className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <summary className="cursor-pointer text-xs font-semibold text-slate-600">
              Detalle técnico
            </summary>
            <p className="m-0 mt-2 break-words font-mono text-[11px] text-slate-500">
              {String(error?.message || error)}
            </p>
          </details>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
          >
            <RotateCcw size={16} aria-hidden="true" />
            Recargar la página
          </button>
        </div>
      </div>
    )
  }
}

import { useState, useEffect, useRef } from 'react';
import { X, AlertCircle, Loader2, Check, UserRoundPlus, UserRoundPen, Search, Plus } from 'lucide-react';
import { getProductos } from '@/api/productos_api';

// Modal "Nuevo empleado" / "Editar empleado" (solo admin).
//
// Un único campo obligatorio: Nombre. Se recorta al guardar (sin espacios al
// inicio ni al final) y se limita a 100 caracteres con contador discreto.
//
// El guardado NO se hace aquí: el padre recibe `onGuardar(nombre)` y devuelve
// el resultado, de modo que un error del backend (409 nombre repetido, 400
// validación) se muestre dentro del modal sin cerrarlo.
//
// Diseño (ui-ux-pro-max): etiqueta visible, ayuda bajo el campo, foco visible,
// botón deshabilitado mientras guarda (sin dobles envíos) y objetivos táctiles
// de 44px.
const MAX_NOMBRE = 100;
// Buscador de productos: búsqueda en servidor (`q`) con debounce.
const DEBOUNCE_PRODUCTOS_MS = 300;
const LIMITE_PRODUCTOS = 20;

export default function EmpleadoFormModal({ open, empleado, onClose, onGuardar }) {
  const esEdicion = Boolean(empleado);
  // El estado se inicializa desde el prop y el padre remonta este modal con un
  // `key` distinto cada vez que lo abre. Así no hace falta un efecto que
  // sincronice el estado con los props (patrón recomendado por React para
  // "resetear estado al abrir") y se evitan renders en cascada.
  const [nombre, setNombre] = useState(empleado?.nombre || '');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  // "Productos que hace": selección precargada desde `empleado.productos`.
  // Vacío = sin asignación (en el kiosco puede registrar cualquiera).
  const [seleccionados, setSeleccionados] = useState(() =>
    Array.isArray(empleado?.productos)
      ? empleado.productos.map((p) => ({ id: Number(p.id), nombre: p.nombre }))
      : [],
  );
  const [buscarProducto, setBuscarProducto] = useState('');
  const [listaAbierta, setListaAbierta] = useState(false);
  const [opciones, setOpciones] = useState([]);
  const [buscandoProductos, setBuscandoProductos] = useState(false);
  const [errorProductos, setErrorProductos] = useState('');
  const seqProductosRef = useRef(0);

  // Pide al servidor la página 1 que coincide con lo escrito. Solo la última
  // respuesta escribe en el estado (se ignoran las de términos anteriores).
  useEffect(() => {
    if (!open || !listaAbierta) return;
    const miSeq = ++seqProductosRef.current;
    const t = setTimeout(async () => {
      setBuscandoProductos(true);
      try {
        const res = await getProductos(1, LIMITE_PRODUCTOS, buscarProducto.trim());
        if (miSeq !== seqProductosRef.current) return;
        const datos = Array.isArray(res.data?.datos) ? res.data.datos : [];
        // Solo activos: el backend rechaza ids inactivos (400).
        setOpciones(datos.filter((p) => p.activo === undefined || Boolean(Number(p.activo))));
        setErrorProductos('');
      } catch (err) {
        if (miSeq !== seqProductosRef.current) return;
        setErrorProductos(err.response?.data?.mensaje || 'No se pudieron cargar los productos');
      } finally {
        if (miSeq === seqProductosRef.current) setBuscandoProductos(false);
      }
    }, DEBOUNCE_PRODUCTOS_MS);
    return () => clearTimeout(t);
  }, [open, listaAbierta, buscarProducto]);

  const agregarProducto = (producto) => {
    const id = Number(producto.id);
    if (seleccionados.some((p) => p.id === id)) return;
    setSeleccionados([...seleccionados, { id, nombre: producto.nombre }]);
    setError('');
  };

  const quitarProducto = (id) => {
    setSeleccionados(seleccionados.filter((p) => p.id !== id));
    setError('');
  };

  const opcionesDisponibles = opciones.filter(
    (p) => !seleccionados.some((s) => s.id === Number(p.id)),
  );

  // Cierre con Esc (salvo mientras guarda).
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape' && !guardando) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, guardando, onClose]);

  if (!open) return null;

  const nombreLimpio = nombre.trim();
  const puedeGuardar = nombreLimpio.length > 0 && !guardando;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!puedeGuardar) return;

    setGuardando(true);
    setError('');
    // Siempre se envía la lista (incluso []) porque el modal tiene la sección:
    // en el PUT reemplaza las asignaciones.
    const res = await onGuardar(nombreLimpio, seleccionados.map((p) => p.id));
    setGuardando(false);

    if (!res?.ok) {
      // 409 / 400 u otro: se muestra el mensaje del backend sin cerrar el modal.
      setError(res?.mensaje || 'No se pudo guardar el empleado');
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[60] p-4"
      onClick={() => !guardando && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-empleado-form"
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl w-full max-w-md shadow-2xl max-h-[92vh] overflow-y-auto"
      >
        {/* header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#1B1D2E] flex items-center justify-center shrink-0">
              {esEdicion ? (
                <UserRoundPen size={18} color="#818cf8" aria-hidden="true" />
              ) : (
                <UserRoundPlus size={18} color="#818cf8" aria-hidden="true" />
              )}
            </div>
            <div>
              <h3 id="titulo-empleado-form" className="text-base font-bold text-slate-800 m-0">
                {esEdicion ? 'Editar empleado' : 'Nuevo empleado'}
              </h3>
              <p className="text-xs text-slate-500 m-0">
                {esEdicion
                  ? 'Cambia el nombre y los productos que hace'
                  : 'Aparecerá en la pantalla de producción de la sala'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={guardando}
            aria-label="Cerrar"
            className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-100 transition-colors disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-6">
          <div>
            <label
              htmlFor="empleado-nombre"
              className="text-xs font-bold text-slate-500 uppercase tracking-wider"
            >
              Nombre <span className="text-rose-500">*</span>
            </label>
            <input
              id="empleado-nombre"
              type="text"
              value={nombre}
              onChange={(e) => {
                // Se recorta el sobrante ya al escribir y se aplica el tope.
                setNombre(e.target.value.slice(0, MAX_NOMBRE));
                setError('');
              }}
              placeholder="Ej: María López"
              maxLength={MAX_NOMBRE}
              autoFocus
              autoComplete="off"
              disabled={guardando}
              aria-invalid={Boolean(error)}
              className="w-full mt-1.5 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm outline-none text-slate-700 bg-white transition-all focus:border-indigo-400 focus:ring-3 focus:ring-indigo-50 placeholder:text-slate-400 disabled:bg-slate-50"
            />
            {/* Contador discreto: solo se nota cuando el nombre es largo. */}
            <div className="flex items-center justify-between mt-1.5 gap-3">
              <p className="text-[11px] text-slate-400 m-0">Máximo {MAX_NOMBRE} caracteres.</p>
              <span
                className={`text-[11px] tabular-nums m-0 ${
                  nombre.length >= MAX_NOMBRE ? 'text-amber-600 font-semibold' : 'text-slate-400'
                }`}
              >
                {nombre.length}/{MAX_NOMBRE}
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor="empleado-buscar-producto"
              className="text-xs font-bold text-slate-500 uppercase tracking-wider"
            >
              Productos que hace
            </label>

            {seleccionados.length > 0 ? (
              <ul className="flex flex-wrap gap-1.5 mt-1.5 m-0 p-0 list-none" aria-label="Productos asignados">
                {seleccionados.map((p) => (
                  <li
                    key={p.id}
                    className="inline-flex items-center gap-1 max-w-full rounded-full border border-indigo-200 bg-indigo-50 pl-3 pr-1 py-0.5 text-xs font-semibold text-indigo-700"
                  >
                    <span className="truncate">{p.nombre}</span>
                    <button
                      type="button"
                      onClick={() => quitarProducto(p.id)}
                      disabled={guardando}
                      aria-label={`Quitar ${p.nombre}`}
                      className="w-7 h-7 shrink-0 rounded-full flex items-center justify-center hover:bg-indigo-100 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[11px] text-slate-400 mt-1.5 m-0">
                Sin productos asignados: en producción podrá registrar cualquiera.
              </p>
            )}

            <div className="relative mt-2">
              <Search
                size={15}
                aria-hidden="true"
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <input
                id="empleado-buscar-producto"
                type="search"
                value={buscarProducto}
                onChange={(e) => {
                  setBuscarProducto(e.target.value.slice(0, 100));
                  setListaAbierta(true);
                }}
                onFocus={() => setListaAbierta(true)}
                // Enter en el buscador no debe enviar el formulario.
                onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
                placeholder="Buscar producto para agregar..."
                autoComplete="off"
                disabled={guardando}
                aria-controls="empleado-opciones-productos"
                aria-expanded={listaAbierta}
                className="w-full border border-slate-200 rounded-xl pl-10 pr-3.5 py-2.5 text-sm outline-none text-slate-700 bg-white transition-all focus:border-indigo-400 focus:ring-3 focus:ring-indigo-50 placeholder:text-slate-400 disabled:bg-slate-50"
              />
            </div>

            {listaAbierta && (
              <div
                id="empleado-opciones-productos"
                className="mt-1.5 rounded-xl border border-slate-200 bg-white max-h-48 overflow-y-auto"
                aria-busy={buscandoProductos}
              >
                {errorProductos ? (
                  <p className="text-xs text-rose-600 px-3.5 py-3 m-0">{errorProductos}</p>
                ) : buscandoProductos && opcionesDisponibles.length === 0 ? (
                  <p className="flex items-center gap-2 text-xs text-slate-400 px-3.5 py-3 m-0">
                    <Loader2 size={13} className="animate-spin" aria-hidden="true" /> Buscando...
                  </p>
                ) : opcionesDisponibles.length === 0 ? (
                  <p className="text-xs text-slate-400 px-3.5 py-3 m-0">
                    {buscarProducto.trim()
                      ? `No hay productos para “${buscarProducto.trim()}”`
                      : 'No hay más productos para agregar'}
                  </p>
                ) : (
                  <ul className={`m-0 p-0 list-none transition-opacity ${buscandoProductos ? 'opacity-60' : ''}`}>
                    {opcionesDisponibles.map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => agregarProducto(p)}
                          disabled={guardando}
                          className="w-full min-h-[40px] flex items-center justify-between gap-3 px-3.5 py-2 text-left text-sm text-slate-700 hover:bg-indigo-50 focus-visible:outline-none focus-visible:bg-indigo-50 cursor-pointer"
                        >
                          <span className="truncate">{p.nombre}</span>
                          <Plus size={14} className="shrink-0 text-indigo-500" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-3"
            >
              <AlertCircle size={16} className="text-rose-500 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-sm text-rose-700 m-0">{error}</p>
            </div>
          )}

          <div className="flex gap-3 mt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={guardando}
              className="flex-1 min-h-[44px] py-2.5 border border-slate-200 rounded-xl text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-50 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!puedeGuardar}
              className="flex-1 min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm py-2.5 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-md shadow-indigo-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 cursor-pointer"
            >
              {guardando ? (
                <>
                  <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                  Guardando...
                </>
              ) : (
                <>
                  <Check size={15} aria-hidden="true" />
                  {esEdicion ? 'Guardar cambios' : 'Crear empleado'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

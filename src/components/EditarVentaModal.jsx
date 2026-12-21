import { useEffect, useRef, useMemo, useState } from 'react'
import {
  X, Plus, Trash2, AlertCircle, Loader2, CheckCircle2, Layers
} from 'lucide-react'
import useEditarVentaStore from '@/store/useEditarVentaStore'
import useNuevaVentaStore from '@/store/useNuevaVentaStore' // para acceder a la lista de productos

export default function EditarVentaModal({ open, onClose, onVentaEditada }) {
  const {
    ventaId, corteId, corteOriginal, fechaEntrega, horaEntrega, direccionEntrega, detalle,
    cargando, cargado, error, exito,
    cargarVenta, setCorteId, setFechaEntrega, setHoraEntrega, setDireccionEntrega,
    modificarProducto, eliminarProducto,
    totalActual, guardarCambios, reset, agregarItem,
    actualizarComposicionCombo,
    valorDomicilio, valorDomicilioOriginal, domicilioPagado, productosPagado,
    setValorDomicilio, subtotalProductos,
  } = useEditarVentaStore()

  // Para el selector de productos y de cortes (el store de nueva venta ya los carga)
  const { productos, combos, cortes, cargandoDatos, cargarDatos, cargarCombos } = useNuevaVentaStore()
  const selectProductoRef = useRef(null)
  const [itemSeleccionado, setItemSeleccionado] = useState(null);
  const [cantidad, setCantidad] = useState(1)
  const [selectValue, setSelectValue] = useState('');
  // Texto del input de domicilio: se sincroniza solo al cargar la venta (o al
  // guardar), para no pisar lo que el usuario está escribiendo.
  const [valorDomicilioLocal, setValorDomicilioLocal] = useState('0')

  // ── Sub-modal de composición de combo ──
  const [compoIndex, setCompoIndex] = useState(null)      // índice de la fila que se edita
  const [compoProductos, setCompoProductos] = useState([]) // [{ producto_id, cantidad_unidades }]
  const [compoError, setCompoError] = useState('')

  const cerrarComposicion = () => {
    setCompoIndex(null)
    setCompoProductos([])
    setCompoError('')
  }

  useEffect(() => {
    if (open) {
      cargarDatos()
      cargarCombos()// para tener productos disponibles
    }
  }, [open])

  useEffect(() => {
    if (open && ventaId) {
      cargarVenta(ventaId)
    } else if (!open) {
      reset()
    }
  }, [open, ventaId])

  // Se sincroniza cuando terminó de cargar la venta (cambia el valor original)
  // o al guardar; no en cada tecla, para no reformatear lo que se escribe.
  useEffect(() => {
    setValorDomicilioLocal(valorDomicilio ? String(valorDomicilio) : '0')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ventaId, valorDomicilioOriginal])

  const domicilioNum = Number(valorDomicilio) || 0
  const errorDomicilio = domicilioNum < domicilioPagado
    ? `El domicilio no puede ser menor a lo ya pagado ($${(Number(domicilioPagado) || 0).toLocaleString('es-CO')})`
    : domicilioNum > 1000000
      ? 'El valor del domicilio no puede superar $1.000.000'
      : ''
  const subtotalActual = subtotalProductos()
  const errorProductos = subtotalActual < (Number(productosPagado) || 0)
    ? `El subtotal de productos no puede ser menor a lo ya pagado ($${(Number(productosPagado) || 0).toLocaleString('es-CO')})`
    : ''
  const hayErrorMontos = Boolean(errorDomicilio || errorProductos)

  // ── Corte de la venta ──
  // `cortes` trae solo abierto/futuro (misma fuente que Nueva Venta). Si el
  // corte de la venta no está ahí, es un corte cerrado y no se ofrece cambio.
  const corteActual = cortes.find((c) => String(c.id) === String(corteOriginal))
  const corteFuturo = cortes.find((c) => c.estado === 'futuro')
  const estadoCorte = corteActual?.estado
  const corteCerrado = corteOriginal != null && cargado && !cargandoDatos && !corteActual
  const opcionesCorte = estadoCorte === 'abierto'
    ? [corteActual, ...(corteFuturo ? [corteFuturo] : [])]
    : estadoCorte
      ? [corteActual]
      : corteCerrado
        ? [{ id: corteOriginal, etiqueta: `#${corteOriginal} - cerrado` }]
        : []
  const puedeCambiarCorte = estadoCorte === 'abierto' && Boolean(corteFuturo)
  const ayudaCorte = !cargado || cargandoDatos
    ? ''
    : estadoCorte === 'futuro'
      ? 'La venta ya está en el próximo corte; no se puede devolver al corte abierto.'
      : estadoCorte === 'abierto'
        ? (corteFuturo
          ? 'Puedes mover la venta del corte abierto al próximo corte.'
          : 'No hay un próximo corte disponible.')
        : corteCerrado
          ? 'La venta pertenece a un corte cerrado; no se puede cambiar de corte.'
          : ''

  const handleAgregarProducto = (item) => {
  if (!item) return;

  const cantidadFinal = cantidad || 1;
  const precioUnitario = parseFloat(item.precio_venta || item.precio);

  agregarItem({
    tipo: item.tipo,  // ¡Esto ahora es correcto!
    producto_id: item.tipo === 'producto' ? item.id : null,
    combo_id: item.tipo === 'combo' ? item.id : null,
    nombre_producto: item.nombre,
    cantidad: cantidadFinal,
    precio_unitario: precioUnitario,
  });

  // Limpiar selección
  setCantidad(1);
  setItemSeleccionado(null);
  if (selectProductoRef.current) selectProductoRef.current.value = '';
};
  const handleGuardar = async () => {
    const ok = await guardarCambios()
    if (ok) {
      onVentaEditada?.(ventaId)
      setTimeout(() => {
        cerrarComposicion()
        onClose()
      }, 1000)
    }
  }

  const todosLosItems = useMemo(() => {
    const prods = productos.map(p => ({ ...p, tipo: 'producto' }))
    const combs = combos.map(c => ({ ...c, tipo: 'combo', precio_venta: c.precio }))
    return [...prods, ...combs]
  }, [productos, combos])

  // ── Composición de combos ──
  // Una línea es "personalizada" cuando trae su propia composición (array).
  // Si `productos` es null/undefined es de catálogo: su composición vive en
  // el catálogo de combos y hay que resolverla por `combo_id`.
  const esComboPersonalizado = (item) => Array.isArray(item.productos)

  // composición de catálogo: combos[i].productos trae
  // { producto_id, cantidad_unidades, nombre | nombre_producto }
  const composicionDeCatalogo = (comboId) => {
    const combo = combos.find(c => c.id === comboId)
    return Array.isArray(combo?.productos) ? combo.productos : []
  }

  // Normaliza cualquier composición a [{ producto_id: Number, cantidad_unidades: Number }]
  const normalizarComposicion = (lista) =>
    (lista || [])
      .filter(p => p && p.producto_id)
      .map(p => ({
        producto_id: Number(p.producto_id),
        cantidad_unidades: Number(p.cantidad_unidades),
      }))

  const abrirComposicion = (index) => {
    const item = detalle[index]
    if (!item) return
    const base = esComboPersonalizado(item)
      ? item.productos
      : composicionDeCatalogo(item.combo_id)
    setCompoProductos(
      normalizarComposicion(base).map(p => ({ ...p })),
    )
    setCompoError('')
    setCompoIndex(index)
  }

  // Compara dos composiciones como mapa producto_id -> suma de unidades,
  // sin importar el orden ni filas repetidas.
  const composicionesEquivalentes = (a, b) => {
    const mapa = (lista) =>
      normalizarComposicion(lista).reduce((acc, p) => {
        acc[p.producto_id] = (acc[p.producto_id] || 0) + p.cantidad_unidades
        return acc
      }, {})
    const ma = mapa(a)
    const mb = mapa(b)
    const clavesA = Object.keys(ma)
    const clavesB = Object.keys(mb)
    if (clavesA.length !== clavesB.length) return false
    return clavesA.every(k => ma[k] === mb[k])
  }

  const guardarComposicion = () => {
    const item = detalle[compoIndex]
    if (!item) return

    const editada = normalizarComposicion(compoProductos)

    if (editada.length === 0 || editada.some(p => !Number.isInteger(p.cantidad_unidades) || p.cantidad_unidades < 1)) {
      setCompoError('Agrega al menos un producto con cantidad de unidades entera mayor o igual a 1.')
      return
    }

    // Combo de catálogo que no se modificó: se queda como catálogo.
    if (!esComboPersonalizado(item)) {
      const catalogo = composicionDeCatalogo(item.combo_id)
      if (composicionesEquivalentes(editada, catalogo)) {
        actualizarComposicionCombo(compoIndex, null)
        cerrarComposicion()
        return
      }
    }

    // Se modificó (o ya era personalizado): pasa a personalizado con combo_id = null.
    actualizarComposicionCombo(compoIndex, editada)
    cerrarComposicion()
  }

  const itemEnComposicion = compoIndex !== null ? detalle[compoIndex] : null

  // Cierra el modal principal limpiando también el sub-modal de composición,
  // para que no queden restos entre una venta y otra.
  const cerrarTodo = () => {
    cerrarComposicion()
    reset()
    onClose()
  }

  if (!open) return null

  return (
    <>
      <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl w-full max-w-3xl shadow-2xl modal-card">

        {/* Header */}
        <div className="flex items-center justify-between shrink-0 border-b border-slate-100 bg-indigo-50 py-4 px-6">
          <h2 className="text-lg font-bold text-slate-800">
            Editar Venta #{String(ventaId).padStart(3, '0')}
          </h2>
          <button
            onClick={cerrarTodo}
            className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-slate-200 transition-colors"
          >
            <X size={20} color="#64748b" />
          </button>
        </div>

        <div className="modal-body flex flex-col gap-6 p-6">

          {/* Sección Fecha de entrega */}
          <div>
            <h3 className="text-sm font-semibold text-slate-600 mb-3">Datos generales</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Fecha de entrega *</label>
                <input
                  type="date"
                  value={fechaEntrega}
                  onChange={e => setFechaEntrega(e.target.value)}

                  className="w-full border border-slate-300 rounded-lg text-sm text-slate-700 focus:ring-2 focus:ring-indigo-400 p-2"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Hora de entrega</label>
                <input
                  type="time"
                  value={horaEntrega}
                  onChange={e => setHoraEntrega(e.target.value)}

                  className="w-full border border-slate-300 rounded-lg text-sm text-slate-700 focus:ring-2 focus:ring-indigo-400 p-2"
                />
              </div>
              <div className="md:col-span-2">
                <label htmlFor="direccion-entrega-editar" className="block text-xs text-slate-500 mb-1">
                  Dirección de entrega
                </label>
                <input
                  id="direccion-entrega-editar"
                  type="text"
                  maxLength={255}
                  autoComplete="street-address"
                  value={direccionEntrega}
                  onChange={e => setDireccionEntrega(e.target.value)}
                  aria-describedby="direccion-entrega-help"
                  className="w-full border border-slate-300 rounded-lg text-sm text-slate-700 focus:ring-2 focus:ring-indigo-400 p-2"
                />
                <p id="direccion-entrega-help" className="text-xs text-slate-400 mt-1">
                  Dirección para este pedido. Si la dejas vacía, cocina usará la dirección registrada del cliente.
                </p>
              </div>
              <div>
                <label htmlFor="valor-domicilio-editar" className="block text-xs text-slate-500 mb-1">
                  Valor del domicilio
                </label>
                <input
                  id="valor-domicilio-editar"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="1000000"
                  step="0.01"
                  placeholder="0"
                  value={valorDomicilioLocal}
                  onChange={(e) => {
                    const raw = e.target.value
                    setValorDomicilioLocal(raw)
                    setValorDomicilio(parseFloat(raw) || 0)
                  }}
                  onBlur={() => {
                    const numero = Math.min(
                      Math.max(parseFloat(valorDomicilioLocal) || 0, 0),
                      1000000,
                    )
                    const redondeado = Math.round(numero * 100) / 100
                    setValorDomicilio(redondeado)
                    setValorDomicilioLocal(String(redondeado))
                  }}
                  aria-invalid={Boolean(errorDomicilio)}
                  aria-describedby={errorDomicilio ? 'valor-domicilio-error' : 'valor-domicilio-help'}
                  className={`w-full border rounded-lg text-sm text-slate-700 focus:ring-2 focus:ring-indigo-400 p-2 ${
                    errorDomicilio ? 'border-rose-300 bg-rose-50/40' : 'border-slate-300'
                  }`}
                />
                {errorDomicilio ? (
                  <p id="valor-domicilio-error" role="alert" className="text-xs text-rose-600 mt-1">
                    {errorDomicilio}
                  </p>
                ) : (
                  <p id="valor-domicilio-help" className="text-xs text-slate-400 mt-1">
                    {domicilioPagado > 0
                      ? `Mínimo permitido: $${(Number(domicilioPagado) || 0).toLocaleString('es-CO')} (ya pagado).`
                      : 'Se suma al total y se cobra aparte de los productos.'}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="corte-editar" className="block text-xs text-slate-500 mb-1">
                  Corte *
                </label>
                <select
                  id="corte-editar"
                  value={corteId}
                  onChange={(e) => setCorteId(e.target.value)}
                  disabled={!puedeCambiarCorte || cargando || !cargado || cargandoDatos}
                  aria-describedby={ayudaCorte ? 'corte-editar-help' : undefined}
                  className="w-full border border-slate-300 rounded-lg text-sm text-slate-700 focus:ring-2 focus:ring-indigo-400 p-2 disabled:bg-slate-50 disabled:text-slate-500"
                >
                  {opcionesCorte.length === 0 ? (
                    <option value={corteId}>{cargado && !cargandoDatos ? 'Sin corte' : 'Cargando corte...'}</option>
                  ) : (
                    opcionesCorte.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.etiqueta || `${c.numero} - ${c.estado}`}
                      </option>
                    ))
                  )}
                </select>
                {ayudaCorte && (
                  <p id="corte-editar-help" className="text-xs text-slate-400 mt-1">
                    {ayudaCorte}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Sección Productos */}
          <div>
            <h3 className="text-sm font-semibold text-slate-600 mb-3">Productos</h3>

            {/* Agregar nuevo producto */}
            {/* Agregar nuevo producto */}
            <div className="flex flex-wrap items-end gap-2 mb-3">
              <div className="flex-1 min-w-[160px]">
                <label className="block text-xs text-slate-500 mb-1">Producto</label>
                <select
                  ref={selectProductoRef}
                  onChange={(e) => {
                    const value = e.target.value;
                    // Buscamos el item completo usando el string compuesto tipo-id
                    const item = todosLosItems.find(i => `${i.tipo}-${i.id}` === value);
                    setItemSeleccionado(item);
                  }}

                  className="w-full border border-slate-300 rounded-lg text-sm text-slate-700 focus:ring-2 focus:ring-indigo-400 p-2">
                  <option value="">Seleccionar producto o combo...</option>
                  {todosLosItems.map(item => (
                    <option key={`${item.tipo}-${item.id}`} value={`${item.tipo}-${item.id}`}>
                      {item.nombre} ({item.tipo === 'combo' ? 'Combo' : 'Producto'})
                    </option>
                  ))}
                </select>
              </div>
              <button
                onClick={() => handleAgregarProducto(itemSeleccionado)}
                disabled={!itemSeleccionado}

                className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium transition-colors py-2 px-4"
              >
                <Plus size={16} /> Agregar
              </button>
            </div>

            {/* Tabla editable */}
            {detalle.length > 0 ? (
              <div className="border border-slate-300 rounded-xl overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="text-left text-slate-500 py-2 px-4">Producto</th>
                      <th className="text-center text-slate-500 py-2 px-4">Cantidad</th>
                      <th className="text-right text-slate-500 py-2 px-4">Precio unit.</th>
                      <th className="text-right text-slate-500 py-2 px-4">Subtotal</th>
                      <th className="py-2 px-4"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {detalle.map((item, i) => (
                      <tr key={i} className="border-t border-slate-100 hover:bg-indigo-50/30">
                        <td className="text-slate-700 py-2 px-4">
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={item.nombre_producto}
                              onChange={e => modificarProducto(i, 'nombre_producto', e.target.value)}
                              className="w-full border-none bg-transparent focus:outline-none"
                            />
                            {item.tipo === 'combo' && (
                              <span
                                className={`shrink-0 inline-flex items-center text-[10px] rounded-full font-medium border py-0.5 px-2 ${esComboPersonalizado(item)
                                  ? 'bg-indigo-50 text-indigo-600 border-indigo-200'
                                  : 'bg-slate-50 text-slate-500 border-slate-200'
                                  }`}
                              >
                                {esComboPersonalizado(item) ? 'Personalizado' : 'Catálogo'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="text-center py-2 px-4">
                          <input
                            type="number"
                            min="1"
                            value={item.cantidad}
                            onChange={e => modificarProducto(i, 'cantidad', Number(e.target.value))}

                            className="w-16 text-center border border-slate-300 rounded text-slate-600 p-1"
                          />
                        </td>
                        <td className="text-right py-2 px-4">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.precio_unitario}
                            onChange={e => modificarProducto(i, 'precio_unitario', parseFloat(e.target.value) || 0)}

                            className="w-24 text-right border border-slate-300 rounded text-slate-600 p-1"
                          />
                        </td>
                        <td className="text-right text-slate-700 font-medium py-2 px-4">
                          ${(item.cantidad * item.precio_unitario).toLocaleString('es-CO')}
                        </td>
                        <td className="text-center py-2 px-4">
                          <div className="flex items-center justify-center gap-1">
                            {item.tipo === 'combo' && (
                              <button
                                type="button"
                                title="Ver / editar composición"
                                onClick={() => abrirComposicion(i)}
                                className="text-slate-500 hover:bg-slate-100 p-1 rounded"
                              >
                                <Layers size={14} />
                              </button>
                            )}
                            <button className="p-1" onClick={() => eliminarProducto(i)} className="text-rose-500 hover:bg-rose-100 p-1 rounded">
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-slate-400 mt-2">No hay productos. Agrega al menos uno.</p>
            )}
          </div>

          {/* Total */}
          <div className="bg-indigo-50 rounded-xl p-4 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Subtotal productos</span>
              <span className="font-medium text-slate-700">${subtotalActual.toLocaleString('es-CO')}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Domicilio</span>
              <span className="font-medium text-slate-700">${domicilioNum.toLocaleString('es-CO')}</span>
            </div>
            <div className="flex justify-between text-sm border-t border-indigo-100 pt-1.5">
              <span className="font-semibold text-slate-700">Nuevo total</span>
              <span className="font-bold text-slate-800">${totalActual().toLocaleString('es-CO')}</span>
            </div>
            {errorProductos && (
              <p role="alert" className="text-xs text-rose-600 pt-1">
                {errorProductos}
              </p>
            )}
          </div>

          {/* Error */}
          {error && (
            <div className="flex items-center gap-2 text-sm text-rose-600 bg-rose-50 rounded-lg p-3">
              <AlertCircle size={16} /> {error}
            </div>
          )}

          {/* Éxito */}
          {exito && (
            <div className="flex items-center gap-2 text-sm text-emerald-600 bg-emerald-50 rounded-lg p-3">
              <CheckCircle2 size={16} /> Venta actualizada correctamente
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 safe-bottom border-t border-slate-300 bg-slate-50/50 flex flex-wrap justify-between items-center gap-2 pt-4 px-6">
          <span className="text-sm text-slate-500">
            {detalle.length} producto(s) · Total: ${totalActual().toLocaleString('es-CO')}
          </span>
          <div className="flex gap-2">
            <button
              onClick={cerrarTodo}
              disabled={cargando}

              className="border border-slate-300 rounded-xl text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 transition-colors py-2 px-5"
            >
              Cancelar
            </button>
            <button
              onClick={handleGuardar}
              disabled={cargando || !cargado || exito || hayErrorMontos}

              className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold shadow-md hover:shadow-lg disabled:opacity-50 transition-all py-2 px-6"
            >
              {cargando && <Loader2 size={16} className="animate-spin" />}
              {exito ? 'Guardado' : 'Guardar cambios'}
            </button>
          </div>
        </div>
      </div>
      </div>

      {/* ═══ SUB-MODAL: COMPOSICIÓN DEL COMBO ═══ */}
      {itemEnComposicion && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl modal-card">
            <div className="flex items-center justify-between gap-3 shrink-0 p-6 pb-2">
              <h3 className="text-lg font-bold text-slate-800">
                Composición de {itemEnComposicion.nombre_producto}
              </h3>
              <button
                onClick={cerrarComposicion}
                className="w-9 h-9 rounded-lg hover:bg-slate-100 flex items-center justify-center shrink-0"
                aria-label="Cerrar"
              >
                <X size={18} color="#64748b" />
              </button>
            </div>

            <div className="modal-body p-6 pt-2">
            <div className="flex items-center justify-between gap-2 mb-2">
              <p className="text-xs text-slate-500">
                Las cantidades son en <strong>unidades</strong> por combo.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCompoProductos([
                    ...compoProductos,
                    { producto_id: '', cantidad_unidades: 1 },
                  ])
                }}
                className="text-indigo-600 text-sm hover:underline"
              >
                + Agregar producto
              </button>
            </div>

            {compoProductos.length > 0 ? (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-slate-50">
                      <th className="text-left text-xs text-slate-500 uppercase py-2 px-3">Producto</th>
                      <th className="text-center text-xs text-slate-500 uppercase w-24 py-2 px-3">Unidades</th>
                      <th className="w-10 py-2 px-3"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {compoProductos.map((prod, i) => (
                      <tr key={i} className="border-t border-slate-100">
                        <td className="py-1 px-3">
                          <select
                            value={prod.producto_id || ''}
                            onChange={(e) => {
                              const nuevos = [...compoProductos]
                              nuevos[i] = { ...nuevos[i], producto_id: e.target.value ? Number(e.target.value) : '' }
                              setCompoProductos(nuevos)
                            }}
                            className="w-full border border-slate-200 rounded text-sm p-1.5"
                          >
                            <option value="">Seleccionar producto...</option>
                            {productos.map(p => (
                              <option key={p.id} value={p.id}>{p.nombre}</option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1 px-3">
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={prod.cantidad_unidades}
                            onChange={(e) => {
                              const nuevos = [...compoProductos]
                              nuevos[i] = { ...nuevos[i], cantidad_unidades: Number(e.target.value) }
                              setCompoProductos(nuevos)
                            }}
                            className="w-20 text-center border border-slate-200 rounded text-sm p-1.5"
                          />
                        </td>
                        <td className="text-center py-1 px-3">
                          <button
                            type="button"
                            title="Eliminar fila"
                            onClick={() => setCompoProductos(compoProductos.filter((_, j) => j !== i))}
                            className="text-rose-500 hover:bg-rose-100 p-1 rounded"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-slate-400">No hay productos en la composición.</p>
            )}

            {compoError && (
              <div className="flex items-center gap-2 text-sm text-rose-600 bg-rose-50 rounded-lg mt-3 p-2.5">
                <AlertCircle size={16} /> {compoError}
              </div>
            )}
            </div>

            <div className="flex gap-2 justify-end shrink-0 p-6 pt-0">
              <button
                onClick={cerrarComposicion}
                className="border border-slate-200 rounded-xl text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 py-2.5 px-4"
              >
                Cancelar
              </button>
              <button
                onClick={guardarComposicion}
                className="bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 py-2 px-4"
              >
                Guardar composición
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
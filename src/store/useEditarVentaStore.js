import { create } from 'zustand'
import axios from '@/api/axios'
import { getVentaDetalle } from '@/api/ventas_api'

// La BD guarda `fecha_entrega` en UTC, pero los inputs date/time trabajan con
// hora Colombia. Sin estas conversiones el modal mostraba la hora UTC y al
// guardar la hora elegida se guardaba como si ya fuera UTC (quedaba 5 h antes).
const BOGOTA_TZ = 'America/Bogota'

const utcABogota = (fechaUtc) => {
  const texto = String(fechaUtc || '')
  if (!texto) return { fecha: '', hora: '' }

  const fecha = new Date(texto.includes('T') ? texto : texto.replace(' ', 'T') + 'Z')
  if (Number.isNaN(fecha.getTime())) {
    const [f, h] = texto.split(' ')
    return { fecha: f || '', hora: h?.slice(0, 5) || '' }
  }

  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: BOGOTA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(fecha).reduce((acc, p) => {
    if (p.type !== 'literal') acc[p.type] = p.value
    return acc
  }, {})

  return {
    fecha: `${partes.year}-${partes.month}-${partes.day}`,
    hora: `${partes.hour}:${partes.minute}`,
  }
}

// "YYYY-MM-DD" + "HH:MM" en hora Colombia -> "YYYY-MM-DD HH:MM:SS" UTC.
// Colombia no tiene horario de verano: el offset es siempre -05:00.
const bogotaAUtc = (fecha, hora) => {
  const h = hora || '00:00'
  const local = new Date(`${fecha}T${h}:00-05:00`)
  if (Number.isNaN(local.getTime())) return `${fecha} ${h}:00`
  return local.toISOString().slice(0, 19).replace('T', ' ')
}

const useEditarVentaStore = create((set, get) => ({
  // Datos de la venta
  ventaId: null,
  // Corte de la venta: `corteOriginal` es el que devolvió GET /ventas/<id>/detalle
  // y `corteId` el seleccionado en el modal (solo abierto -> próximo corte).
  corteId: '',
  corteOriginal: null,
  fechaEntrega: '',
  horaEntrega: '',
  // Dirección propia del pedido (ventas.direccion_entrega). No es la dirección
  // registrada del cliente; null/'' significa que cocina usará la del cliente.
  direccionEntrega: '',
  detalle: [], // { tipo, producto_id, combo_id, nombre_producto, cantidad, precio_unitario, productos? }
  // Domicilio: valor actual, valor con el que se cargó (para enviarlo solo si
  // cambió) y montos ya pagados que limitan la edición.
  valorDomicilio: 0,
  valorDomicilioOriginal: 0,
  domicilioPagado: 0,
  productosPagado: 0,

  // UI
  cargando: false,
  cargado: false,
  error: null,
  exito: false,

  // Setters
  setVentaId: (id) => set({ ventaId: id }),
  setCorteId: (id) => set({ corteId: id == null ? '' : String(id) }),
  setFechaEntrega: (f) => set({ fechaEntrega: f }),
  setHoraEntrega: (h) => set({ horaEntrega: h }),
  setDireccionEntrega: (d) => set({ direccionEntrega: d ?? '' }),
  setValorDomicilio: (v) => set({ valorDomicilio: Number(v) || 0 }),

  // Cargar datos de la venta a editar
  cargarVenta: async (id) => {
    set({ cargando: true, cargado: false, error: null, exito: false, corteId: '', corteOriginal: null })
    try {
      const res = await getVentaDetalle(id)
      const data = res.data
      const { fecha, hora } = utcABogota(data.fecha_entrega)
      const valorDomicilio = Number(data.valor_domicilio) || 0
      const corteVenta = Number(data.corte_id) || null
      set({
        ventaId: id,
        corteId: corteVenta != null ? String(corteVenta) : '',
        corteOriginal: corteVenta,
        fechaEntrega: fecha,
        horaEntrega: hora,
        direccionEntrega: data.direccion_entrega ?? '',
        valorDomicilio,
        valorDomicilioOriginal: valorDomicilio,
        domicilioPagado: Number(data.domicilio_pagado) || 0,
        productosPagado: Number(data.productos_pagado) || 0,
        detalle: (data.detalle || []).map(d => ({
          tipo: d.es_combo === 1 ? 'combo' : 'producto',
          producto_id: d.es_combo === 1 ? null : d.producto_id,
          combo_id: d.es_combo === 1 ? d.combo_id : null,
          nombre_producto: d.nombre_producto,
          cantidad: d.cantidad,
          precio_unitario: d.precio_unitario,
          // FIX: antes esto se perdia por completo. Sin esto, un combo
          // personalizado que el admin no toca al editar la venta se
          // reenviaba como si nunca hubiera tenido composicion propia.
          productos: d.es_combo === 1 ? (d.combo_productos || null) : null,
        })),
        cargando: false,
        cargado: true,
      })
    } catch (err) {
      set({ error: 'Error al cargar la venta', cargando: false, cargado: false })
    }
  },

  // Modificar un producto del detalle
  modificarProducto: (index, campo, valor) => {
    set((state) => {
      const detalle = [...state.detalle]
      detalle[index] = { ...detalle[index], [campo]: valor }
      return { detalle }
    })
  },
  // Actualizar la composicion de un combo del detalle.
  // - productos = null  -> se queda como combo de catalogo (combo_id intacto).
  // - productos = array -> combo personalizado (combo_id = null).
  // Nunca deben coexistir combo_id con valor y productos.
  actualizarComposicionCombo: (index, productos) => {
    set((state) => {
      const detalle = [...state.detalle]
      const item = detalle[index]
      if (!item) return { detalle }

      const esPersonalizado = Array.isArray(productos) && productos.length > 0
      detalle[index] = {
        ...item,
        productos: esPersonalizado ? productos : null,
        combo_id: esPersonalizado ? null : item.combo_id,
      }
      return { detalle }
    })
  },
  // Agregar nuevo producto
  agregarItem: (item) => {
    set((state) => ({ detalle: [...state.detalle, item] }))
  },

  // Eliminar producto
  eliminarProducto: (index) => {
    set((state) => ({
      detalle: state.detalle.filter((_, i) => i !== index),
    }))
  },

  // Subtotal de productos (sin domicilio)
  subtotalProductos: () => {
    return get().detalle.reduce((sum, item) => sum + item.cantidad * item.precio_unitario, 0)
  },

  // Calcular nuevo total = productos + domicilio
  totalActual: () => {
    return get().subtotalProductos() + (Number(get().valorDomicilio) || 0)
  },

  // Guardar cambios
  guardarCambios: async () => {
    const {
      ventaId, corteId, corteOriginal, fechaEntrega, horaEntrega, direccionEntrega, detalle,
      valorDomicilio, valorDomicilioOriginal, domicilioPagado, productosPagado,
      cargado, cargando,
    } = get()
    if (!ventaId) return false
    // No permitir guardar antes de tener el detalle cargado: si se enviara una
    // dirección vacía sin haberla leído, se borraría la dirección del pedido.
    if (!cargado || cargando) return false

    if (!fechaEntrega) {
      set({ error: 'La fecha de entrega es requerida' })
      return false
    }
    if (!detalle.length) {
      set({ error: 'Debe haber al menos un producto' })
      return false
    }
    for (const item of detalle) {
      if (item.cantidad <= 0 || item.precio_unitario <= 0) {
        set({ error: 'Cantidad y precio deben ser mayores a 0' })
        return false
      }
      if (item.tipo === 'combo' && Array.isArray(item.productos) && item.productos.length === 0) {
        set({ error: `El combo "${item.nombre_producto}" debe tener al menos un producto en su composición` })
        return false
      }
    }

    // Domicilio: >= 0, máximo 2 decimales y tope 1.000.000. No puede bajar de
    // lo que el cliente ya pagó por el domicilio.
    const domicilioNum = Number(valorDomicilio) || 0
    if (!Number.isFinite(domicilioNum) || domicilioNum < 0 || domicilioNum > 1000000) {
      set({ error: 'El valor del domicilio debe estar entre 0 y 1.000.000' })
      return false
    }
    if (domicilioNum < (Number(domicilioPagado) || 0)) {
      set({
        error: `El domicilio no puede ser menor a lo ya pagado ($${(Number(domicilioPagado) || 0).toLocaleString('es-CO')})`,
      })
      return false
    }
    if (get().subtotalProductos() < (Number(productosPagado) || 0)) {
      set({
        error: `El subtotal de productos no puede ser menor a lo ya pagado ($${(Number(productosPagado) || 0).toLocaleString('es-CO')})`,
      })
      return false
    }

    set({ cargando: true, error: null })

    try {
      const body = {
        detalle: detalle.map(d => {
          const item = {
            tipo: d.tipo || 'producto',
            producto_id: d.tipo === 'combo' ? null : d.producto_id,
            combo_id: d.tipo === 'combo' ? d.combo_id : null,
            nombre_producto: d.nombre_producto,
            cantidad: d.cantidad,
            precio_unitario: d.precio_unitario,
          }
          // FIX: reenviar la composicion personalizada cuando exista, para
          // que actualizar_detalle_venta no la borre al reinsertar la linea.
          if (d.tipo === 'combo' && Array.isArray(d.productos) && d.productos.length > 0) {
            item.productos = d.productos
          }
          return item
        })
      }

      // Solo se envía si el usuario lo modificó; ausente = conservar el actual.
      const domicilioRedondeado = Math.round(domicilioNum * 100) / 100
      const originalRedondeado = Math.round((Number(valorDomicilioOriginal) || 0) * 100) / 100
      if (domicilioRedondeado !== originalRedondeado) {
        body.valor_domicilio = domicilioRedondeado
      }

      // La dirección del pedido se envía SIEMPRE: ausente = conservar la actual;
      // null/'' = borrarla (cocina vuelve a usar la del cliente).
      body.direccion_entrega = String(direccionEntrega || '').trim() || null

      // El backend solo mueve la venta si corte_id es distinto al actual y la
      // venta está en el corte abierto; igual al actual = no cambia el corte.
      const corteNum = Number(corteId)
      const corteEnviado = Number.isInteger(corteNum) && corteNum > 0 ? corteNum : null
      if (corteEnviado) body.corte_id = corteEnviado

      const resDetalle = await axios.put(`/ventas/${ventaId}/detalle`, body)
      const direccionGuardada = resDetalle.data?.direccion_entrega ?? ''
      const corteRespuesta = Number(resDetalle.data?.corte_id)
      const corteGuardado = Number.isInteger(corteRespuesta) && corteRespuesta > 0
        ? corteRespuesta
        : (corteEnviado ?? corteOriginal)
      // Reflejar de inmediato el valor normalizado por el backend (trim/null).
      set({
        direccionEntrega: direccionGuardada,
        corteId: corteGuardado != null ? String(corteGuardado) : '',
        corteOriginal: corteGuardado ?? null,
      })

      // El PUT /ventas/<id> del backend guarda la cadena tal cual (sin
      // convertir), así que aquí se envía ya en UTC.
      const nuevaFecha = bogotaAUtc(fechaEntrega, horaEntrega)
      await axios.put(`/ventas/${ventaId}`, { fecha_entrega: nuevaFecha })

      set({
        cargando: false,
        exito: true,
        direccionEntrega: direccionGuardada,
        valorDomicilio: domicilioRedondeado,
        valorDomicilioOriginal: domicilioRedondeado,
      })
      return true
    } catch (err) {
      const mensajeBackend = err.response?.data?.mensaje
      const status = err.response?.status
      const esErrorDeNegocio = status === 400 || status === 404
      set({
        cargando: false,
        error: esErrorDeNegocio && mensajeBackend
          ? mensajeBackend
          : 'Error al guardar los cambios',
      })
      return false
    }
  },

  // Reset
  reset: () => set({
    ventaId: null,
    corteId: '',
    corteOriginal: null,
    fechaEntrega: '',
    horaEntrega: '',
    direccionEntrega: '',
    detalle: [],
    valorDomicilio: 0,
    valorDomicilioOriginal: 0,
    domicilioPagado: 0,
    productosPagado: 0,
    cargando: false,
    cargado: false,
    error: null,
    exito: false,
  }),
}))

export default useEditarVentaStore
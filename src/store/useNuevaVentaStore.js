import { create } from 'zustand'
import api from '@/api/axios'
import { getClientes } from '@/api/clientes_api'
import { getCortes } from '@/api/cortes_api'
import { getTodosLosProductos } from '@/api/productos_api'
import { medioPagoValido, payloadMedioPago } from '@/components/MedioPagoSelector'

// Firma estable de la composición de un combo personalizado. El orden de los
// productos no importa: el mismo conjunto con las mismas unidades cuenta como
// la misma composición.
const firmaComposicion = (productos) => {
  if (!Array.isArray(productos) || productos.length === 0) return ''
  return productos
    .map((p) => `${Number(p.producto_id)}:${Number(p.cantidad_unidades)}`)
    .sort()
    .join('|')
}

// Los precios se comparan con 2 decimales para que la aritmética de punto
// flotante no impida fusionar dos líneas realmente iguales.
const precioNormalizado = (valor) => {
  const numero = Number(valor)
  return Number.isFinite(numero) ? Math.round(numero * 100) / 100 : 0
}

export const useNuevaVentaStore = create((set, get) => ({
  // Datos externos
  clientes: [],
  cortes: [],
  combos: [],
  productos: [],
  cargandoDatos: false,
  errorDatos: null,

  // Campos del formulario
  clienteId: '',
  corteId: '',
  fechaEntrega: '',
  horaEntrega: '',
  observacion: '',
  // Dirección SOLO para esta venta. No modifica la del cliente.
  direccionEntrega: '',
  // Dirección registrada del cliente seleccionado, para poder comparar y no
  // congelar una copia cuando el admin no la cambió.
  direccionClienteRegistrada: '',
  // El cliente pasa a buscar el pedido al local: sin dirección y sin domicilio.
  recogeEnLocal: false,
  detalle: [],
  //conAbono: false,
  //montoAbono: 0,
  //medioPago: 'efectivo',
  //observacionAbono: '',

  // UI
  enviando: false,
  exito: false,
  errorMsg: '',


  abonosIniciales: [],

  // Domicilio: se cobra aparte de los productos y con su propio medio de pago.
  valorDomicilio: 0,
  abonoDomicilio: {
    monto: 0,
    medio_pago: '',
    medio_pago_id: null,
    observacion: '',
  },

  setValorDomicilio: (valor) => {
    set((state) => {
      const numero = Number.isFinite(Number(valor)) ? Number(valor) : 0
      const nuevo = Math.min(Math.max(numero, 0), 1000000)
      const abonoDom = state.abonoDomicilio
      return {
        valorDomicilio: nuevo,
        abonoDomicilio: {
          ...abonoDom,
          // Si el domicilio baja por debajo de lo ya escrito, se ajusta.
          monto: Number(abonoDom.monto) > nuevo ? nuevo : abonoDom.monto,
        },
      }
    })
  },
  setAbonoDomicilioMonto: (monto) => {
    set((state) => ({
      abonoDomicilio: {
        ...state.abonoDomicilio,
        monto: Math.min(
          Math.max(Number(monto) || 0, 0),
          Number(state.valorDomicilio) || 0,
        ),
      },
    }))
  },
  cambiarMedioPagoDomicilio: (value) => {
    set((state) => {
      const medio = value?.medio_pago === 'transferencia'
        ? 'transferencia'
        : value?.medio_pago === 'efectivo'
          ? 'efectivo'
          : ''
      return {
        abonoDomicilio: {
          ...state.abonoDomicilio,
          medio_pago: medio,
          medio_pago_id: medio === 'transferencia' ? value?.medio_pago_id ?? null : null,
        },
      }
    })
  },

  agregarAbonoInicial: () => {
    set((state) => ({
      abonosIniciales: [
        ...state.abonosIniciales,
        { monto: 0, medio_pago: '', medio_pago_id: null, observacion: '' }
      ]
    }))
  },
  eliminarAbonoInicial: (index) => {
    set((state) => ({
      abonosIniciales: state.abonosIniciales.filter((_, i) => i !== index)
    }))
  },
  modificarAbonoInicial: (index, campo, valor) => {
    set((state) => {
      const nuevos = [...state.abonosIniciales]
      nuevos[index] = { ...nuevos[index], [campo]: valor }
      return { abonosIniciales: nuevos }
    })
  },
  // El selector emite { medio_pago, medio_pago_id } juntos. En efectivo el id
  // siempre queda en null. La primera fila representa el medio de pago de la
  // venta: al cambiarla se replica en el domicilio (el domicilio se puede
  // editar después de forma independiente).
  cambiarMedioPagoAbono: (index, value) => {
    set((state) => {
      const nuevos = [...state.abonosIniciales]
      if (!nuevos[index]) return {}
      const medio = value?.medio_pago === 'transferencia'
        ? 'transferencia'
        : value?.medio_pago === 'efectivo'
          ? 'efectivo'
          : ''
      const medioPagoId = medio === 'transferencia' ? value?.medio_pago_id ?? null : null
      nuevos[index] = {
        ...nuevos[index],
        medio_pago: medio,
        medio_pago_id: medioPagoId,
      }

      const esMedioDeLaVenta = index === 0
      return {
        abonosIniciales: nuevos,
        ...(esMedioDeLaVenta
          ? {
              abonoDomicilio: {
                ...state.abonoDomicilio,
                medio_pago: medio,
                medio_pago_id: medioPagoId,
              },
            }
          : {}),
      }
    })
  },
  pagarCompleto: () => {
  const subtotal = get().subtotalProductos();
  const domicilio = get().totalDomicilio();
  const abonos = get().abonosIniciales;

  // Productos: si ya hay una fila vacía (monto 0), la reutilizamos
  const indiceVacio = abonos.findIndex(
    (a) => !a.monto || Number(a.monto) === 0
  );

  if (indiceVacio !== -1) {
    const nuevos = [...abonos];
    nuevos[indiceVacio] = {
      ...nuevos[indiceVacio],
      monto: subtotal > 0 ? subtotal : nuevos[indiceVacio].monto,
    };
    set({ abonosIniciales: nuevos });
  } else {
    // Si no, creamos una nueva fila con el subtotal de productos
    set({
      abonosIniciales: [
        ...abonos,
        {
          monto: subtotal > 0 ? subtotal : 0,
          medio_pago: '',
          medio_pago_id: null,
          observacion: '',
        },
      ],
    });
  }

  // Domicilio: su propio bloque, solo si hay valor.
  if (domicilio > 0) {
    set((state) => ({
      abonoDomicilio: { ...state.abonoDomicilio, monto: domicilio },
    }));
  }
},
  // Cálculos (getters)
  subtotalProductos: () => {
    const { detalle } = get()
    return detalle.reduce((acc, item) => acc + item.cantidad * item.precio_unitario, 0)
  },
  totalDomicilio: () =>
    get().recogeEnLocal ? 0 : Number(get().valorDomicilio) || 0,
  totalAbonadoProductos: () => {
    return get().abonosIniciales.reduce((sum, a) => sum + (Number(a.monto) || 0), 0)
  },
  totalAbonadoDomicilio: () =>
    get().recogeEnLocal ? 0 : Number(get().abonoDomicilio.monto) || 0,
  totalAbonado: () => {
    return get().totalAbonadoProductos() + get().totalAbonadoDomicilio()
  },
  totalVenta: () => {
    return get().subtotalProductos() + get().totalDomicilio()
  },

  caso: () => {
    const total = get().totalVenta()
    const abonado = get().totalAbonado()
    if (abonado === 0) return 'sin_abono'
    if (abonado >= total) return 'pago_completo'
    return 'abono_parcial'
  },

  saldoPendiente: () => {
    const total = get().totalVenta()
    const abonado = get().totalAbonado()
    return Math.max(0, total - abonado)
  },

  // Acciones para datos externos
  cargarDatos: async () => {

    set({ cargandoDatos: true, errorDatos: null })
    try {
      const [clientesRes, cortesRes, productosData] = await Promise.all([
        getClientes(),
        getCortes(),
        // El backend limita a 200 por página: se recorren todas las páginas
        // para que el buscador y la composición de combos tengan el catálogo.
        getTodosLosProductos(),
      ])

      // Extraer el array de clientes desde la propiedad 'items'
      const clientesData = clientesRes.data?.items || []
      // Para cortes asumimos que viene con 'datos', si no, ajusta
      const cortesTodos = cortesRes.data?.datos || []
      const cortesFiltrados = cortesTodos.filter(c => c.estado === 'abierto' || c.estado === 'futuro')
      const corteAbierto = cortesFiltrados.find(c => c.estado === 'abierto')

      set({
        clientes: clientesData,
        cortes: cortesFiltrados,
        productos: productosData,
        corteId: corteAbierto?.id || '',
        cargandoDatos: false,
      })
    } catch (err) {
      console.error('Error al cargar datos', err)
      set({ errorDatos: 'No se pudieron cargar clientes/cortes/productos', cargandoDatos: false })
    }
  },
  cargarCombos: async () => {
    try {
      // Los modales mezclan combos y productos y buscan localmente: necesitan
      // el catálogo completo, así que se recorren todas las páginas.
      const MAX_PAGINAS = 100; // tope de seguridad ante una respuesta inesperada
      let combosData = [];
      for (let page = 1; page <= MAX_PAGINAS; page++) {
        const res = await api.get('/combos/', { params: { page, per_page: 200 } });
        const data = res.data;
        if (Array.isArray(data)) {
          combosData = data;
          break;
        }
        combosData = combosData.concat(data.items || data.datos || []);
        const totalPaginas = Number(data.total_paginas) || 1;
        if (page >= totalPaginas) break;
      }
      set({ combos: combosData });
    } catch (err) {
      console.error('Error al cargar combos', err);
    }
  },

  // Setters de campos
  setClienteId: (id) => set({ clienteId: id }),
  setCorteId: (id) => set({ corteId: id }),
  setFechaEntrega: (fecha) => set({ fechaEntrega: fecha }),
  setHoraEntrega: (hora) => set({ horaEntrega: hora }),
  setObservacion: (obs) => set({ observacion: obs }),
  setErrorMsg: (msg) => set({ errorMsg: msg ?? '' }),
  setDireccionEntrega: (dir) => set({ direccionEntrega: dir ?? '' }),
  // Al cambiar de cliente se precarga la dirección registrada del nuevo cliente
  // (editable para este pedido) y se reinicia la recogida en el local.
  setDireccionCliente: (dir) =>
    set({
      direccionClienteRegistrada: dir ?? '',
      direccionEntrega: dir ?? '',
      recogeEnLocal: false,
    }),
  setRecogeEnLocal: (valor) => {
    const activo = Boolean(valor)
    if (!activo) {
      set({ recogeEnLocal: false })
      return
    }
    // Recoger en el local: sin dirección y sin domicilio (el backend exige
    // valor_domicilio = 0 cuando recoge_en_local es true).
    set({
      recogeEnLocal: true,
      valorDomicilio: 0,
      abonoDomicilio: {
        monto: 0,
        medio_pago: '',
        medio_pago_id: null,
        observacion: '',
      },
    })
  },
  //setConAbono: (val) => set({ conAbono: val }),
  //setMontoAbono: (monto) => set({ montoAbono: monto }),
  //setMedioPago: (medio) => set({ medioPago: medio }),
  //setObservacionAbono: (obs) => set({ observacionAbono: obs }),


  agregarItem: (nuevoItem) => {
    set((state) => {
      // Busca una línea que sea *exactamente* el mismo ítem. La identidad es:
      //   producto → producto_id + precio (detal y mayor son líneas distintas)
      //   combo    → combo_id + precio y, si es personalizado (combo_id null),
      //              además nombre + composición.
      // Antes todos los combos personalizados tenían combo_id null y se
      // fusionaban entre sí: el segundo (p. ej. el "mini") desaparecía y la
      // primera línea quedaba con cantidad 2 y la composición del primero.
      const index = state.detalle.findIndex((item) => {
        if (item.tipo !== nuevoItem.tipo) return false

        if (
          precioNormalizado(item.precio_unitario) !==
          precioNormalizado(nuevoItem.precio_unitario)
        ) {
          return false
        }

        if (nuevoItem.tipo === 'combo') {
          if (item.combo_id !== nuevoItem.combo_id) return false

          // Combos de catálogo: mismo combo, mismo precio y mismo nombre
          // (`` (Congelado) `` distingue la variante aunque el precio coincida).
          if (nuevoItem.combo_id !== null && nuevoItem.combo_id !== undefined) {
            return (item.nombre_producto || '') === (nuevoItem.nombre_producto || '')
          }

          // Combos personalizados: mismo nombre y misma composición.
          if ((item.nombre_producto || '') !== (nuevoItem.nombre_producto || '')) {
            return false
          }
          return firmaComposicion(item.productos) === firmaComposicion(nuevoItem.productos)
        }

        if (nuevoItem.tipo === 'producto') {
          return item.producto_id === nuevoItem.producto_id
        }

        return false
      })

      if (index !== -1) {
        // Ya existe: sumamos la cantidad y conservamos la composición.
        const nuevoDetalle = [...state.detalle]
        const actual = nuevoDetalle[index]
        const fusionado = {
          ...actual,
          cantidad: actual.cantidad + nuevoItem.cantidad,
        }
        if (nuevoItem.tipo === 'combo') {
          fusionado.productos = actual.productos ?? nuevoItem.productos ?? null
        }
        nuevoDetalle[index] = fusionado
        return { detalle: nuevoDetalle }
      }

      // No existe: se agrega como nuevo
      return { detalle: [...state.detalle, nuevoItem] }
    })
  },
  // Manejo del detalle
  agregarProducto: (productoId, nombreProducto, cantidad, precioUnitario) => {
    get().agregarItem({
      tipo: 'producto',
      producto_id: productoId,
      combo_id: null,
      nombre_producto: nombreProducto,
      cantidad: cantidad,
      precio_unitario: precioUnitario,
    });
  },
  eliminarProducto: (index) => {
    set((state) => ({ detalle: state.detalle.filter((_, i) => i !== index) }))
  },
  // Reemplaza campos de una línea ya agregada (edición de combo desde la tabla).
  actualizarItem: (index, cambios) => {
    set((state) => {
      if (!state.detalle[index]) return {}
      const nuevoDetalle = [...state.detalle]
      nuevoDetalle[index] = { ...nuevoDetalle[index], ...cambios }
      return { detalle: nuevoDetalle }
    })
  },

  // Acción de pago total
  pagarTotal: () => {
    const total = get().totalVenta()
    set({ montoAbono: total })
  },

  // Resetear formulario
  resetFormulario: () => {
    set({
      clienteId: '',
      fechaEntrega: '',
      horaEntrega: '',
      observacion: '',
      direccionEntrega: '',
      direccionClienteRegistrada: '',
      recogeEnLocal: false,
      detalle: [],
      abonosIniciales: [],
      valorDomicilio: 0,
      abonoDomicilio: {
        monto: 0,
        medio_pago: '',
        medio_pago_id: null,
        observacion: '',
      },
      enviando: false,
      exito: false,
      errorMsg: '',
    })
  },

  // Valida el formulario antes de registrar (también la usa el modal antes de
  // abrir la confirmación de dirección). Devuelve el mensaje de error o ''.
  validarVenta: () => {
    const {
      clienteId, corteId, fechaEntrega, detalle, abonosIniciales,
      direccionEntrega, recogeEnLocal, abonoDomicilio,
    } = get()
    const subtotalProductos = get().subtotalProductos()
    const valorDomicilio = get().totalDomicilio()
    const montoDomicilio = Number(abonoDomicilio.monto) || 0

    if (!clienteId || !corteId || !fechaEntrega || detalle.length === 0) {
      return 'Completa todos los campos requeridos (cliente, corte, fecha, al menos un producto).'
    }
    // Dirección obligatoria salvo que el cliente pase a buscar al local.
    if (!recogeEnLocal && !(direccionEntrega || '').trim()) {
      return 'La dirección es obligatoria (o marca que el cliente pasa a buscar el pedido al local).'
    }
    // Tope por tipo: los abonos de productos no pueden pasar el subtotal de
    // productos ni el abono de domicilio el valor del domicilio.
    if (get().totalAbonadoProductos() > subtotalProductos) {
      return 'La suma de los abonos de productos no puede superar el subtotal de productos.'
    }
    if (montoDomicilio > valorDomicilio) {
      return 'El abono de domicilio no puede superar el valor del domicilio.'
    }
    // Ningún medio de pago viene preseleccionado en el modal: si hay filas de
    // abono, hay que elegir medio antes de registrar. Luego, toda transferencia
    // con monto debe llevar su cuenta (el modal muestra el error por fila; esto
    // es la última barrera antes de enviar).
    const faltaMedioPago = abonosIniciales.some(
      (a) => !a.medio_pago
    ) || (montoDomicilio > 0 && !abonoDomicilio.medio_pago)
    if (faltaMedioPago) {
      return 'Debes seleccionar un medio de pago'
    }

    const abonoSinCuenta = abonosIniciales.some(
      (a) => Number(a.monto) > 0 && !medioPagoValido(a)
    ) || (montoDomicilio > 0 && !medioPagoValido(abonoDomicilio))
    if (abonoSinCuenta) {
      return 'Selecciona la cuenta de transferencia'
    }
    return ''
  },

  // Enviar venta
  registrarVenta: async () => {
    const { clienteId, corteId, fechaEntrega, horaEntrega, observacion, detalle,
            abonosIniciales, direccionEntrega, direccionClienteRegistrada,
            abonoDomicilio, recogeEnLocal } = get()
    const errorValidacion = get().validarVenta()
    if (errorValidacion) {
      set({ errorMsg: errorValidacion })
      return false
    }
    const subtotalProductos = get().subtotalProductos()
    const valorDomicilio = get().totalDomicilio()
    const montoDomicilio = Number(abonoDomicilio.monto) || 0
    const total = subtotalProductos + valorDomicilio
    const totalRedondeado = Math.round(total * 100) / 100

    set({ enviando: true, errorMsg: '' })

    // Formatear fecha de entrega: YYYY-MM-DD HH:MM:SS
    const horaConSegundos = horaEntrega ? `${horaEntrega}:00` : '00:00:00'
    const fechaFormateada = `${fechaEntrega} ${horaConSegundos}`

    const payload = {
      cliente_id: Number(clienteId),
      corte_id: Number(corteId),
      fecha_entrega: fechaFormateada,
      total: totalRedondeado,
      valor_domicilio: recogeEnLocal ? 0 : Math.round(valorDomicilio * 100) / 100,
      recoge_en_local: recogeEnLocal,
      observacion: observacion?.trim() || null, 
      detalle: detalle.map((d) => {
        const item = {
          tipo: d.tipo || 'producto',
          producto_id: d.tipo === 'combo' ? null : d.producto_id,
          combo_id: d.tipo === 'combo' ? d.combo_id : null,
          nombre_producto: d.nombre_producto,
          cantidad: d.cantidad,
          precio_unitario: d.precio_unitario,
        }
        // Si es combo personalizado, incluir la lista de productos
        if (d.tipo === 'combo' && d.productos && Array.isArray(d.productos)) {
          item.productos = d.productos
        }
        return item
      }),
    }

    // Agregar abonos iniciales (múltiples de productos + uno de domicilio)
    const abonosValidos = abonosIniciales.filter(a => Number(a.monto) > 0)
    const abonosPayload = abonosValidos.map(a => ({
      monto: Number(a.monto),
      observacion: a.observacion?.trim() || undefined,
      ...payloadMedioPago(a),
      es_domicilio: false,
    }))
    if (montoDomicilio > 0 && valorDomicilio > 0) {
      abonosPayload.push({
        monto: montoDomicilio,
        ...payloadMedioPago(abonoDomicilio),
        es_domicilio: true,
      })
    }
    if (abonosPayload.length > 0) {
      payload.abonos_iniciales = abonosPayload
    }

    // Dirección solo para este pedido. Si viene vacía, o es la misma que la
    // registrada del cliente (ignorando mayúsculas y espacios extra), NO se
    // envía: la cocina seguirá usando la dirección del cliente y no se
    // congela una copia en la venta.
    // Si el cliente recoge en el local no se envía dirección alguna.
    const normalizar = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, ' ')
    const dirPedido = recogeEnLocal ? '' : (direccionEntrega || '').trim()
    if (dirPedido && normalizar(dirPedido) !== normalizar(direccionClienteRegistrada)) {
      payload.direccion_entrega = dirPedido
    }

    try {
      await api.post('/ventas/', payload, { headers: { 'Content-Type': 'application/json' } })

      // Regla backend: si el cliente NO tenía dirección registrada y se envió
      // direccion_entrega, esa dirección quedó guardada también en el cliente.
      // Reflejarlo en la lista en caché para que no siga mostrándose "sin dirección".
      if (payload.direccion_entrega && !(direccionClienteRegistrada || '').trim()) {
        const idCliente = Number(clienteId)
        set({
          clientes: get().clientes.map((c) =>
            Number(c.id ?? c.ID_Cliente) === idCliente
              ? { ...c, direccion: dirPedido, Cli_Direccion: dirPedido }
              : c
          ),
          direccionClienteRegistrada: dirPedido,
        })
      }

      set({ enviando: false, exito: true })
      return true
    } catch (err) {
      console.error('Error al crear venta', err)
      set({
        enviando: false,
        errorMsg:
          err.response?.data?.error ||
          err.response?.data?.mensaje ||
          'Error al registrar venta',
      })
      return false
    }
  },
}))

export default useNuevaVentaStore
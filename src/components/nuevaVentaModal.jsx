import { useEffect, useRef, useState, useMemo } from "react";
import {
  X,
  Plus,
  Trash2,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Info,
  Pencil,
  Minus,
  MapPin,
  Store,
} from "lucide-react";
import useNuevaVentaStore from "@/store/useNuevaVentaStore";
import useBalanceStore from "@/store/useBalanceStore";
import { formatearFechaColombia } from "@/utils/formatearFecha";
import { getClientes } from "@/api/clientes_api";
import CrearClienteModal from "@/components/CrearClienteModal";
import MedioPagoSelector, { medioPagoValido } from "@/components/MedioPagoSelector";

export default function NuevaVentaModal({ open, onClose, onVentaCreada }) {
  const {
    clientes,
    cortes,
    productos,
    clienteId,
    corteId,
    fechaEntrega,
    horaEntrega,
    observacion,
    setObservacion,
    detalle,
    enviando,
    exito,
    errorMsg,
    cargandoDatos,
    errorDatos,
    cargarDatos,
    setClienteId,
    setCorteId,
    setFechaEntrega,
    setHoraEntrega,
    agregarProducto,
    eliminarProducto,
    pagarTotal,
    resetFormulario,
    registrarVenta,
    totalVenta,
    caso,
    saldoPendiente,
    cargarCombos,
    combos,
    agregarItem,
    actualizarItem,
    abonosIniciales,
    agregarAbonoInicial,
    eliminarAbonoInicial,
    modificarAbonoInicial,
    cambiarMedioPagoAbono,
    totalAbonado,
    pagarCompleto,
    subtotalProductos,
    totalDomicilio,
    abonoDomicilio,
    setValorDomicilio,
    setAbonoDomicilioMonto,
    cambiarMedioPagoDomicilio,
    totalAbonadoDomicilio,
    direccionEntrega,
    direccionClienteRegistrada,
    setDireccionEntrega,
    setDireccionCliente,
    recogeEnLocal,
    setRecogeEnLocal,
    validarVenta,
    setErrorMsg,
  } = useNuevaVentaStore();
  const { balance, fetchBalance } = useBalanceStore();
  const [clienteNombre, setClienteNombre] = useState('')
  const [clienteIdentificacion, setClienteIdentificacion] = useState('')
  // Confirmación de dirección (o recogida en el local) antes de registrar.
  const [confirmarDireccionOpen, setConfirmarDireccionOpen] = useState(false)
  // Errores por fila de abono (índice → mensaje). Se pasan al selector.
  const [erroresAbonos, setErroresAbonos] = useState([])
  // Domicilio: se maneja aparte del abono de productos.
  const [valorDomicilioLocal, setValorDomicilioLocal] = useState("")
  const [montoDomicilioLocal, setMontoDomicilioLocal] = useState("")
  const [errorDomicilio, setErrorDomicilio] = useState("")

  const selectProductoRef = useRef(null);
  const [textoBusqueda, setTextoBusqueda] = useState("");
  const [itemsFiltrados, setItemsFiltrados] = useState([]);
  const [itemSeleccionado, setItemSeleccionado] = useState(null);
  // Única fuente de verdad para la cantidad a agregar. Se lee del input en el
  // momento de agregar (en iPhone el `onBlur` puede llegar después del tap y
  // dejaba la cantidad anterior).
  const [cantidadItemInput, setCantidadItemInput] = useState("1");
  const [textoBusquedaCliente, setTextoBusquedaCliente] = useState("");
  const [clientesFiltrados, setClientesFiltrados] = useState([]);
  const [seleccionado, setSeleccionado] = useState(false);
  const [crearClienteOpen, setCrearClienteOpen] = useState(false);
  const [mostrarInfoCombo, setMostrarInfoCombo] = useState(false);
  const [montosLocales, setMontosLocales] = useState([]);
  const [productosEditados, setProductosEditados] = useState([]);
  const [precioEditado, setPrecioEditado] = useState(0);
  // Error del sub-modal de composición (composición vacía o precio inválido).
  const [errorCombo, setErrorCombo] = useState("");
  // Edición de un combo ya agregado: índice de la línea en `detalle`
  // (null = el sub-modal está en modo "agregar") y cantidad de combos.
  const [indiceEditando, setIndiceEditando] = useState(null);
  const [cantidadComboEditada, setCantidadComboEditada] = useState("1");
  useEffect(() => {
    setMontosLocales(abonosIniciales.map((a) => a.monto?.toString() || ""));
  }, [abonosIniciales]);

  // Si el store ajusta el monto del domicilio (al bajarlo o "Pagar completo"),
  // el input local refleja el valor real.
  useEffect(() => {
    setMontoDomicilioLocal(abonoDomicilio.monto ? String(abonoDomicilio.monto) : "");
  }, [abonoDomicilio.monto]);

  const todosLosItems = useMemo(() => {
    const prods = productos.map((p) => ({
      ...p,
      tipo: "producto",
      precio_detal: p.precio_detal,
      precio_almayor: p.precio_mayor,
    }));


    const combs = combos.map((c) => ({
      ...c,
      tipo: "combo",
      precio_frito: c.precio_frito,
      precio_congelado: c.precio_congelado,
    })); // el backend usa 'precio' en GET /combos
    return [...prods, ...combs];
  }, [productos, combos]);
  // Cargar datos al abrir
  useEffect(() => {
    if (open) {
      resetFormulario();
      cargarDatos();
      cargarCombos();
      fetchBalance();
      setCrearClienteOpen(false);
      setConfirmarDireccionOpen(false);
      setErroresAbonos([]);
      setValorDomicilioLocal("");
      setMontoDomicilioLocal("");
      setErrorDomicilio("");
      setMostrarInfoCombo(false);
      setIndiceEditando(null);
      setCantidadComboEditada("1");
      setErrorCombo("");
    }
  }, [open]);

  // Lee la cantidad del input y la normaliza (entero >= 1). Devuelve el valor
  // que se debe usar al agregar, para no depender de un estado que se
  // actualizaba solo en `onBlur`.
  const leerCantidad = () => {
    const valor = parseInt(cantidadItemInput, 10);
    const cantidad = Number.isFinite(valor) && valor > 0 ? valor : 1;
    setCantidadItemInput(String(cantidad));
    return cantidad;
  };

  const reiniciarCantidad = () => setCantidadItemInput("1");

  // Precio inicial de un combo al abrir la personalización. `GET /combos/`
  // devuelve `precio_frito` y `precio_congelado` (no `precio_venta` ni
  // `precio`), por eso antes quedaba NaN y el campo salía vacío.
  const precioInicialCombo = (combo) => {
    const frito = Number(combo?.precio_frito);
    if (Number.isFinite(frito) && frito > 0) return frito;
    const congelado = Number(combo?.precio_congelado);
    if (Number.isFinite(congelado) && congelado > 0) return congelado;
    const alterno = Number(combo?.precio_venta ?? combo?.precio);
    return Number.isFinite(alterno) && alterno > 0 ? alterno : 0;
  };

  // Un combo es personalizado cuando la línea trae su propia composición
  // (`productos`); si no, es de catálogo y su composición vive en `combos`.
  const esComboPersonalizado = (item) =>
    item?.tipo === "combo" && Array.isArray(item.productos);

  const composicionDe = (item) => {
    if (!item || item.tipo !== "combo") return [];
    if (Array.isArray(item.productos)) return item.productos;
    const combo = combos.find((c) => Number(c.id) === Number(item.combo_id));
    return Array.isArray(combo?.productos) ? combo.productos : [];
  };

  const nombreDeProducto = (productoId) =>
    productos.find((p) => Number(p.id) === Number(productoId))?.nombre ||
    `Producto #${productoId}`;

  // ── Edición de un combo ya agregado ──
  // Compara composiciones como mapa producto_id -> unidades (sin importar orden).
  const composicionesEquivalentes = (a, b) => {
    const mapa = (lista) =>
      (lista || []).reduce((acc, p) => {
        if (!p?.producto_id) return acc;
        const id = Number(p.producto_id);
        acc[id] = (acc[id] || 0) + Number(p.cantidad_unidades);
        return acc;
      }, {});
    const ma = mapa(a);
    const mb = mapa(b);
    const claves = Object.keys(ma);
    return claves.length === Object.keys(mb).length && claves.every((k) => ma[k] === mb[k]);
  };

  const abrirEdicionCombo = (index) => {
    const item = detalle[index];
    if (!item || item.tipo !== "combo") return;
    setProductosEditados(
      composicionDe(item).map((p) => ({
        producto_id: Number(p.producto_id),
        nombre: p.nombre || p.nombre_producto || nombreDeProducto(p.producto_id),
        cantidad_unidades: Number(p.cantidad_unidades) || 1,
      })),
    );
    setPrecioEditado(Number(item.precio_unitario) || 0);
    setCantidadComboEditada(String(item.cantidad || 1));
    setErrorCombo("");
    setIndiceEditando(index);
    setMostrarInfoCombo(true);
  };

  // Cierra el sub-modal de combo (agregar o editar) y limpia su estado.
  const cerrarModalCombo = () => {
    setMostrarInfoCombo(false);
    setIndiceEditando(null);
    setCantidadComboEditada("1");
    setErrorCombo("");
  };

  const cambiarCantidadCombo = (delta) => {
    const actual = parseInt(cantidadComboEditada, 10);
    const base = Number.isFinite(actual) && actual > 0 ? actual : 1;
    setCantidadComboEditada(String(Math.max(1, base + delta)));
    setErrorCombo("");
  };

  const guardarEdicionCombo = () => {
    const item = detalle[indiceEditando];
    if (!item) return cerrarModalCombo();

    const composicion = productosEditados
      .filter((p) => p.producto_id)
      .map((p) => ({
        producto_id: Number(p.producto_id),
        cantidad_unidades: Number(p.cantidad_unidades),
      }));
    if (composicion.length === 0) {
      setErrorCombo("Debe seleccionar al menos un producto para el combo");
      return;
    }
    if (composicion.some((p) => !Number.isInteger(p.cantidad_unidades) || p.cantidad_unidades < 1)) {
      setErrorCombo("Las unidades de cada producto deben ser un número entero mayor a 0");
      return;
    }
    const cantidad = Number(cantidadComboEditada);
    if (!Number.isInteger(cantidad) || cantidad < 1) {
      setErrorCombo("La cantidad de combos debe ser un número entero mayor a 0");
      return;
    }
    const precio = Number(precioEditado);
    if (!Number.isFinite(precio) || precio <= 0) {
      setErrorCombo("Ingresa un precio del combo mayor a 0");
      return;
    }

    // Si la composición equivale a la del catálogo, la línea queda como
    // catálogo (combo_id, sin productos). Si no, personalizado (combo_id null
    // + productos). Nunca se envían ambos.
    const baseId = item.combo_id ?? item.combo_base_id ?? null;
    const comboBase = combos.find((c) => Number(c.id) === Number(baseId));
    const esCatalogo =
      baseId !== null &&
      Array.isArray(comboBase?.productos) &&
      composicionesEquivalentes(composicion, comboBase.productos);

    actualizarItem(indiceEditando, {
      cantidad,
      precio_unitario: Math.round(precio * 100) / 100,
      ...(esCatalogo
        ? { combo_id: baseId, productos: null }
        : { combo_id: null, productos: composicion, combo_base_id: baseId }),
    });
    cerrarModalCombo();
  };

  useEffect(() => {
    const productosFiltrados = productos
      .filter((p) =>
        p.nombre?.toLowerCase().includes(textoBusqueda.toLowerCase()),
      )
      .map((p) => ({ ...p, tipo: "producto" }));

    const combosFiltrados = combos
      .filter((c) =>
        c.nombre?.toLowerCase().includes(textoBusqueda.toLowerCase()),
      )
      .map((c) => ({ ...c, tipo: "combo" }));

    setItemsFiltrados([...productosFiltrados, ...combosFiltrados]);
  }, [textoBusqueda, productos, combos]);


  useEffect(() => {
    if (!textoBusqueda.trim()) {
      setItemsFiltrados([]);
      return;
    }
    const q = textoBusqueda.toLowerCase();
    const filtrados = todosLosItems.filter(
      (item) =>
        item.nombre?.toLowerCase().includes(q) ||
        item.Cli_identificacion?.includes(q),
    );
    setItemsFiltrados(filtrados);
  }, [textoBusqueda, todosLosItems]);

  const handleAgregarProducto = () => {
    const select = selectProductoRef.current;
    if (!select || !select.value) return;

    const prodId = Number(select.value);
    const prod = productos.find((p) => p.id === prodId);
    if (!prod) {
      console.error("Producto no encontrado con id:", prodId);
      return;
    }

    const cantidad =
      Number(document.getElementById("cantidad-producto").value) || 1;

    // Convertir precio_venta de string a número
    const precioUnitario = parseFloat(prod.precio_venta);

    agregarProducto(prod.id, prod.nombre, cantidad, precioUnitario);

    // Limpiar selección
    select.value = "";
    document.getElementById("cantidad-producto").value = "1";
  };

  // Cambia el medio de pago de una fila y limpia su error si lo tenía.
  const cambiarMedioAbono = (index, value) => {
    cambiarMedioPagoAbono(index, value);
    setErroresAbonos((prev) => {
      if (!prev[index]) return prev;
      const nuevos = [...prev];
      nuevos[index] = "";
      return nuevos;
    });
    // La fila 0 replica el medio en el domicilio; su error también deja de aplicar.
    if (index === 0) setErrorDomicilio("");
  };

  // Cambia el medio del domicilio de forma independiente al de la venta.
  const cambiarMedioDomicilio = (value) => {
    cambiarMedioPagoDomicilio(value);
    if (errorDomicilio) setErrorDomicilio("");
  };

  const agregarFilaAbono = () => {
    agregarAbonoInicial();
    setErroresAbonos([]);
  };

  const eliminarFilaAbono = (index) => {
    eliminarAbonoInicial(index);
    // Los índices cambian: se limpian los errores para no mostrarlos en otra fila.
    setErroresAbonos([]);
  };

  const handlePagarCompleto = () => {
    pagarCompleto();
    setErroresAbonos([]);
    setErrorDomicilio("");
  };

  const handleRegistrar = async () => {
    // Validación por fila: con monto se exige medio de pago y, si es
    // transferencia, su cuenta.
    const errorMedioPago = (value) => {
      if (!value?.medio_pago) return "Debes seleccionar un medio de pago";
      if (!medioPagoValido(value)) return "Selecciona la cuenta de transferencia";
      return "";
    };
    const errores = abonosIniciales.map((abono) => errorMedioPago(abono));
    const errorDom =
      Number(abonoDomicilio.monto) > 0 ? errorMedioPago(abonoDomicilio) : "";
    setErrorDomicilio(errorDom);
    if (errores.some(Boolean) || errorDom) {
      setErroresAbonos(errores);
      return;
    }
    setErroresAbonos([]);

    // Validación del store (cliente, corte, fecha, detalle, dirección
    // obligatoria salvo recogida en el local, abonos...). Si falla, el error
    // se muestra en el modal principal y no se abre la confirmación.
    const errorValidacion = validarVenta();
    if (errorValidacion) {
      setErrorMsg(errorValidacion);
      return;
    }
    setErrorMsg("");
    setConfirmarDireccionOpen(true);
  };

  // Confirmación del modal de dirección: aquí sí se registra la venta.
  const confirmarRegistro = async () => {
    const ok = await registrarVenta();
    if (ok) {
      setConfirmarDireccionOpen(false);
      onVentaCreada?.();
      setTimeout(() => {
        resetFormulario();
        onClose();
      }, 1000);
    } else {
      // Si el backend rechaza, se vuelve al formulario para mostrar el error.
      setConfirmarDireccionOpen(false);
    }
  };

  // Escape cierra solo la confirmación de dirección (no la venta en curso).
  useEffect(() => {
    if (!confirmarDireccionOpen) return;
    const onKey = (e) => {
      if (e.key === "Escape" && !enviando) setConfirmarDireccionOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmarDireccionOpen, enviando]);

  useEffect(() => {
    if (!textoBusquedaCliente.trim() || seleccionado) {
      setClientesFiltrados([]);
      return;
    }
    getClientes(1, 25, textoBusquedaCliente)
      .then(res => {
        setClientesFiltrados(res.data.items || res.data.datos || [])
      })
      .catch(() => setClientesFiltrados([]))
  }, [textoBusquedaCliente, seleccionado]);

  // Cliente recién creado desde el botón "+": se selecciona automáticamente
  // para que el usuario siga armando la venta sin salir del modal.
  const handleClienteCreado = async (clienteCreado) => {
    setCrearClienteOpen(false);

    const identificacion = clienteCreado?.Cli_identificacion || "";
    try {
      // Se re-consulta para obtener el ID_Cliente real (no se asume el shape
      // de la respuesta del POST).
      const res = await getClientes(1, 25, clienteCreado?.Cli_Nombre || "");
      const lista = res.data.items || res.data.datos || [];
      const encontrado =
        lista.find((c) => c.Cli_identificacion === identificacion) || lista[0];

      if (encontrado) {
        setClienteId(encontrado.ID_Cliente);
        setClienteNombre(encontrado.Cli_Nombre);
        setClienteIdentificacion(encontrado.Cli_identificacion || "S/N");
        setDireccionCliente(encontrado.Cli_Direccion || "");
        setTextoBusquedaCliente(
          `${encontrado.Cli_Nombre} - ${encontrado.Cli_identificacion || "S/N"}`,
        );
      } else {
        // Sin coincidencia en la búsqueda, se conserva lo capturado del form.
        setClienteNombre(clienteCreado?.Cli_Nombre || "");
        setClienteIdentificacion(identificacion || "S/N");
        setDireccionCliente(clienteCreado?.Cli_Direccion || "");
        setTextoBusquedaCliente(
          `${clienteCreado?.Cli_Nombre || ""} - ${identificacion || "S/N"}`,
        );
      }
      setSeleccionado(true);
      setClientesFiltrados([]);
    } catch {
      setClienteNombre(clienteCreado?.Cli_Nombre || "");
      setClienteIdentificacion(identificacion || "S/N");
      setDireccionCliente(clienteCreado?.Cli_Direccion || "");
      setTextoBusquedaCliente(
        `${clienteCreado?.Cli_Nombre || ""} - ${identificacion || "S/N"}`,
      );
      setSeleccionado(true);
      setClientesFiltrados([]);
    }
  };



  const fechaMinimaEntrega = balance?.fecha_inicio
    ? formatearFechaColombia(balance.fecha_inicio, false)
      .split("/")
      .reverse()
      .join("-")
    : "";

  // Atajos "Hoy" / "Mañana" en hora de Colombia, en formato YYYY-MM-DD como
  // el que entrega el <input type="date">. Mañana se suma sobre la fecha de
  // Bogotá (no sobre la del navegador) para que no falle cerca de medianoche.
  const hoyBogota = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const mananaBogota = (() => {
    const d = new Date(`${hoyBogota}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  })();
  const atajosFecha = [
    { etiqueta: "Hoy", valor: hoyBogota },
    { etiqueta: "Mañana", valor: mananaBogota },
  ];

  if (!open) return null;
  return (
    <>
    <div

      className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4"
    >
      <div className="bg-white rounded-2xl w-full max-w-3xl shadow-2xl modal-card">
        {/* Header */}
        <div

          className="flex items-center justify-between shrink-0 border-b border-slate-100 bg-indigo-50 py-4 px-9"
        >
          <h2 className="text-lg font-bold text-slate-800">Nueva Venta</h2>
          <button
            onClick={() => {
              resetFormulario();
              onClose();
            }}
            className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-slate-200 transition-colors"
          >
            <X size={20} color="#64748b" />
          </button>
        </div>

        <div

          className="modal-body flex flex-col gap-6 p-6"
        >
          {/* Error de carga */}
          {errorDatos && (
            <div

              className="flex items-center gap-2 text-sm text-rose-600 bg-rose-50 rounded-lg p-3"
            >
              <AlertCircle size={16} /> {errorDatos}
            </div>
          )}

          {/* Sección 1: Datos generales */}
          <div>
            <h3

              className="text-sm font-semibold text-slate-600 mb-3"
            >
              Datos generales
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs text-slate-500">
                    Cliente *
                  </label>

                  {/* Botón para registrar un cliente sin salir de la venta */}
                  <button
                    type="button"
                    onClick={() => setCrearClienteOpen(true)}
                    disabled={cargandoDatos}
                    title="Registrar nuevo cliente"
                    aria-label="Registrar nuevo cliente"
                    className="w-6 h-6 flex items-center justify-center rounded-md bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Plus size={14} />
                  </button>
                </div>

                <div className="relative">
                  <input
                    type="text"
                    placeholder="Buscar cliente..."
                    value={textoBusquedaCliente}
                    onChange={(e) => {
                      const valor = e.target.value
                        .replace(/[0-9]/g, "") // Elimina números
                        .slice(0, 30); // Máximo 30 caracteres
                      setTextoBusquedaCliente(valor);
                      setSeleccionado(false);
                      if (clienteId) {
                        setClienteId("");
                        // Al deseleccionar el cliente no debe quedar la
                        // dirección del pedido del cliente anterior.
                        setDireccionCliente("");
                      }
                    }}

                    className="w-full border border-slate-200 rounded-lg text-sm text-slate-700 focus:ring-2 focus:ring-indigo-400 p-2"
                    disabled={cargandoDatos}
                  />

                  {/* Resultados de búsqueda - solo uno a la vez */}
                  {textoBusquedaCliente && !seleccionado && (
                    <>
                      {clientesFiltrados.length > 0 ? (
                        <ul

                          className="absolute z-20 bg-white border border-slate-200 rounded-lg max-h-48 overflow-y-auto w-full shadow-lg mt-1"
                        >
                          {clientesFiltrados.map((c) => (
                            <li
                              key={c.ID_Cliente}
                              onClick={() => {
                                setClienteId(c.ID_Cliente);
                                setClienteNombre(c.Cli_Nombre)                         // ← nuevo
                                setClienteIdentificacion(c.Cli_identificacion || 'S/N') // ← nuevo
                                // Dirección registrada del cliente: con ella se
                                // precarga el campo y se compara antes de enviar.
                                setDireccionCliente(c.Cli_Direccion || '')
                                setTextoBusquedaCliente(
                                  `${c.Cli_Nombre} - ${c.Cli_identificacion || "S/N"}`,
                                );
                                setSeleccionado(true);
                                setClientesFiltrados([]);
                              }}

                              className="hover:bg-indigo-50 cursor-pointer text-sm py-2 px-3"
                            >
                              <span>{c.Cli_Nombre} - </span>
                              <span className="text-xs text-slate-400 ml-2">
                                {c.Cli_identificacion || "S/N"}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <div

                          className="absolute z-20 bg-white border border-slate-200 rounded-lg text-sm text-slate-400 w-full shadow-lg py-2 px-3 mt-1"
                        >
                          No se encontraron clientes
                        </div>
                      )}
                    </>
                  )}
                </div>

                {clienteId && (
                  <div className="mt-1">
                    <p className="text-xs text-indigo-600">
                      Cliente seleccionado: {clienteNombre} ({clienteIdentificacion})
                    </p>

                    <div className="mt-2 border border-slate-300 rounded-lg p-3">
                      <label
                        htmlFor="direccion-entrega-nueva"
                        className="block text-xs text-slate-500 mb-1"
                      >
                        Dirección *
                      </label>
                      <input
                        id="direccion-entrega-nueva"
                        type="text"
                        maxLength={255}
                        value={direccionEntrega}
                        onChange={(e) => setDireccionEntrega(e.target.value)}
                        placeholder="Calle 123 #45-67"
                        required={!recogeEnLocal}
                        disabled={recogeEnLocal}
                        aria-describedby="direccion-entrega-nueva-help"
                        className="w-full border border-slate-300 rounded-lg text-sm text-slate-700 focus:ring-2 focus:ring-indigo-400 p-2 disabled:bg-slate-100 disabled:text-slate-400"
                      />
                      <p id="direccion-entrega-nueva-help" className="text-xs text-slate-400 mt-1">
                        {recogeEnLocal
                          ? "No aplica: el cliente recoge en el local."
                          : direccionClienteRegistrada
                            ? "Solo aplica a este pedido. No cambia la dirección registrada del cliente."
                            : "Este cliente no tiene dirección registrada: se guardará como su dirección."}
                      </p>

                      <label className="mt-2 flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={recogeEnLocal}
                          onChange={(e) => {
                            setRecogeEnLocal(e.target.checked);
                            if (e.target.checked) {
                              // Sin domicilio: se limpian los estados locales.
                              setValorDomicilioLocal("");
                              setMontoDomicilioLocal("");
                              setErrorDomicilio("");
                            }
                          }}
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-400"
                        />
                        El cliente pasa a buscar el pedido al local
                      </label>
                    </div>

                    {!recogeEnLocal &&
                      direccionEntrega.trim() &&
                      direccionEntrega.trim().toLowerCase() !==
                        (direccionClienteRegistrada || "").trim().toLowerCase() && (
                        <span className="inline-block text-xs rounded-lg font-medium bg-amber-50 text-amber-700 border border-amber-200 mt-1 py-1 px-2.5">
                          Dirección del pedido: {direccionEntrega}
                        </span>
                      )}
                  </div>
                )}
              </div>
              <div>
                <label

                  className="block text-xs text-slate-500 mb-1"
                >
                  Corte *
                </label>
                <select
                  value={corteId}
                  onChange={(e) => setCorteId(e.target.value)}

                  className="w-full border border-slate-200 rounded-lg text-sm text-slate-700 focus:ring-2 focus:ring-indigo-400 p-2"
                  disabled={cargandoDatos}
                >
                  <option value="">Seleccionar corte...</option>
                  {cortes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.numero} - {c.estado}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="fecha-entrega"
                  className="block text-xs text-slate-500 mb-1"
                >
                  Fecha de entrega *
                </label>
                <input
                  id="fecha-entrega"
                  type="date"
                  value={fechaEntrega}
                  onChange={(e) => setFechaEntrega(e.target.value)}
                  min={fechaMinimaEntrega}
                  className="w-full border border-slate-200 rounded-lg text-sm text-slate-700 focus:ring-2 focus:ring-indigo-400 p-2"

                />
                <div className="mt-2 flex gap-2" role="group" aria-label="Atajos de fecha de entrega">
                  {atajosFecha.map(({ etiqueta, valor }) => {
                    const activo = fechaEntrega === valor;
                    // Respeta el mínimo del calendario (inicio del balance).
                    const fueraDeRango = !!fechaMinimaEntrega && valor < fechaMinimaEntrega;
                    return (
                      <button
                        key={etiqueta}
                        type="button"
                        onClick={() => setFechaEntrega(valor)}
                        disabled={fueraDeRango}
                        aria-pressed={activo}
                        className={`h-8 rounded-full border px-4 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:cursor-not-allowed disabled:opacity-40 ${
                          activo
                            ? "border-indigo-600 bg-indigo-600 text-white shadow-sm"
                            : "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                        }`}
                      >
                        {etiqueta}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <label

                  className="block text-xs text-slate-500 mb-1"
                >
                  Hora de entrega
                </label>
                <input
                  type="time"
                  value={horaEntrega}
                  onChange={(e) => setHoraEntrega(e.target.value)}

                  className="w-full border border-slate-200 rounded-lg text-sm text-slate-700 focus:ring-2 focus:ring-indigo-400 p-2"
                />
              </div>
              <div className="md:col-span-2">
                <label

                  className="block text-xs text-slate-500 mb-1"
                >
                  Observación (opcional)
                </label>
                <textarea
                  value={observacion}
                  onChange={(e) => setObservacion(e.target.value)}
                  placeholder="Ej: sin sal en las empanadas, salsa aparte..."
                  rows={2}

                  className="w-full border border-slate-200 rounded-lg text-sm text-slate-700 focus:ring-2 focus:ring-indigo-400 p-2"
                />
              </div>
            </div>
          </div>

          {/* Sección 2: Productos */}
          <div>
            <h3

              className="text-sm font-semibold text-slate-600 mb-0"
            >
              Productos
            </h3>
            <div

              className="flex flex-wrap items-end gap-2 mb-3"
            >
              <div className="relative flex-1 min-w-[200px]">
                <input
                  type="text"
                  placeholder="Buscar producto o combo..."
                  value={textoBusqueda}
                  onChange={(e) => {
                    setTextoBusqueda(e.target.value);
                    // Al escribir de nuevo se cierra el panel del ítem anterior:
                    // en iPhone el panel seguía activo y el tap terminaba
                    // agregando el producto/combo equivocado.
                    setItemSeleccionado(null);
                    reiniciarCantidad();
                  }}

                  className="w-full border border-slate-200 rounded-lg text-sm p-2"
                />
                {itemSeleccionado && (
                  <div className="mt-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-slate-600 flex-1">
                        {itemSeleccionado.nombre} ({itemSeleccionado.tipo})
                      </span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        value={cantidadItemInput}
                        onChange={(e) => setCantidadItemInput(e.target.value)}
                        onBlur={leerCantidad}

                        className="w-20 border border-slate-200 rounded-lg text-sm p-1"
                      />
                      {itemSeleccionado.tipo === "producto" ? (
                        <>
                          <button
                            onClick={() => {
                              const precio = parseFloat(
                                itemSeleccionado.precio_detal,
                              );
                              const cantidadFinal = leerCantidad()
                              agregarItem({
                                tipo: itemSeleccionado.tipo,
                                producto_id: itemSeleccionado.id,
                                combo_id: null,
                                nombre_producto: itemSeleccionado.nombre,
                                cantidad: cantidadFinal,
                                precio_unitario: precio,
                              });
                              setTextoBusqueda("");
                              setItemSeleccionado(null);
                              reiniciarCantidad();
                            }}

                            className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium py-2 px-3"
                          >
                            Al detal ($
                            {parseFloat(
                              itemSeleccionado.precio_detal,
                            ).toLocaleString("es-CO")}
                            )
                          </button>
                          <button
                            onClick={() => {
                              const precio = parseFloat(
                                itemSeleccionado.precio_mayor,
                              );
                              agregarItem({
                                tipo: itemSeleccionado.tipo,
                                producto_id: itemSeleccionado.id,
                                combo_id: null,
                                nombre_producto: itemSeleccionado.nombre,
                                cantidad: leerCantidad(),
                                precio_unitario: precio,
                              });
                              setTextoBusqueda("");
                              setItemSeleccionado(null);
                              reiniciarCantidad();
                            }}

                            className="bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-xs font-medium py-2 px-3"
                          >
                            Al mayor ($
                            {parseFloat(
                              itemSeleccionado.precio_mayor,
                            ).toLocaleString("es-CO")}
                            )
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={() => {
                              const precio = parseFloat(
                                itemSeleccionado.precio_frito,
                              );
                              agregarItem({
                                tipo: itemSeleccionado.tipo,
                                producto_id: null,
                                combo_id: itemSeleccionado.id,
                                nombre_producto: itemSeleccionado.nombre,
                                cantidad: leerCantidad(),
                                precio_unitario: precio,
                              });
                              setTextoBusqueda("");
                              setItemSeleccionado(null);
                              reiniciarCantidad();
                            }}

                            className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-medium py-2 px-3"
                          >
                            Frito ($
                            {parseFloat(
                              itemSeleccionado.precio_frito,
                            ).toLocaleString("es-CO")}
                            )
                          </button>
                          <button
                            onClick={() => {
                              const precio = parseFloat(
                                itemSeleccionado.precio_congelado,
                              );
                              agregarItem({
                                tipo: itemSeleccionado.tipo,
                                producto_id: null,
                                combo_id: itemSeleccionado.id,
                                // El backend no guarda la variante frito/congelado
                                // en venta_detalle (solo nombre_producto), así que
                                // se marca en el nombre para que cocina lo vea.
                                nombre_producto: `${itemSeleccionado.nombre} (Congelado)`,
                                cantidad: leerCantidad(),
                                precio_unitario: precio,
                              });
                              setTextoBusqueda("");
                              setItemSeleccionado(null);
                              reiniciarCantidad();
                            }}

                            className="bg-cyan-600 hover:bg-cyan-700 text-white rounded-lg text-xs font-medium py-2 px-3"
                          >
                            Congelado ($
                            {parseFloat(
                              itemSeleccionado.precio_congelado,
                            ).toLocaleString("es-CO")}
                            )
                          </button>
                        </>
                      )}
                    </div>

                    {/* Información adicional según el tipo */}
                    <div className="text-sm mt-2">
                      {itemSeleccionado.tipo === "producto" ? (
                        <p className="text-slate-600">
                          📦 Unidades por bandeja:{" "}
                          <strong>
                            {itemSeleccionado.unidades_por_bandeja ?? "N/D"}
                          </strong>
                        </p>
                      ) : (
                        <button
                          onClick={() => {
                            // `productos` siempre viene del catálogo, pero se
                            // protege por si la respuesta cambiara.
                            setProductosEditados(
                              Array.isArray(itemSeleccionado.productos)
                                ? itemSeleccionado.productos.map((p) => ({ ...p }))
                                : [],
                            );
                            setPrecioEditado(precioInicialCombo(itemSeleccionado));
                            setErrorCombo("");
                            setMostrarInfoCombo(true);
                          }}
                          className="text-indigo-600 hover:underline flex items-center gap-1"
                        >
                          <Info size={14} />
                          editar productos del combo
                        </button>
                      )}
                    </div>
                  </div>
                )}
                {textoBusqueda && itemsFiltrados.length > 0 && (
                  <ul

                    className="absolute z-20 bg-white border border-slate-200 rounded-lg max-h-48 overflow-y-auto w-full shadow-lg mt-1"
                  >
                    {itemsFiltrados.map((item) => (
                      <li
                        key={`${item.tipo}-${item.id}`}
                        onClick={() => {
                          // Al hacer clic, rellenamos el input y guardamos el item seleccionado
                          setTextoBusqueda(`${item.nombre} (${item.tipo})`);
                          setItemSeleccionado(item);
                          reiniciarCantidad(); // la cantidad no se arrastra entre ítems
                          setItemsFiltrados([]); // ocultar lista
                        }}

                        className="hover:bg-indigo-50 cursor-pointer text-sm flex justify-between items-center py-2 px-3"
                      >
                        <span>{item.nombre}</span>
                        <span

                          className="text-xs text-slate-400 bg-slate-100 rounded py-0.5 px-2"
                        >
                          {item.tipo === "combo" ? "Combo" : "Producto"}
                        </span>
                        <span className="text-xs text-slate-500">
                          {item.tipo === "producto" && (
                            <>
                              <span className="text-green-600">
                                $
                                {parseFloat(item.precio_detal).toLocaleString(
                                  "es-CO",
                                )}
                              </span>
                              <span className="mx-1 text-slate-300">|</span>
                              <span className="text-orange-600">
                                $
                                {parseFloat(item.precio_mayor).toLocaleString(
                                  "es-CO",
                                )}
                              </span>
                            </>
                          )}
                          {item.tipo === "combo" && (
                            <>
                              <span className="text-blue-600">
                                $
                                {parseFloat(item.precio_frito).toLocaleString(
                                  "es-CO",
                                )}
                              </span>
                              <span

                                className="text-slate-300 ml-1 mr-1"
                              >
                                |
                              </span>
                              <span className="text-cyan-600">
                                $
                                {parseFloat(
                                  item.precio_congelado,
                                ).toLocaleString("es-CO")}
                              </span>
                            </>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {detalle.length > 0 ? (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th

                        className="text-left text-slate-500 py-2 px-3"
                      >
                        Producto
                      </th>
                      <th

                        className="text-center text-slate-500 py-2 px-3"
                      >
                        Cant
                      </th>
                      <th

                        className="text-right text-slate-500 py-2 px-3"
                      >
                        Precio
                      </th>
                      <th

                        className="text-right text-slate-500 py-2 px-3"
                      >
                        Subtotal
                      </th>
                      <th

                        className="py-2 px-3"
                      ></th>
                    </tr>
                  </thead>
                  <tbody>
                    {detalle.map((item, i) => (
                      <tr
                        key={i}
                        className="border-t border-slate-100 hover:bg-indigo-50/30"
                      >
                        <td

                          className="text-slate-700 py-2 px-3"
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <span>{item.nombre_producto}</span>
                            {item.tipo === "combo" && (
                              <span
                                className={`text-[10px] font-semibold rounded-full border py-0.5 px-2 ${
                                  esComboPersonalizado(item)
                                    ? "text-violet-700 bg-violet-50 border-violet-200"
                                    : "text-slate-600 bg-slate-100 border-slate-200"
                                }`}
                              >
                                {esComboPersonalizado(item)
                                  ? "Personalizado"
                                  : "Catálogo"}
                              </span>
                            )}
                          </div>
                          {/* Composición: así se verifica qué lleva el combo
                              (sobre todo el personalizado) sin abrir otro modal. */}
                          {item.tipo === "combo" && composicionDe(item).length > 0 && (
                            <ul className="mt-1 space-y-0.5">
                              {composicionDe(item).map((p, idx) => (
                                <li
                                  key={`${p.producto_id}-${idx}`}
                                  className="text-xs text-slate-500"
                                >
                                  · {p.nombre || nombreDeProducto(p.producto_id)} ×{" "}
                                  {p.cantidad_unidades}
                                </li>
                              ))}
                            </ul>
                          )}
                        </td>
                        <td

                          className="text-center text-slate-600 py-2 px-3"
                        >
                          {item.cantidad}
                        </td>
                        <td

                          className="text-right text-slate-600 py-2 px-3"
                        >
                          ${item.precio_unitario.toLocaleString("es-CO")}
                        </td>
                        <td

                          className="text-right text-slate-700 font-medium py-2 px-3"
                        >
                          $
                          {(
                            item.cantidad * item.precio_unitario
                          ).toLocaleString("es-CO")}
                        </td>
                        <td

                          className="text-center py-2 px-3"
                        >
                          <div className="flex items-center justify-end gap-1.5">
                            {item.tipo === "combo" && (
                              <button
                                type="button"
                                onClick={() => abrirEdicionCombo(i)}
                                aria-label={`Editar combo ${item.nombre_producto}`}
                                title="Editar cantidad y productos del combo"
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                              >
                                <Pencil size={14} aria-hidden="true" />
                                <span className="hidden sm:inline">Editar</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => eliminarProducto(i)}
                              aria-label={`Quitar ${item.nombre_producto}`}
                              title="Quitar de la venta"
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-rose-500 transition-colors hover:bg-rose-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p

                className="text-xs text-slate-400 mt-2"
              >
                No hay productos agregados.
              </p>
            )}

            {/* Valor del domicilio: opcional, se cobra aparte de los productos.
                Si el cliente recoge en el local no aplica. */}
            {!recogeEnLocal && (
              <div className="mt-4 max-w-xs">
                <label
                  htmlFor="valor-domicilio"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Valor del domicilio
                </label>
                <input
                  id="valor-domicilio"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="1000000"
                  step="0.01"
                  placeholder="0"
                  value={valorDomicilioLocal}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setValorDomicilioLocal(raw);
                    setValorDomicilio(parseFloat(raw) || 0);
                    setErrorDomicilio("");
                  }}
                  onBlur={() => {
                    const numero = Math.min(
                      Math.max(parseFloat(valorDomicilioLocal) || 0, 0),
                      1000000,
                    );
                    const redondeado = Math.round(numero * 100) / 100;
                    setValorDomicilio(redondeado);
                    setValorDomicilioLocal(redondeado ? String(redondeado) : "");
                  }}
                  className="w-full border border-slate-200 rounded-lg text-sm text-slate-700 focus:ring-2 focus:ring-indigo-400 p-2"
                />
                <p className="text-xs text-slate-400 mt-1">
                  Opcional. Se cobra aparte y puede pagarse con otro medio.
                </p>
              </div>
            )}
          </div>

          {/* Sección 3: Abono inicial */}
          {/* Sección 3: Abonos iniciales */}
          <div>
            <div

              className="flex items-center gap-3 mb-3"
            >
              <h3 className="text-sm font-semibold text-slate-600">
                Abonos iniciales
              </h3>
              <button
                onClick={agregarFilaAbono}

                className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-xs font-medium transition-colors"
              >
                <Plus size={14} />
                Agregar abono
              </button>
              <button
                onClick={handlePagarCompleto}

                className="flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium transition-colors py-1.5 px-3"
              >
                <CheckCircle2 size={14} />
                Pagar completo
              </button>
              {abonosIniciales.length === 0 && (
                <span className="text-xs text-slate-500">
                  Sin abonos iniciales
                </span>
              )}
              {abonosIniciales.length > 0 && (
                <span className="text-xs text-slate-500">
                  {caso() === "sin_abono" && "Sin abono"}
                  {caso() === "abono_parcial" && "Abono parcial"}
                  {caso() === "pago_completo" && "Pago completo"}
                </span>
              )}
            </div>

            {abonosIniciales.map((abono, index) => (
              <div
                key={index}

                className="bg-slate-50 rounded-xl border border-slate-200 mb-2 p-3"
              >
                {/* Monto y observación en la primera línea */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label

                      className="block text-xs text-slate-500 mb-1"
                    >
                      Monto
                    </label>
                    <input
                      type="number"
                      min="0"
                      max={subtotalProductos()}
                      value={montosLocales[index] ?? ""}
                      onChange={(e) => {
                        const nuevos = [...montosLocales];
                        nuevos[index] = e.target.value;
                        setMontosLocales(nuevos);
                      }}
                      onBlur={() => {
                        const val = parseFloat(montosLocales[index]) || 0;
                        const clamped = Math.min(Math.max(val, 0), subtotalProductos());
                        modificarAbonoInicial(index, "monto", clamped);
                        // Si la fila ya no tiene monto, su error deja de aplicar.
                        if (clamped === 0) {
                          setErroresAbonos((prev) => {
                            if (!prev[index]) return prev;
                            const nuevos = [...prev];
                            nuevos[index] = "";
                            return nuevos;
                          });
                        }
                      }}

                      className="w-full border border-slate-200 rounded-lg text-sm text-slate-700 focus:ring-2 focus:ring-indigo-400 p-2"
                    />
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <label

                        className="block text-xs text-slate-500 mb-1"
                      >
                        Observación
                      </label>
                      <input
                        type="text"
                        value={abono.observacion}
                        onChange={(e) =>
                          modificarAbonoInicial(
                            index,
                            "observacion",
                            e.target.value,
                          )
                        }
                        placeholder="Opcional"

                        className="w-full border border-slate-200 rounded-lg text-sm text-slate-700 focus:ring-2 focus:ring-indigo-400 p-2"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => eliminarFilaAbono(index)}
                      aria-label="Quitar abono"
                      title="Quitar abono"

                      className="min-h-[38px] min-w-[38px] flex items-center justify-center text-rose-500 hover:bg-rose-100 rounded-lg p-2"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* Medio de pago en su propia línea */}
                <div className="mt-3">
                  <p className="block text-xs text-slate-500 m-0 mb-1">
                    Medio de pago
                  </p>
                  <MedioPagoSelector
                    value={{
                      medio_pago: abono.medio_pago,
                      medio_pago_id: abono.medio_pago_id ?? null,
                    }}
                    onChange={(value) => cambiarMedioAbono(index, value)}
                    error={erroresAbonos[index]}
                  />
                </div>
              </div>
            ))}

            {/* Domicilio: bloque de pago aparte, con su propio medio */}
            {totalDomicilio() > 0 && (
              <div className="bg-amber-50 rounded-xl border border-amber-200 mb-2 p-3">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-sm font-semibold text-slate-700">
                    Pagar domicilio
                  </h4>
                  <span className="text-xs text-slate-500">
                    Pendiente: $
                    {Math.max(
                      0,
                      totalDomicilio() - totalAbonadoDomicilio(),
                    ).toLocaleString("es-CO")}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="monto-domicilio"
                      className="block text-xs text-slate-500 mb-1"
                    >
                      Monto
                    </label>
                    <input
                      id="monto-domicilio"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      max={totalDomicilio()}
                      step="0.01"
                      value={montoDomicilioLocal}
                      onChange={(e) => {
                        setMontoDomicilioLocal(e.target.value);
                        setAbonoDomicilioMonto(parseFloat(e.target.value) || 0);
                        setErrorDomicilio("");
                      }}
                      onBlur={() => {
                        const val = Math.min(
                          Math.max(parseFloat(montoDomicilioLocal) || 0, 0),
                          totalDomicilio(),
                        );
                        const redondeado = Math.round(val * 100) / 100;
                        setAbonoDomicilioMonto(redondeado);
                        setMontoDomicilioLocal(
                          redondeado ? String(redondeado) : "",
                        );
                      }}
                      className="w-full border border-slate-200 rounded-lg text-sm text-slate-700 focus:ring-2 focus:ring-indigo-400 p-2"
                    />
                  </div>
                  <div>
                    <p className="block text-xs text-slate-500 m-0 mb-1">
                      Medio de pago
                    </p>
                    <MedioPagoSelector
                      value={{
                        medio_pago: abonoDomicilio.medio_pago,
                        medio_pago_id: abonoDomicilio.medio_pago_id ?? null,
                      }}
                      onChange={cambiarMedioDomicilio}
                      error={errorDomicilio}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Resumen */}
          <div

            className="bg-indigo-50 rounded-xl p-4"
          >
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Subtotal productos</span>
              <span className="font-medium text-slate-800">
                ${subtotalProductos().toLocaleString("es-CO")}
              </span>
            </div>
            {totalDomicilio() > 0 && (
              <div className="flex justify-between text-sm mt-1">
                <span className="text-slate-600">Domicilio</span>
                <span className="font-medium text-slate-800">
                  ${totalDomicilio().toLocaleString("es-CO")}
                </span>
              </div>
            )}
            <div className="flex justify-between text-sm mt-1 pt-1 border-t border-indigo-100">
              <span className="font-semibold text-slate-700">Total</span>
              <span className="font-bold text-slate-800">
                ${totalVenta().toLocaleString("es-CO")}
              </span>
            </div>
            <div className="flex justify-between text-sm mt-1">
              <span className="text-slate-600">Total abonado</span>
              <span className="font-medium text-emerald-600">
                ${(totalAbonado() || 0).toLocaleString("es-CO")}
              </span>
            </div>
            {saldoPendiente() > 0 && (
              <div

                className="flex justify-between text-sm mt-1"
              >
                <span className="text-slate-600">Saldo pendiente</span>
                <span className="font-medium text-amber-600">
                  ${saldoPendiente().toLocaleString("es-CO")}
                </span>
              </div>
            )}
          </div>

          {/* Error */}
          {errorMsg && (
            <div

              className="flex items-center gap-2 text-sm text-rose-600 bg-rose-50 rounded-lg p-3"
            >
              <AlertCircle size={16} /> {errorMsg}
            </div>
          )}

          {/* Éxito */}
          {exito && (
            <div

              className="flex items-center gap-2 text-sm text-emerald-600 bg-emerald-50 rounded-lg p-3"
            >
              <CheckCircle2 size={16} /> Venta registrada correctamente
            </div>
          )}
        </div>

        {/* Footer */}
        <div

          className="shrink-0 safe-bottom border-t border-slate-100 bg-slate-50/50 flex flex-wrap justify-between items-center gap-x-4 gap-y-2 pt-4 px-6"
        >
          {/* Totales también aquí: el resumen del cuerpo vive al final del área
              con scroll y en pantallas pequeñas queda fuera de vista, mientras
              que este pie siempre está visible. */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0">
            <span className="text-sm text-slate-500">
              {detalle.length > 0
                ? `${detalle.length} producto(s)`
                : "Sin productos"}
            </span>
            <span className="text-sm font-semibold text-slate-800 tabular-nums">
              Total: ${totalVenta().toLocaleString("es-CO")}
            </span>
            {saldoPendiente() > 0 ? (
              <span className="text-sm font-medium text-amber-600 tabular-nums">
                Saldo: ${saldoPendiente().toLocaleString("es-CO")}
              </span>
            ) : (
              totalVenta() > 0 && (
                <span className="text-sm font-medium text-emerald-600">
                  Pagada
                </span>
              )
            )}
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => {
                resetFormulario();
                onClose();
              }}
              disabled={enviando}

              className="border border-slate-200 rounded-xl text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 transition-colors py-1.5 px-5"
            >
              Cancelar
            </button>
            <button
              onClick={handleRegistrar}
              disabled={enviando || totalVenta() <= 0 || exito}

              className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold shadow-md hover:shadow-lg disabled:opacity-50 transition-all py-1.5 px-6"
            >
              {enviando && <Loader2 size={16} className="animate-spin" />}
              {exito
                ? "Registrada"
                : enviando
                  ? "Registrando..."
                  : "Registrar Venta"}
            </button>
          </div>
        </div>
      </div>

      {/* Confirmación de dirección (o recogida en el local) antes de registrar */}
      {confirmarDireccionOpen && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[60] p-4"
          onClick={() => !enviando && setConfirmarDireccionOpen(false)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="titulo-confirmar-direccion"
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden"
          >
            <div className="h-1 bg-gradient-to-r from-indigo-600 to-cyan-500" />

            <div className="p-5 pb-4">
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 flex-none place-items-center rounded-full bg-indigo-100 text-indigo-600">
                  {recogeEnLocal ? (
                    <Store size={20} aria-hidden="true" />
                  ) : (
                    <MapPin size={20} aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Confirmar pedido
                  </span>
                  <h2
                    id="titulo-confirmar-direccion"
                    className="text-lg font-extrabold leading-tight text-slate-800"
                  >
                    {recogeEnLocal
                      ? "Recoge en el local"
                      : "Confirma la dirección de entrega"}
                  </h2>
                </div>
              </div>

              <p className="mt-3 text-sm text-slate-600">
                Cliente:{" "}
                <strong className="font-semibold text-slate-800">
                  {clienteNombre}
                </strong>
              </p>

              {recogeEnLocal ? (
                <div className="mt-3 rounded-xl border border-cyan-200 bg-cyan-50 px-3.5 py-3 text-sm font-semibold text-cyan-800">
                  El cliente pasa a buscar el pedido al local.
                </div>
              ) : (
                <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-3">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-indigo-500">
                    Dirección de entrega
                  </span>
                  <p className="mt-1 text-base font-semibold text-indigo-900 break-words">
                    {direccionEntrega.trim()}
                  </p>
                  {direccionClienteRegistrada &&
                    direccionEntrega.trim().toLowerCase() !==
                      direccionClienteRegistrada.trim().toLowerCase() && (
                      <p className="mt-1 text-xs text-indigo-600">
                        Solo para este pedido; no cambia la dirección del cliente.
                      </p>
                    )}
                  {!direccionClienteRegistrada && (
                    <p className="mt-1 text-xs text-indigo-600">
                      Se guardará como dirección registrada del cliente.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex gap-2 px-5 pb-[18px]">
              <button
                type="button"
                disabled={enviando}
                onClick={() => setConfirmarDireccionOpen(false)}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={enviando}
                onClick={confirmarRegistro}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-600/30 hover:bg-indigo-700 disabled:cursor-progress disabled:opacity-60"
              >
                {enviando && <Loader2 size={16} className="animate-spin" />}
                {enviando ? "Registrando..." : "Confirmar y registrar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal info combo */}
      {mostrarInfoCombo && (indiceEditando !== null ? detalle[indiceEditando] : itemSeleccionado) && (
        <div

          className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4"
        >
          <div

            className="bg-white rounded-2xl w-full max-w-lg shadow-2xl modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-modal-combo"
          >
            <div

              className="flex items-center justify-between gap-3 shrink-0 p-6 pb-2"
            >
              {indiceEditando !== null ? (
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
                    Editar combo
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    <h3 id="titulo-modal-combo" className="text-lg font-bold text-slate-800 wrap-break-word">
                      {detalle[indiceEditando].nombre_producto}
                    </h3>
                    <span
                      className={`text-[10px] font-semibold rounded-full border py-0.5 px-2 ${
                        esComboPersonalizado(detalle[indiceEditando])
                          ? "text-violet-700 bg-violet-50 border-violet-200"
                          : "text-slate-600 bg-slate-100 border-slate-200"
                      }`}
                    >
                      {esComboPersonalizado(detalle[indiceEditando]) ? "Personalizado" : "Catálogo"}
                    </span>
                  </div>
                </div>
              ) : (
                <h3 id="titulo-modal-combo" className="text-lg font-bold text-slate-800">
                  Editar {itemSeleccionado.nombre}
                </h3>
              )}
              <button
                onClick={cerrarModalCombo}
                className="w-9 h-9 rounded-lg hover:bg-gray-100 flex items-center justify-center shrink-0"
                aria-label="Cerrar"
              >
                <X size={18} color="#64748b" />
              </button>
            </div>

            <div className="modal-body p-6 pt-2">
              {indiceEditando !== null && (
                <div className="mb-5 flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div>
                    <label
                      htmlFor="cantidad-combo-editada"
                      className="block text-xs font-semibold text-slate-500 uppercase mb-1.5"
                    >
                      Cantidad de combos
                    </label>
                    <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white">
                      <button
                        type="button"
                        onClick={() => cambiarCantidadCombo(-1)}
                        disabled={Number(cantidadComboEditada) <= 1}
                        aria-label="Restar un combo"
                        className="flex h-10 w-10 items-center justify-center rounded-l-lg text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                      >
                        <Minus size={16} aria-hidden="true" />
                      </button>
                      <input
                        id="cantidad-combo-editada"
                        type="number"
                        inputMode="numeric"
                        min="1"
                        step="1"
                        value={cantidadComboEditada}
                        onChange={(e) => {
                          setCantidadComboEditada(e.target.value);
                          setErrorCombo("");
                        }}
                        onBlur={() => cambiarCantidadCombo(0)}
                        className="h-10 w-16 border-x border-slate-200 text-center text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-indigo-400"
                      />
                      <button
                        type="button"
                        onClick={() => cambiarCantidadCombo(1)}
                        aria-label="Sumar un combo"
                        className="flex h-10 w-10 items-center justify-center rounded-r-lg text-slate-600 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                      >
                        <Plus size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-semibold text-slate-500 uppercase">Subtotal</p>
                    <p className="text-lg font-bold text-slate-800">
                      $
                      {(
                        (Number(cantidadComboEditada) || 0) * (Number(precioEditado) || 0)
                      ).toLocaleString("es-CO")}
                    </p>
                  </div>
                </div>
              )}
              {indiceEditando !== null && (
                <p className="mb-1 text-xs font-semibold text-slate-500 uppercase">
                  Productos del combo
                </p>
              )}
              <button
                onClick={() => {
                  setProductosEditados([
                    ...productosEditados,
                    { producto_id: "", nombre: "", cantidad_unidades: 1 },
                  ]);
                  setErrorCombo("");
                }}

                className="text-indigo-600 text-sm hover:underline"
              >
                + Agregar producto
              </button>

              {productosEditados.length > 0 ? (
                <>
                  <table

                    className="w-full text-sm border-collapse mt-2 mb-4"
                  >
                  <thead>
                    <tr className="bg-slate-50">
                      <th

                        className="text-left text-xs text-slate-500 uppercase py-2 px-3"
                      >
                        Producto
                      </th>
                      <th

                        className="text-center text-xs text-slate-500 uppercase w-24 py-2 px-3"
                      >
                        Cantidad
                      </th>
                      <th className="w-10 py-2 px-1" aria-label="Quitar"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {productosEditados.map((prod, i) => (
                      <tr key={i} className="border-t border-gray-100">
                        <td className="py-1 px-3">
                          <select
                            value={prod.producto_id || ""}
                            onChange={(e) => {
                              const nuevos = [...productosEditados];
                              const productoSeleccionado = productos.find(
                                (p) => p.id === Number(e.target.value),
                              );
                              nuevos[i] = {
                                ...nuevos[i],
                                producto_id: Number(e.target.value),
                                nombre: productoSeleccionado?.nombre || "",
                                // Opcional: actualizar el precio unitario según el producto seleccionado
                                // precio_unitario: productoSeleccionado?.precio_detal || 0,
                              };
                              setProductosEditados(nuevos);
                            }}

                            className="w-full border border-slate-200 rounded text-sm p-1.5"
                          >
                            <option value="">Seleccionar producto...</option>
                            {productos.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.nombre}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1 px-3">
                          <input
                            type="number"
                            inputMode="numeric"
                            min="1"
                            value={prod.cantidad_unidades}
                            onChange={(e) => {
                              const nuevos = [...productosEditados];
                              nuevos[i] = {
                                ...nuevos[i],
                                cantidad_unidades: Number(e.target.value),
                              };
                              setProductosEditados(nuevos);
                              setErrorCombo("");
                            }}
                            onBlur={() => {
                              // Las unidades de la composición nunca pueden ser 0.
                              const nuevas = [...productosEditados];
                              const actual = Number(nuevas[i]?.cantidad_unidades);
                              nuevas[i] = {
                                ...nuevas[i],
                                cantidad_unidades:
                                  Number.isFinite(actual) && actual > 0 ? actual : 1,
                              };
                              setProductosEditados(nuevas);
                            }}

                            className="w-20 text-center border border-slate-200 rounded text-sm p-1.5"
                          />
                        </td>
                        <td className="py-1 px-1 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              // Solo quita de la copia local del combo; el catálogo no cambia.
                              setProductosEditados(
                                productosEditados.filter((_, idx) => idx !== i),
                              );
                              setErrorCombo("");
                            }}
                            className="w-8 h-8 rounded-lg hover:bg-rose-50 flex items-center justify-center"
                            aria-label="Quitar producto del combo"
                          >
                            <X size={16} color="#e11d48" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="mb-4">
                  <label

                    className="block text-xs font-semibold text-slate-500 uppercase mb-1"
                  >
                    Precio del combo
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="0.01"
                    value={precioEditado}
                    onChange={(e) => {
                      setPrecioEditado(e.target.value === "" ? "" : Number(e.target.value));
                      setErrorCombo("");
                    }}

                    className="w-full border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-400 p-2"
                  />
                </div>
              </>
            ) : (
              <p className="text-sm text-slate-400">
                No hay productos detallados.
              </p>
            )}

            {errorCombo && (
              <p
                role="alert"
                className="flex items-center gap-2 text-sm text-rose-600 bg-rose-50 rounded-lg p-3 mb-2"
              >
                <AlertCircle size={16} /> {errorCombo}
              </p>
            )}
            </div>

            <div

              className="flex gap-2 justify-end p-6 pt-0 shrink-0"
            >
              <button
                onClick={cerrarModalCombo}

                className="border border-gray-200 rounded-xl text-sm font-medium text-gray-600 bg-white hover:bg-gray-50 py-2.5 px-4"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  // Editando una línea ya agregada: se reemplaza en su lugar.
                  if (indiceEditando !== null) {
                    guardarEdicionCombo();
                    return;
                  }
                  // Composición: al menos un producto real seleccionado.
                  const composicion = productosEditados
                    .filter((p) => p.producto_id)
                    .map((p) => ({
                      producto_id: p.producto_id,
                      cantidad_unidades: p.cantidad_unidades,
                    }));

                  if (composicion.length === 0) {
                    setErrorCombo("Debe seleccionar al menos un producto para el combo");
                    return;
                  }

                  // Precio: número finito mayor a 0. Antes el combo se podía
                  // guardar con precio NaN/vacío y el backend fallaba.
                  const precioCombo = Number(precioEditado);
                  if (!Number.isFinite(precioCombo) || precioCombo <= 0) {
                    setErrorCombo("Ingresa un precio del combo mayor a 0");
                    return;
                  }

                  const cantidadCombo = leerCantidad();

                  // Enviar UN SOLO item de tipo combo con la lista de productos personalizados
                  agregarItem({
                    tipo: "combo",
                    combo_id: null, // No usa el combo original
                    producto_id: null, // No es un producto simple
                    nombre_producto: itemSeleccionado.nombre, // Mantiene el nombre del combo
                    cantidad: cantidadCombo, // Cuántos combos se venden
                    precio_unitario: Math.round(precioCombo * 100) / 100,
                    productos: composicion,
                    // Solo uso local (no va en el payload): permite que al
                    // editar la línea se compare con la composición de catálogo.
                    combo_base_id: itemSeleccionado.id,
                  });

                  // Limpiar estados
                  cerrarModalCombo();
                  setItemSeleccionado(null);
                  setTextoBusqueda("");
                  setErrorCombo("");
                  reiniciarCantidad();
                }}

                className="bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 py-2.5 px-4"
              >
                {indiceEditando !== null ? "Guardar cambios" : "Confirmar y Agregar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>

    {/* Modal para registrar cliente sin salir de la venta */}
    <CrearClienteModal
      open={crearClienteOpen}
      onClose={() => setCrearClienteOpen(false)}
      onCreated={handleClienteCreado}
    />
    </>
  );
}

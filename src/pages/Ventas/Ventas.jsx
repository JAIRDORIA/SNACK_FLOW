import { useState, useRef, useEffect } from "react";
import axios from "@/api/axios";
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Loader2,
  X,
  AlertTriangle,
  CheckCircle,
  Clock,
  XCircle,
  CheckCircle2,
  SlidersHorizontal,
  ChevronDown,
  Info,
  DollarSign,
  Banknote,
  Clock3,
  ShoppingBag,
  PanelBottom,
  CheckCheck,
  Receipt,
  Printer,
  CircleCheckBig,
  Motorbike,
} from "lucide-react";
import useVentasStore from "@/store/useVentasStore";
import NuevaVentaModal from "@/components/nuevaVentaModal";
import NuevoAbonoModal from "@/components/NuevoAbonoModal";
import {
  getVentaDetalle,
  getVentaComprobante,
  anularVenta,
} from "@/api/ventas_api";
import { getTodosLosProductos } from "@/api/productos_api";
import useAbonosStore from "@/store/useAbonoStore";
import useDashboardStore from "@/store/useDashboardStore";
import useEditarVentaStore from "@/store/useEditarVentaStore";
import EditarVentaModal from "@/components/EditarVentaModal";
import { capitalizarNombre } from "@/utils/formatearTexto";
import { formatearFechaColombia } from "@/utils/formatearFecha";
import usePorConfirmarStore from "@/store/usePorConfirmarStore";
import useBalanceStore from "@/store/useBalanceStore";
import KpiCard from "@/components/KpiCard";
import MedioPagoBadge from "@/components/MedioPagoBadge";
import ModalCompra from "@/components/ModalCompra";
import useComprasStore from "@/store/useComprasStore";
import useProveedoresStore from "@/store/useProveedoresStore";

// ══════════════════════════════════════════
// CONFIGURACION DE ESTILOS
// ══════════════════════════════════════════
const ESTADOS_CONFIG = {
  pendiente: {
    bg: "#fef9e7",
    color: "#b45309",
    border: "#fde68a",
    icon: <Clock size={12} />,
    label: "Pendiente",
  },
  entregada: {
    bg: "#f0fdf4",
    color: "#15803d",
    border: "#bbf7d0",
    icon: <CheckCircle size={12} />,
    label: "Entregada",
  },
  anulada: {
    bg: "#fef2f2",
    color: "#dc2626",
    border: "#fecaca",
    icon: <XCircle size={12} />,
    label: "Anulada",
  },
};

// Tipos de pago REALES: se usan para la insignia de cada venta en la tabla.
// No se incluyen pseudo-estados como "error" (fallo de red al cargar abonos) ni
// "debe" (saldo, no un medio de pago): mostrarlos en la tabla los haría pasar
// por formas de pago válidas.
const TIPO_CONFIG = {
  efectivo: { bg: "#f0fdf4", color: "#15803d", label: "Efectivo" },
  transferencia: { bg: "#eff6ff", color: "#1d4ed8", label: "Transferencia" },
  otro: { bg: "#f9fafb", color: "#6b7280", label: "Otro" },
};

// Escapa texto para insertarlo en el HTML del comprobante (valores escritos
// por usuarios, como el nombre de la cuenta de transferencia).
const escapeHtml = (texto) =>
  String(texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

// Opciones del panel de FILTROS. Además de los medios reales incluye "Deben",
// que el backend sí soporta en `tipos_pago` (equivale a saldo_pendiente > 0;
// ver back_delis/services/ventas_services.py). Va en un mapa aparte para que
// NO se pinte como medio de pago en las filas de la tabla.
const FILTRO_TIPO_CONFIG = {
  ...TIPO_CONFIG,
  deben: { bg: "#fffbeb", color: "#b45309", label: "Deben" },
};

// ══════════════════════════════════════════
// AVISO: PEDIDOS ENTREGADOS EN COCINA POR CONFIRMAR
// ══════════════════════════════════════════
// El backend guarda `entregada_cocina_at` en UTC; la conversión a hora Colombia
// se hace solo aquí, al presentar (regla del proyecto). `hora_local` ya viene
// resuelta por el backend en hora Colombia (HH:mm), así que se usa tal cual.
// `hora_local` llega del backend en formato militar (HH:mm, 24h). Para mostrarlo
// en el aviso se convierte a 12 horas con AM/PM. Si no se puede parsear, se
// devuelve el valor original tal cual.
const hora12 = (horaLocal) => {
  if (!horaLocal) return "";
  const [hStr, mStr] = String(horaLocal).split(":");
  const horas = Number(hStr);
  const minutos = Number(mStr);
  if (isNaN(horas) || isNaN(minutos)) return horaLocal;

  const sufijo = horas >= 12 ? "PM" : "AM";
  const hora12h = horas % 12 === 0 ? 12 : horas % 12;
  return `${hora12h}:${String(minutos).padStart(2, "0")} ${sufijo}`;
};

const fechaColombiaClave = (fechaUtc) => {
  if (!fechaUtc) return null;
  try {
    const fecha = fechaUtc.includes("T")
      ? new Date(fechaUtc)
      : new Date(`${fechaUtc} UTC`); // formato MySQL "YYYY-MM-DD HH:MM:SS" es UTC
    if (isNaN(fecha.getTime())) return null;
    // en-CA produce YYYY-MM-DD, ideal para comparar claves de día
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Bogota",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(fecha);
  } catch {
    return null;
  }
};

// Devuelve "Hoy" si el pedido es de hoy, "Ayer" si fue el día anterior y la
// fecha corta (dd/mm/aaaa) si es más antiguo. Siempre en hora Colombia.
const etiquetaDiaPedido = (fechaUtc) => {
  const clave = fechaColombiaClave(fechaUtc);
  if (!clave) return null;

  const hoy = fechaColombiaClave(new Date().toISOString());
  if (clave === hoy) return "Hoy";

  const ayer = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  if (clave === fechaColombiaClave(ayer)) return "Ayer";

  return formatearFechaColombia(fechaUtc, false);
};

// Normaliza texto para búsquedas sin distinguir mayúsculas ni tildes.
const normalizarBusqueda = (texto) =>
  String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

// ══════════════════════════════════════════
// COMPONENTE PRINCIPAL
// ══════════════════════════════════════════
export default function Ventas() {
  const { ventas, total, pagina, total_paginas, cargando, error, fetchVentas, filtros, setFiltros, resetFiltros, ingresosCorte, cargandoIngresos, cargarIngresosCorte } =
    useVentasStore();

  const [detalleVenta, setDetalleVenta] = useState(null);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  // Venta que se está cobrando: abre NuevoAbonoModal en modo `ventaFija`
  // (modal de detalle → "Pagar / Abonar").
  const [pagoVenta, setPagoVenta] = useState(null);
  // Nombres de productos para mostrar la composición de los combos
  // personalizados en el detalle (se piden una sola vez por sesión).
  const productosRef = useRef({});
  const [busqueda, setBusqueda] = useState("");
  const [busquedaInput, setBusquedaInput] = useState(busqueda);
  const [eliminarId, setEliminarId] = useState(null);
  const [anulando, setAnulando] = useState(false);
  const [comprobante, setComprobante] = useState(null);
  const [cargandoComprobante, setCargandoComprobante] = useState(false);
  const [mostrarComprobante, setMostrarComprobante] = useState(false);
  const [panelFiltro, setPanelFiltro] = useState(false);
  const filtroRef = useRef(null);
  const [modalNuevaVenta, setModalNuevaVenta] = useState(false);
  const { cargarAbonos, getMedioPago, invalidarVenta } = useAbonosStore();
  const { balance } = useDashboardStore();
  const [editarModalOpen, setEditarModalOpen] = useState(false);
  const { cargarVenta } = useEditarVentaStore();
  const [entregarId, setEntregarId] = useState(null);
  // Venta cuyo domicilio se va a pagar al domiciliario (abre ModalCompra en categoría Domicilio).
  const [ventaDomicilio, setVentaDomicilio] = useState(null);
  // Aviso al anular una venta que ya tenía compras de domicilio (el backend no las anula).
  const [avisoAnulacion, setAvisoAnulacion] = useState(null);
  const crearCompra = useComprasStore((st) => st.crearCompra);
  const { proveedoresActivos, fetchProveedoresActivos } = useProveedoresStore();
  const [entregando, setEntregando] = useState(false);
  const [buscando, setBuscando] = useState(false)
  const debounceRef = useRef(null)

  // ── Aviso de pedidos entregados en cocina por confirmar ──
  const { pedidos: pedidosPorConfirmar, fetchPorConfirmar } = usePorConfirmarStore();
  const [modalPorConfirmarOpen, setModalPorConfirmarOpen] = useState(false);
  const [busquedaPorConfirmar, setBusquedaPorConfirmar] = useState("");

  // El `id` del endpoint /pedidos-cocina/por-confirmar es el id de la venta.
  // En esta tabla el id visible es `v.id_venta`, pero el `key` usa `v.id`;
  // se comparan ambos para no depender de cuál expone la respuesta de /ventas/.
  const esVentaPorConfirmar = (v) =>
    pedidosPorConfirmar.find(
      (p) =>
        String(p.id) === String(v.id_venta) || String(p.id) === String(v.id),
    );

  // Filtro en cliente del modal "por confirmar" (la lista no está paginada):
  // busca por #pedido, cliente, observación, hora de entrega en cocina o día.
  const terminosBusquedaConfirmar = normalizarBusqueda(busquedaPorConfirmar)
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const pedidosPorConfirmarFiltrados = pedidosPorConfirmar.filter((p) => {
    if (terminosBusquedaConfirmar.length === 0) return true;
    const texto = normalizarBusqueda(
      [
        p.id,
        `#${String(p.id).padStart(3, "0")}`,
        p.nombre_cliente,
        p.observacion,
        p.hora_local,
        etiquetaDiaPedido(p.entregada_cocina_at),
      ].join(" "),
    );
    return terminosBusquedaConfirmar.every((t) => texto.includes(t));
  });

  // El modal de listado se cierra solo cuando ya no queda nada por confirmar
  // (p. ej. tras confirmar el último pedido). El polling sigue activo mientras
  // está abierto, así que un pedido nuevo vuelve a aparecer.
  useEffect(() => {
    if (modalPorConfirmarOpen && pedidosPorConfirmar.length === 0) {
      setModalPorConfirmarOpen(false);
    }
  }, [modalPorConfirmarOpen, pedidosPorConfirmar.length]);

  // Al cerrar el modal se limpia la búsqueda para no arrastrarla a la próxima apertura.
  useEffect(() => {
    if (!modalPorConfirmarOpen) setBusquedaPorConfirmar("");
  }, [modalPorConfirmarOpen]);

  // Cerrar el listado con Escape
  useEffect(() => {
    if (!modalPorConfirmarOpen) return;
    const onKey = (e) => {
      if (e.key === "Escape") setModalPorConfirmarOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [modalPorConfirmarOpen]);

  // Cerrar el detalle de venta con Escape. Se ignora si hay un modal encima
  // (pago, comprobante o confirmar entrega) para no cerrar el de abajo.
  useEffect(() => {
    if (!detalleVenta) return;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (pagoVenta || mostrarComprobante || entregarId || ventaDomicilio) return;
      setDetalleVenta(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [detalleVenta, pagoVenta, mostrarComprobante, entregarId, ventaDomicilio]);

  // Carga inicial + refresco cada 30 s (silencioso, sin spinner).
  // Se pausa con la pestaña oculta para no gastar peticiones.
  useEffect(() => {
    fetchPorConfirmar({ silent: true });

    const intervalo = setInterval(() => {
      if (document.hidden) return;
      fetchPorConfirmar({ silent: true });
    }, 30000);

    return () => clearInterval(intervalo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSearch = (value) => {
    setBusquedaInput(value)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(async () => {
      setBusqueda(value)
      setBuscando(true)                          // Activa spinner local
      await fetchVentas(1, 20, balance?.corte_id, value, { silent: true }) // Búsqueda silenciosa
      setBuscando(false)                         // Desactiva spinner local
    }, 300)
  }

  // Cargar tipos de pago para las ventas visibles

  const verComprobante = async (id) => {
    setCargandoComprobante(true);
    try {
      const res = await getVentaComprobante(id);
      setComprobante(res.data);
      setMostrarComprobante(true);
    } catch (err) {
      console.error("Error al cargar comprobante", err);
      // Opcional: mostrar un mensaje de error
    } finally {
      setCargandoComprobante(false);
    }
  };

  const imprimirComprobante = (data) => {
    // Construir HTML con los datos
    const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <title>Comprobante ${data.numero}</title>
      <style>
        body { font-family: system-ui, -apple-system, sans-serif; padding: 40px; color: #1e293b; }
        h2 { color: #4f46e5; }
        .header { display: flex; justify-content: space-between; align-items: center; }
        .info { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 20px 0; }
        .info p { margin: 4px 0; }
        table { width: 100%; border-collapse: collapse; margin: 20px 0; }
        th, td { border: 1px solid #ddd; padding: 8px; text-align: left; font-size: 14px; }
        th { background-color: #f1f5f9; }
        .total { font-weight: bold; }
        .abonos { margin-top: 20px; }
        @media print { button { display: none; } }
      </style>
    </head>
    <body>
      <button onclick="window.print()" style="margin-bottom:20px;padding:8px 16px;background:#4f46e5;color:white;border:none;border-radius:8px;cursor:pointer;">
        🖨️ Imprimir comprobante
      </button>

      <h2>COMPROBANTE ${data.numero}</h2>

      <div class="info">
        <div>
          <p><strong>Cliente:</strong> ${data.nombre_cliente || "N/A"}</p>
          <p><strong>N° Venta:</strong> #${String(data.venta_id).padStart(3, "0")}</p>
        </div>
        <div>
          <p><strong>Fecha venta:</strong> ${data.fecha_venta || "N/A"}</p>
          <p><strong>Fecha entrega:</strong> ${data.fecha_entrega || "N/A"}</p>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>Producto</th>
            <th>Cantidad</th>
            <th>Precio unit.</th>
            <th>Subtotal</th>
          </tr>
        </thead>
        <tbody>
          ${(data.detalle || [])
        .map(
          (item) => `
            <tr>
              <td>${item.nombre_producto}</td>
              <td>${item.cantidad}</td>
              <td>$${item.precio_unitario?.toLocaleString("es-CO")}</td>
              <td>$${item.subtotal?.toLocaleString("es-CO")}</td>
            </tr>
          `,
        )
        .join("")}
        </tbody>
      </table>

      <div style="display: flex; justify-content: flex-end;">
        <div style="width: 250px;">
          <p style="display: flex; justify-content: space-between;"><span>Subtotal:</span> <strong>$${Number(data.subtotal_productos ?? data.total ?? 0).toLocaleString("es-CO")}</strong></p>
          ${Number(data.valor_domicilio) > 0
            ? `<p style="display: flex; justify-content: space-between;"><span>Domicilio:</span> <strong>$${Number(data.valor_domicilio).toLocaleString("es-CO")}</strong></p>`
            : ""}
          <p style="display: flex; justify-content: space-between;"><span>Total:</span> <strong>$${data.total?.toLocaleString("es-CO")}</strong></p>
        </div>
      </div>

      ${data.abonos?.length
        ? `
      <div class="abonos">
        <h3>Abonos</h3>
        <table>
          <thead><tr><th>Fecha</th><th>Monto</th><th>Medio</th></tr></thead>
          <tbody>
            ${data.abonos
          .map(
            (a) => `
              <tr>
                <td>${a.fecha}</td>
                <td>$${a.monto?.toLocaleString("es-CO")}</td>
                <td>${escapeHtml(a.medio_pago_nombre || a.medio_pago)}${a.es_domicilio ? " (domicilio)" : ""}</td>
              </tr>
            `,
          )
          .join("")}
          </tbody>
        </table>
      </div>
      `
        : ""
      }
    </body>
    </html>
  `;

    const ventana = window.open("", "_blank", "width=800,height=600");
    ventana.document.write(html);
    ventana.document.close();
  };

  useEffect(() => {
    // si hay corte abierto filtra por ese corte
    // si no hay corte trae todas las ventas
    if (balance?.corte_numero) {
      fetchVentas(1, 20, balance.corte_id);
    } else {
      fetchVentas();
    }
  }, [balance]);

  // El KPI "Ingresos totales" no sale del listado: se pide al montar y de nuevo
  // tras cada acción que mueve dinero (ver entregarVenta, handleAnularVenta,
  // onVentaCreada y onVentaEditada).
  useEffect(() => {
    cargarIngresosCorte();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const fn = (e) => {
      if (filtroRef.current && !filtroRef.current.contains(e.target))
        setPanelFiltro(false);
    };
    document.addEventListener("mousedown", fn);
    return () => document.removeEventListener("mousedown", fn);
  }, []);

  const toggleEstado = (v) =>
    setFiltros({
      ...filtros,
      estados: filtros.estados.includes(v)
        ? filtros.estados.filter((x) => x !== v)
        : [...filtros.estados, v],
    });
  const toggleTipo = (v) =>
    setFiltros({
      ...filtros,
      tipos_pago: filtros.tipos_pago.includes(v)
        ? filtros.tipos_pago.filter((x) => x !== v)
        : [...filtros.tipos_pago, v],
    });
  // Aplicar: recarga desde la página 1 con los filtros seleccionados (servidor).
  const aplicarFiltros = () => {
    setPanelFiltro(false);
    fetchVentas(1, 20, balance?.corte_id, busqueda, { silent: true });
  };
  // Limpiar: reinicia los filtros en el store y recarga.
  const limpiarFiltros = () => {
    resetFiltros();
    fetchVentas(1, 20, balance?.corte_id, busqueda, { silent: true });
  };
  const nFiltros = filtros.estados.length + filtros.tipos_pago.length;

  const verDetalle = async (id) => {
    setCargandoDetalle(true);
    try {
      const res = await getVentaDetalle(id);

      // Si la venta trae combos personalizados, se resuelven los nombres de
      // sus productos para poder mostrar la composición en el detalle.
      const tieneComposicion = (res.data?.detalle || []).some(
        (d) => Array.isArray(d.combo_productos) && d.combo_productos.length > 0,
      );
      if (tieneComposicion && Object.keys(productosRef.current).length === 0) {
        try {
          const lista = await getTodosLosProductos();
          productosRef.current = Object.fromEntries(
            lista.map((p) => [Number(p.id), p.nombre]),
          );
        } catch {
          // Sin nombres se muestra igual el id del producto.
        }
      }

      setDetalleVenta(res.data);
    } catch (err) {
      console.error("Error al cargar detalle", err);
    } finally {
      setCargandoDetalle(false);
    }
  };

  const entregarVenta = async (id) => {
    setEntregando(true);
    try {
      await axios.put(`/ventas/${id}`, { estado: "entregada" });
      // Refresco silencioso conservando página, búsqueda y filtros.
      fetchVentas(pagina, 20, balance?.corte_id, busqueda, { silent: true });
      cargarIngresosCorte(); // refrescar el KPI de ingresos del corte
      fetchPorConfirmar({ silent: true }); // refrescar aviso de cocina
      // Si el detalle de esa venta está abierto, se refresca para que el chip
      // de estado pase a "Entregada" y desaparezca el botón Entregar.
      if (detalleVenta && String(detalleVenta.id) === String(id)) verDetalle(id);
      setEntregarId(null);
    } catch (err) {
      console.error("Error al entregar venta", err);
      alert(err.response?.data?.mensaje || "Error al marcar como entregada");
    } finally {
      setEntregando(false);
    }
  };
  const handleAnularVenta = async () => {
    if (!eliminarId) return;
    setAnulando(true);
    try {
      const res = await anularVenta(eliminarId);
      const info = res?.data?.datos ?? res?.data ?? {};
      if (Number(info.compras_domicilio) > 0) {
        setAvisoAnulacion({
          ventaId: eliminarId,
          cantidad: Number(info.compras_domicilio),
          total: Number(info.compras_domicilio_total) || 0,
          mensaje: info.advertencia || "",
        });
      }
      // Refresco silencioso conservando página, búsqueda y filtros.
      fetchVentas(pagina, 20, balance?.corte_id, busqueda, { silent: true });
      cargarIngresosCorte(); // refrescar el KPI de ingresos del corte
      fetchPorConfirmar({ silent: true }); // refrescar aviso de cocina
      setEliminarId(null);
    } catch (err) {
      console.error("Error al anular venta", err);
      alert(err.response?.data?.mensaje || "Error al anular la venta");
    } finally {
      setAnulando(false);
    }
  };

  // El filtrado (estado / tipo de pago) y el paginado los resuelve el backend
  // desde `filtros`; aquí solo se renderiza la página recibida.

  useEffect(() => {
    if (ventas.length > 0) {
      const ids = ventas.map((v) => v.id_venta);
      cargarAbonos(ids);
    }
  }, [ventas]);

  const ventasActivas = ventas.filter((v) => v.estado !== "anulada");
  const ventasAnuladas = ventas.filter((v) => v.estado === "anulada");

  const pendientes = ventasActivas.filter(
    (v) => v.estado === "pendiente",
  ).length;
  const entregadas = ventasActivas.filter(
    (v) => v.estado === "entregada",
  ).length;
  const anuladas = ventasAnuladas.length;

  if (cargando)
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 border-3 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-slate-500 font-medium">
            Cargando ventas...
          </p>
        </div>
      </div>
    );

  if (error)
    return (
      <div className="p-8 bg-red-50 border border-red-200 rounded-2xl flex items-start gap-4 max-w-2xl">
        <div className="w-10 h-10 bg-red-100 rounded-xl flex items-center justify-center flex-shrink-0">
          <AlertTriangle size={20} className="text-red-500" />
        </div>
        <div>
          <p className="text-red-700 font-semibold text-sm mb-1">
            Error al cargar ventas
          </p>
          <p className="text-red-500 text-sm">{error}</p>
        </div>
      </div>
    );

  // ── Pago AL DOMICILIARIO (compras categoria='domicilio') ──
  // Ojo con los dos flujos del domicilio: `domicilio_pagado/pendiente` es lo que
  // paga el CLIENTE por el domicilio; `*_compra` es lo que se le paga al
  // domiciliario. Aquí se muestra el segundo.
  const valorDomicilioDetalle = Number(detalleVenta?.valor_domicilio) || 0;
  const pagoDomiciliario =
    detalleVenta?.domicilio_pagado_compra != null
      ? Number(detalleVenta.domicilio_pagado_compra) || 0
      : null;
  const pendienteDomiciliario =
    detalleVenta?.domicilio_pendiente_compra != null
      ? Math.max(0, Number(detalleVenta.domicilio_pendiente_compra) || 0)
      : 0;
  // `domicilio_compra_completa` (backend) es la fuente de verdad; si no viniera
  // (API vieja) se deduce de los montos con 1 centavo de tolerancia.
  const domiciliarioPagado =
    detalleVenta?.domicilio_compra_completa === true ||
    (pagoDomiciliario != null &&
      valorDomicilioDetalle > 0 &&
      pagoDomiciliario + 0.01 >= valorDomicilioDetalle);
  const ventaAnulada = detalleVenta?.estado === "anulada";
  // Sin los montos del pago al domiciliario no se afirma nada: no se pinta.
  const mostrarPagoDomiciliario =
    Boolean(detalleVenta) &&
    valorDomicilioDetalle > 0 &&
    pagoDomiciliario != null;

  // Abre el modal de compra en categoría Domicilio (pago al domiciliario).
  const abrirPagoDomiciliario = (venta) => {
    fetchProveedoresActivos();
    setVentaDomicilio({
      id_venta: venta.id_venta,
      nombre_cliente: venta.nombre_cliente,
      valor_domicilio: venta.valor_domicilio,
      domicilio_pendiente_compra: venta.domicilio_pendiente_compra,
    });
  };

  // Datos del bloqueo si la venta tiene domicilio y aún no se le pagó completo
  // al domiciliario; null si se puede marcar como entregada.
  const bloqueoEntregaPorDomicilio = (id) => {
    if (id == null) return null;
    const mismo = (a, b) => String(a) === String(b);

    if (detalleVenta && mismo(detalleVenta.id, id)) {
      if (valorDomicilioDetalle <= 0 || domiciliarioPagado) return null;
      return {
        id_venta: detalleVenta.id,
        nombre_cliente: detalleVenta.nombre_cliente,
        valor_domicilio: valorDomicilioDetalle,
        domicilio_pendiente_compra: pendienteDomiciliario,
      };
    }

    const venta = ventas.find(
      (v) => mismo(v.id_venta, id) || mismo(v.id, id),
    );
    if (venta) {
      const valor = Number(venta.valor_domicilio) || 0;
      if (valor <= 0 || venta.domicilio_compra_completa === true) return null;
      return {
        id_venta: venta.id_venta,
        nombre_cliente: venta.nombre_cliente,
        valor_domicilio: valor,
        domicilio_pendiente_compra: Math.max(
          0,
          Number(venta.domicilio_pendiente_compra) || 0,
        ),
      };
    }

    const pedido = pedidosPorConfirmar.find((p) => mismo(p.id, id));
    if (pedido) {
      const valor = Number(pedido.valor_domicilio) || 0;
      if (valor <= 0 || pedido.domicilio_compra_completa === true) return null;
      return {
        id_venta: pedido.id,
        nombre_cliente: pedido.nombre_cliente,
        valor_domicilio: valor,
        domicilio_pendiente_compra: Math.max(
          0,
          Number(pedido.domicilio_pendiente_compra) || 0,
        ),
      };
    }

    return null;
  };

  const bloqueoConfirmar = bloqueoEntregaPorDomicilio(entregarId);
  const bloqueoDetalle = bloqueoEntregaPorDomicilio(detalleVenta?.id);

  return (
    <div className="flex-1 bg-gray-50 p-8">
      <div

        className="flex items-center justify-between mb-8"
      >
        <div className="flex items-center gap-3">
          <div>
            <h1
              className="m-0" style={{
                fontSize: "28px",
                fontWeight: 700,
                color: "#000000",
                textTransform: "uppercase",
                letterSpacing: "0.02em"
              }}
            >
              Gestión De Ventas
            </h1>
          </div>
        </div>
        <button
          onClick={() => setModalNuevaVenta(true)}

          className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl transition-all shadow-md shadow-indigo-500/30 active:scale-95 p-2"
        >
          <Plus className="w-4 h-4" />
          <span className="text-x">Nueva Venta</span>
        </button>
      </div>

      {/* ═══ KPI CARDS ═══ */}
      {/* KpiCard muestra la cifra completa sin recortarla y ajusta su tamaño
          según la longitud: antes un monto grande se cortaba con puntos
          suspensivos. La rejilla baja a 3 columnas en tablet para dar aire. */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4 mb-8">
        <KpiCard
          label="Ingresos totales"
          value={ingresosCorte}
          cargando={cargandoIngresos}
          icon={DollarSign}
          ring="ring-orange-400/40"
          iconCol="text-orange-300"
          currency
          compact
        />
        <KpiCard
          label="Total ventas"
          value={total}
          icon={ShoppingBag}
          ring="ring-indigo-500/40"
          iconCol="text-indigo-300"
        />
        <KpiCard
          label="Entregadas"
          value={entregadas}
          icon={CheckCheck}
          ring="ring-cyan-400/40"
          iconCol="text-cyan-300"
        />
        <KpiCard
          label="Por entregar"
          value={pendientes}
          icon={Clock3}
          ring="ring-amber-400/40"
          iconCol="text-amber-300"
        />
        <KpiCard
          label="Anuladas"
          value={anuladas}
          icon={XCircle}
          ring="ring-rose-500/40"
          iconCol="text-rose-300"
        />
      </div>
      {/* ═══ AVISO COMPACTO: PEDIDOS ENTREGADOS EN COCINA POR CONFIRMAR ═══ */}
      {pedidosPorConfirmar.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl mb-8 p-5">
          <div className="flex items-center gap-4 flex-wrap">
            <div className="w-10 h-10 bg-amber-100 rounded-xl flex items-center justify-center flex-shrink-0">
              <AlertTriangle size={20} className="text-amber-600" />
            </div>
            <div className="flex-1 min-w-[240px]">
              <p className="text-amber-800 font-bold text-sm">
                Pedidos entregados por cocina pendientes de actualizar
              </p>
              <p className="text-amber-700/90 text-sm mt-0.5">
                La cocina ya entregó pedidos que siguen pendientes en Ventas.
                Revisalos y márcalos como entregados.
              </p>
            </div>
            <button
              onClick={() => setModalPorConfirmarOpen(true)}
              className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl transition-all shadow-md shadow-indigo-500/30 active:scale-95 p-2"
              style={{ cursor: "pointer" }}
            >
              <CheckCheck className="w-4 h-4" />
              <span className="text-x">Revisar en Ventas</span>
            </button>
          </div>
        </div>
      )}

      {/* ═══ TABLA ═══ */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-visible">
        {/* barra busqueda + filtro */}
        <div
          className="border-b border-slate-100 flex gap-4 items-center flex-wrap p-3"

        >
          <div className="relative flex-1 min-w-[280px] max-w-md">
            <input
              
              type="text"
              placeholder="Buscar por ID, cliente, fecha o estado..."
              value={busquedaInput}
              onChange={e => handleSearch(e.target.value)}
              className="w-full pl-12 pr-4 py-3 border border-slate-200 rounded-xl text-sm outline-none text-slate-700 bg-white focus:border-indigo-400 focus:ring-3 focus:ring-indigo-50 transition-all placeholder:text-slate-400"
            />
            <Search
              size={16}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            {buscando && (
              <div className="absolute right-3 top-1/2 -translate-y-1/2">
                <Loader2 size={16} className="animate-spin text-indigo-500" />
              </div>
            )}
          </div>

          <div ref={filtroRef} className="relative">
            <button
              onClick={() => setPanelFiltro((p) => !p)}
              className="flex items-center gap-2.5 rounded-xl text-sm font-medium transition-all duration-200 py-3 px-5"
              style={{
                border:
                  nFiltros > 0 ? "2px solid #4f46e5" : "1px solid #e2e8f0",
                background: nFiltros > 0 ? "#eef2ff" : "#fff",
                color: nFiltros > 0 ? "#4f46e5" : "#64748b",
                cursor: "pointer"
              }}
            >
              <SlidersHorizontal size={16} />
              Filtros
              {nFiltros > 0 && (
                <span
                  className="text-white rounded-full text-xs font-bold "
                  style={{ background: "#4f46e5" }}
                >
                  {nFiltros}
                </span>
              )}
              <ChevronDown
                size={14}
                style={{
                  transform: panelFiltro ? "rotate(180deg)" : "none",
                  transition: "transform 0.2s",
                }}
              />
            </button>

            {panelFiltro && (
              <div

                className="absolute top-full left-0 bg-white border border-slate-200 rounded-2xl shadow-xl z-40 min-w-80 mt-3 p-6"
              >
                <p

                  className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4"
                >
                  Estado
                </p>
                <div

                  className="flex flex-col gap-3 mb-6"
                >
                  {Object.entries(ESTADOS_CONFIG).map(([key, cfg]) => (
                    <label
                      key={key}
                      className="flex items-center gap-3 cursor-pointer group"
                    >
                      <input
                        type="checkbox"
                        checked={filtros.estados.includes(key)}
                        onChange={() => toggleEstado(key)}
                        className="w-4 h-4 accent-indigo-600 rounded"
                      />
                      <span
                        className="inline-flex items-center gap-2 rounded-full text-xs font-medium border py-2 px-3"
                        style={{
                          background: cfg.bg,
                          color: cfg.color,
                          borderColor: cfg.border
                        }}
                      >
                        {cfg.icon}
                        {cfg.label}
                      </span>
                    </label>
                  ))}
                </div>

                <p

                  className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4"
                >
                  Tipo de Pago
                </p>
                <div

                  className="flex flex-col gap-3 mb-6"
                >
                  {Object.entries(FILTRO_TIPO_CONFIG).map(([key, cfg]) => (
                    <label
                      key={key}
                      className="flex items-center gap-3 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={filtros.tipos_pago.includes(key)}
                        onChange={() => toggleTipo(key)}
                        className="w-4 h-4 accent-indigo-600 rounded"
                      />
                      <span
                        className="rounded-full text-xs font-medium border border-transparent py-2 px-4 py-2 px-4"
                        style={{
                          background: cfg.bg,
                          color: cfg.color
                        }}
                      >
                        {cfg.label}
                      </span>
                    </label>
                  ))}
                </div>

                <div

                  className="border-t border-slate-100 flex justify-between pt-4"
                >
                  <button
                    onClick={limpiarFiltros}
                    disabled={nFiltros === 0}
                    className="text-sm font-medium text-red-500 disabled:text-slate-300 bg-transparent border-none cursor-pointer hover:text-red-600 transition-colors"
                  >
                    Limpiar filtros
                  </button>
                  <button
                    onClick={aplicarFiltros}
                    className="text-sm font-semibold text-indigo-600 bg-transparent border-none cursor-pointer hover:text-indigo-700 transition-colors"
                  >
                    Aplicar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* tabla */}
        {/* Estilo "Data-Dense Dashboard" (ui-ux-pro-max): filas de 56px, cabecera
            sticky, hover por fila, tipografía tabular alineada y jerarquía por
            color en montos. Densidad media-alta para escaneo rápido. */}
        <div className="overflow-x-auto overflow-y-visible">
          <table className="w-full min-w-[880px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                {[
                  { label: "Venta", align: "left" },
                  { label: "Cliente", align: "left" },
                  { label: "Entrega", align: "left" },
                  { label: "Total", align: "right" },
                  { label: "Pago", align: "left" },
                  { label: "Estado", align: "left" },
                  { label: "Acciones", align: "right" },
                ].map((col) => (
                  <th
                    key={col.label}
                    scope="col"
                    className={`sticky top-0 z-10 bg-slate-50/95 backdrop-blur-sm border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider px-4 py-3 ${
                      col.align === "right" ? "text-right" : "text-left"
                    }`}
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ventas.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-24">
                    <div className="flex flex-col items-center gap-3 text-center">
                      <div className="w-14 h-14 bg-slate-100 rounded-2xl flex items-center justify-center">
                        <Search size={26} className="text-slate-300" />
                      </div>
                      <p className="text-sm font-semibold text-slate-600">
                        {nFiltros > 0 || busqueda
                          ? "Sin ventas para estos filtros"
                          : "No se encontraron ventas"}
                      </p>
                      <p className="text-xs text-slate-400">
                        Intenta ajustar los filtros o la búsqueda
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                ventas.map((v, i) => {
                  // No se hace fallback a 'otro': si el medio de pago no es un
                  // tipo real (p. ej. 'error' por fallo de red o 'sin_pago'),
                  // simplemente no se pinta la insignia.
                  const medioPago = getMedioPago(v.id_venta);
                  const tipoCfg = TIPO_CONFIG[medioPago];
                  const estadoCfg =
                    ESTADOS_CONFIG[v.estado] ?? ESTADOS_CONFIG.pendiente;
                  const esAnulada = v.estado === "anulada";
                  return (
                    <tr
                      key={v.id}
                      /* Zebra sutil + hover: ayuda a seguir la fila en horizontal */
                      className={`group transition-colors ${
                        i % 2 === 1 ? "bg-slate-50/40" : "bg-white"
                      } ${esAnulada ? "opacity-60" : ""} hover:bg-indigo-50/50`}
                    >
                      <td className="px-4 py-3 border-b border-slate-100 whitespace-nowrap">
                        <span className="inline-flex items-center font-semibold text-[13px] text-indigo-600 tabular-nums">
                          #{String(v.id_venta).padStart(3, "0")}
                        </span>
                      </td>
                      <td className="px-4 py-3 border-b border-slate-100 max-w-[240px]">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            aria-hidden="true"
                            className="w-7 h-7 shrink-0 rounded-full bg-indigo-100 text-indigo-600 text-[11px] font-bold flex items-center justify-center uppercase"
                          >
                            {String(v.nombre_cliente || "?")
                              .trim()
                              .charAt(0)}
                          </span>
                          <span
                            className={`text-[13px] font-medium text-slate-700 truncate ${
                              esAnulada ? "line-through" : ""
                            }`}
                            title={capitalizarNombre(v.nombre_cliente)}
                          >
                            {capitalizarNombre(v.nombre_cliente)}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 border-b border-slate-100 text-[13px] text-slate-500 whitespace-nowrap tabular-nums">
                        {formatearFechaColombia(v.fecha_entrega)}
                      </td>
                      <td className="px-4 py-3 border-b border-slate-100 text-right whitespace-nowrap">
                        <span className="text-[13px] font-semibold text-slate-800 tabular-nums">
                          ${v.total?.toLocaleString("es-CO")}
                        </span>
                      </td>
                      {/* Columna Pago */}
                      <td className="px-4 py-3 border-b border-slate-100 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          {v.saldo_pendiente === 0 ? (
                            <span className="inline-flex items-center gap-1.5 text-[11px] rounded-full font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 py-1 px-2.5">
                              <CheckCircle2 size={12} aria-hidden="true" />
                              Pagada
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-[11px] rounded-full font-semibold bg-amber-50 text-amber-700 border border-amber-200 py-1 px-2.5">
                              <Clock size={12} aria-hidden="true" />
                              Debe ${(v.saldo_pendiente ?? 0).toLocaleString("es-CO")}
                            </span>
                          )}
                          {Number(v.domicilio_pendiente) > 0 && (
                            <span className="inline-flex items-center text-[10px] rounded-full font-semibold bg-violet-50 text-violet-700 border border-violet-200 py-0.5 px-2">
                              Domicilio debe ${Number(v.domicilio_pendiente).toLocaleString("es-CO")}
                            </span>
                          )}
                          {/* Medio de pago real. Si el valor es un pseudo-estado
                              ('error' por fallo de red, 'sin_pago', 'debe') o no
                              está en TIPO_CONFIG, no se muestra nada. */}
                          {tipoCfg && (
                            <span
                              className="inline-flex items-center text-[10px] rounded-full font-semibold py-0.5 px-2"
                              style={{ background: tipoCfg.bg, color: tipoCfg.color }}
                            >
                              {tipoCfg.label}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 border-b border-slate-100">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className="inline-flex items-center gap-1.5 text-[11px] rounded-full font-semibold border py-1 px-2.5"
                            style={{
                              background: estadoCfg.bg,
                              color: estadoCfg.color,
                              borderColor: estadoCfg.border,
                            }}
                          >
                            <span aria-hidden="true">{estadoCfg.icon}</span>
                            {estadoCfg.label}
                          </span>
                          {(() => {
                            const porConfirmar = esVentaPorConfirmar(v);
                            if (!porConfirmar) return null;
                            return (
                              <span className="inline-flex items-center gap-1 text-[10px] rounded-full font-semibold bg-amber-50 text-amber-700 border border-amber-200 py-0.5 px-2">
                                <CheckCheck size={11} aria-hidden="true" />
                                En cocina · {hora12(porConfirmar.hora_local)}
                              </span>
                            );
                          })()}
                        </div>
                      </td>
                      <td className="px-4 py-3 border-b border-slate-100">
                        {/* Acciones: siempre visibles en desktop, con foco visible
                            para teclado (requisito de accesibilidad del skill). */}
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            title="Ver detalle"
                            aria-label={`Ver detalle de la venta ${v.id_venta}`}
                            onClick={() => verDetalle(v.id_venta)}
                            disabled={cargandoDetalle}
                            className="w-8 h-8 rounded-lg flex items-center justify-center bg-white border border-slate-200 text-slate-500 transition-all hover:bg-indigo-600 hover:border-indigo-600 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 cursor-pointer disabled:opacity-50 disabled:cursor-progress"
                          >
                            {cargandoDetalle ? (
                              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                            ) : (
                              <Info size={15} aria-hidden="true" />
                            )}
                          </button>
                          {v.estado === "pendiente" && (
                            <button
                              type="button"
                              title="Editar"
                              aria-label={`Editar la venta ${v.id_venta}`}
                              onClick={() => {
                                cargarVenta(v.id_venta); // ← carga los datos en el store
                                setEditarModalOpen(true); // ← abre el modal
                              }}
                              className="w-8 h-8 rounded-lg flex items-center justify-center bg-white border border-slate-200 text-slate-500 transition-all hover:bg-amber-500 hover:border-amber-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1 cursor-pointer"
                            >
                              <Pencil size={15} />
                            </button>
                          )}
                          {/* Botón de entregar (solo pendientes) */}
                          {v.estado === "pendiente" && (
                            <button
                              type="button"
                              title="Marcar como entregada"
                              aria-label={`Marcar como entregada la venta ${v.id_venta}`}
                              onClick={() => setEntregarId(v.id_venta)}
                              className="w-8 h-8 rounded-lg flex items-center justify-center bg-white border border-slate-200 text-slate-500 transition-all hover:bg-emerald-600 hover:border-emerald-600 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1 cursor-pointer"
                            >
                              <CircleCheckBig size={15} />
                            </button>
                          )}
                          {/* Pagar domicilio al domiciliario: compra ligada a esta venta.
                              Se deshabilita cuando ya se pagó el total del domicilio. */}
                          {Number(v.valor_domicilio) > 0 && !esAnulada && (
                            <button
                              type="button"
                              disabled={Boolean(v.domicilio_compra_completa)}
                              title={v.domicilio_compra_completa ? "Domicilio ya pagado" : "Pagar domicilio"}
                              aria-label={`Pagar el domicilio de la venta ${v.id_venta}`}
                              onClick={() => abrirPagoDomiciliario(v)}
                              className="w-8 h-8 rounded-lg flex items-center justify-center bg-white border border-slate-200 text-slate-500 transition-all hover:bg-violet-600 hover:border-violet-600 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white disabled:hover:border-slate-200 disabled:hover:text-slate-500"
                            >
                              <Motorbike size={15} />
                            </button>
                          )}
                          {!esAnulada && (
                            <button
                              type="button"
                              title="Anular"
                              aria-label={`Anular la venta ${v.id_venta}`}
                              onClick={() => setEliminarId(v.id_venta)}
                              className="w-8 h-8 rounded-lg flex items-center justify-center bg-white border border-slate-200 text-slate-500 transition-all hover:bg-rose-600 hover:border-rose-600 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-1 cursor-pointer"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* pie tabla */}
        <div className="border-t border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-3 text-sm text-slate-500 bg-slate-50/60 px-5 py-4">
          <span className="text-[13px]">
            Mostrando{" "}
            <strong className="text-slate-700 font-semibold tabular-nums">
              {ventas.length}
            </strong>{" "}
            de <strong className="text-slate-700 font-semibold tabular-nums">{total}</strong>{" "}
            ventas
          </span>

          {total_paginas > 1 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fetchVentas(pagina - 1, 20, balance?.corte_id, busqueda)}
                disabled={pagina === 1}
                className="border border-slate-200 rounded-xl text-[13px] bg-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 transition-all font-medium text-slate-600 py-2 px-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
              >
                ← Anterior
              </button>
              <span className="text-[13px] text-slate-500 font-medium px-2 tabular-nums">
                {pagina} / {total_paginas}
              </span>
              <button
                type="button"
                onClick={() => fetchVentas(pagina + 1, 20, balance?.corte_id, busqueda)}
                disabled={pagina === total_paginas}
                className="border border-slate-200 rounded-xl text-[13px] bg-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 transition-all font-medium text-slate-600 py-2 px-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
              >
                Siguiente →
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ═══ MODAL CONFIRMAR ANULAR ═══ */}
      {eliminarId && (
        <div

          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-1"
        >
          <div

            className="bg-white rounded-2xl w-full max-w-md shadow-2xl text-center p-2"
          >
            <div

              className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center mb-1.5 my-0 mx-auto"
            >
              <AlertTriangle size={32} color="#ef4444" />
            </div>
            <p

              className="font-bold text-xl text-slate-800 mb-0.5"
            >
              ¿Anular venta?
            </p>
            <p

              className="text-x text-slate-500 leading-relaxed mb-2"
            >
              La venta{" "}
              <span className="font-semibold text-indigo-600">
                #{String(eliminarId).padStart(3, "0")}
              </span>{" "}
              será anulada. Esta acción no se puede deshacer.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setEliminarId(null)}
                disabled={anulando}
                className="flex-1 border border-slate-200 rounded-xl text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 transition-all py-3 px-0"
                style={{
                  cursor: anulando ? "not-allowed" : "pointer"
                }}
              >
                Cancelar
              </button>
              <button
                onClick={handleAnularVenta}
                disabled={anulando}
                className="flex-1 border-none rounded-xl bg-rose-500 text-white text-sm font-semibold hover:bg-rose-600 transition-all shadow-sm hover:shadow-md disabled:opacity-50 py-3 px-0"
                style={{
                  cursor: anulando ? "not-allowed" : "pointer"
                }}
              >
                {anulando ? "Anulando..." : "Sí, anular"}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ═══ MODAL: PEDIDOS ENTREGADOS EN COCINA POR CONFIRMAR ═══ */}
      {modalPorConfirmarOpen && pedidosPorConfirmar.length > 0 && (
        <div
          onClick={() => setModalPorConfirmarOpen(false)}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[55] p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl modal-card"
          >
            <div className="flex items-center justify-between shrink-0 gap-3 border-b border-slate-100 py-4 px-6">
              <div className="min-w-0">
                <h2 className="font-bold text-lg text-slate-800">
                  {pedidosPorConfirmar.length} pedido
                  {pedidosPorConfirmar.length === 1 ? "" : "s"} entregado
                  {pedidosPorConfirmar.length === 1 ? "" : "s"} en cocina por
                  confirmar
                </h2>
                {busquedaPorConfirmar.trim() && (
                  <p className="text-xs text-slate-400 m-0 mt-0.5">
                    Mostrando {pedidosPorConfirmarFiltrados.length} de {pedidosPorConfirmar.length}
                  </p>
                )}
              </div>
              <button
                onClick={() => setModalPorConfirmarOpen(false)}
                className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-slate-100 transition-colors"
                style={{ border: "none", background: "transparent", cursor: "pointer" }}
              >
                <X size={20} color="#64748b" />
              </button>
            </div>

            {/* Buscar por cliente, observación, #pedido, hora o día */}
            <div className="shrink-0 px-6 pt-4">
              <div className="relative">
                <Search
                  size={16}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={busquedaPorConfirmar}
                  onChange={(e) => setBusquedaPorConfirmar(e.target.value)}
                  placeholder="Buscar por cliente, observación o #pedido…"
                  aria-label="Buscar pedidos por cliente, observación, número, hora o día"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-9 text-sm text-slate-700 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                />
                {busquedaPorConfirmar && (
                  <button
                    type="button"
                    onClick={() => setBusquedaPorConfirmar("")}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 grid h-6 w-6 place-items-center rounded-full text-slate-400 hover:bg-slate-200 hover:text-slate-600 cursor-pointer"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            <div className="modal-body p-4 flex flex-col gap-2">
              {pedidosPorConfirmarFiltrados.length === 0 ? (
                <p className="text-center text-sm text-slate-400 py-6 m-0">
                  Sin pedidos que coincidan con la búsqueda.
                </p>
              ) : (
                pedidosPorConfirmarFiltrados.map((p) => {
                  const etiquetaDia = etiquetaDiaPedido(p.entregada_cocina_at);
                  return (
                    <div
                      key={p.id}
                      className="flex flex-col gap-1.5 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                          <span className="font-semibold text-sm text-indigo-600">
                            #{String(p.id).padStart(3, "0")}
                          </span>
                          <span className="text-slate-400 text-xs">·</span>
                          <span className="text-slate-700 font-medium text-sm truncate">
                            {capitalizarNombre(p.nombre_cliente)}
                          </span>
                          <span className="text-slate-400 text-xs">·</span>
                          <span className="text-amber-700 text-xs font-medium">
                            Entregado {hora12(p.hora_local)}
                          </span>
                          {etiquetaDia && (
                            <span className="inline-flex items-center text-[10px] rounded-full font-semibold bg-amber-100 text-amber-700 border border-amber-200 px-2 py-0.5">
                              {etiquetaDia}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            title="Ver detalle"
                            aria-label={`Ver detalle de la venta ${p.id}`}
                            onClick={() => verDetalle(p.id)}
                            disabled={cargandoDetalle}
                            className="w-8 h-8 rounded-lg flex items-center justify-center bg-white border border-slate-200 text-slate-500 transition-all hover:bg-indigo-600 hover:border-indigo-600 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 cursor-pointer disabled:opacity-50 disabled:cursor-progress"
                          >
                            {cargandoDetalle ? (
                              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                            ) : (
                              <Info size={15} aria-hidden="true" />
                            )}
                          </button>
                          <button
                            onClick={() => setEntregarId(p.id)}
                            className="text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors py-1.5 px-3"
                            style={{ cursor: "pointer" }}
                          >
                            Confirmar
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-slate-600 m-0 break-words">
                        <span className="font-semibold text-amber-700">Observación: </span>
                        {p.observacion ? (
                          p.observacion
                        ) : (
                          <span className="text-slate-400">Sin observación</span>
                        )}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal confirmar entregar */}
      {/* z-[85]: se abre también desde el detalle de venta (z-[70]). */}
      {entregarId && (
        <div

          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[85] p-4"
        >
          <div

            className="bg-white rounded-2xl w-full max-w-md shadow-2xl text-center p-8"
          >
            <div

              className="w-16 h-16 bg-emerald-50 rounded-2xl flex items-center justify-center mb-6 m-auto m-auto"
            >
              <CircleCheckBig size={32} className="text-emerald-500" />
            </div>
            <p

              className="font-bold text-xl text-slate-800 mb-3"
            >
              ¿Marcar como entregada?
            </p>
            <p

              className="text-sm text-slate-500 leading-relaxed mb-4"
            >
              La venta{" "}
              <span className="font-semibold text-indigo-600">
                #{String(entregarId).padStart(3, "0")}
              </span>{" "}
              pasará a estado <strong>Entregada</strong>. ¿Confirmas?
            </p>
            {bloqueoConfirmar ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-left mb-4">
                <p className="text-xs font-semibold text-amber-800 m-0 flex items-center gap-1.5">
                  <Motorbike size={14} aria-hidden="true" />
                  Debes pagar al domiciliario antes de marcarla como entregada
                </p>
                <p className="text-[11px] text-amber-700 m-0 mt-1 tabular-nums">
                  Falta pagar: $
                  {bloqueoConfirmar.domicilio_pendiente_compra.toLocaleString(
                    "es-CO",
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setEntregarId(null);
                    abrirPagoDomiciliario(bloqueoConfirmar);
                  }}
                  className="mt-2.5 inline-flex items-center justify-center gap-2 w-full min-h-[40px] border border-violet-200 rounded-xl text-sm font-semibold text-violet-700 bg-white hover:bg-violet-50 transition-colors px-3"
                  style={{ cursor: "pointer" }}
                >
                  <Motorbike size={15} aria-hidden="true" />
                  Pagar domiciliario
                </button>
              </div>
            ) : (
              <span className="text-xs text-amber-600">
                Se descontarán los productos del inventario.
              </span>
            )}
            <div className="flex gap-3">
              <button
                onClick={() => setEntregarId(null)}
                disabled={entregando}

                className="flex-1 border border-slate-300 rounded-xl text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 transition-all pt-3 pb-3"
              >
                Cancelar
              </button>
              <button
                onClick={() => entregarVenta(entregarId)}
                disabled={entregando || Boolean(bloqueoConfirmar)}
                title={
                  bloqueoConfirmar
                    ? "Debes pagar al domiciliario primero"
                    : undefined
                }

                className="flex-1 border-none rounded-xl bg-emerald-500 text-white text-sm font-semibold hover:bg-emerald-600 transition-all shadow-sm hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed pt-3 pb-3"
              >
                {entregando ? "Guardando..." : "Sí, entregar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ MODAL DETALLE VENTA ═══ */}
      {/* z-[70]: se abre también desde el listado "por confirmar" (z-[55]) y
          debe quedar por encima; el comprobante (z-[75]) y el abono (z-[80]) van
          encima de este. */}
      {detalleVenta && (
        <div

          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[70] p-3 sm:p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="detalle-venta-titulo"
            className="bg-white rounded-2xl w-full max-w-4xl shadow-2xl modal-card"
          >
            {/* header */}
            <header className="shrink-0 border-b border-slate-200 bg-indigo-50/70 px-5 py-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  {/* Título real del diálogo: el h2 agrupa el rótulo, el número
                      y el estado, así el lector de pantalla anuncia
                      "Detalle de venta #007 Entregada". */}
                  <h2 id="detalle-venta-titulo" className="m-0">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Detalle de venta
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-2.5">
                      <span className="text-2xl font-bold text-slate-800 tabular-nums">
                        #{String(detalleVenta.id).padStart(3, "0")}
                      </span>
                      <span
                        className="inline-flex items-center gap-1.5 text-[11px] rounded-full font-semibold border py-1 px-2.5"
                        style={{
                          background: ESTADOS_CONFIG[detalleVenta.estado]?.bg,
                          color: ESTADOS_CONFIG[detalleVenta.estado]?.color,
                          borderColor: ESTADOS_CONFIG[detalleVenta.estado]?.border,
                        }}
                      >
                        {ESTADOS_CONFIG[detalleVenta.estado]?.icon}
                        {ESTADOS_CONFIG[detalleVenta.estado]?.label}
                      </span>
                    </span>
                  </h2>
                  <p className="text-sm text-slate-600 m-0 mt-1 truncate">
                    <strong className="font-semibold text-slate-800">
                      {capitalizarNombre(detalleVenta.nombre_cliente)}
                    </strong>
                    {detalleVenta.recoge_en_local ? (
                      <>
                        <span className="text-slate-300 mx-1.5">·</span>
                        <span className="text-cyan-700 font-medium">
                          Recoge en el local
                        </span>
                      </>
                    ) : (
                      detalleVenta.direccion_entrega && (
                        <>
                          <span className="text-slate-300 mx-1.5">·</span>
                          <span className="text-slate-500">
                            {detalleVenta.direccion_entrega}
                          </span>
                        </>
                      )
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetalleVenta(null)}
                  aria-label="Cerrar detalle de venta"
                  className="shrink-0 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-white hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 transition-colors"
                >
                  <X size={20} aria-hidden="true" />
                </button>
              </div>
            </header>

            <div

              className="modal-body flex flex-col gap-6 p-5"
            >
              {/* info general */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    label: "Total",
                    value: detalleVenta.total,
                    bg: "#eef2ff",
                    color: "#4f46e5",
                  },
                  {
                    label: "Total abonado",
                    value: detalleVenta.total_abonado,
                    bg: "#f0fdf4",
                    color: "#15803d",
                  },
                  {
                    label: "Saldo pendiente",
                    value: detalleVenta.saldo_pendiente,
                    bg:
                      detalleVenta.saldo_pendiente > 0 ? "#fef9e7" : "#f0fdf4",
                    color:
                      detalleVenta.saldo_pendiente > 0 ? "#b45309" : "#15803d",
                  },
                ].map((item, i) => (
                  <div
                    key={i}
                    className="rounded-2xl text-center border border-slate-100 p-4"
                    style={{ background: item.bg }}
                  >
                    <p
                      className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider m-0 mb-1"

                    >
                      {item.label}
                    </p>
                    <p
                      className="text-2xl font-bold m-0"
                      style={{ color: item.color }}
                    >
                      ${item.value?.toLocaleString("es-CO") ?? "0"}
                    </p>
                  </div>
                ))}
              </div>

              {/* Observación del pedido (editable desde cocina; aquí solo lectura) */}
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 m-0 mb-1">
                  Observación
                </p>
                <p
                  className={`text-sm m-0 whitespace-pre-wrap break-words ${
                    detalleVenta.observacion ? "text-slate-700" : "text-slate-400"
                  }`}
                >
                  {detalleVenta.observacion || "Sin observación"}
                </p>
              </div>

              {/* Desglose productos / domicilio (solo si la venta tiene domicilio) */}
              {Number(detalleVenta.valor_domicilio) > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                      Productos
                    </p>
                    <dl className="space-y-1 text-sm">
                      <div className="flex justify-between">
                        <dt className="text-slate-500">Subtotal</dt>
                        <dd className="font-medium text-slate-700">
                          ${Number(detalleVenta.subtotal_productos ?? 0).toLocaleString("es-CO")}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-slate-500">Pagado</dt>
                        <dd className="font-medium text-emerald-600">
                          ${Number(detalleVenta.productos_pagado ?? 0).toLocaleString("es-CO")}
                        </dd>
                      </div>
                      <div className="flex justify-between border-t border-slate-200 pt-1">
                        <dt className="text-slate-500">Pendiente</dt>
                        <dd className="font-semibold text-amber-600">
                          ${Number(detalleVenta.productos_pendiente ?? 0).toLocaleString("es-CO")}
                        </dd>
                      </div>
                    </dl>
                  </div>
                  <div className="rounded-2xl border border-violet-200 bg-violet-50 p-4">
                    <p className="text-xs font-semibold text-violet-600 uppercase tracking-wider mb-2">
                      Domicilio
                    </p>
                    <dl className="space-y-1 text-sm">
                      <div className="flex justify-between">
                        <dt className="text-slate-500">Valor</dt>
                        <dd className="font-medium text-slate-700">
                          ${Number(detalleVenta.valor_domicilio ?? 0).toLocaleString("es-CO")}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-slate-500">Pagado</dt>
                        <dd className="font-medium text-emerald-600">
                          ${Number(detalleVenta.domicilio_pagado ?? 0).toLocaleString("es-CO")}
                        </dd>
                      </div>
                      <div className="flex justify-between border-t border-violet-200 pt-1">
                        <dt className="text-slate-500">Pendiente</dt>
                        <dd className="font-semibold text-violet-700">
                          ${Number(detalleVenta.domicilio_pendiente ?? 0).toLocaleString("es-CO")}
                        </dd>
                      </div>
                    </dl>

                    {/* Pago AL DOMICILIARIO (compras de domicilio). Va separado del
                        cobro al cliente de arriba para no mezclar los dos flujos. */}
                    {mostrarPagoDomiciliario && (
                      <div className="mt-3 pt-3 border-t border-violet-200">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-violet-600 m-0 mb-1.5">
                          Pago al domiciliario
                        </p>
                        {domiciliarioPagado ? (
                          <span
                            className={`inline-flex items-center gap-1.5 text-[11px] rounded-full font-semibold border py-1 px-2.5 ${
                              ventaAnulada
                                ? "bg-slate-100 text-slate-600 border-slate-200"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200"
                            }`}
                          >
                            <CircleCheckBig size={13} aria-hidden="true" />
                            Domicilio pagado al domiciliario
                          </span>
                        ) : pagoDomiciliario > 0 ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] rounded-full font-semibold border py-1 px-2.5 bg-amber-50 text-amber-700 border-amber-200">
                            <Motorbike size={13} aria-hidden="true" />
                            Pagado en parte al domiciliario
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-[11px] rounded-full font-semibold border py-1 px-2.5 bg-white text-slate-500 border-slate-200">
                            <Motorbike size={13} aria-hidden="true" />
                            Domicilio sin pagar al domiciliario
                          </span>
                        )}
                        <p className="text-[11px] text-slate-600 m-0 mt-1.5 tabular-nums">
                          Pagado: ${pagoDomiciliario.toLocaleString("es-CO")}
                          {!domiciliarioPagado && pendienteDomiciliario > 0 && (
                            <>
                              {" "}
                              · Falta: $
                              {pendienteDomiciliario.toLocaleString("es-CO")}
                            </>
                          )}
                        </p>
                        {!ventaAnulada && (
                          <button
                            type="button"
                            disabled={domiciliarioPagado}
                            title={
                              domiciliarioPagado
                                ? "Domicilio ya pagado al domiciliario"
                                : "Pagar al domiciliario"
                            }
                            aria-label={`Pagar al domiciliario la venta ${detalleVenta.id}`}
                            onClick={() =>
                              abrirPagoDomiciliario({
                                id_venta: detalleVenta.id,
                                nombre_cliente: detalleVenta.nombre_cliente,
                                valor_domicilio: valorDomicilioDetalle,
                                domicilio_pendiente_compra: pendienteDomiciliario,
                              })
                            }
                            className="mt-2 inline-flex items-center justify-center gap-2 min-h-[38px] w-full border border-violet-200 rounded-xl text-xs font-semibold text-violet-700 bg-white hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 transition-colors px-3 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white"
                            style={{
                              cursor: domiciliarioPagado ? "not-allowed" : "pointer",
                            }}
                          >
                            <Motorbike size={15} aria-hidden="true" />
                            {domiciliarioPagado
                              ? "Domicilio pagado"
                              : "Pagar domiciliario"}
                          </button>
                        )}
                        {!ventaAnulada && !domiciliarioPagado && (
                          <p className="text-[11px] text-amber-700 m-0 mt-1.5">
                            Paga al domiciliario para poder marcar la venta como
                            entregada.
                          </p>
                        )}
                        {ventaAnulada && pagoDomiciliario > 0 && (
                          <p className="text-[11px] text-slate-400 m-0 mt-1">
                            La venta está anulada, pero la compra del domicilio no se
                            anula.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* productos */}
              <div>
                <p

                  className="text-base font-semibold text-slate-700 flex items-center gap-3 mb-4"
                >
                  <span className="w-1.5 h-5 rounded-full bg-indigo-500" />
                  Productos
                </p>
                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  <table className="w-full border-collapse">
                    <thead className="bg-slate-50">
                      <tr>
                        {/* Números a la derecha: se comparan mejor en vertical. */}
                        {[
                          { label: "Producto", align: "left" },
                          { label: "Cantidad", align: "right" },
                          { label: "Precio unit.", align: "right" },
                          { label: "Subtotal", align: "right" },
                        ].map((col) => (
                          <th
                            key={col.label}

                            className={`text-xs font-semibold text-slate-400 uppercase tracking-wider py-2.5 px-3 ${
                              col.align === "right" ? "text-right" : "text-left"
                            }`}
                          >
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {detalleVenta.detalle?.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}

                            className="text-center text-slate-400 text-sm py-6 px-3"
                          >
                            Sin productos registrados
                          </td>
                        </tr>
                      ) : (
                        detalleVenta.detalle?.map((d, i) => (
                          <tr
                            key={i}
                            className="border-t border-slate-100 hover:bg-slate-50/60 transition-colors"
                          >
                            <td

                              className="text-sm text-slate-700 font-medium py-2.5 px-3"
                            >
                              <div className="flex items-center gap-2 flex-wrap">
                                <span>{d.nombre_producto}</span>
                                {d.es_combo ? (
                                  <span
                                    className={`text-[10px] font-semibold rounded-full border py-0.5 px-2 ${
                                      Array.isArray(d.combo_productos)
                                        ? "text-violet-700 bg-violet-50 border-violet-200"
                                        : "text-slate-600 bg-slate-100 border-slate-200"
                                    }`}
                                  >
                                    {Array.isArray(d.combo_productos)
                                      ? "Personalizado"
                                      : "Catálogo"}
                                  </span>
                                ) : null}
                              </div>
                              {Array.isArray(d.combo_productos) &&
                                d.combo_productos.length > 0 && (
                                  <ul className="mt-1 space-y-0.5 font-normal">
                                    {d.combo_productos.map((p, idx) => (
                                      <li
                                        key={`${p.producto_id}-${idx}`}
                                        className="text-xs text-slate-500"
                                      >
                                        ·{" "}
                                        {productosRef.current?.[
                                          Number(p.producto_id)
                                        ] || `Producto #${p.producto_id}`}{" "}
                                        × {p.cantidad_unidades}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                            </td>
                            <td

                              className="text-sm text-slate-500 text-right py-2.5 px-3"
                            >
                              {d.cantidad}
                            </td>
                            <td

                              className="text-sm text-slate-500 text-right py-2.5 px-3"
                            >
                              ${d.precio_unitario?.toLocaleString("es-CO")}
                            </td>
                            <td

                              className="text-sm font-semibold text-slate-700 text-right py-2.5 px-3"
                            >
                              ${d.subtotal?.toLocaleString("es-CO")}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* abonos */}
              <div>
                <p

                  className="text-base font-semibold text-slate-700 flex items-center gap-3 mb-4"
                >
                  <span className="w-1.5 h-5 rounded-full bg-indigo-500" />
                  Historial de abonos
                </p>
                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  <table className="w-full border-collapse">
                    <thead className="bg-slate-50">
                      <tr>
                        {[
                          { label: "Fecha", align: "left" },
                          { label: "Monto", align: "right" },
                          { label: "Medio de pago", align: "left" },
                          { label: "Observación", align: "left" },
                        ].map((col) => (
                          <th
                            key={col.label}

                            className={`text-xs font-semibold text-slate-400 uppercase tracking-wider py-2.5 px-3 ${
                              col.align === "right" ? "text-right" : "text-left"
                            }`}
                          >
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {detalleVenta.abonos?.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="text-center py-8 text-slate-400 text-sm"
                          >
                            Sin abonos registrados
                          </td>
                        </tr>
                      ) : (
                        detalleVenta.abonos?.map((a) => (
                          <tr
                            key={a.id}
                            className="border-t border-slate-100 hover:bg-slate-50/60 transition-colors"
                          >
                            <td

                              className="text-sm text-slate-500 py-2.5 px-3"
                            >
                              {a.fecha}
                            </td>
                            <td
                              className="text-sm font-semibold text-green-600 text-right py-2.5 px-3"
                            >
                              <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                <span>${a.monto?.toLocaleString("es-CO")}</span>
                                {a.es_domicilio && (
                                  <span className="inline-flex items-center text-[10px] rounded-full font-semibold bg-violet-50 text-violet-700 border border-violet-200 py-0.5 px-2">
                                    Domicilio
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3">
                              <MedioPagoBadge
                                medioPago={a.medio_pago}
                                nombre={a.medio_pago_nombre}
                              />
                            </td>
                            <td

                              className="text-sm text-slate-400 py-2.5 px-3"
                            >
                              {a.observacion ?? "—"}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* footer: resumen a la izquierda, acciones a la derecha */}
            <footer className="shrink-0 border-t border-slate-200 bg-slate-50/80 px-5 py-4 safe-bottom">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0">
                  {Number(detalleVenta.saldo_pendiente) > 0 ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-full py-1.5 px-3 tabular-nums">
                      <Clock size={13} aria-hidden="true" />
                      Saldo: $
                      {Number(detalleVenta.saldo_pendiente).toLocaleString("es-CO")}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full py-1.5 px-3">
                      <CheckCircle2 size={13} aria-hidden="true" />
                      Venta pagada
                    </span>
                  )}
                  <span className="text-xs text-slate-500 truncate">
                    Entrega: {formatearFechaColombia(detalleVenta.fecha_entrega)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2.5">
                  {/* Entregar: misma regla que la tabla (solo pendientes).
                      Bloqueado mientras no se le haya pagado al domiciliario. */}
                  {detalleVenta.estado === "pendiente" && (
                    <button
                      type="button"
                      onClick={() => setEntregarId(detalleVenta.id)}
                      disabled={Boolean(bloqueoDetalle)}
                      title={
                        bloqueoDetalle
                          ? "Debes pagar al domiciliario antes de marcarla como entregada"
                          : undefined
                      }
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] border border-emerald-200 rounded-xl text-sm font-semibold text-emerald-700 bg-white hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 transition-colors px-4 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white"
                      style={{
                        cursor: bloqueoDetalle ? "not-allowed" : "pointer",
                      }}
                    >
                      <CircleCheckBig size={16} aria-hidden="true" />
                      Entregar
                    </button>
                  )}
                  {/* Cobro: venta fija para NuevoAbonoModal (montos precargados). */}
                  {detalleVenta.estado !== "anulada" &&
                    Number(detalleVenta.saldo_pendiente) > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPagoVenta({
                            id_venta: detalleVenta.id,
                            nombre_cliente: detalleVenta.nombre_cliente,
                            total: detalleVenta.total,
                            saldo_pendiente: detalleVenta.saldo_pendiente,
                            valor_domicilio: detalleVenta.valor_domicilio,
                            productos_pendiente: detalleVenta.productos_pendiente,
                            domicilio_pendiente: detalleVenta.domicilio_pendiente,
                            estado: detalleVenta.estado,
                          })
                        }
                        className="inline-flex items-center justify-center gap-2 min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold transition-all shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 px-4"
                        style={{ cursor: "pointer" }}
                      >
                        <Banknote size={16} aria-hidden="true" />
                        Pagar / Abonar
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => verComprobante(detalleVenta.id)}
                    disabled={cargandoComprobante}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] border border-indigo-200 rounded-xl text-sm font-semibold text-indigo-600 bg-white hover:bg-indigo-50 disabled:opacity-60 disabled:cursor-progress focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 transition-colors px-4"
                    style={{ cursor: "pointer" }}
                  >
                    {cargandoComprobante ? (
                      <span className="w-4 h-4 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <Receipt size={16} aria-hidden="true" />
                    )}
                    {cargandoComprobante ? "Cargando..." : "Ver comprobante"}
                  </button>
                </div>
              </div>
            </footer>
          </div>
        </div>
      )}
      {/* Modal comprobante */}
      {/* z-[75]: se abre desde el footer del detalle (z-[70]). */}
      {mostrarComprobante && comprobante && (
        <div

          className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[75] no-print p-4"
        >
          <div className="bg-white rounded-2xl w-full max-w-3xl shadow-2xl modal-card print-container">
            {/* Header del comprobante */}
            <div

              className="flex items-center justify-between shrink-0 border-b border-slate-200 bg-indigo-50 no-print py-4 px-6"
            >
              <div>
                <h3 className="font-bold text-lg text-slate-800">
                  Comprobante {comprobante.numero}
                </h3>
                <p className="text-sm text-slate-500">
                  Fecha de emisión: {formatearFechaColombia(comprobante.fecha_emision)}
                </p>
              </div>
              <div className="flex gap-2 no-print">
                <button
                  onClick={() => imprimirComprobante(comprobante)}
                  className="flex items-center gap-2 bg-indigo-600 text-white rounded-xl text-sm hover:bg-indigo-700 transition-colors py-2 px-4"

                >
                  <Printer size={16} />
                  Imprimir
                </button>
                <button
                  onClick={() => setMostrarComprobante(false)}
                  className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-slate-200 transition-colors"
                >
                  <X size={18} color="#64748b" />
                </button>
              </div>
            </div>

            {/* Contenido imprimible */}
            <div

              className="modal-body print-content p-6"
            >
              {/* Datos del cliente y venta */}
              <div

                className="grid grid-cols-2 gap-4 mb-6"
              >
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wider">
                    Cliente
                  </p>
                  <p className="font-medium text-slate-800">
                    {comprobante.nombre_cliente}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wider">
                    N° Venta
                  </p>
                  <p className="font-medium text-slate-800">
                    #{String(comprobante.venta_id).padStart(3, "0")}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wider">
                    Fecha de venta
                  </p>
                  <p className="font-medium text-slate-800">
                    {formatearFechaColombia(comprobante.fecha_venta)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wider">
                    Fecha de entrega
                  </p>
                  <p className="font-medium text-slate-800">
                    {formatearFechaColombia(comprobante.fecha_entrega)}
                  </p>
                </div>
              </div>

              {/* Detalle de productos */}
              <table

                className="w-full border-collapse mb-6"
              >
                <thead>
                  <tr className="bg-slate-100">
                    <th

                      className="text-left text-xs font-semibold text-slate-500 uppercase py-2 px-4"
                    >
                      Producto
                    </th>
                    <th

                      className="text-left text-xs font-semibold text-slate-500 uppercase py-2 px-4"
                    >
                      Cantidad
                    </th>
                    <th

                      className="text-left text-xs font-semibold text-slate-500 uppercase py-2 px-4"
                    >
                      Precio unit.
                    </th>
                    <th

                      className="text-left text-xs font-semibold text-slate-500 uppercase py-2 px-4"
                    >
                      Subtotal
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {comprobante.detalle?.map((item, idx) => (
                    <tr key={idx} className="border-b border-slate-100">
                      <td

                        className="text-sm text-slate-700 py-2 px-4"
                      >
                        {item.nombre_producto}
                      </td>
                      <td

                        className="text-sm text-slate-600 py-2 px-4"
                      >
                        {item.cantidad}
                      </td>
                      <td

                        className="text-sm text-slate-600 py-2 px-4"
                      >
                        ${item.precio_unitario?.toLocaleString("es-CO")}
                      </td>
                      <td

                        className="text-sm text-slate-700 font-medium py-2 px-4"
                      >
                        ${item.subtotal?.toLocaleString("es-CO")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Totales */}
              <div className="flex justify-end">
                <div className="w-64">
                  <div
                    className="flex justify-between border-b border-slate-200 pt-2 pb-2"
                  >
                    <span className="text-sm text-slate-500">Subtotal</span>
                    <span className="text-sm text-slate-800">
                      ${Number(comprobante.subtotal_productos ?? comprobante.total ?? 0).toLocaleString("es-CO")}
                    </span>
                  </div>
                  {Number(comprobante.valor_domicilio) > 0 && (
                    <div className="flex justify-between border-b border-slate-200 pt-2 pb-2">
                      <span className="text-sm text-slate-500">Domicilio</span>
                      <span className="text-sm text-slate-800">
                        ${Number(comprobante.valor_domicilio).toLocaleString("es-CO")}
                      </span>
                    </div>
                  )}
                  <div

                    className="flex justify-between border-b border-slate-200 pt-2 pb-2"
                  >
                    <span className="text-sm text-slate-500">Descuento</span>
                    <span className="text-sm text-slate-800">$0</span>
                  </div>
                  <div

                    className="flex justify-between pt-2 pb-2"
                  >
                    <span className="font-semibold text-slate-800">Total</span>
                    <span className="font-bold text-indigo-600">
                      ${comprobante.total?.toLocaleString("es-CO")}
                    </span>
                  </div>
                </div>
              </div>

              {/* Abonos si existen */}
              {comprobante.abonos?.length > 0 && (
                <div className="mt-6">
                  <h4

                    className="text-sm font-semibold text-slate-700 mb-2"
                  >
                    Abonos registrados
                  </h4>
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full">
                      <thead className="bg-slate-50">
                        <tr>
                          <th

                            className="text-xs text-slate-500 py-2 px-4"
                          >
                            Fecha
                          </th>
                          <th

                            className="text-xs text-slate-500 py-2 px-4"
                          >
                            Monto
                          </th>
                          <th

                            className="text-xs text-slate-500 py-2 px-4"
                          >
                            Medio
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {comprobante.abonos.map((abono, i) => (
                          <tr key={i} className="border-t border-slate-100">
                            <td

                              className="text-sm py-2 px-4"
                            >
                              {abono.fecha}
                            </td>
                            <td

                              className="text-sm text-green-600 py-2 px-4"
                            >
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span>${abono.monto?.toLocaleString("es-CO")}</span>
                                {abono.es_domicilio && (
                                  <span className="text-[11px] text-violet-700 font-medium">(domicilio)</span>
                                )}
                              </div>
                            </td>
                            <td

                              className="text-sm py-2 px-4"
                            >
                              <MedioPagoBadge
                                medioPago={abono.medio_pago}
                                nombre={abono.medio_pago_nombre}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {avisoAnulacion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div role="alertdialog" aria-modal="true" className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 modal-card">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center shrink-0">
                <AlertTriangle size={20} className="text-amber-600" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-800 m-0">
                  Venta #{String(avisoAnulacion.ventaId).padStart(3, "0")} anulada
                </h3>
                <p className="text-sm text-slate-600 mt-2 mb-0">
                  Esta venta tenía {avisoAnulacion.cantidad}{" "}
                  {avisoAnulacion.cantidad === 1 ? "compra" : "compras"} de domicilio por{" "}
                  <strong>${avisoAnulacion.total.toLocaleString("es-CO")}</strong>. Las compras{" "}
                  <strong>no se anulan automáticamente</strong> (el egreso ya quedó en su corte).
                  Si corresponde, elimínalas manualmente en Compras.
                </p>
                {avisoAnulacion.mensaje && (
                  <p className="text-xs text-slate-400 mt-2 mb-0">{avisoAnulacion.mensaje}</p>
                )}
              </div>
            </div>
            <div className="flex justify-end mt-5">
              <button
                type="button"
                onClick={() => setAvisoAnulacion(null)}
                className="bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl py-2.5 px-5"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
      {ventaDomicilio && (
        <ModalCompra
          compra={null}
          proveedores={proveedoresActivos}
          ventaFija={ventaDomicilio}
          zIndex={detalleVenta ? 80 : 50}
          onClose={() => setVentaDomicilio(null)}
          onGuardar={async (data, medioPago) => {
            await crearCompra(data, medioPago);
            fetchVentas(pagina, 20, balance?.corte_id, busqueda, { silent: true });
            fetchPorConfirmar({ silent: true });
            // Si el detalle de esa venta está abierto, refrescarlo para que
            // cambie el estado del pago al domiciliario y se habilite Entregar.
            if (
              detalleVenta &&
              String(detalleVenta.id) === String(data.venta_id)
            ) {
              verDetalle(detalleVenta.id);
            }
          }}
        />
      )}
      <NuevaVentaModal
        open={modalNuevaVenta}
        onClose={() => setModalNuevaVenta(false)}
        onVentaCreada={() => {
          // Refresco SILENCIOSO: con `fetchVentas` normal la página entra en
          // estado de carga y se desmonta (incluido el modal), lo que en
          // celulares con red lenta se ve como "se puso todo en blanco".
          // El modal muestra "Venta registrada" 1 s y él mismo se cierra.
          setBusqueda("");
          setBusquedaInput("");
          fetchVentas(1, 20, balance?.corte_id, "", { silent: true });
          cargarIngresosCorte(); // la venta puede traer abonos iniciales
        }}
      />
      <EditarVentaModal
        open={editarModalOpen}
        onClose={() => setEditarModalOpen(false)}
        onVentaEditada={(ventaEditadaId) => {
          // Mismo criterio que al crear: refresco silencioso para no desmontar
          // la página mientras se pinta la tabla.
          setBusqueda("");
          setBusquedaInput("");
          fetchVentas(1, 20, balance?.corte_id, "", { silent: true });
          cargarIngresosCorte(); // la edición puede alterar abonos/total
          // La venta pudo moverse al próximo corte: refrescar su detalle si está
          // abierto y el resumen/balance del próximo corte si ya estaba cargado.
          if (
            ventaEditadaId != null &&
            detalleVenta &&
            String(detalleVenta.id) === String(ventaEditadaId)
          ) {
            verDetalle(ventaEditadaId);
          }
          const balanceCortes = useBalanceStore.getState();
          if (balanceCortes.resumenFuturo) balanceCortes.fetchResumenFuturo();
          else if (balanceCortes.balance) balanceCortes.fetchBalance(true);
          setEditarModalOpen(false);
        }}
      />
      {/* ═══ MODAL PAGAR / ABONAR (abierto desde el detalle de venta) ═══ */}
      {/* Se apila por encima del detalle (z-[70]) con capaClase. */}
      <NuevoAbonoModal
        open={Boolean(pagoVenta)}
        ventaFija={pagoVenta}
        capaClase="z-[80]"
        onClose={() => setPagoVenta(null)}
        onAbonoCreado={() => {
          const id = pagoVenta?.id_venta;
          setPagoVenta(null);
          // El medio de pago de la fila puede haber cambiado: se invalida la
          // caché y fetchVentas la vuelve a pedir.
          if (id != null) invalidarVenta(id);
          // El detalle sigue abierto: se refresca con los abonos nuevos.
          if (id != null) verDetalle(id);
          fetchVentas(pagina, 20, balance?.corte_id, busqueda, { silent: true });
          cargarIngresosCorte(); // el abono entra al corte
        }}
      />
    </div>
  );
}

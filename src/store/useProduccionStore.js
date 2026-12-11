import { create } from 'zustand';
import {
  getEmpleadosActivos,
  getProductosProduccion,
  postProduccionEmpleado,
  getRegistros,
} from '../api/produccionapi';

const mensajeError = (e, porDefecto) =>
  e?.response?.data?.mensaje || e?.response?.data?.error || porDefecto;

// El backend puede devolver un array directo o envuelto en { datos } / { data }.
const listaDe = (data) => {
  if (Array.isArray(data)) return data;
  return data?.datos || data?.data || [];
};

// Los registros vienen en `items`; si falta, se trata como lista vacía.
const listaRegistros = (data) => (Array.isArray(data?.items) ? data.items : []);

// Secuencias para descartar respuestas viejas (polling o recargas rápidas).
let seqEmpleados = 0;
let seqProductos = 0;
let seqRegistros = 0;

export const useProduccionStore = create((set, get) => ({
  empleados: [],
  // Productos del empleado seleccionado (con `asignado`, asignados primero).
  productos: [],
  cargandoProductos: false,
  errorProductos: null,
  cargando: false,
  error: null,
  guardando: false,
  errorModal: null,

  // Registros recientes (últimos 5 por empleado activo).
  registros: [],
  cargandoRegistros: false,
  errorRegistros: null,
  ultimaCargaRegistros: null,

  // Carga inicial de empleados. Los productos dependen del empleado elegido
  // (ver cargarProductos). silencioso = true en el polling.
  cargar: async ({ silencioso = false } = {}) => {
    if (!silencioso) set({ cargando: true });
    const miSeqEmp = ++seqEmpleados;
    try {
      const resEmp = await getEmpleadosActivos();
      if (miSeqEmp === seqEmpleados) set({ empleados: listaDe(resEmp.data), error: null });
    } catch (e) {
      set({ error: mensajeError(e, 'No se pudo cargar la información de producción') });
    } finally {
      if (!silencioso) set({ cargando: false });
    }
  },

  // Productos para un empleado. Se descartan respuestas de un empleado
  // anterior (cambio rápido de selección). 404 = el empleado se desactivó con
  // el kiosco abierto: se muestra el mensaje y se recargan los empleados.
  cargarProductos: async (empleadoId) => {
    const miSeq = ++seqProductos;
    set({ productos: [], cargandoProductos: true, errorProductos: null });
    try {
      const res = await getProductosProduccion(empleadoId);
      if (miSeq !== seqProductos) return;
      set({ productos: listaDe(res.data) });
    } catch (e) {
      if (miSeq !== seqProductos) return;
      set({ errorProductos: mensajeError(e, 'No se pudieron cargar los productos') });
      if (e?.response?.status === 404) get().refrescarEmpleados();
    } finally {
      if (miSeq === seqProductos) set({ cargandoProductos: false });
    }
  },

  // Invalida cualquier carga de productos en curso (al cerrar el modal).
  limpiarProductos: () => {
    seqProductos++;
    set({ productos: [], cargandoProductos: false, errorProductos: null });
  },

  // Refresco silencioso de empleados (cada 5 min). Un fallo puntual no
  // debe tapar la lista ya cargada.
  refrescarEmpleados: async () => {
    const miSeq = ++seqEmpleados;
    try {
      const res = await getEmpleadosActivos();
      if (miSeq !== seqEmpleados) return;
      set({ empleados: listaDe(res.data) });
    } catch {
      /* silencioso */
    }
  },

  // Carga los registros recientes. silencioso = true en el polling y tras guardar:
  // no muestra el esqueleto ni pisa los datos con un error puntual.
  cargarRegistros: async ({ silencioso = false } = {}) => {
    const miSeq = ++seqRegistros;
    if (!silencioso) set({ cargandoRegistros: true, errorRegistros: null });
    try {
      const res = await getRegistros();
      if (miSeq !== seqRegistros) return;
      set({
        registros: listaRegistros(res.data),
        ultimaCargaRegistros: Date.now(),
        errorRegistros: null,
      });
    } catch (e) {
      if (miSeq !== seqRegistros) return;
      if (!silencioso) set({ errorRegistros: mensajeError(e, 'No se pudieron cargar los registros') });
    } finally {
      if (!silencioso) set({ cargandoRegistros: false });
    }
  },

  // Devuelve el registro creado o null si falló (deja el mensaje en errorModal).
  guardar: async ({ empleado_id, producto_id, bandejas, unidades_sueltas }) => {
    if (get().guardando) return null;
    set({ guardando: true, errorModal: null });
    try {
      const res = await postProduccionEmpleado({ empleado_id, producto_id, bandejas, unidades_sueltas });
      // El registro nuevo debe aparecer al abrir la pestaña Registros.
      get().cargarRegistros({ silencioso: true });
      return res.data;
    } catch (e) {
      set({ errorModal: mensajeError(e, 'No se pudo guardar la producción') });
      return null;
    } finally {
      set({ guardando: false });
    }
  },

  limpiarError: () => set({ error: null }),
  limpiarErrorModal: () => set({ errorModal: null }),
}));

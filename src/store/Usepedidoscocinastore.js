import { create } from 'zustand';
import {
  getPedidosCocina,
  entregarPedidoCocina,
  actualizarObservacionPedidoCocina,
} from '../api/pedidoscocinaapi';

const mensajeError = (e, porDefecto) =>
  e?.response?.data?.error || e?.response?.data?.mensaje || porDefecto;

// Contador para descartar respuestas viejas si el usuario cambia de fecha
// rápido (flechas de día anterior/siguiente) o coincide con el polling.
let secuenciaPedidos = 0;

export const usePedidosCocinaStore = create((set, get) => ({
  fecha: null, // null = hoy (lo resuelve el backend en hora Colombia)
  data: { fecha: null, pedidos: [], total_pendientes: 0, total_entregados: 0 },
  cargando: false,
  error: null,
  entregando: {}, // { [id]: true } mientras se marca cada pedido
  guardandoObservacion: {}, // { [id]: true } mientras se guarda la observación

  // silencioso = true en el polling: no muestra el spinner ni borra el error de una acción
  cargar: async ({ silencioso = false } = {}) => {
    const idPeticion = ++secuenciaPedidos;
    if (!silencioso) set({ cargando: true });
    try {
      const res = await getPedidosCocina(get().fecha);
      if (idPeticion !== secuenciaPedidos) return; // llegó tarde: hay otra más reciente
      set({ data: res.data, error: null });
    } catch (e) {
      if (idPeticion !== secuenciaPedidos) return;
      // En el polling un fallo puntual (ej. cold start de Render) no debe tapar los datos ya cargados
      set({ error: mensajeError(e, 'No se pudo actualizar los pedidos') });
    } finally {
      if (!silencioso && idPeticion === secuenciaPedidos) set({ cargando: false });
    }
  },

  setFecha: (fecha) => {
    set({ fecha: fecha || null });
    return get().cargar();
  },

  entregar: async (id) => {
    if (get().entregando[id]) return false;
    set((s) => ({ entregando: { ...s.entregando, [id]: true } }));
    try {
      await entregarPedidoCocina(id);
      return true;
    } catch (e) {
      // Si otra tablet ya lo marcó, el refresco de abajo lo saca de la lista
      set({ error: mensajeError(e, 'No se pudo marcar el pedido como entregado') });
      return false;
    } finally {
      set((s) => {
        const { [id]: _omitido, ...resto } = s.entregando;
        return { entregando: resto };
      });
      await get().cargar({ silencioso: true });
    }
  },

  // Devuelve { ok: true } o { ok: false, error } para que la tarjeta/modal
  // puedan mostrar el fallo inline además del aviso global.
  actualizarObservacion: async (id, observacion) => {
    if (get().guardandoObservacion[id]) return { ok: false, error: 'Guardando…' };
    const texto = String(observacion ?? '').trim();
    const valor = texto || null;
    set((s) => ({ guardandoObservacion: { ...s.guardandoObservacion, [id]: true } }));
    try {
      const res = await actualizarObservacionPedidoCocina(id, valor);
      const guardada =
        res?.data?.datos?.observacion !== undefined
          ? res.data.datos.observacion
          : res?.data?.observacion !== undefined
            ? res.data.observacion
            : valor;
      set((s) => ({
        data: {
          ...s.data,
          pedidos: s.data.pedidos.map((p) => (p.id === id ? { ...p, observacion: guardada } : p)),
        },
        error: null,
      }));
      // Refresco silencioso para confirmar lo persistido (no pisa borradores locales).
      get().cargar({ silencioso: true });
      return { ok: true };
    } catch (e) {
      const mensaje = mensajeError(e, 'No se pudo guardar la observación');
      set({ error: mensaje });
      return { ok: false, error: mensaje };
    } finally {
      set((s) => {
        const { [id]: _omitido, ...resto } = s.guardandoObservacion;
        return { guardandoObservacion: resto };
      });
    }
  },

  limpiarError: () => set({ error: null }),
}));
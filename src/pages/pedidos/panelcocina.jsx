import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { usePedidosCocinaStore } from '../../store/Usepedidoscocinastore';

const POLLING_MS = 30000;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

// ══════════════════════════════════════════
// ALERTAS DE TIEMPO
// ══════════════════════════════════════════
// Minutos que faltan para la hora de entrega → color de la card.
// Ajustar aquí si el negocio cambia los umbrales.
const UMBRAL_NARANJA_MIN = 60; // 60 min o menos (y más de 30) -> naranja
const UMBRAL_ROJO_MIN = 30; // 30 min o menos (o ya pasó la hora) -> rojo + titileo
const TICK_RELOJ_MS = 30000; // cada cuánto se recalcula el tiempo restante

// Minutos que faltan para la entrega. Devuelve null si no se puede calcular
// (sin hora definida, fecha inválida, etc.).
const minutosRestantes = (pedido, ahora) => {
  const horaEntrega = pedido?.hora_entrega;
  // El sistema guarda "00:00" cuando el admin no definió hora: no se alerta.
  if (!horaEntrega || String(horaEntrega).slice(0, 5) === '00:00') return null;
  const fechaUtc = pedido?.fecha_entrega;
  if (!fechaUtc) return null;

  // "YYYY-MM-DD HH:mm:ss" viene en UTC. Se arma la ISO con T/Z porque
  // new Date("YYYY-MM-DD HH:mm:ss") se interpretaría en la zona del dispositivo.
  const iso = String(fechaUtc).includes('T')
    ? String(fechaUtc)
    : `${String(fechaUtc).replace(' ', 'T')}Z`;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;

  return (ms - ahora) / 60000;
};

// Nivel de alerta de un pedido: 'normal' | 'naranja' | 'rojo'
const nivelAlerta = (pedido, ahora) => {
  if (!pedido || pedido.estado !== 'pendiente') return 'normal'; // ya entregada por cocina
  if (pedido.entregada_cocina_at) return 'normal';
  const faltan = minutosRestantes(pedido, ahora);
  if (faltan === null) return 'normal';
  if (faltan <= UMBRAL_ROJO_MIN) return 'rojo'; // incluye atrasados (faltan < 0)
  if (faltan <= UMBRAL_NARANJA_MIN) return 'naranja';
  return 'normal';
};

const fmtCOP = (n) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(n || 0);

const iniciales = (nombre = '') =>
  nombre
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || '?';

// "2026-09-29" -> { dia: '29', mes: 'sep' } (sin pasar por Date para evitar corrimientos de zona horaria)
const diaMes = (fechaLocal) => {
  if (!fechaLocal) return { dia: '', mes: '' };
  const [, m, d] = fechaLocal.split('-');
  return { dia: String(Number(d)), mes: MESES[Number(m) - 1] || '' };
};

// "YYYY-MM-DD" de hoy en hora Colombia (el panel trabaja con fechas locales).
const hoyBogota = () => {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const valor = (tipo) => partes.find((p) => p.type === tipo)?.value || '';
  return `${valor('year')}-${valor('month')}-${valor('day')}`;
};

// Suma (o resta) días a una fecha "YYYY-MM-DD". Se opera al mediodía UTC
// para que ningún cambio de offset mueva el día.
const sumarDias = (fecha, delta) => {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(fecha || '') ? fecha : hoyBogota();
  const d = new Date(`${base}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
};

// "14:30" / "14:30:00" / "2026-09-29 14:30:00" / "2026-09-29T14:30:00" -> "2:30 pm" (hora normal 12h)
const formatearHora12 = (hora) => {
  if (!hora) return '';
  const texto = String(hora).trim();

  // Busca el primer "HH:MM" en el texto, sin importar si viene solo, con ":SS" o dentro de una fecha ISO.
  const match = /(\d{1,2}):(\d{2})/.exec(texto);
  if (!match) return texto; // formato inesperado: se muestra tal cual

  let horas = Number(match[1]);
  const minutos = match[2];
  const sufijo = horas >= 12 ? 'pm' : 'am';

  horas = horas % 12;
  if (horas === 0) horas = 12; // 00:xx -> 12:xx am, 12:xx -> 12:xx pm

  return `${horas}:${minutos} ${sufijo}`;
};

const usuarioActual = () => {
  try {
    return JSON.parse(localStorage.getItem('usuario') || 'null');
  } catch {
    return null;
  }
};

const FOCO = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500';
const ETIQUETA = 'text-[10px] font-semibold uppercase tracking-wider text-[#0f1226]';

/* ---------- Piezas pequeñas ---------- */

function Avatar({ nombre, chico = false }) {
  return chico ? (
    <span className="grid h-6 w-6 flex-none place-items-center rounded-full bg-gradient-to-br from-orange-500 to-pink-500 text-[9px] font-bold text-white">
      {iniciales(nombre)}
    </span>
  ) : (
    <span className="grid h-8 w-8 flex-none place-items-center rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 text-[11px] font-bold text-white">
      {iniciales(nombre)}
    </span>
  );
}

function DatosCliente({ pedido }) {
  return (
    <span className="flex min-w-0 flex-col">
      <strong className="text-[20px]">{pedido.nombre_cliente}</strong>
      {pedido.celular && <small className="text-[18px] text-[#0f1226]">📞 {pedido.celular}</small>}
      {pedido.recoge_en_local ? (
        <span className="mt-0.5 self-start whitespace-nowrap rounded-full bg-cyan-100 px-2.5 py-0.5 text-[15px] font-extrabold text-cyan-800">
          Recoge en el local
        </span>
      ) : (
        pedido.direccion && (
          <small className="break-words text-[18px] text-[#0f1226]">📍 {pedido.direccion}</small>
        )
      )}
    </span>
  );
}

function Hora({ pedido }) {
  const { dia, mes } = diaMes(pedido.fecha_entrega_local);
  return (
    <div className="flex flex-wrap items-baseline gap-x-1.5">
      <span className="whitespace-nowrap text-[26px] font-extrabold leading-tight sm:text-[32px]">
        {formatearHora12(pedido.hora_entrega)}
      </span>
      <span className="whitespace-nowrap text-[13px] font-bold text-indigo-600">
        /{dia} /{mes}
      </span>
    </div>
  );
}

function Saldo({ valor, etiqueta, grande = false, compacto = false }) {
  const pagado = !valor || valor <= 0;
  if (pagado) {
    return (
      <div
        className={`flex items-center justify-between rounded-xl bg-green-100 text-green-800 ${
          compacto ? 'px-3 py-1.5 text-[12px]' : 'px-3.5 py-3 text-[13px]'
        }`}
      >
        <span>{etiqueta}</span>
        <strong className={compacto ? 'text-[15px]' : 'text-base'}>Pagado</strong>
      </div>
    );
  }
  return (
    <div
      className={`flex items-center justify-between rounded-xl bg-gradient-to-br from-indigo-600 to-indigo-500 text-white ${
        compacto ? 'px-3 py-1.5 text-[12px]' : 'px-3.5 py-3 text-[13px]'
      }`}
    >
      <span>{etiqueta}</span>
      <strong className={compacto ? 'text-[12px]' : grande ? 'text-[26px]' : 'text-[18px]'}>
        {fmtCOP(valor)}
      </strong>
    </div>
  );
}

/* ---------- Productos de un pedido (card y modal comparten esta lista) ---------- */

// `grande` = true agranda las letras (se usa en el modal de detalle).
// Las cards lo dejan en false y mantienen su tamaño actual.
// La variante congelada viaja en el nombre del combo ("… (Congelado)"):
// venta_detalle no tiene columna propia para frito/congelado.
const esComboCongelado = (it) => /\(congelado\)\s*$/i.test(it?.nombre || '');

function ItemsPedido({ items, expandirTodo = false, grande = false }) {
  const [abiertos, setAbiertos] = useState({});
  const alternar = (id) => setAbiertos((a) => ({ ...a, [id]: !a[id] }));

  // Tamaños según el contexto
  const txItem = grande ? 'text-[17px]' : 'text-sm'; // nombre del producto / combo
  const txComp = grande ? 'text-[16px]' : 'text-[13px]'; // composición del combo
  const txCant = grande ? 'text-[15px]' : 'text-[13px]'; // badge ×cantidad
  const txChip = 'text-[20px]'; // chip COMBO: mismo tamaño que el nombre del cliente (DatosCliente)
  const txFlecha = grande ? 'text-sm' : 'text-xs'; // flecha del combo
  const hFlecha = grande ? 'h-6 w-6 mt-0.5' : 'h-5 w-5 mt-1'; // mt: centra la flecha con el chip (28px)
  // Chip sin salto de línea interno: si no cabe, "PERSONALIZADO" pasa entero a la línea siguiente.
  const chipBase = `whitespace-nowrap rounded-lg px-2.5 py-1 font-extrabold leading-none tracking-wide ${txChip}`;

  return (
    <ul className={`m-0 flex list-none flex-col p-0 ${grande ? 'gap-2' : 'gap-1.5'}`}>
      {items.map((it) => {
        if (it.tipo !== 'combo') {
          return (
            <li key={it.id} className={`flex items-center gap-2 ${txItem}`}>
              <span className={`flex-none rounded-full bg-cyan-500 ${grande ? 'h-2 w-2' : 'h-1.5 w-1.5'}`} />
              <span>{it.nombre}</span>
              {it.cantidad > 1 && (
                <span className={`ml-auto font-bold text-indigo-600 ${txCant}`}>×{it.cantidad}</span>
              )}
            </li>
          );
        }
        const abierto = expandirTodo || abiertos[it.id];
        const comps = it.componentes || [];
        return (
          <li key={it.id}>
            <button
              type="button"
              onClick={() => !expandirTodo && alternar(it.id)}
              aria-expanded={!!abierto}
              disabled={expandirTodo}
              className={`flex w-full items-start gap-2 text-left font-semibold disabled:cursor-default ${FOCO} ${txItem}`}
            >
              <span
                aria-hidden="true"
                className={`grid flex-none place-items-center rounded-md bg-indigo-100 text-indigo-600 transition-transform motion-reduce:transition-none ${hFlecha} ${txFlecha} ${
                  abierto ? 'rotate-0' : '-rotate-90'
                }`}
              >
                ▾
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="flex flex-wrap gap-1.5">
                  <span
                    className={`${chipBase} ${
                      it.personalizado ? 'bg-red-100 text-red-700' : 'bg-violet-100 text-violet-700'
                    }`}
                  >
                    COMBO
                  </span>
                  {it.personalizado && (
                    <span className={`${chipBase} bg-red-100 text-red-700`}>PERSONALIZADO</span>
                  )}
                  {esComboCongelado(it) && (
                    <span className={`${chipBase} bg-cyan-100 text-cyan-700`}>CONGELADO</span>
                  )}
                </span>
                <span className="flex items-baseline gap-2">
                  <span className="min-w-0 wrap-break-word">{it.nombre}</span>
                  {it.cantidad > 1 && (
                    <span className={`ml-auto shrink-0 font-bold text-indigo-600 ${txCant}`}>×{it.cantidad}</span>
                  )}
                </span>
              </span>
            </button>
            {abierto && (
              <ul className={`m-0 mt-1.5 flex list-none flex-col rounded-lg bg-[#f6f7ff] p-2.5 ${grande ? 'ml-8 gap-1.5' : 'ml-7 gap-1'}`}>
                {comps.length === 0 && (
                  <li className={txComp}>Sin detalle de composición</li>
                )}
                {comps.map((c) => (
                  <li key={c.producto_id} className={`flex justify-between ${txComp}`}>
                    <span>{c.nombre.trim()}</span>
                    <span className="font-bold text-indigo-600">×{c.unidades_total ?? c.unidades}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- Observación editable (tarjeta y modal) ---------- */

function ObservacionEditable({
  pedido,
  guardando,
  onGuardar,
  variante = 'card',
}) {
  const [editando, setEditando] = useState(false);
  const [borrador, setBorrador] = useState('');
  const [errorLocal, setErrorLocal] = useState('');
  const textareaRef = useRef(null);
  const esModal = variante === 'modal';

  useEffect(() => {
    if (!editando) return;
    const ta = textareaRef.current;
    if (!ta) return;
    ta.focus();
    const fin = ta.value.length;
    ta.setSelectionRange(fin, fin);
  }, [editando]);

  const abrir = () => {
    setBorrador(pedido.observacion || '');
    setErrorLocal('');
    setEditando(true);
  };

  const cancelar = () => {
    if (guardando) return;
    setEditando(false);
    setErrorLocal('');
  };

  const guardar = async () => {
    if (guardando) return;
    setErrorLocal('');
    const res = await onGuardar(pedido.id, borrador);
    if (res?.ok) {
      setEditando(false);
    } else {
      setErrorLocal(res?.error || 'No se pudo guardar la observación');
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancelar();
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      guardar();
    }
  };

  const vacia = !pedido.observacion;
  const texto = pedido.observacion || 'Sin observaciones…';

  if (!editando) {
    return (
      <button
        type="button"
        onClick={abrir}
        title="Editar observación"
        aria-label={`Editar observación del pedido ${pedido.id}`}
        className={
          esModal
            ? `w-full rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-left transition-colors hover:border-amber-300 hover:bg-amber-100/70 ${FOCO}`
            : `flex min-h-12 w-full flex-col gap-1.5 rounded-lg border border-[#e4e7f3] bg-[#f6f7fc] px-2.5 py-2 text-left text-[13px] transition-colors hover:border-indigo-300 hover:bg-white ${FOCO} ${vacia ? 'text-[#b0b5cc]' : ''}`
        }
      >
        <span className={esModal ? `${ETIQUETA} !text-amber-700` : ETIQUETA}>Observación</span>
        {esModal
          ? <p className={`mt-1 text-sm ${vacia ? 'text-[#b0b5cc]' : ''}`}>{texto}</p>
          : <span className="block">{texto}</span>}
      </button>
    );
  }

  return (
    <div className={esModal ? 'rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5' : 'flex flex-col gap-1.5'}>
      <label
        htmlFor={`obs-${variante}-${pedido.id}`}
        className={`block ${ETIQUETA} ${esModal ? '!text-amber-700' : ''}`}
      >
        Observación
      </label>
      <textarea
        id={`obs-${variante}-${pedido.id}`}
        ref={textareaRef}
        value={borrador}
        onChange={(e) => {
          setBorrador(e.target.value);
          if (errorLocal) setErrorLocal('');
        }}
        onKeyDown={onKeyDown}
        disabled={guardando}
        rows={3}
        placeholder="Escribe una observación…"
        className={`mt-1 w-full resize-y rounded-lg border border-indigo-300 bg-white px-2.5 py-2 text-[13px] text-[#0f1226] placeholder:text-[#b0b5cc] focus:border-indigo-500 disabled:opacity-60 ${FOCO}`}
      />
      {errorLocal && (
        <p role="alert" className="mt-1.5 text-xs font-semibold text-red-700">
          {errorLocal}
        </p>
      )}
      <div className={`flex gap-2 ${esModal ? 'mt-2' : 'mt-1.5'}`}>
        <button
          type="button"
          onClick={guardar}
          disabled={guardando}
          className={`flex-1 rounded-lg bg-indigo-600 px-3 py-2 text-[13px] font-semibold text-white hover:bg-indigo-500 disabled:cursor-progress disabled:opacity-60 ${FOCO}`}
        >
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
        <button
          type="button"
          onClick={cancelar}
          disabled={guardando}
          className={`flex-1 rounded-lg border border-[#e4e7f3] bg-white px-3 py-2 text-[13px] font-semibold text-[#0f1226] hover:bg-[#f6f7fc] disabled:cursor-not-allowed disabled:opacity-60 ${FOCO}`}
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}

/* ---------- Tarjeta ---------- */

function TarjetaPedido({
  pedido,
  ahora,
  entregando,
  onPedirConfirmacion,
  onAbrir,
  guardandoObservacion,
  onGuardarObservacion,
}) {
  const nivel = nivelAlerta(pedido, ahora);
  const faltan = minutosRestantes(pedido, ahora);

  // Chip de texto de apoyo (no depender solo del color).
  let chip = null;
  if (nivel !== 'normal') {
    const esRojo = nivel === 'rojo';
    const atrasado = faltan !== null && faltan < 0;
    const texto = atrasado
      ? 'Atrasado'
      : `Faltan ${Math.max(0, Math.ceil(faltan))} min`;
    chip = (
      <span
        className={`self-start rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
          esRojo
            ? 'alerta-cocina-parpadeo border-red-400 bg-red-100 text-red-700'
            : 'border-orange-300 bg-orange-50 text-orange-700'
        }`}
      >
        {texto}
      </span>
    );
  }

  return (
    <article
      className={`relative overflow-hidden rounded-2xl bg-white shadow-md shadow-indigo-950/10 ${
        nivel === 'naranja' ? 'border-2 border-orange-500' : 'border-2 border-transparent'
      }`}
    >
      {/* Titileo SOLO del borde: overlay absoluto para no hacer parpadear el contenido.
          La animación se define aquí mismo para no tocar tailwind.config. */}
      {nivel === 'rojo' && (
        <>
          <style>{`
            @keyframes alertaCocinaParpadeo {
              0%, 100% { opacity: 1; }
              50% { opacity: 0.1; }
            }
            .alerta-cocina-parpadeo {
              animation: alertaCocinaParpadeo 0.7s steps(1, end) infinite;
            }
            @media (prefers-reduced-motion: reduce) {
              .alerta-cocina-parpadeo { animation: none; }
            }
          `}</style>
          <div
            aria-hidden="true"
            className="alerta-cocina-parpadeo pointer-events-none absolute inset-0 z-10 rounded-2xl border-4 border-red-500"
            style={{ boxShadow: '0 0 0 1px rgba(239,68,68,0.9), 0 0 14px 2px rgba(239,68,68,0.55)' }}
          />
        </>
      )}

      <div className="h-1 bg-gradient-to-r from-indigo-600 to-cyan-500" />

      <div className="flex justify-between px-4 pb-2.5 pt-3.5">
        <div>
          <span className={ETIQUETA}>Pedido #{pedido.id}</span>
          <Hora pedido={pedido} />
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="self-start rounded-full bg-orange-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
            Pendiente
          </span>
          {chip}
        </div>
      </div>

      <button
        type="button"
        onClick={() => onAbrir(pedido.id)}
        className={`flex w-full items-center gap-2.5 border-y border-[#e4e7f3] px-4 py-3 text-left ${FOCO}`}
      >
        <Avatar nombre={pedido.nombre_cliente} />
        <DatosCliente pedido={pedido} />
      </button>

      <div className="flex flex-col gap-1.5 px-4 pt-3">
        <span className={ETIQUETA}>Productos</span>
        <ItemsPedido items={pedido.items} />
      </div>

      <div className="px-4 pt-3">
        <Saldo valor={pedido.saldo_pendiente} etiqueta="Por cobrar" />
      </div>

      <div className="px-4 pt-3">
        <ObservacionEditable
          pedido={pedido}
          guardando={guardandoObservacion}
          onGuardar={onGuardarObservacion}
        />
      </div>

      <div className="flex gap-2 px-4 pb-4 pt-3.5">
        <button
          type="button"
          onClick={() => onAbrir(pedido.id)}
          className={`rounded-xl border border-[#e4e7f3] bg-white px-3.5 py-3 text-sm font-semibold text-indigo-600 ${FOCO}`}
        >
          Ver detalle
        </button>
        <button
          type="button"
          disabled={entregando}
          onClick={() => onPedirConfirmacion(pedido.id)}
          className={`flex-1 rounded-xl bg-gradient-to-br from-indigo-600 to-indigo-500 px-4 py-3 text-[15px] font-bold text-white shadow-lg shadow-indigo-600/30 disabled:cursor-progress disabled:opacity-60 ${FOCO}`}
        >
          {entregando ? 'Marcando…' : 'Entregar'}
        </button>
      </div>
    </article>
  );
}

/* ---------- Modal de detalle ---------- */

function ModalDetalle({
  pedido,
  entregando,
  onPedirConfirmacion,
  onCerrar,
  guardandoObservacion,
  onGuardarObservacion,
}) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCerrar]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f1226]/55 p-4"
      onClick={onCerrar}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Detalle del pedido ${pedido.id}`}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full flex-col overflow-hidden rounded-[18px] bg-white"
        style={{
          zoom: 1.200,
          // sin que el modal se salga de la pantalla: el ancho se limita a
          // (100vw - padding del overlay) ya escalado.
          maxWidth: 'min(42rem, calc((100vw - 2rem) / 1.3125))',
        }}
      >
        <div className="flex justify-between px-5 pb-3 pt-[18px]">
          <div>
            <span className={ETIQUETA}>Detalle del pedido #{pedido.id}</span>
            <Hora pedido={pedido} />
          </div>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            className={`self-start text-base text-[#0f1226] ${FOCO}`}
          >
            ✕
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 px-5 pb-2">
          <div className="flex items-center gap-2.5 rounded-xl border border-[#e4e7f3] bg-[#fafbff] px-4 py-2.5">
            <Avatar nombre={pedido.nombre_cliente} />
            <DatosCliente pedido={pedido} />
          </div>

          <Saldo valor={pedido.saldo_pendiente} etiqueta="Total a cobrar" compacto />

          {/* Los productos y la composición del combo son lo que más se mira:
              esta sección se queda con todo el alto sobrante y scrollea sola,
              así el cliente y el total quedan siempre visibles. */}
          <div className="flex min-h-0 flex-1 flex-col gap-1.5">
            <span className="text-[13px] font-semibold uppercase tracking-wider text-[#0f1226]">Productos</span>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <ItemsPedido items={pedido.items} expandirTodo grande />
            </div>
          </div>

          <ObservacionEditable
            pedido={pedido}
            guardando={guardandoObservacion}
            onGuardar={onGuardarObservacion}
            variante="modal"
          />
        </div>

        <div className="flex px-5 pb-[18px] pt-3.5">
          <button
            type="button"
            disabled={entregando}
            onClick={() => onPedirConfirmacion(pedido.id)}
            className={`flex-1 rounded-xl bg-gradient-to-br from-indigo-600 to-indigo-500 px-4 py-3 text-[15px] font-bold text-white shadow-lg shadow-indigo-600/30 disabled:cursor-progress disabled:opacity-60 ${FOCO}`}
          >
            {entregando ? 'Marcando…' : 'Entregar'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Modal de confirmación de entrega ---------- */

function ModalConfirmarEntrega({ pedido, entregando, onConfirmar, onCerrar }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !entregando && onCerrar();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCerrar, entregando]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0f1226]/55 p-4"
      onClick={() => !entregando && onCerrar()}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={`Confirmar entrega del pedido ${pedido.id}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm overflow-hidden rounded-[18px] bg-white shadow-xl"
      >
        <div className="h-1 bg-gradient-to-r from-indigo-600 to-cyan-500" />

        <div className="flex flex-col gap-3 px-5 pb-4 pt-5">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 flex-none place-items-center rounded-full bg-indigo-100 text-xl text-indigo-600">
              📦
            </span>
            <div className="min-w-0">
              <span className={ETIQUETA}>Confirmar entrega</span>
              <h2 className="text-lg font-extrabold leading-tight">Pedido #{pedido.id}</h2>
            </div>
          </div>

          <div className="flex items-center gap-2.5 rounded-xl border border-[#e4e7f3] bg-[#fafbff] px-4 py-3">
            <Avatar nombre={pedido.nombre_cliente} />
            <DatosCliente pedido={pedido} />
          </div>

          <p className="text-sm text-[#0f1226]">
            ¿Confirmas que este pedido ya fue entregado? Se registrará en cocina y no se podrá
            deshacer desde este panel.
          </p>
        </div>

        <div className="flex gap-2 px-5 pb-[18px]">
          <button
            type="button"
            disabled={entregando}
            onClick={onCerrar}
            className={`flex-1 rounded-xl border border-[#e4e7f3] bg-white px-4 py-3 text-sm font-semibold text-[#0f1226] hover:bg-[#f6f7fc] disabled:cursor-not-allowed disabled:opacity-60 ${FOCO}`}
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={entregando}
            onClick={onConfirmar}
            className={`flex-1 rounded-xl bg-gradient-to-br from-indigo-600 to-indigo-500 px-4 py-3 text-[15px] font-bold text-white shadow-lg shadow-indigo-600/30 disabled:cursor-progress disabled:opacity-60 ${FOCO}`}
          >
            {entregando ? 'Marcando…' : 'Sí, entregar'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Pantalla ---------- */

export default function PanelCocina() {
  const navigate = useNavigate();
  const usuario = useMemo(() => usuarioActual(), []);

  const data = usePedidosCocinaStore((s) => s.data);
  const cargando = usePedidosCocinaStore((s) => s.cargando);
  const error = usePedidosCocinaStore((s) => s.error);
  const entregando = usePedidosCocinaStore((s) => s.entregando);
  const cargar = usePedidosCocinaStore((s) => s.cargar);
  const setFecha = usePedidosCocinaStore((s) => s.setFecha);
  const entregar = usePedidosCocinaStore((s) => s.entregar);
  const guardandoObservacion = usePedidosCocinaStore((s) => s.guardandoObservacion);
  const actualizarObservacion = usePedidosCocinaStore((s) => s.actualizarObservacion);
  const limpiarError = usePedidosCocinaStore((s) => s.limpiarError);

  const [detalleId, setDetalleId] = useState(null);
  const [confirmarId, setConfirmarId] = useState(null);

  // Reloj propio para las alertas de tiempo: se recalcula cada 30 s para que
  // las cards cambien de color solas, sin recargar. Es independiente del
  // polling de pedidos.
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), TICK_RELOJ_MS);
    return () => clearInterval(t);
  }, []);

  // Carga inicial + polling. Se pausa con la pestaña oculta y se refresca al volver.
  useEffect(() => {
    cargar();
    const tick = () => document.visibilityState === 'visible' && cargar({ silencioso: true });
    const t = setInterval(tick, POLLING_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [cargar]);

  const detalle = data.pedidos.find((p) => p.id === detalleId) || null;
  const pedidoAConfirmar = data.pedidos.find((p) => p.id === confirmarId) || null;

  const manejarEntregar = async (id) => {
    const ok = await entregar(id);
    if (ok) {
      setDetalleId(null);
      setConfirmarId(null);
    }
  };

  const cerrarSesion = () => {
  localStorage.removeItem('access_token')
  localStorage.removeItem('usuario')
  navigate('/login', { replace: true })
};

  const esAdmin = usuario?.rol === 'admin';

  return (
    <div className="min-h-screen bg-[#eef0f8] font-sans text-[#0f1226]">
      <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-4 bg-[#0f1226] px-3.5 py-2.5 text-white sm:px-6">
        <div className="flex items-center gap-3">
          <img src="/icono.png" alt="" className="h-10 w-10 flex-none object-contain" />
          <div>
            <small className="mb-0.5 block text-[11px] text-[#8b93ff]">Snack Flow · Entrega</small>
            <div className="flex items-center gap-2">
              <Avatar nombre={usuario?.nombre} chico />
              <strong>{usuario?.nombre || 'Usuario'}</strong>
              <span className="rounded-full bg-cyan-500/20 px-2 py-0.5 text-[11px] text-cyan-300">
                Cocina
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <label htmlFor="fecha-cocina" className="text-xs text-[#8b93ff]">
              Fecha
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFecha(sumarDias(data.fecha, -1))}
                aria-label="Día anterior"
                title="Día anterior"
                className={`grid h-10 w-10 place-items-center rounded-lg border border-[#343a7a] bg-[#1b1f3b] text-white transition-colors hover:bg-[#252a52] ${FOCO}`}
              >
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              <input
                id="fecha-cocina"
                type="date"
                value={data.fecha || ''}
                onChange={(e) => setFecha(e.target.value)}
                className={`rounded-lg border border-[#343a7a] bg-[#1b1f3b] px-2.5 py-1.5 text-white [color-scheme:dark] ${FOCO}`}
              />
              <button
                type="button"
                onClick={() => setFecha(sumarDias(data.fecha, 1))}
                aria-label="Día siguiente"
                title="Día siguiente"
                className={`grid h-10 w-10 place-items-center rounded-lg border border-[#343a7a] bg-[#1b1f3b] text-white transition-colors hover:bg-[#252a52] ${FOCO}`}
              >
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </div>
          </div>
          <span className="inline-flex items-center gap-2 rounded-[10px] bg-[#1b1f3b] px-3.5 py-2 text-[13px] font-semibold">
            <b className="grid h-[22px] min-w-[22px] place-items-center rounded-full bg-cyan-500 px-1.5 text-xs">
              {data.total_entregados}
            </b>
            Entregados hoy
          </span>
          <span className="inline-flex items-center gap-2 rounded-[10px] bg-[#1b1f3b] px-3.5 py-2 text-[13px] font-semibold">
            <span className="h-[7px] w-[7px] rounded-full bg-green-500" />
            {data.total_pendientes} pendientes
          </span>
          {esAdmin && (
            <button
              type="button"
              onClick={() => navigate('/')}
              className={`rounded-[10px] bg-indigo-600 px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-indigo-500 ${FOCO}`}
            >
              Volver al panel
            </button>
          )}
          <button
            type="button"
            onClick={cerrarSesion}
            className={`rounded-[10px] border border-[#343a7a] px-3.5 py-2 text-[13px] text-indigo-200 hover:bg-[#1b1f3b] ${FOCO}`}
          >
            Cerrar sesión
          </button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="mx-3.5 mt-4 flex items-center justify-between gap-3 rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800 sm:mx-6"
        >
          <span>{error}</span>
          <button type="button" onClick={limpiarError} className={`font-semibold ${FOCO}`}>
            Cerrar
          </button>
        </div>
      )}

      <main className="grid grid-cols-1 items-start gap-[18px] px-3.5 pb-10 pt-5 sm:px-6 md:grid-cols-[repeat(auto-fill,minmax(300px,1fr))]">
        {cargando && data.pedidos.length === 0 && (
          <p className="col-span-full py-16 text-center text-[#0f1226]">Cargando pedidos…</p>
        )}
        {!cargando && data.pedidos.length === 0 && (
          <p className="col-span-full py-16 text-center text-[#0f1226]">
            No hay pedidos pendientes para esta fecha.
          </p>
        )}
        {data.pedidos.map((p) => (
          <TarjetaPedido
            key={p.id}
            pedido={p}
            ahora={ahora}
            entregando={!!entregando[p.id]}
            onPedirConfirmacion={setConfirmarId}
            onAbrir={setDetalleId}
            guardandoObservacion={!!guardandoObservacion[p.id]}
            onGuardarObservacion={actualizarObservacion}
          />
        ))}
      </main>

      {detalle && (
        <ModalDetalle
          pedido={detalle}
          entregando={!!entregando[detalle.id]}
          onPedirConfirmacion={setConfirmarId}
          onCerrar={() => setDetalleId(null)}
          guardandoObservacion={!!guardandoObservacion[detalle.id]}
          onGuardarObservacion={actualizarObservacion}
        />
      )}

      {pedidoAConfirmar && (
        <ModalConfirmarEntrega
          pedido={pedidoAConfirmar}
          entregando={!!entregando[pedidoAConfirmar.id]}
          onConfirmar={() => manejarEntregar(pedidoAConfirmar.id)}
          onCerrar={() => setConfirmarId(null)}
        />
      )}
    </div>
  );
}
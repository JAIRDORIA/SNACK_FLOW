import { useEffect, useState } from 'react'
import {
  Wallet, CreditCard, DollarSign, TrendingUp, Clock, Calendar, Info, AlertTriangle, Download,
  AlertCircle, CheckCircle2, Loader2, X, Trash2, Search,ShoppingCart, ChevronRight
} from 'lucide-react'
import useBalanceStore from '@/store/useBalanceStore'
import { getVentaDetalle, anularVenta } from '@/api/ventas_api'
import { exportarAExcel } from '@/utils/exportarExcel'
import { formatearFechaColombia } from '@/utils/formatearFecha'
import KpiCard from '@/components/KpiCard'
import SaldosCuentasModal from '@/components/SaldosCuentasModal'
export default function Balance() {
  const {
    balance, historial,
    cargandoBalance, cargandoHistorial, cerrandoCorte, error, exitoCierre,
    fetchBalance, cerrarDetalleCorte, fetchHistorial, cerrarCorteActual, resetExitoCierre,
    resumenFuturo, cargandoFuturo, fetchDetalleCorte, detalleCorte, cargandoDetalleCorte,
    errorDetalleCorte, fetchResumenFuturo, errorFuturo, fetchVentasPendientesAnteriores,
    ventasFuturo, ventasPendientesAnteriores, cargandoVentasPendientes, errorVentasPendientes
  } = useBalanceStore()

  const [detalleVentaFuturo, setDetalleVentaFuturo] = useState(null)
  const [cargandoDetalleFuturo, setCargandoDetalleFuturo] = useState(false)
  const [ventaAnularId, setVentaAnularId] = useState(null)
  const [anulandoVentaFuturo, setAnulandoVentaFuturo] = useState(false)

  const [modalCerrar, setModalCerrar] = useState(false)
  const [mostrarVentasFuturo, setMostrarVentasFuturo] = useState(false)

  useEffect(() => {
    fetchBalance()
    fetchHistorial()
    fetchResumenFuturo()
    fetchVentasPendientesAnteriores()
  }, [])

  // Calcular KPIs
  // Campos nuevos de /cortes/balance con respaldo a los antiguos, para no
  // romper con un backend que todavía no los devuelva.
  const efectivo = balance?.efectivo_caja ?? balance?.total_efectivo ?? 0
  // Corte actual vs. próximo corte: las cards muestran solo el dinero del
  // corte actual; lo del próximo corte va como texto secundario.
  const transferenciasCuentas = balance?.transferencia_cuentas ?? balance?.total_transferencia ?? 0
  const transferencias = balance?.transferencia_corte ?? transferenciasCuentas
  const totalCaja = balance?.dinero_caja_corte ?? balance?.dinero_caja_total ?? balance?.dinero_caja_real ?? 0
  const dineroFuturo = Number(balance?.dinero_futuro ?? 0)
  const efectivoFuturo = Number(balance?.efectivo_futuro ?? 0)
  const efectivoCajon = balance?.efectivo_cajon_total ?? (Number(efectivo) + efectivoFuturo)
  const transferenciaFuturo = Number(balance?.transferencia_futuro ?? 0)
  const totalVentas = balance?.total_ventas ?? 0
  const saldoPendiente = balance?.saldo_pendiente_ventas ?? 0
  const saldoInicial = balance?.saldo_inicial ?? 0
  const total_compras = balance?.total_compras ?? 0
  // Domicilios: dinero de paso (no es ingreso). Respaldo a 0 si el backend aún no devuelve los campos.
  const domCobrados = balance?.domicilios_cobrados ?? 0
  const domPagados = balance?.domicilios_pagados ?? 0
  const domDiferencia = balance?.diferencia_domicilios ?? (domCobrados - domPagados)
  const comprasInsumos = balance?.compras_insumos ?? total_compras
  const comprasDomicilios = balance?.compras_domicilios ?? 0
  const fmtCOP = (v) => `$${Number(v || 0).toLocaleString('es-CO')}`

  // Modal de saldos de cuentas (se abre desde la card Transferencias).
  const [mostrarSaldosCuentas, setMostrarSaldosCuentas] = useState(false)
  const abrirSaldosCuentas = () => setMostrarSaldosCuentas(true)

  // Tarjetas KPI
  const kpiCards = [
    {
      label: 'Total en caja', value: totalCaja, icon: DollarSign, ring: 'ring-emerald-500/40', iconCol: 'text-emerald-300',
      hint: dineroFuturo > 0 ? `No incluye ${fmtCOP(dineroFuturo)} del próximo corte` : undefined,
    },
    { label: 'Total en Compras', value: total_compras, icon: ShoppingCart, ring: 'ring-fuchsia-500/40', iconCol: 'text-fuchsia-300' },
    { label: 'Saldo inicial', value: saldoInicial, icon: Wallet, ring: 'ring-slate-500/40', iconCol: 'text-slate-300' },
    {
      label: 'Efectivo en caja', value: efectivo, icon: Wallet, ring: 'ring-amber-500/40', iconCol: 'text-amber-300',
      hint: efectivoFuturo > 0
        ? `En el cajón: ${fmtCOP(efectivoCajon)} · ${fmtCOP(efectivoFuturo)} son del próximo corte`
        : undefined,
    },
    {
      label: 'Transferencias',
      value: transferencias,
      icon: CreditCard,
      ring: 'ring-violet-500/40',
      iconCol: 'text-violet-300',
      hint: transferenciaFuturo > 0
        ? `En cuentas: ${fmtCOP(transferenciasCuentas)} · ${fmtCOP(transferenciaFuturo)} son del próximo corte`
        : undefined,
      onClick: abrirSaldosCuentas,
      accion: (
        <>
          Ver cuentas
          <ChevronRight size={13} aria-hidden="true" />
        </>
      ),
    },
    { label: 'Ventas del corte', value: totalVentas, icon: TrendingUp, ring: 'ring-indigo-500/40', iconCol: 'text-indigo-300' },
    { label: 'Saldo pendiente', value: saldoPendiente, icon: Clock, ring: 'ring-rose-500/40', iconCol: 'text-rose-300' },
    { label: 'Deuda cortes anteriores', value: balance?.saldo_pendiente_anteriores ?? 0, icon: Clock, ring: 'ring-rose-500/40', iconCol: 'text-rose-300' },
  ]

  const handleCerrarCorte = async () => {
    const ok = await cerrarCorteActual()
    if (ok) {
      setModalCerrar(false)
      setTimeout(() => resetExitoCierre(), 3000)
    }
  }

  if (cargandoBalance) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-gray-500">Cargando balance...</p>
        </div>
      </div>
    )
  }

  if (error && !balance) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-4 max-w-2xl mx-4 sm:mx-6 lg:mx-8">
        <div className="w-10 h-10 bg-rose-100 rounded-xl flex items-center justify-center flex-shrink-0">
          <AlertCircle size={20} className="text-rose-500" />
        </div>
        <div>
          <p className="text-rose-700 font-semibold text-sm mb-1">Error al cargar el balance</p>
          <p className="text-rose-500 text-sm">{error}</p>
        </div>
      </div>
    )
  }

  const verDetalleFuturo = async (id) => {
    setCargandoDetalleFuturo(true)
    try {
      const res = await getVentaDetalle(id)
      setDetalleVentaFuturo(res.data)
    } catch (err) {
      console.error('Error al cargar detalle', err)
    } finally {
      setCargandoDetalleFuturo(false)
    }
  }

  const handleAnularVentaFuturo = async () => {
    if (!ventaAnularId) return
    setAnulandoVentaFuturo(true)
    try {
      await anularVenta(ventaAnularId)
      fetchResumenFuturo()
      setVentaAnularId(null)
    } catch (err) {
      console.error('Error al anular venta', err)
      alert(err.response?.data?.mensaje || 'Error al anular la venta')
    } finally {
      setAnulandoVentaFuturo(false)
    }
  }

  return (
    <div style={{ padding: 'clamp(16px, 3vw, 32px)'}} className="flex-1 bg-gray-50 p-4 sm:p-6 lg:p-8 overflow-auto">

      {/* Header */}
      <div style={{ marginBottom: 'clamp(24px, 3vw, 32px)'}}  className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6 lg:mb-8">
        <div>
          <h1 className="text-xl sm:text-2xl lg:text-[28px] font-bold text-[#1B1D2E]">BALANCE</h1>
          <p className="text-xs sm:text-sm text-gray-400 mt-1">
            Corte #{balance?.corte_numero ?? '...'} · Iniciado: {formatearFechaColombia(balance?.fecha_inicio) ?? '...'}
          </p>
        </div>
        {balance?.corte_id && (
          <button
            onClick={() => setModalCerrar(true)}
            disabled={cerrandoCorte}

            className="flex items-center gap-2 bg-rose-600 hover:bg-rose-700 text-white sm:px-10 sm:py-2.5 rounded-xl text-sm font-semibold shadow-md hover:shadow-lg disabled:opacity-50 transition-all whitespace-nowrap py-2 px-4"
          >
            {cerrandoCorte && <Loader2 size={16} className="animate-spin" />}
            Cerrar corte
          </button>
        )}
      </div>

      {/* KPIs - responsive: 2 columnas en móvil, 4 en escritorio.
          Cada tarjeta usa KpiCard, que muestra la cifra completa sin recortarla
          y ajusta el tamaño de fuente según su longitud (guía del skill: nunca
          recortar texto en cajas de ancho/alto fijo). */}
      <div style={{marginBottom: 'clamp(24px, 3vw, 32px)'}} className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6 lg:mb-8">
        {kpiCards.map((card) => (
          <KpiCard
            key={card.label}
            label={card.label}
            value={card.value}
            icon={card.icon}
            ring={card.ring}
            iconCol={card.iconCol}
            onClick={card.onClick}
            accion={card.accion}
            hint={card.hint}
            currency
          />
        ))}
      </div>

      {/* Domicilios y desglose de compras (el domicilio no es ingreso: se cobra y se paga al domiciliario) */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden mb-6 lg:mb-8">
        <div className="sm:px-6 sm:py-4 border-b border-gray-100 py-3 px-4">
          <h2 className="text-sm sm:text-base font-semibold text-slate-700">Domicilios y compras del corte</h2>
        </div>
        <dl className="grid grid-cols-2 lg:grid-cols-5 gap-4 sm:p-6 p-4">
          {[
            { t: 'Domicilios cobrados', v: domCobrados, c: 'text-slate-800' },
            { t: 'Domicilios pagados', v: domPagados, c: 'text-violet-600' },
            { t: 'Diferencia', v: domDiferencia, c: domDiferencia < 0 ? 'text-rose-600' : 'text-emerald-600' },
            { t: 'Compras de insumos', v: comprasInsumos, c: 'text-slate-800' },
            { t: 'Compras de domicilios', v: comprasDomicilios, c: 'text-slate-800' },
          ].map((x) => (
            <div key={x.t}>
              <dt className="text-xs text-slate-500 uppercase tracking-wider">{x.t}</dt>
              <dd className={`mt-1 text-base sm:text-lg font-semibold ${x.c}`}>{fmtCOP(x.v)}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* Resumen del próximo corte */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm lg:mb-8 overflow-hidden mb-6">
        <div className="sm:px-6 sm:py-4 border-b border-gray-100 py-3 px-4">
          <h2 className="text-sm sm:text-base font-semibold text-slate-700">
            Resumen del próximo corte
          </h2>
        </div>

        {cargandoFuturo ? (
          <div className="flex justify-center sm:py-10 pt-8 pb-8">
            <Loader2 size={24} className="animate-spin text-indigo-500" />
          </div>
        ) : errorFuturo ? (
          <div className="sm:px-6 sm:py-10 text-center text-rose-500 text-sm py-8 px-4">
            {errorFuturo}
          </div>
        ) : resumenFuturo ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50">
                  <th className="sm:px-6 sm:py-3 text-left text-xs text-slate-500 uppercase tracking-wider py-2 px-4">Concepto</th>
                  <th className="sm:px-6 sm:py-3 text-right text-xs text-slate-500 uppercase tracking-wider py-2 px-4">Detalle</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-gray-100">
                  <td className="sm:px-6 sm:py-4 font-medium text-slate-700 py-2 px-4">Corte futuro</td>
                  <td className="sm:px-6 sm:py-4 text-right font-semibold text-indigo-600 py-2 px-4">
                    #{resumenFuturo.numero}
                  </td>
                </tr>
                <tr className="border-t border-gray-100">
                  <td className="sm:px-6 sm:py-4 font-medium text-slate-700 py-2 px-4">Total de ventas registradas</td>
                  <td className="sm:px-6 sm:py-4 text-right font-semibold text-slate-800 py-2 px-4">
                    ${resumenFuturo.total_ventas.toLocaleString('es-CO')}
                  </td>
                </tr>
                <tr className="border-t border-gray-100">
                  <td className="sm:px-6 sm:py-4 font-medium text-slate-700 py-2 px-4">Total pagado</td>
                  <td className="sm:px-6 sm:py-4 text-right font-semibold text-emerald-600 py-2 px-4">
                    ${(resumenFuturo.total_pagado || 0).toLocaleString('es-CO')}
                    {resumenFuturo.pagado_efectivo != null && (
                      <span className="block text-xs font-normal text-slate-500 mt-0.5">
                        Efectivo {fmtCOP(resumenFuturo.pagado_efectivo)} · Transferencias {fmtCOP(resumenFuturo.pagado_transferencia)}
                      </span>
                    )}
                  </td>
                </tr>
                <tr className="border-t border-gray-100">
                  <td className="sm:px-6 sm:py-4 font-medium text-slate-700 py-2 px-4">Pendiente de pago</td>
                  <td className="sm:px-6 sm:py-4 text-right font-semibold text-amber-600 py-2 px-4">
                    ${(resumenFuturo.saldo_pendiente ?? ((resumenFuturo.total_ventas || 0) - (resumenFuturo.total_pagado || 0))).toLocaleString('es-CO')}
                  </td>
                </tr>
                <tr className="border-t border-gray-100">
                  <td className="sm:px-6 sm:py-3 py-2 px-4" colSpan={2}>
                    <div className="flex justify-end">
                      <button
                        onClick={() => setMostrarVentasFuturo(true)}
                        disabled={ventasFuturo.length === 0}

                        className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white sm:px-4 rounded-lg text-xs sm:text-sm font-medium disabled:opacity-50 transition-colors py-2 px-3"
                      >
                        <Info size={14} className="sm:w-4 sm:h-4" />
                        Ver ventas ({ventasFuturo.length})
                      </button>
                    </div>
                  </td>
                </tr>
                <tr className="border-t border-gray-100">
                  <td className="sm:px-6 sm:py-4 font-medium text-slate-700 py-2 px-4">Estado</td>
                  <td className="sm:px-6 sm:py-4 text-right py-2 px-4">
                    <span className="inline-flex items-center gap-1 text-xs sm:px-3 rounded-full font-medium bg-blue-50 text-blue-600 py-1 px-2">
                      Futuro
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <div className="sm:px-6 sm:py-10 text-center text-slate-400 text-sm py-8 px-4">
            No hay un corte futuro configurado.
          </div>
        )}
      </div>

      {/* Ventas pendientes de cortes anteriores */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm lg:mb-8 overflow-hidden mb-6">
        <div className="sm:px-6 sm:py-4 border-b border-gray-100 py-3 px-4">
          <h2 className="text-sm sm:text-base font-semibold text-slate-700">
            Ventas pendientes de cortes anteriores
          </h2>
        </div>

        {cargandoVentasPendientes ? (
          <div className="flex justify-center sm:py-10 pt-8 pb-8">
            <Loader2 size={24} className="animate-spin text-indigo-500" />
          </div>
        ) : errorVentasPendientes ? (
          <div className="sm:px-6 sm:py-10 text-center text-rose-500 text-sm py-8 px-4">
            {errorVentasPendientes}
          </div>
        ) : ventasPendientesAnteriores.length === 0 ? (
          <div  className="sm:px-6 sm:py-10 text-center text-slate-400 text-sm py-8 px-4">
            No hay ventas pendientes de cortes anteriores.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[500px]">
              <thead>
                <tr className="bg-slate-50">
                  <th className="sm:px-6 sm:py-3 text-left text-xs text-slate-500 uppercase tracking-wider py-2 px-4">Venta</th>
                  <th className="sm:px-6 sm:py-3 text-left text-xs text-slate-500 uppercase tracking-wider py-2 px-4">Cliente</th>
                  <th className="sm:px-6 sm:py-3 text-left text-xs text-slate-500 uppercase tracking-wider py-2 px-4">Corte</th>
                  <th className="sm:px-6 sm:py-3 text-right text-xs text-slate-500 uppercase tracking-wider py-2 px-4">Total</th>
                  <th className="sm:px-6 sm:py-3 text-right text-xs text-slate-500 uppercase tracking-wider py-2 px-4">Pendiente</th>
                </tr>
              </thead>
              <tbody>
                {ventasPendientesAnteriores.map((v) => (
                  <tr key={v.id_venta} className="border-t border-gray-100 hover:bg-gray-50 transition-colors">
                    <td className="sm:px-6 sm:py-4 font-medium text-indigo-600 py-2 px-4">#{String(v.id_venta).padStart(3, '0')}</td>
                    <td className="sm:px-6 sm:py-4 text-slate-700 py-2 px-4">{v.nombre_cliente}</td>
                    <td className="sm:px-6 sm:py-4 text-slate-500 py-2 px-4">#{v.corte_id}</td>
                    <td className="sm:px-6 sm:py-4 text-right font-semibold text-slate-800 py-2 px-4">${v.total.toLocaleString('es-CO')}</td>
                    <td className="sm:px-6 sm:py-4 text-right font-semibold text-amber-600 py-2 px-4">${v.saldo_pendiente.toLocaleString('es-CO')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Historial de cortes */}
      <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-sm">
        <div className="sm:px-6 sm:py-4 border-b border-gray-100 py-3 px-4">
          <h2 className="text-sm sm:text-base font-semibold text-slate-700">Historial de cortes</h2>
        </div>
        {cargandoHistorial ? (
          <div className="flex justify-center sm:py-10 pt-8 pb-8">
            <Loader2 size={24} className="animate-spin text-indigo-500" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[500px]">
              <thead className="bg-slate-50">
                <tr>
                  <th className="sm:px-6 sm:py-3 text-left text-xs text-slate-500 uppercase tracking-wider py-2 px-4">Corte #</th>
                  <th className="sm:px-6 sm:py-3 text-left text-xs text-slate-500 uppercase tracking-wider py-2 px-4">Inicio</th>
                  <th className="sm:px-6 sm:py-3 text-left text-xs text-slate-500 uppercase tracking-wider py-2 px-4">Cierre</th>
                  <th className="sm:px-6 sm:py-3 text-center text-xs text-slate-500 uppercase tracking-wider py-2 px-4">Ver</th>
                  <th className="sm:px-6 sm:py-3 text-center text-xs text-slate-500 uppercase tracking-wider py-2 px-4">Estado</th>
                </tr>
              </thead>
              <tbody>
                {historial.length === 0 ? (
                  <tr>
                    <td className="text-center sm:py-10 text-gray-400 pt-8 pb-8" colSpan={5}>No hay cortes anteriores registrados.</td>
                  </tr>
                ) : (
                  historial.map((corte) => (
                    <tr key={corte.id} className="border-t border-gray-100 hover:bg-gray-50/50 transition-colors">
                      <td className="sm:px-6 sm:py-4 font-medium text-indigo-600 py-3 px-4">#{corte.numero}</td>
                      <td className="sm:px-6 sm:py-4 text-gray-500 text-xs sm:text-sm py-3 px-4">{formatearFechaColombia(corte.fecha_inicio)  || '—'}</td>
                      <td className="sm:px-6 sm:py-4 text-gray-500 text-xs sm:text-sm py-3 px-4">{formatearFechaColombia( corte.fecha_cierre) || '—'}</td>
                      <td className="sm:px-6 sm:py-4 text-center py-3 px-4">
                        {corte.estado === 'cerrado' && (
                          <button
                            onClick={() => fetchDetalleCorte(corte.id)}
                            className="w-8 h-8 rounded-lg hover:bg-indigo-50 flex items-center justify-center transition-colors"
                            title="Ver detalle del corte"
                          >
                            <Search size={16} color="#4f46e5" />
                          </button>
                        )}
                      </td>
                      <td className="sm:px-6 sm:py-4 text-center py-3 px-4">
                        <span className={`inline-flex items-center gap-1 text-xs px-2 sm:px-3 py-1 rounded-full font-medium ${
                          corte.estado === 'cerrado'
                            ? 'bg-gray-100 text-gray-600'
                            : corte.estado === 'abierto'
                            ? 'bg-emerald-100 text-emerald-600'
                            : 'bg-blue-100 text-blue-600'
                        }`}>
                          {corte.estado}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal detalle de corte */}
      {detalleCorte && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between sm:px-6 sm:py-4 border-b border-gray-100 bg-indigo-50 py-3 px-4">
              <h3 className="text-base sm:text-lg font-bold text-slate-800">
                Detalle del Corte #{detalleCorte.corteId}
              </h3>
              <button
                onClick={cerrarDetalleCorte}
                className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-slate-200 transition-colors"
              >
                <X size={20} color="#64748b" />
              </button>
            </div>
            <div className="sm:p-6 overflow-y-auto p-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 sm:mb-6 mb-4">
                <div className="bg-indigo-50 sm:p-4 rounded-xl text-center p-3">
                  <p className="text-xs text-slate-500 mb-1">Ventas (productos)</p>
                  <p className="text-lg sm:text-xl font-bold text-indigo-600">
                    ${detalleCorte.totalVentas.toLocaleString('es-CO')}
                  </p>
                </div>
                <div className="bg-rose-50 sm:p-4 rounded-xl text-center p-3">
                  <p className="text-xs text-slate-500 mb-1">Compras de insumos</p>
                  <p className="text-lg sm:text-xl font-bold text-rose-600">
                    ${(detalleCorte.totalComprasInsumos ?? detalleCorte.totalCompras).toLocaleString('es-CO')}
                  </p>
                </div>
                <div  className={`p-3 sm:p-4 rounded-xl text-center ${detalleCorte.utilidad >= 0 ? 'bg-emerald-50' : 'bg-red-50'}`}>
                  <p  className="text-xs text-slate-500 mb-1">Utilidad</p>
                  <p className={`text-lg sm:text-xl font-bold ${detalleCorte.utilidad >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                    ${detalleCorte.utilidad.toLocaleString('es-CO')}
                  </p>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  onClick={() => exportarAExcel(
                    detalleCorte.ventas,
                    `Ventas_Corte_${detalleCorte.corteId}`,
                    [
                      { key: 'id_venta', label: 'ID Venta' },
                      { key: 'nombre_cliente', label: 'Cliente' },
                      { key: 'fecha_entrega', label: 'Fecha' },
                      { key: 'total', label: 'Total', format: (item) => `$${item.total?.toLocaleString('es-CO')}` },
                      { key: 'estado', label: 'Estado' }
                    ]
                  )}

                  className="flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm transition-colors py-2 px-4"
                >
                  <Download size={16} />
                  Exportar Ventas
                </button>
                <button
                  onClick={() => exportarAExcel(
                    detalleCorte.compras,
                    `Compras_Corte_${detalleCorte.corteId}`,
                    [
                      { key: 'id', label: 'ID Compra' },
                      { key: 'proveedor_nombre', label: 'Proveedor' },
                      { key: 'fecha', label: 'Fecha' },
                      { key: 'total', label: 'Total', format: (item) => `$${item.total?.toLocaleString('es-CO')}` },
                      { key: 'estado', label: 'Estado' }
                    ]
                  )}

                  className="flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm transition-colors py-2 px-4"
                >
                  <Download size={16} />
                  Exportar Compras
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal cerrar corte */}
      {modalCerrar && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl sm:p-8 text-center p-6">
            <div className="w-14 h-14 sm:w-16 sm:h-16 bg-rose-50 rounded-2xl flex items-center justify-center mx-auto sm:mb-6 mb-4">
              <AlertCircle size={28} className="sm:w-8 sm:h-8 text-rose-500" />
            </div>
            <p className="font-bold text-lg sm:text-xl text-slate-800 sm:mb-3 mb-2">¿Cerrar corte actual?</p>
            <p className="text-sm text-slate-500 sm:mb-8 leading-relaxed mb-6">
              Se activará el corte futuro y se creará uno nuevo automáticamente.
              Los abonos pendientes del corte futuro se asignarán como saldo inicial.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setModalCerrar(false)}
                disabled={cerrandoCorte}

                className="flex-1 sm:py-3 border border-slate-200 rounded-xl text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 transition-all pt-2.5 pb-2.5"
              >
                Cancelar
              </button>
              <button
                onClick={handleCerrarCorte}
                disabled={cerrandoCorte}

                className="flex-1 sm:py-3 border-none rounded-xl bg-rose-500 text-white text-sm font-semibold hover:bg-rose-600 transition-all shadow-sm hover:shadow-md disabled:opacity-50 pt-2.5 pb-2.5"
              >
                {cerrandoCorte ? 'Cerrando...' : 'Sí, cerrar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Notificación de éxito */}
      {exitoCierre && (
        <div  className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 bg-emerald-50 border border-emerald-200 rounded-xl sm:p-4 flex items-center gap-3 shadow-lg z-50 animate-bounce p-3">
          <CheckCircle2 size={20} className="text-emerald-500" />
          <span className="text-xs sm:text-sm text-emerald-700 font-medium">Corte cerrado correctamente</span>
          <button onClick={resetExitoCierre} className="ml-2 text-emerald-400 hover:text-emerald-600">
            <X size={16} />
          </button>
        </div>
      )}

      {/* Modal ventas del corte futuro */}
      {mostrarVentasFuturo && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div  className="flex items-center justify-between sm:px-6 sm:py-4 border-b border-gray-100 bg-indigo-50 py-3 px-4">
              <h3 className="text-base sm:text-lg font-bold text-slate-800">
                Ventas del corte futuro #{resumenFuturo?.numero}
              </h3>
              <button
                onClick={() => setMostrarVentasFuturo(false)}
                className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-slate-200 transition-colors"
              >
                <X size={20} color="#64748b" />
              </button>
            </div>
            <div  className="sm:p-6 overflow-y-auto p-4">
              {ventasFuturo.length === 0 ? (
                <p className="text-center text-slate-400">No hay ventas registradas aún.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm border-collapse min-w-[500px]">
                    <thead>
                      <tr className="bg-slate-50">
                        <th  className="sm:px-4 text-left text-xs text-slate-500 uppercase py-2 px-3">ID</th>
                        <th  className="sm:px-4 text-left text-xs text-slate-500 uppercase py-2 px-3">Cliente</th>
                        <th  className="sm:px-4 text-right text-xs text-slate-500 uppercase py-2 px-3">Total</th>
                        <th  className="sm:px-4 text-left text-xs text-slate-500 uppercase py-2 px-3">Estado</th>
                        <th  className="sm:px-4 text-left text-xs text-slate-500 uppercase py-2 px-3">Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ventasFuturo.map((v) => (
                        <tr key={v.id_venta} className="border-t border-gray-100 hover:bg-gray-50">
                          <td  className="sm:px-4 font-medium text-indigo-600 py-2 px-3">#{String(v.id_venta).padStart(3, '0')}</td>
                          <td  className="sm:px-4 text-slate-700 text-xs sm:text-sm py-2 px-3">{v.nombre_cliente}</td>
                          <td  className="sm:px-4 text-right font-semibold text-xs sm:text-sm py-2 px-3">${v.total.toLocaleString('es-CO')}</td>
                          <td  className="sm:px-4 py-2 px-3">
                            <span className={`text-xs px-2 py-0.5 rounded-full ${
                              v.estado === 'pendiente' ? 'bg-amber-50 text-amber-600' : 'bg-emerald-50 text-emerald-600'
                            }`}>
                              {v.estado}
                            </span>
                          </td>
                          <td  className="sm:px-4 py-2 px-3">
                            <div className="flex gap-1">
                              <button
                                title="Ver detalle"
                                onClick={() => verDetalleFuturo(v.id_venta)}
                                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg hover:bg-indigo-100 flex items-center justify-center transition-colors"
                              >
                                <Info size={14} color="#4f46e5" />
                              </button>
                              <button
                                title="Anular"
                                onClick={() => setVentaAnularId(v.id_venta)}
                                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg hover:bg-rose-100 flex items-center justify-center transition-colors"
                              >
                                <Trash2 size={14} color="#ef4444" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div  className="sm:px-6 sm:py-4 border-t border-gray-100 bg-gray-50/50 flex justify-end py-3 px-4">
              <button
                onClick={() => setMostrarVentasFuturo(false)}
 
                className="sm:px-4 border border-gray-200 rounded-xl text-sm font-medium text-gray-600 bg-white hover:bg-gray-50 py-2 px-3"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal detalle venta futuro */}
      {detalleVentaFuturo && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div  className="flex items-center justify-between sm:px-6 lg:px-8 sm:py-4 lg:py-6 border-b border-gray-100 py-3 px-4">
              <div>
                <p className="font-bold text-lg sm:text-xl text-gray-800">
                  Detalle de Venta{' '}
                  <span className="text-indigo-600">#{String(detalleVentaFuturo.id).padStart(3, '0')}</span>
                </p>
                <p className="text-xs sm:text-sm text-gray-500 mt-1 mb-1">
                  Cliente: <strong className="text-gray-700">{detalleVentaFuturo.nombre_cliente}</strong>
                </p>
              </div>
              <button
                onClick={() => setDetalleVentaFuturo(null)}
                className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center hover:bg-gray-100"
              >
                <X size={18} className="sm:w-5 sm:h-5" color="#64748b" />
              </button>
            </div>
            <div  className="sm:p-6 lg:p-8 overflow-y-auto p-4">
              <div className="overflow-x-auto mb-6">
                <table className="w-full border-collapse min-w-[400px]">
                  <thead className="bg-slate-200">
                    <tr>
                      <th  className="sm:px-4 text-left text-xs text-slate-500 uppercase py-2 px-3">Producto</th>
                      <th  className="sm:px-4 text-center text-xs text-slate-500 uppercase py-2 px-3">Cantidad</th>
                      <th  className="sm:px-4 text-right text-xs text-slate-500 uppercase py-2 px-3">Precio unit.</th>
                      <th className="sm:px-4 text-right text-xs text-slate-500 uppercase py-2 px-3">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detalleVentaFuturo.detalle?.map((d, i) => (
                      <tr key={i} className="border-t border-gray-100 hover:bg-gray-50">
                        <td  className="sm:px-4 text-xs sm:text-sm text-slate-700 py-2 px-3">{d.nombre_producto}</td>
                        <td  className="sm:px-4 text-xs sm:text-sm text-center text-slate-600 py-2 px-3">{d.cantidad}</td>
                        <td  className="sm:px-4 text-xs sm:text-sm text-right text-slate-600 py-2 px-3">${d.precio_unitario.toLocaleString('es-CO')}</td>
                        <td className="sm:px-4 text-xs sm:text-sm text-right font-medium text-slate-700 py-2 px-3">${d.subtotal.toLocaleString('es-CO')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                <div className="bg-indigo-50 sm:p-4 rounded-xl text-center p-3">
                  <p className="text-xs text-slate-500">Total</p>
                  <p className="text-lg sm:text-xl font-bold text-indigo-600">${detalleVentaFuturo.total?.toLocaleString('es-CO')}</p>
                </div>
                <div className="bg-emerald-50 sm:p-4 rounded-xl text-center p-3">
                  <p className="text-xs text-slate-500">Abonado</p>
                  <p className="text-lg sm:text-xl font-bold text-emerald-600">${detalleVentaFuturo.total_abonado?.toLocaleString('es-CO')}</p>
                </div>
                <div   className={`p-3 sm:p-4 rounded-xl text-center ${detalleVentaFuturo.saldo_pendiente > 0 ? 'bg-amber-50' : 'bg-emerald-50'}`}>
                  <p className="text-xs text-slate-500">Saldo pendiente</p>
                  <p className={`text-lg sm:text-xl font-bold ${detalleVentaFuturo.saldo_pendiente > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                    ${detalleVentaFuturo.saldo_pendiente?.toLocaleString('es-CO')}
                  </p>
                </div>
              </div>
            </div>
            <div className="sm:px-6 lg:px-8 sm:py-4 border-t border-gray-100 bg-gray-50/50 flex justify-end py-3 px-4">
              <button
                onClick={() => setDetalleVentaFuturo(null)}

                className="sm:px-4 border border-gray-200 rounded-xl text-sm font-medium text-gray-600 bg-white hover:bg-gray-50 py-2 px-3"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal confirmar anular venta futuro */}
      {ventaAnularId && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-6">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl sm:p-8 text-center p-6">
            <div className="w-14 h-14 sm:w-16 sm:h-16 bg-rose-50 rounded-2xl flex items-center justify-center mx-auto sm:mb-6 mb-4">
              <AlertTriangle size={28} className="sm:w-8 sm:h-8 text-rose-500" />
            </div>
            <p className="font-bold text-lg sm:text-xl text-gray-800 sm:mb-3 mb-2">¿Anular venta?</p>
            <p className="text-sm text-gray-500 sm:mb-8 mb-6">
              La venta <strong>#{String(ventaAnularId).padStart(3, '0')}</strong> del corte futuro será anulada.
              Si tenía pagos, el dinero se revertirá del saldo inicial del corte.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setVentaAnularId(null)}
                disabled={anulandoVentaFuturo}

                className="flex-1 sm:py-3 border border-gray-200 rounded-xl text-sm font-medium text-gray-600 bg-white hover:bg-gray-50 pt-2.5 pb-2.5"
              >
                Cancelar
              </button>
              <button
                onClick={handleAnularVentaFuturo}
                disabled={anulandoVentaFuturo}

                className="flex-1 sm:py-3 border-none rounded-xl bg-rose-500 text-white text-sm font-semibold hover:bg-rose-600 disabled:opacity-50 pt-2.5 pb-2.5"
              >
                {anulandoVentaFuturo ? 'Anulando...' : 'Sí, anular'}
              </button>
            </div>
          </div>
        </div>
      )}

      {mostrarSaldosCuentas && (
        <SaldosCuentasModal
          onClose={() => setMostrarSaldosCuentas(false)}
          onActualizado={() => fetchBalance(true)}
        />
      )}
    </div>
  )
}
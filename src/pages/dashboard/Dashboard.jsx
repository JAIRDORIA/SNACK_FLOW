import { useEffect, useState, useRef } from 'react'
import { Wallet, TrendingUp, ShoppingCart, DollarSign, CreditCard, ChevronLeft, ChevronRight } from 'lucide-react'
import useDashboardStore from '@/store/useDashboardStore'
import VentasPorDiaSemana from '@/components/VentasPorDiaSemana'
import VentasDelCorte from '@/components/VentasDelCorte'
import ProductosSinMovimiento from '@/components/ProductosSinMovimiento'

export default function Dashboard() {
  const { balance, clientesTop, productosTop, cargando, error, fetchDashboard } = useDashboardStore()
  const [currentSlide, setCurrentSlide] = useState(0)
  const carouselRef = useRef(null)
  const autoSlideRef = useRef(null)
  // Corte actual vs. próximo corte (mismo criterio y respaldos que Balance).
  const fmtCOP = (v) => `$${Number(v || 0).toLocaleString('es-CO')}`
  const efectivoCorte = balance?.efectivo_caja ?? balance?.total_efectivo ?? 0
  const transferenciasCuentas = balance?.transferencia_cuentas ?? balance?.total_transferencia ?? 0
  const dineroFuturo = Number(balance?.dinero_futuro ?? 0)
  const efectivoFuturo = Number(balance?.efectivo_futuro ?? 0)
  const transferenciaFuturo = Number(balance?.transferencia_futuro ?? 0)
const statsCards = [
    {
      title: 'Total en caja',
      // Mismos campos que Balance, con respaldo a los antiguos.
      value: balance?.dinero_caja_corte ?? balance?.dinero_caja_total ?? balance?.dinero_caja_real ?? balance?.dinero_caja ?? 0,
      detalle: dineroFuturo > 0 ? `No incluye ${fmtCOP(dineroFuturo)} del próximo corte` : null,
      icon: Wallet,
      iconColor: '#22d3ee',
      ringColor: 'rgba(34,211,238,0.4)'
    },
    {
      title: 'Total de Dinero en Venta del corte actual',
      value: balance?.total_ventas ?? 0,
      icon: TrendingUp,
      iconColor: '#34d399',
      ringColor: 'rgba(52,211,153,0.4)'
    },
    {
      title: 'Total de Dinero en Compras',
      value: balance?.total_compras ?? 0,
      icon: ShoppingCart,
      iconColor: '#e879f9',
      ringColor: 'rgba(232,121,249,0.4)'
    },
    {
      title: 'Efectivo en caja',
      value: efectivoCorte,
      detalle: efectivoFuturo > 0
        ? `En el cajón: ${fmtCOP(balance?.efectivo_cajon_total ?? (Number(efectivoCorte) + efectivoFuturo))} · ${fmtCOP(efectivoFuturo)} son del próximo corte`
        : null,
      icon: DollarSign,
      iconColor: '#fb923c',
      ringColor: 'rgba(251,146,60,0.4)'
    },
    {
      title: 'Transferencias',
      value: balance?.transferencia_corte ?? transferenciasCuentas,
      detalle: transferenciaFuturo > 0
        ? `En cuentas: ${fmtCOP(transferenciasCuentas)} · ${fmtCOP(transferenciaFuturo)} son del próximo corte`
        : null,
      icon: CreditCard,
      iconColor: '#fb7185',
      ringColor: 'rgba(251,113,133,0.4)'
    }
  ]
  useEffect(() => {
    fetchDashboard()
  }, [])

  // Auto-slide cada 3 segundos
  useEffect(() => {
    if (typeof window === 'undefined') return

    const isMobile = window.innerWidth < 768
    if (!isMobile) return

    autoSlideRef.current = setInterval(() => {
      setCurrentSlide(prev => (prev + 1) % statsCards.length)
    }, 3000)

    return () => {
      if (autoSlideRef.current) clearInterval(autoSlideRef.current)
    }
  }, [])

  // Pausar auto-slide al interactuar
  const pauseAutoSlide = () => {
    if (autoSlideRef.current) clearInterval(autoSlideRef.current)
  }

  const resumeAutoSlide = () => {
    autoSlideRef.current = setInterval(() => {
      setCurrentSlide(prev => (prev + 1) % statsCards.length)
    }, 3000)
  }

  if (cargando) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '200px' }}>
      <div style={{ 
        width: 40, height: 40, 
        border: '3px solid #4f46e5', 
        borderTopColor: 'transparent', 
        borderRadius: '50%', 
        animation: 'spin 0.8s linear infinite' 
      }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      <p className="ml-3" style={{ color: '#6b7280', fontSize: '16px' }}>Cargando dashboard...</p>
    </div>
  )

  if (error) return (
    <div className="p-4" style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px' }}>
      <p style={{ color: '#ef4444' }}>{error}</p>
    </div>
  )

  

  const nextSlide = () => {
    setCurrentSlide((prev) => (prev + 1) % statsCards.length)
  }

  const prevSlide = () => {
    setCurrentSlide((prev) => (prev - 1 + statsCards.length) % statsCards.length)
  }

  return (
    <div style={{ background: '#f9fafb', padding: 'clamp(16px, 3vw, 32px)', minHeight: '100vh', overflowX: 'hidden' }}>

      {/* título */}
      <div style={{ marginBottom: 'clamp(16px, 3vw, 32px)' }}>
        <h1 className="m-0" style={{ fontSize: 'clamp(28px, 2vw, 34px)', fontWeight: 600, color: '#1f2937' }}>
          Información General del Corte #{balance?.corte_numero ?? '...'}
        </h1>
      </div>

      {/* tarjetas - responsive */}
      <style>{`
        @media (min-width: 1024px) {
          .kpi-grid {
            display: grid;
            grid-template-columns: repeat(5, 1fr);
            gap: 16px;
          }
          .carousel-controls { display: none; }
          .carousel-dots { display: none; }
        }
        @media (max-width: 1023px) and (min-width: 768px) {
          .kpi-grid {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 12px;
          }
          .carousel-controls { display: none; }
          .carousel-dots { display: none; }
        }
        @media (max-width: 767px) {
          .kpi-grid {
            display: block;
            overflow: hidden;
            position: relative;
          }
          .kpi-track {
            display: flex;
            transition: transform 0.4s ease;
          }
          .kpi-card {
            min-width: 100%;
            flex-shrink: 0;
            padding: 0 4px;
          }
          .carousel-controls { 
            display: flex; 
            justify-content: center; 
            gap: 16px; 
            margin-top: 12px; 
          }
          .carousel-dots { 
            display: flex; 
            justify-content: center; 
            gap: 8px; 
            margin-top: 8px; 
          }
        }
      `}</style>

      <div 
        className="kpi-grid mb-8" 

        ref={carouselRef}
        onMouseEnter={pauseAutoSlide}
        onMouseLeave={resumeAutoSlide}
        onTouchStart={pauseAutoSlide}
        onTouchEnd={resumeAutoSlide}
      >
        {/* Vista escritorio/tablet: grid normal */}
        <div className="kpi-track-desktop" style={{ display: 'contents' }}>
          {statsCards.map((stat, index) => {
            const Icon = stat.icon
            return (
              <div
                key={index}
                className="kpi-card-desktop"
                style={{
                  background: '#1B1D2E',
                  borderRadius: '12px',
                  padding: 'clamp(10px, 1.6vw, 18px) clamp(12px, 2vw, 20px)',
                  cursor: 'default',
                  transition: 'all 0.2s',
                  display: window.innerWidth < 768 ? 'none' : 'block'
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.transform = 'scale(1.05)'
                  e.currentTarget.style.boxShadow = '0 20px 40px rgba(0,0,0,0.3)'
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.transform = 'scale(1)'
                  e.currentTarget.style.boxShadow = 'none'
                }}
              >
                <div style={{ marginBottom: 'clamp(8px, 1.2vw, 12px)' }}>
                  <div style={{
                    width: 'clamp(32px, 4.5vw, 42px)',
                    height: 'clamp(32px, 4.5vw, 42px)',
                    background: 'rgba(19,21,34,0.5)',
                    border: `2px solid ${stat.ringColor}`,
                    borderRadius: '12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <Icon size={window.innerWidth < 1024 ? 18 : 20} color={stat.iconColor} />
                  </div>
                </div>
                <p className="mt-0 mr-0 mb-1.5 ml-0" style={{
                  color: 'rgba(255,255,255,0.85)',
                  fontSize: 'clamp(11px, 1.3vw, 14px)'
                }}>
                  {stat.title}
                </p>
                <p className="m-0" style={{
                  color: 'white',
                  fontSize: 'clamp(17px, 2.4vw, 22px)',
                  fontWeight: 600
                }}>
                  ${stat.value.toLocaleString('es-CO')}
                </p>
                {stat.detalle && (
                  <p className="mt-1 mb-0 text-[10px] leading-tight text-white/50">{stat.detalle}</p>
                )}
              </div>
            )
          })}
        </div>

        {/* Vista móvil: carrusel */}
        <div className="kpi-track" style={{ 
          transform: `translateX(-${currentSlide * 100}%)`,
          display: window.innerWidth >= 768 ? 'none' : 'flex'
        }}>
          {statsCards.map((stat, index) => {
            const Icon = stat.icon
            return (
              <div
                key={index}
                className="kpi-card"
                style={{
                  background: '#1B1D2E',
                  borderRadius: '12px',
                  padding: 'clamp(20px, 4vw, 28px) clamp(16px, 3vw, 24px)',
                  cursor: 'default',
                }}
              >
                <div className="mb-4">
                  <div style={{
                    width: '48px',
                    height: '48px',
                    background: 'rgba(19,21,34,0.5)',
                    border: `2px solid ${stat.ringColor}`,
                    borderRadius: '12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <Icon size={24} color={stat.iconColor} />
                  </div>
                </div>
                <p className="mt-0 mr-0 mb-2.5 ml-0" style={{
                  color: 'rgba(255,255,255,0.85)',
                  fontSize: '15px'
                }}>
                  {stat.title}
                </p>
                <p className="m-0" style={{
                  color: 'white',
                  fontSize: '24px',
                  fontWeight: 600
                }}>
                  ${stat.value.toLocaleString('es-CO')}
                </p>
                {stat.detalle && (
                  <p className="mt-1.5 mb-0 text-xs leading-tight text-white/50">{stat.detalle}</p>
                )}
              </div>
            )
          })}
        </div>

        {/* Controles del carrusel (solo móvil) */}
        <div className="carousel-controls">
          <button 
            onClick={prevSlide}
            style={{
              background: '#1B1D2E',
              border: 'none',
              borderRadius: '50%',
              width: '36px',
              height: '36px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              boxShadow: '0 2px 8px rgba(0,0,0,0.2)'
            }}
          >
            <ChevronLeft size={20} color="white" />
          </button>
          <button 
            onClick={nextSlide}
            style={{
              background: '#1B1D2E',
              border: 'none',
              borderRadius: '50%',
              width: '36px',
              height: '36px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              boxShadow: '0 2px 8px rgba(0,0,0,0.2)'
            }}
          >
            <ChevronRight size={20} color="white" />
          </button>
        </div>

        {/* Dots indicadores */}
        <div className="carousel-dots">
          {statsCards.map((_, index) => (
            <button
              key={index}
              onClick={() => setCurrentSlide(index)}
              style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                border: 'none',
                background: currentSlide === index ? '#4f46e5' : '#d1d5db',
                cursor: 'pointer',
                transition: 'background 0.2s'
              }}
            />
          ))}
        </div>
      </div>

      {/* ventas del corte: ancho completo */}
      <div className="mb-6">
        <VentasDelCorte />
      </div>

      {/* ventas por día + productos sin movimiento: lado a lado en escritorio, apiladas en móvil */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <VentasPorDiaSemana />
        <ProductosSinMovimiento />
      </div>

      {/* tablas - responsive */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
        gap: 'clamp(12px, 2vw, 24px)'
      }}>

        {/* productos mas vendidos */}
        <div style={{
          background: 'white',
          borderRadius: '8px',
          border: '2px solid #d1d5db',
          overflow: 'hidden',
          minWidth: 0
        }}>
          <div style={{
            padding: 'clamp(12px, 2vw, 16px) clamp(12px, 2vw, 24px)',
            borderBottom: '2px solid #d1d5db'
          }}>
            <h2 className="m-0" style={{ fontSize: 'clamp(14px, 2vw, 18px)', color: '#111827' }}>
              Productos Más Vendidos
            </h2>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '400px' }}>
              <thead style={{ background: '#f9fafb' }}>
                <tr>
                  <th style={{ padding: 'clamp(8px, 1.5vw, 12px) clamp(8px, 2vw, 24px)', textAlign: 'left', fontSize: 'clamp(11px, 1.4vw, 13px)', color: '#6b7280', fontWeight: 500 }}>ID</th>
                  <th style={{ padding: 'clamp(8px, 1.5vw, 12px) clamp(8px, 2vw, 24px)', textAlign: 'left', fontSize: 'clamp(11px, 1.4vw, 13px)', color: '#6b7280', fontWeight: 500 }}>Nombre</th>
                  <th style={{ padding: 'clamp(8px, 1.5vw, 12px) clamp(8px, 2vw, 24px)', textAlign: 'left', fontSize: 'clamp(11px, 1.4vw, 13px)', color: '#6b7280', fontWeight: 500 }}>Unidades</th>
                  <th style={{ padding: 'clamp(8px, 1.5vw, 12px) clamp(8px, 2vw, 24px)', textAlign: 'left', fontSize: 'clamp(11px, 1.4vw, 13px)', color: '#6b7280', fontWeight: 500 }}>Ingresos</th>
                </tr>
              </thead>
              <tbody>
                {productosTop.map((p, i) => (
                  <tr
                    key={p.id}
                    style={{ borderTop: '2px solid #e5e7eb' }}
                    onMouseEnter={e => e.currentTarget.style.background = '#f9fafb'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                  >
                    <td style={{ padding: 'clamp(10px, 1.5vw, 16px) clamp(8px, 2vw, 24px)', fontSize: 'clamp(11px, 1.4vw, 13px)', color: '#4f46e5' }}>
                      P{String(p.id).padStart(3, '0')}
                    </td>
                    <td style={{ padding: 'clamp(10px, 1.5vw, 16px) clamp(8px, 2vw, 24px)', fontSize: 'clamp(11px, 1.4vw, 13px)', color: '#111827' }}>{p.nombre}</td>
                    <td style={{ padding: 'clamp(10px, 1.5vw, 16px) clamp(8px, 2vw, 24px)', fontSize: 'clamp(11px, 1.4vw, 13px)', color: '#374151' }}>{p.unidades_vendidas}</td>
                    <td style={{ padding: 'clamp(10px, 1.5vw, 16px) clamp(8px, 2vw, 24px)', fontSize: 'clamp(11px, 1.4vw, 13px)', color: '#374151' }}>
                      ${p.total_ingresos.toLocaleString('es-CO')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* clientes que mas compran */}
        <div style={{
          background: 'white',
          borderRadius: '8px',
          border: '2px solid #d1d5db',
          overflow: 'hidden',
          minWidth: 0
        }}>
          <div style={{
            padding: 'clamp(12px, 2vw, 16px) clamp(12px, 2vw, 24px)',
            borderBottom: '2px solid #d1d5db'
          }}>
            <h2 className="m-0" style={{ fontSize: 'clamp(14px, 2vw, 18px)', color: '#111827' }}>
              Clientes Que Más Compran
            </h2>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '400px' }}>
              <thead style={{ background: '#f9fafb' }}>
                <tr>
                  <th style={{ padding: 'clamp(8px, 1.5vw, 12px) clamp(8px, 2vw, 24px)', textAlign: 'left', fontSize: 'clamp(11px, 1.4vw, 13px)', color: '#6b7280', fontWeight: 500 }}>ID</th>
                  <th style={{ padding: 'clamp(8px, 1.5vw, 12px) clamp(8px, 2vw, 24px)', textAlign: 'left', fontSize: 'clamp(11px, 1.4vw, 13px)', color: '#6b7280', fontWeight: 500 }}>Nombre</th>
                  <th style={{ padding: 'clamp(8px, 1.5vw, 12px) clamp(8px, 2vw, 24px)', textAlign: 'left', fontSize: 'clamp(11px, 1.4vw, 13px)', color: '#6b7280', fontWeight: 500 }}>Compras</th>
                  <th style={{ padding: 'clamp(8px, 1.5vw, 12px) clamp(8px, 2vw, 24px)', textAlign: 'left', fontSize: 'clamp(11px, 1.4vw, 13px)', color: '#6b7280', fontWeight: 500 }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {clientesTop.map((c, i) => (
                  <tr
                    key={c.id}
                    style={{ borderTop: '2px solid #e5e7eb' }}
                    onMouseEnter={e => e.currentTarget.style.background = '#f9fafb'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                  >
                    <td style={{ padding: 'clamp(10px, 1.5vw, 16px) clamp(8px, 2vw, 24px)', fontSize: 'clamp(11px, 1.4vw, 13px)', color: '#4f46e5' }}>
                      C{String(c.id).padStart(3, '0')}
                    </td>
                    <td style={{ padding: 'clamp(10px, 1.5vw, 16px) clamp(8px, 2vw, 24px)', fontSize: 'clamp(11px, 1.4vw, 13px)', color: '#111827' }}>{c.nombre}</td>
                    <td style={{ padding: 'clamp(10px, 1.5vw, 16px) clamp(8px, 2vw, 24px)', fontSize: 'clamp(11px, 1.4vw, 13px)', color: '#374151' }}>{c.total_ventas}</td>
                    <td style={{ padding: 'clamp(10px, 1.5vw, 16px) clamp(8px, 2vw, 24px)', fontSize: 'clamp(11px, 1.4vw, 13px)', color: '#374151' }}>
                      ${c.total_comprado.toLocaleString('es-CO')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

      </div>
    </div>
  )
}
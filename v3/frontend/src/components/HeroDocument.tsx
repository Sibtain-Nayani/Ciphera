'use client'
import { useEffect, useState, useRef } from 'react'

// ── Sample document lines for the live redaction demo ──
const DOC_LINES = [
  { text: 'Employee Name: ', pii: 'Priya Sharma', replacement: '[REDACTED]', type: 'NAME' },
  { text: 'Aadhaar No: ', pii: '4532 8812 9901', replacement: '[AADHAAR_1]', type: 'AADHAAR' },
  { text: 'PAN: ', pii: 'ABCPD1234E', replacement: '[PAN_1]', type: 'PAN' },
  { text: 'Email: ', pii: 'priya.s@corp.in', replacement: '[EMAIL_1]', type: 'EMAIL' },
  { text: 'Phone: ', pii: '+91 98765 43210', replacement: '[PHONE_1]', type: 'PHONE' },
  { text: 'GSTIN: ', pii: '27AADCB2230M1ZP', replacement: '[GSTIN_1]', type: 'GSTIN' },
  { text: 'Address: ', pii: '14 MG Road, Pune', replacement: '[ADDRESS_1]', type: 'ADDRESS' },
]

function getLinePhase(index: number, progress: number): 'idle' | 'scanning' | 'found' | 'redacted' {
  // Starts at 0.16, ends at 0.90. Range is 0.74.
  // Each index gets 0.105 progress range.
  const start = 0.16 + index * 0.105;
  const scanDuration = 0.035;
  const foundDuration = 0.035;
  
  if (progress < start) return 'idle';
  if (progress < start + scanDuration) return 'scanning';
  if (progress < start + scanDuration + foundDuration) return 'found';
  return 'redacted';
}

function RedactingRow({ line, phase }: {
  line: typeof DOC_LINES[0],
  phase: 'idle' | 'scanning' | 'found' | 'redacted'
}) {
  const isScanning = phase === 'scanning';
  const isFound = phase === 'found';
  const isRedacted = phase === 'redacted';

  const textSharpness: React.CSSProperties = {
    WebkitFontSmoothing: 'antialiased',
    MozOsxFontSmoothing: 'grayscale',
    textRendering: 'optimizeLegibility',
  };

  const labelStyle: React.CSSProperties = {
    fontFamily: "var(--font-geist-mono), monospace",
    fontSize: 'clamp(10.5px, 0.78vw, 12px)',
    fontWeight: 600,
    color: '#fbbf24',
    width: '126px',
    flexShrink: 0,
    letterSpacing: '0.03em',
    ...textSharpness,
  };

  const valueStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '4px 10px',
    borderRadius: '4px',
    fontSize: 'clamp(11.5px, 0.85vw, 13.5px)',
    fontFamily: isRedacted ? "var(--font-geist-mono), monospace" : "var(--font-geist-sans), sans-serif",
    fontWeight: 600,
    transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
    position: 'relative',
    ...textSharpness,
    ...(isScanning ? {
      background: 'rgba(249, 115, 22, 0.14)',
      color: '#fb923c',
      border: '1px solid rgba(249, 115, 22, 0.45)',
      boxShadow: '0 0 12px rgba(249, 115, 22, 0.15)',
    } : isFound ? {
      background: 'rgba(250, 204, 21, 0.14)',
      color: '#facc15',
      border: '1px solid rgba(250, 204, 21, 0.45)',
      boxShadow: '0 0 12px rgba(250, 204, 21, 0.15)',
    } : isRedacted ? {
      background: 'rgba(52, 211, 153, 0.08)',
      color: '#34d399',
      border: '1px dashed rgba(52, 211, 153, 0.35)',
      padding: '4px 12px',
    } : {
      color: '#f8fafc',
      border: '1px solid transparent',
    })
  };

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      padding: 'clamp(10px, 0.8vw, 15px) 16px',
      borderBottom: '1px solid rgba(255,255,255,0.06)',
      position: 'relative',
    }}>
      <span style={labelStyle}>{line.text}</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1 }}>
        <span style={valueStyle}>
          {isRedacted ? `✓ DECLASSIFIED` : line.pii}
        </span>
        {isFound && (
          <span style={{
            fontFamily: "var(--font-geist-mono), monospace",
            fontSize: '10px',
            fontWeight: 600,
            color: '#facc15',
            background: 'rgba(250, 204, 21, 0.14)',
            padding: '2px 6px',
            borderRadius: '3px',
            border: '1px solid rgba(250, 204, 21, 0.35)',
            ...textSharpness,
          }}>
            {line.type} MATCH
          </span>
        )}
        {isRedacted && (
          <span style={{
            fontFamily: "var(--font-geist-mono), monospace",
            fontSize: '10px',
            fontWeight: 600,
            color: '#34d399',
            background: 'rgba(52, 211, 153, 0.12)',
            padding: '2px 6px',
            borderRadius: '3px',
            border: '1px solid rgba(52, 211, 153, 0.25)',
            ...textSharpness,
          }}>
            [SECURED]
          </span>
        )}
      </div>
    </div>
  )
}

function EngineLogsConsole({ progress }: { progress: number }) {
  const textSharpness: React.CSSProperties = {
    WebkitFontSmoothing: 'antialiased',
    MozOsxFontSmoothing: 'grayscale',
    textRendering: 'optimizeLegibility',
  };

  let activePhaseText = 'Ready to Inspect';
  let activePhaseColor = '#f8fafc';
  
  if (progress >= 0.85) {
    activePhaseText = 'Verification Passed';
    activePhaseColor = '#34d399';
  } else if (progress >= 0.70) {
    activePhaseText = 'Masking Applied';
    activePhaseColor = '#fb923c';
  } else if (progress >= 0.45) {
    activePhaseText = 'Verifying Entities';
    activePhaseColor = '#facc15';
  } else if (progress >= 0.16) {
    activePhaseText = 'Scanning Document';
    activePhaseColor = '#fb923c';
  }

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
      borderRight: '1px solid rgba(255,255,255,0.08)',
      paddingRight: '16px',
      gap: '12px',
      overflow: 'hidden',
    }}>
      <div>
        <div style={{
          fontFamily: "var(--font-geist-mono), monospace",
          fontSize: '10px',
          fontWeight: 700,
          color: '#fb923c',
          letterSpacing: '0.12em',
          textTransform: 'uppercase',
          marginBottom: '4px',
          ...textSharpness,
        }}>
          Entity Detection
        </div>
        <div style={{
          fontFamily: "var(--font-geist-sans), sans-serif",
          fontSize: '12px',
          fontWeight: 700,
          color: activePhaseColor,
          letterSpacing: '0.04em',
          textTransform: 'uppercase',
          transition: 'color 0.3s ease',
          ...textSharpness,
        }}>
          ● {activePhaseText}
        </div>
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: '6px',
        padding: '8px',
        background: 'rgba(255,255,255,0.03)',
        border: '1px solid rgba(255,255,255,0.08)',
        borderRadius: '6px',
      }}>
        {[
          { name: 'spaCy NER', active: progress >= 0.16 },
          { name: 'Presidio Core', active: progress >= 0.16 },
          { name: 'Regex Checksum', active: progress >= 0.16 },
          { name: 'Local Sandbox', active: true, locked: true },
        ].map((det, index) => (
          <div key={index} style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            fontFamily: "var(--font-geist-sans), sans-serif",
            fontSize: '10px',
            fontWeight: 600,
            color: det.locked ? '#fbbf24' : det.active ? '#f8fafc' : '#cbd5e1',
            ...textSharpness,
          }}>
            <div style={{
              width: '5px', height: '5px', borderRadius: '50%',
              background: det.locked ? '#f97316' : det.active ? '#34d399' : '#64748b',
              boxShadow: det.active ? `0 0 6px ${det.locked ? '#f97316' : '#34d399'}` : 'none',
              transition: 'all 0.3s ease',
            }} />
            <span>{det.name}</span>
          </div>
        ))}
      </div>

      <div style={{
        flex: 1,
        background: 'rgba(0, 0, 0, 0.45)',
        border: '1px solid rgba(255,255,255,0.08)',
        borderRadius: '6px',
        padding: '10px 12px',
        fontFamily: "var(--font-geist-mono), monospace",
        fontSize: 'clamp(10px, 0.72vw, 11.5px)',
        fontWeight: 500,
        lineHeight: 1.6,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
      }}>
        <div style={{ color: '#fb923c', fontSize: '10px', fontWeight: 700, borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '5px', marginBottom: '4px' }}>
          Detected Fields
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '5px' }}>
          {DOC_LINES.map((line, i) => {
            const phase = getLinePhase(i, progress);
            let logText = ``;
            let logColor = '#e2e8f0';

            if (phase === 'idle') {
              logText = `${line.type}: Ready`;
            } else if (phase === 'scanning') {
              logText = `Scanning ${line.type}...`;
              logColor = '#fb923c';
            } else if (phase === 'found') {
              logText = `Detected ${line.type}`;
              logColor = '#facc15';
            } else if (phase === 'redacted') {
              logText = `Redacted ${line.type}`;
              logColor = '#34d399';
            }

            return (
              <div key={i} style={{
                color: logColor,
                fontWeight: phase === 'idle' ? 500 : 600,
                transition: 'color 0.3s ease',
                ...textSharpness,
              }}>
                {logText}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function HeroDocument({ scrollProgress }: { scrollProgress: number }) {
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 })
  const [appOpen, setAppOpen] = useState(true)
  const rafRef = useRef(0)
  const posRef = useRef({ x: 0, y: 0 })

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      posRef.current = {
        x: (e.clientX / window.innerWidth - 0.5) * 2,
        y: (e.clientY / window.innerHeight - 0.5) * 2,
      }
    }
    const tick = () => {
      setMousePos(prev => ({
        x: prev.x + (posRef.current.x - prev.x) * 0.05,
        y: prev.y + (posRef.current.y - prev.y) * 0.05,
      }))
      rafRef.current = requestAnimationFrame(tick)
    }
    window.addEventListener('mousemove', onMove)
    rafRef.current = requestAnimationFrame(tick)
    return () => {
      window.removeEventListener('mousemove', onMove)
      cancelAnimationFrame(rafRef.current)
    }
  }, [])

  const wireframeOpacity = 0;
  const techLabelsOpacity = 0;
  const revealProgress = 1;
  const revealPercent = 50;
  const premiumBezelOpacity = 1;
  const scale = 1;
  const fadeIn = 1;

  const rippleActive = false;
  const rippleProgress = 0;
  const rippleScale = 1;
  const rippleOpacity = 0;

  // 4. Scanner laser coordinates mapping for right side declassification preview
  const activeProgress = Math.min(1, Math.max(0, (scrollProgress - 0.16) / 0.74));
  const laserTop = 12 + activeProgress * 76;
  const isScanningActive = false;

  const textSharpness: React.CSSProperties = {
    WebkitFontSmoothing: 'antialiased',
    MozOsxFontSmoothing: 'grayscale',
    textRendering: 'optimizeLegibility',
  };

  return (
    <div style={{
      width: '100%', height: '100%',
      position: 'absolute', top: 0, right: 0, bottom: 0,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      perspective: '1800px',
    }}>
      {/* Scale & Fade wrapper */}
      <div style={{
        opacity: fadeIn,
        transform: `scale(${scale})`,
        transition: 'opacity 0.5s cubic-bezier(0.16, 1, 0.3, 1), transform 0.5s cubic-bezier(0.16, 1, 0.3, 1)',
        transformStyle: 'preserve-3d',
        position: 'relative',
      }}>
        {/* ────────────────── Holographic Bezel Wireframe ────────────────── */}
        {wireframeOpacity > 0 && (
          <div style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 'clamp(18px, 3vw, 42px)',
            border: '1px solid #34d399',
            boxShadow: '0 0 15px rgba(52, 211, 153, 0.4), inset 0 0 15px rgba(52, 211, 153, 0.2)',
            opacity: wireframeOpacity,
            pointerEvents: 'none',
            zIndex: 15,
            transition: 'opacity 0.1s linear',
          }}>
            {/* Sci-Fi Blueprint Coordinates Ticks */}
            {techLabelsOpacity > 0 && (
              <div style={{
                position: 'absolute',
                width: '100%',
                height: '100%',
                opacity: techLabelsOpacity,
                fontFamily: "'IBM Plex Mono', monospace",
                fontSize: '8px',
                fontWeight: 600,
                color: '#34d399',
                letterSpacing: '0.05em',
                pointerEvents: 'none',
                transition: 'opacity 0.1s ease',
              }}>
                <div style={{ position: 'absolute', top: '-25px', left: '10px' }}>
                  ┌ SYS_INIT // SECURE_LOCK
                </div>
                <div style={{ position: 'absolute', top: '-25px', right: '10px' }}>
                  COORD_X: 45.92 ┐
                </div>
                <div style={{ position: 'absolute', bottom: '-25px', left: '10px' }}>
                  └ LOCAL_CORE: ACT
                </div>
                <div style={{ position: 'absolute', bottom: '-25px', right: '10px' }}>
                  STAGE_1: MAP_SYS ┘
                </div>
              </div>
            )}
          </div>
        )}

        {/* ────────────────── Split Laser revealing lines ────────────────── */}
        {revealProgress > 0 && revealProgress < 1 && (
          <>
            <div style={{
              position: 'absolute',
              left: '11px',
              right: '11px',
              top: `calc(${50 - revealPercent}% + 11px)`,
              height: '2.5px',
              background: 'linear-gradient(90deg, transparent, #34d399 40%, #34d399 60%, transparent)',
              boxShadow: '0 0 14px #34d399, 0 0 5px #34d399',
              zIndex: 16,
              pointerEvents: 'none',
              transition: 'top 0.1s ease-out',
            }} />
            <div style={{
              position: 'absolute',
              left: '11px',
              right: '11px',
              top: `calc(${50 + revealPercent}% + 11px)`,
              height: '2.5px',
              background: 'linear-gradient(90deg, transparent, #34d399 40%, #34d399 60%, transparent)',
              boxShadow: '0 0 14px #34d399, 0 0 5px #34d399',
              zIndex: 16,
              pointerEvents: 'none',
              transition: 'top 0.1s ease-out',
            }} />
          </>
        )}

        {/* ────────────────── Premium Black iPad Device Body ────────────────── */}
        <div style={{
          width: 'clamp(570px, 52vw, 940px)',
          aspectRatio: '1.43 / 1',
          position: 'relative',
          background: 'linear-gradient(145deg, #1e1f22 0%, #0d0e10 100%)',
          borderRadius: 'clamp(18px, 3vw, 42px)',
          border: '1.5px solid rgba(255,255,255,0.08)',
          boxShadow:
            '0 40px 80px rgba(0,0,0,0.65), ' +
            '0 20px 40px rgba(0,0,0,0.45), ' +
            '0 2px 8px rgba(0,0,0,0.25), ' +
            'inset 0 1px 0 rgba(255,255,255,0.05), ' +
            'inset 0 0 0 8px #08090b',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          paddingLeft: 'clamp(38px, 3.4vw, 52px)',
          paddingRight: 'clamp(12px, 1.2vw, 18px)',
          paddingTop: '11px',
          paddingBottom: '11px',
          overflow: 'hidden',
          opacity: premiumBezelOpacity,
          transition: 'opacity 0.2s linear',
        }}>
          {/* Tactile iPad Home Button on Left Bezel */}
          <button
            type="button"
            onClick={() => setAppOpen(false)}
            title="Home (Exit App)"
            aria-label="Tablet Home Button"
            style={{
              position: 'absolute',
              left: 'clamp(9px, 0.9vw, 14px)',
              top: '50%',
              transform: 'translateY(-50%)',
              width: 'clamp(24px, 2.1vw, 32px)',
              height: 'clamp(24px, 2.1vw, 32px)',
              borderRadius: '50%',
              background: 'radial-gradient(circle at 35% 35%, #1c1e24 0%, #090a0d 100%)',
              border: '1.5px solid rgba(255,255,255,0.26)',
              boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.85), 0 0 0 1px rgba(0,0,0,0.6)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              zIndex: 25,
              transition: 'border-color 0.2s ease, transform 0.15s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = '#fb923c';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = 'rgba(255,255,255,0.26)';
            }}
          >
            <div style={{
              width: '36%',
              height: '36%',
              borderRadius: '2px',
              border: '1px solid rgba(255,255,255,0.28)',
            }} />
          </button>

          {/* Right Bezel Front Camera Dot */}
          <div style={{
            position: 'absolute',
            top: '50%',
            right: 'clamp(6px, 0.6vw, 9px)',
            transform: 'translateY(-50%)',
            width: '5px',
            height: '5px',
            background: 'radial-gradient(circle, #1e293b 40%, #090a0d 100%)',
            borderRadius: '50%',
            boxShadow: 'inset 0 0 2px rgba(0,0,0,0.8), 0 0 1px rgba(255,255,255,0.08)',
            zIndex: 25,
          }} />

          {/* Bezel inner mask with laser sweep reveal clipPath */}
          <div style={{
            width: '100%',
            height: '100%',
            background: '#06080c',
            borderRadius: 'clamp(12px, 2vw, 26px)',
            position: 'relative',
            overflow: 'hidden',
            border: '1px solid rgba(255,255,255,0.06)',
            clipPath: `polygon(0% ${50 - revealPercent}%, 100% ${50 - revealPercent}%, 100% ${50 + revealPercent}%, 0% ${50 + revealPercent}%)`,
            transition: 'clip-path 0.1s ease-out',
          }}>
            {/* Degaussing electrostatic bootup ripple */}
            {rippleActive && (
              <div style={{
                position: 'absolute',
                inset: 0,
                background: 'radial-gradient(circle, rgba(249,115,22,0.18) 0%, rgba(255,255,255,0.08) 40%, transparent 70%)',
                transform: `scale(${rippleScale})`,
                opacity: rippleOpacity,
                pointerEvents: 'none',
                zIndex: 20,
              }} />
            )}

            {/* Premium dark ambient glow */}
            <div style={{
              position: 'absolute',
              inset: '-30%',
              background: 'radial-gradient(ellipse at 30% 20%, rgba(255,255,255,0.03) 0%, transparent 50%), radial-gradient(ellipse at 70% 80%, rgba(148,163,184,0.02) 0%, transparent 50%)',
              pointerEvents: 'none',
            }} />

            {/* Glossy Reflection overlay — follows mouse */}
            <div style={{
              position: 'absolute',
              inset: 0,
              background: `linear-gradient(${110 + mousePos.x * 20}deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0) ${35 + mousePos.x * 15}%, rgba(255,255,255,0) 100%)`,
              pointerEvents: 'none',
              zIndex: 10,
            }} />

            {/* Tablet Home Screen Wallpaper + Ciphera App Icon (when appOpen is false) */}
            {!appOpen && (
              <div style={{
                position: 'absolute',
                inset: 0,
                zIndex: 18,
                background: '#000000',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                padding: 'clamp(14px, 1.8vw, 24px)',
              }}>
                <div />

                {/* Center App Launcher */}
                <div style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '14px',
                  position: 'relative',
                  zIndex: 2,
                }}>
                  <button
                    type="button"
                    onClick={() => setAppOpen(true)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '10px',
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      padding: '8px',
                      transition: 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.transform = 'scale(1.06)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.transform = 'scale(1)';
                    }}
                  >
                    <div style={{
                      width: 'clamp(56px, 5vw, 72px)',
                      height: 'clamp(56px, 5vw, 72px)',
                      borderRadius: '18px',
                      background: '#131A26',
                      border: '1px solid rgba(255,255,255,0.16)',
                      boxShadow: '0 14px 30px rgba(0,0,0,0.55), 0 0 20px rgba(249,115,22,0.18)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '10px',
                    }}>
                      <img
                        src="/ciphera-logo.png"
                        alt="Ciphera App"
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'contain',
                        }}
                      />
                    </div>
                    <span style={{
                      fontFamily: "var(--font-geist-sans), sans-serif",
                      fontSize: '12px',
                      fontWeight: 600,
                      color: '#f8fafc',
                      letterSpacing: '0.02em',
                      ...textSharpness,
                    }}>
                      Ciphera
                    </span>
                  </button>
                  <span style={{
                    fontFamily: "var(--font-geist-mono), monospace",
                    fontSize: '10px',
                    color: '#fb923c',
                    letterSpacing: '0.04em',
                    ...textSharpness,
                  }}>
                    Click Ciphera to open workspace
                  </span>
                </div>

                {/* Bottom Home Indicator Bar */}
                <div style={{
                  display: 'flex',
                  justifyContent: 'center',
                  position: 'relative',
                  zIndex: 2,
                }}>
                  <div style={{
                    width: '90px',
                    height: '4px',
                    borderRadius: '9999px',
                    background: 'rgba(248, 250, 252, 0.25)',
                  }} />
                </div>
              </div>
            )}

            {/* Ciphera Interface on Screen */}
            <div style={{
              position: 'absolute',
              inset: 'clamp(12px, 1.5vw, 24px)',
              display: 'flex',
              flexDirection: 'column',
              zIndex: 2,
              height: 'calc(100% - clamp(24px, 3vw, 48px))',
            }}>
              {/* Header Bar */}
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                borderBottom: '1px solid rgba(255,255,255,0.08)',
                paddingBottom: 'clamp(8px, 1vw, 14px)',
                marginBottom: 'clamp(10px, 1.2vw, 18px)',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{
                    fontFamily: "var(--font-geist-sans), sans-serif",
                    fontWeight: 700,
                    fontSize: 'clamp(11px, 0.95vw, 15px)',
                    letterSpacing: '0.12em',
                    color: '#f8fafc',
                    textTransform: 'uppercase',
                    ...textSharpness,
                  }}>Ciphera</span>
                </div>
                <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                  <span style={{
                    fontFamily: "var(--font-geist-mono), monospace",
                    fontSize: 'clamp(9px, 0.65vw, 10.5px)',
                    fontWeight: 600,
                    color: '#fb923c',
                    letterSpacing: '0.06em',
                    ...textSharpness,
                  }}>Active</span>
                </div>
              </div>

              {/* Main Grid: Left Side Console Logs & Right Side Document View */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: '35% 65%',
                gap: '16px',
                flex: 1,
                overflow: 'hidden',
              }}>
                {/* Left Panel: Engine Logs Console */}
                <EngineLogsConsole progress={scrollProgress} />

                {/* Right Panel: Secure Document Viewer */}
                <div style={{
                  background: 'rgba(255,255,255,0.02)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: '8px',
                  display: 'flex',
                  flexDirection: 'column',
                  position: 'relative',
                  overflow: 'hidden',
                }}>
                  {/* Document Header */}
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '9px 16px',
                    borderBottom: '1px solid rgba(255,255,255,0.08)',
                    background: 'rgba(255,255,255,0.03)',
                  }}>
                    <span style={{
                      fontFamily: "var(--font-geist-mono), monospace",
                      fontSize: '10.5px',
                      fontWeight: 600,
                      color: '#f8fafc',
                      letterSpacing: '0.03em',
                      ...textSharpness,
                    }}>
                      employee_records.pdf
                    </span>
                    <span style={{
                      fontFamily: "var(--font-geist-mono), monospace",
                      fontSize: '10px',
                      fontWeight: 600,
                      color: '#facc15',
                      ...textSharpness,
                    }}>
                      Protected Record
                    </span>
                  </div>

                  {/* Interactive Scan Laser Beam */}
                  {isScanningActive && (
                    <div style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      top: `${laserTop}%`,
                      height: '2px',
                      background: 'linear-gradient(90deg, transparent, #f97316 30%, #f97316 70%, transparent)',
                      boxShadow: '0 0 10px rgba(249, 115, 22, 0.8), 0 0 4px rgba(249, 115, 22, 0.4)',
                      transition: 'top 0.15s cubic-bezier(0.25, 0.46, 0.45, 0.94)',
                      pointerEvents: 'none',
                      zIndex: 10,
                    }} />
                  )}

                  {/* Document Rows */}
                  <div style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                  }}>
                    {DOC_LINES.map((line, i) => (
                      <RedactingRow
                        key={i}
                        line={line}
                        phase={getLinePhase(i, scrollProgress)}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Scroll Down Indicator (center bottom inside tablet) */}
            <style>{`
              @keyframes tabletScrollWheel {
                0% { transform: translateY(0); opacity: 1; }
                60% { transform: translateY(10px); opacity: 0.35; }
                100% { transform: translateY(0); opacity: 1; }
              }
            `}</style>
            <div style={{
              position: 'absolute',
              bottom: '10px',
              left: '50%',
              transform: 'translateX(-50%)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '5px',
              pointerEvents: 'none',
              zIndex: 15,
              opacity: !appOpen || scrollProgress > 0.25 ? 0 : 1,
              transition: 'opacity 0.3s ease',
            }}>
              <div style={{
                width: '20px',
                height: '32px',
                borderRadius: '9999px',
                border: '1.5px solid rgba(248, 250, 252, 0.55)',
                background: 'rgba(6, 8, 12, 0.72)',
                display: 'flex',
                justifyContent: 'center',
                paddingTop: '6px',
              }}>
                <div style={{
                  width: '3px',
                  height: '7px',
                  borderRadius: '9999px',
                  background: '#fb923c',
                  animation: 'tabletScrollWheel 1.6s ease-in-out infinite',
                }} />
              </div>
              <span style={{
                fontFamily: "var(--font-geist-sans), sans-serif",
                fontSize: '11px',
                fontWeight: 500,
                color: '#e2e8f0',
                letterSpacing: '0.02em',
                ...textSharpness,
              }}>
                Scroll down
              </span>
            </div>

          </div>
        </div>
      </div>
    </div>
  )
}
import { useEffect, useRef, useState, type PointerEvent } from 'react'

interface SignaturePadProps {
  label: string
  value: string
  onChange: (dataUrl: string) => void
  disabled?: boolean
  testId?: string
}

/**
 * Touch & mouse-friendly HTML5 Canvas signature pad.
 * Stores a clean PNG data URL so signatures render faithfully in both UI and A4 PDFs.
 */
export function SignaturePad({
  label,
  value,
  onChange,
  disabled = false,
  testId,
}: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const drawingRef = useRef(false)
  const [hasStroke, setHasStroke] = useState(Boolean(value))

  useEffect(() => {
    setHasStroke(Boolean(value))
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (value) {
      const img = new Image()
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      }
      img.src = value
    }
  }, [value])

  function getPoint(e: PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / (rect.width || 1)
    const scaleY = canvas.height / (rect.height || 1)
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    }
  }

  function handlePointerDown(e: PointerEvent<HTMLCanvasElement>) {
    if (disabled) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    canvas.setPointerCapture(e.pointerId)
    drawingRef.current = true
    const pt = getPoint(e)
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 2.2
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(pt.x, pt.y)
    // Draw a visible dot even for a quick tap
    ctx.lineTo(pt.x + 0.5, pt.y + 0.5)
    ctx.stroke()
    setHasStroke(true)
  }

  function handlePointerMove(e: PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current || disabled) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const pt = getPoint(e)
    ctx.lineTo(pt.x, pt.y)
    ctx.stroke()
  }

  function handlePointerUp(e: PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return
    drawingRef.current = false
    const canvas = canvasRef.current
    if (!canvas) return
    try {
      canvas.releasePointerCapture(e.pointerId)
    } catch {
      // Ignore if capture was already released
    }
    onChange(canvas.toDataURL('image/png'))
  }

  function handleClear() {
    if (disabled) return
    const canvas = canvasRef.current
    if (canvas) {
      const ctx = canvas.getContext('2d')
      ctx?.clearRect(0, 0, canvas.width, canvas.height)
    }
    setHasStroke(false)
    onChange('')
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="block text-xs font-medium text-slate-700">{label}</span>
        {!disabled && hasStroke && (
          <button
            type="button"
            onClick={handleClear}
            className="text-xs font-medium text-red-600 hover:text-red-800 cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>
      <div className="rounded-md border border-slate-300 bg-white overflow-hidden">
        <canvas
          ref={canvasRef}
          width={360}
          height={110}
          data-testid={testId}
          aria-label={label}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          className={`w-full h-[100px] block touch-none ${
            disabled ? 'bg-slate-50 cursor-not-allowed' : 'cursor-crosshair'
          }`}
        />
      </div>
      <p className="text-[11px] text-slate-500">
        {disabled
          ? hasStroke
            ? 'Signature captured'
            : 'No signature recorded'
          : 'Sign inside the box using finger or mouse'}
      </p>
    </div>
  )
}

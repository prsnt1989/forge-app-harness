import { useRef, useState } from 'react'
import { Upload, FileText, CheckCircle2, XCircle, Loader2 } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { cn } from '@/lib/utils'

export interface UploadResult {
  ref: string
  url: string
  filename: string
}

interface DocumentUploaderProps {
  /** Called with the stored file's ref/url once the upload succeeds. */
  onUploaded?: (result: UploadResult) => void
  /** Optional entity grouping passed as form fields to the backend. */
  entityType?: string
  entityId?: string
  /** Accepted file types (input `accept` attribute). */
  accept?: string
  /** Primary call-to-action label. */
  label?: string
  /** Hint shown under the label. */
  hint?: string
  className?: string
}

type Status = 'idle' | 'uploading' | 'success' | 'error'

export function DocumentUploader({
  onUploaded,
  entityType,
  entityId,
  accept = '.pdf,.jpg,.jpeg,.png,.doc,.docx',
  label = 'Click to upload or drag and drop',
  hint = 'PDF, JPG, PNG, DOC (max 10MB)',
  className,
}: DocumentUploaderProps) {
  const [status, setStatus] = useState<Status>('idle')
  const [fileName, setFileName] = useState('')
  const [dragging, setDragging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  async function upload(file: File) {
    setFileName(file.name)
    setStatus('uploading')
    try {
      const form = new FormData()
      form.append('file', file)
      if (entityType) form.append('entity_type', entityType)
      if (entityId) form.append('entity_id', entityId)

      const res = await apiFetch('/uploads', { method: 'POST', body: form })
      if (!res.ok) throw new Error(`Upload failed: ${res.status}`)

      const result = (await res.json()) as UploadResult
      setStatus('success')
      onUploaded?.(result)
    } catch {
      setStatus('error')
    }
  }

  function handleSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (file) void upload(file)
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (file) void upload(file)
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={cn(
        'rounded-lg border-2 border-dashed border-border bg-card p-6 text-center transition-colors',
        dragging && 'border-primary bg-primary/5',
        className,
      )}
    >
      <input
        ref={fileRef}
        type="file"
        className="hidden"
        onChange={handleSelect}
        accept={accept}
      />

      {status === 'idle' && (
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex w-full flex-col items-center gap-2"
        >
          <Upload className="size-8 text-muted-foreground" />
          <span className="text-sm text-foreground">{label}</span>
          <span className="text-xs text-muted-foreground">{hint}</span>
        </button>
      )}

      {status === 'uploading' && (
        <div className="flex items-center justify-center gap-2 text-muted-foreground">
          <Loader2 className="size-5 animate-spin text-primary" />
          <span className="text-sm">Uploading {fileName}…</span>
        </div>
      )}

      {status === 'success' && (
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex w-full items-center justify-center gap-2 text-primary"
        >
          <CheckCircle2 className="size-5" />
          <span className="inline-flex items-center gap-1 text-sm font-medium text-foreground">
            <FileText className="size-4" />
            {fileName} uploaded
          </span>
        </button>
      )}

      {status === 'error' && (
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex w-full items-center justify-center gap-2 text-destructive"
        >
          <XCircle className="size-5" />
          <span className="text-sm font-medium">Upload failed. Click to retry.</span>
        </button>
      )}
    </div>
  )
}

export default DocumentUploader

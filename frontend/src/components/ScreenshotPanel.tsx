// A payment screenshot in a row's side panel, or a note when none was kept
export function ScreenshotPanel({ url, alt }: { url: string | null | undefined; alt: string }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="font-mono text-xs uppercase text-neutral-500">Payment screenshot</span>
      {url ? <img src={url} alt={alt} className="max-h-[70dvh] w-full border border-neutral-200 bg-neutral-50 object-contain" /> : <span className="text-small text-neutral-500">No screenshot was kept for this payment.</span>}
    </div>
  )
}

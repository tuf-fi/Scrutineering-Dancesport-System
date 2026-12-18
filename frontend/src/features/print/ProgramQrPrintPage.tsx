import { useParams } from 'react-router'
import bossLogo from '../../assets/boss-logo.png'
import { QrCode } from '../../components/QrCode.tsx'
import { ErrorState, Skeleton } from '../../components/ui/index.ts'
import { useCompetition } from '../../hooks/index.ts'

// 130 mm square on paper (96 px to the inch)
const QR_PX = Math.round((130 * 96) / 25.4)

// One page to put up at the venue or hand out: a large QR to the public program, with the competition and the link below it
export function ProgramQrPrintPage() {
  const { competitionId = '' } = useParams()
  const competition = useCompetition(competitionId)

  if (competition.isError) return <ErrorState onRetry={() => void competition.refetch()} />
  if (!competition.data) return <Skeleton className="h-96 w-full" />

  const address = `${window.location.origin}/competitions/${competitionId}/program`
  return (
    <article aria-label="Program QR code" className="flex min-h-[240mm] flex-col items-center justify-center gap-[10mm] text-center text-neutral-900 print:h-[296mm] print:min-h-0 print:overflow-hidden">
      {/* No page margin while this page is open, so the browser has no room for its own date, title and address lines */}
      <style>{'@page { size: A4; margin: 0 }'}</style>
      <QrCode value={address} label={`QR code for the program of ${competition.data.name}`} size={QR_PX} logo={bossLogo} />
      <div className="flex max-w-[170mm] flex-col items-center gap-[3mm]">
        <h1 className="text-balance text-[26pt] font-bold leading-tight">{competition.data.name}</h1>
        <p className="break-all font-mono text-[13pt] font-medium">{address}</p>
      </div>
    </article>
  )
}

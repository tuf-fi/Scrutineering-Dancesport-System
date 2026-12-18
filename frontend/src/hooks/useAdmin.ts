import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { AccountKind, CertificateLayout, PointsRow, Role } from '@bis/shared'
import * as api from '../api/index.ts'
import { useAuth } from '../stores/auth.ts'

const actor = () => useAuth.getState().user?.id ?? 'unknown'

export const usePaymentDetails = () =>
  useQuery({ queryKey: ['payments', 'details'], queryFn: api.getPaymentDetails })

export const useOfficialChoices = () => useQuery({ queryKey: ['official-choices'], queryFn: api.getOfficialChoices })

export const usePanels = (competitionId: string) =>
  useQuery({ queryKey: ['panels', competitionId], queryFn: () => api.getPanels(competitionId) })

// Runs a write, then refreshes the queries it affects
function useWrite<TVars, TData>(
  mutationFn: (vars: TVars) => Promise<TData>,
  invalidates: (vars: TVars) => unknown[][],
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: (_data, vars) =>
      Promise.all(invalidates(vars).map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
  })
}

export const useSaveCompetition = () =>
  useWrite(
    (v: { input: api.CompetitionInput; id?: string }) => api.saveCompetition(actor(), v.input, v.id),
    () => [['competitions']],
  )

export const useDeleteCompetition = () =>
  useWrite((v: { id: string; cascade?: boolean }) => api.deleteCompetition(actor(), v.id, v.cascade), () => [['competitions']])

export const useSaveEventKind = () =>
  useWrite((v: { input: api.EventKindInput; id?: string }) => api.saveEventKind(actor(), v.input, v.id), () => [['catalog']])

export const useDeleteEventKind = () =>
  useWrite((v: { id: string; cascade?: boolean }) => api.deleteEventKind(actor(), v.id, v.cascade), () => [['catalog']])

export const useSaveAgeGroup = () =>
  useWrite((v: { input: api.AgeGroupInput; id?: string }) => api.saveAgeGroup(actor(), v.input, v.id), () => [['catalog']])

export const useDeleteAgeGroup = () =>
  useWrite((v: { id: string; cascade?: boolean }) => api.deleteAgeGroup(actor(), v.id, v.cascade), () => [['catalog']])

export const useSaveClass = () =>
  useWrite((v: { input: api.ClassInput; id?: string }) => api.saveClass(actor(), v.input, v.id), () => [['catalog'], ['events'], ['ranking-points']])

export const useDeleteClass = () =>
  useWrite((v: { id: string; cascade?: boolean }) => api.deleteClass(actor(), v.id, v.cascade), () => [['catalog'], ['events'], ['ranking-points']])

export const useCreateStaff = () =>
  useWrite(
    (v: { name: string; username: string; role: Role; photo: string }) => api.createStaffUser(actor(), v),
    () => [['staff-users']],
  )

export const useUpdateStaff = () =>
  useWrite(
    (v: { id: string; name: string; role: Role; photo?: string }) => api.updateStaffUser(actor(), v.id, { name: v.name, role: v.role, photo: v.photo }),
    () => [['staff-users']],
  )

export const useDeleteStaff = () =>
  useWrite((v: { id: string; cascade?: boolean }) => api.deleteStaffUser(actor(), v.id, v.cascade), () => [['staff-users']])

export const useUpdateAdjudicator = () =>
  useWrite(
    (v: { id: string; name: string; letter?: string; photo?: string; counted?: boolean }) => api.updateAdjudicator(actor(), v.id, { name: v.name, letter: v.letter, photo: v.photo, counted: v.counted }),
    () => [['adjudicators']],
  )

export const useDeleteAdjudicator = () =>
  useWrite(
    (v: { id: string; cascade?: boolean }) => api.deleteAdjudicator(actor(), v.id, v.cascade),
    () => [['adjudicators'], ['adjudicator-pins'], ['panels']],
  )

export const useResetStaffPassword = () =>
  useWrite((id: string) => api.resetStaffPassword(actor(), id), () => [])

export const useCreateAdjudicator = () =>
  useWrite(
    (v: { name: string; letter: string; photo: string; counted?: boolean }) => api.createAdjudicator(actor(), v),
    () => [['adjudicators']],
  )

export const useGeneratePins = () =>
  useWrite(
    (v: { competitionId: string; adjudicatorId?: string }) =>
      api.generatePins(actor(), v.competitionId, v.adjudicatorId),
    (v) => [['adjudicator-pins', v.competitionId]],
  )

export const useSetPanels = () =>
  useWrite(
    (v: { competitionId: string; eventIds: string[]; adjudicatorIds: string[]; mode: 'replace' | 'add' }) =>
      api.setPanels(actor(), v.competitionId, v.eventIds, v.adjudicatorIds, v.mode),
    () => [['panels'], ['panel']],
  )

export const useSetPanel = () =>
  useWrite(
    (v: { eventId: string; adjudicatorIds: string[] }) =>
      api.setPanel(actor(), v.eventId, v.adjudicatorIds),
    (v) => [['panels'], ['panel', v.eventId]],
  )

export const useSavePointsTable = () =>
  useWrite((rows: PointsRow[]) => api.savePointsTable(actor(), rows), () => [['points-table']])

export const useRevokeSessions = () =>
  useWrite((v: { kind: AccountKind; id: string }) => api.revokeSessions(actor(), v.kind, v.id), () => [])

export const PICTURE_RETRY_MS = 5000
export const useSiteSettings = () => useQuery({ queryKey: ['site-settings'], queryFn: api.getSiteSettings, staleTime: 5 * 60_000, retry: 3, refetchInterval: (query) => (query.state.data ? false : PICTURE_RETRY_MS) })

export const useSaveSignInImage = () => useWrite((image: string | null) => api.saveSignInImage(actor(), image), () => [['site-settings']])

export const useSaveHeroImage = () => useWrite((image: string | null) => api.saveHeroImage(actor(), image), () => [['site-settings']])

export const useCertificateLayout = (enabled = true) => useQuery({ queryKey: ['certificate-layout'], queryFn: api.getCertificateLayout, enabled, staleTime: 60_000 })

export const useSaveCertificateLayout = () => useWrite((layout: CertificateLayout | null) => api.saveCertificateLayout(actor(), layout), () => [['certificate-layout']])

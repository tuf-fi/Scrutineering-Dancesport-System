import { ProgramKind, ProgramStatus, type ProgramRow } from "@bis/shared";
import { ArrowUpDown, Pencil, Trash2, UsersRound } from "lucide-react";
import { useState } from "react";
import { CompetitionSelect } from "../../components/CompetitionSelect.tsx";
import { HeatSplit } from '../../components/HeatSplit.tsx';
import { ProgramStatusBadge } from "../../components/ProgramStatusBadge.tsx";
import { PublicPageQr } from "../../components/PublicPageQr.tsx";
import {
  Button,
  ButtonLink,
  Dialog,
  ErrorState,
  IconButton,
  Input,
  PageHeader,
  Table,
  Toolbar,
  ToolbarActions,
  toast,
} from "../../components/ui/index.ts";
import {
  useGenerateProgram,
  useMoveProgramSlotTo,
  useProgram,
  useRemoveProgram,
  useRemoveProgramSlot,
  useSetProgramPosted,
  useSetProgramStart,
  useCatalog,
} from "../../hooks/index.ts";
import { useCompetitionChoice } from "../../hooks/useCompetitionChoice.ts";
import {
  PROGRAM_KIND_LABEL,
  ROUND_TYPE_LABEL,
  eventCode,
  eventDances,
  formatClock,
  adjudicatorSets,
  letterRanges,
  programAction,
  programLineName, todayIso } from "../../lib/format.ts";
import { programPrintPath } from "../../lib/programFilter.ts";
import { AddRedanceButton } from "../scrutineer/AddRedanceButton.tsx";
import { AddEventsDialog } from "./AddEventsDialog.tsx";
import { MovePositionDialog } from "./MovePositionDialog.tsx";
import { ProgramLineDialog } from "./ProgramLineDialog.tsx";
import { RotateSetsDialog } from "./RotateSetsDialog.tsx";
import { RoundSetDialog } from "./RoundSetDialog.tsx";

const fail = { onError: (e: Error) => toast.error(e.message) };

// Holds what is typed and saves it when the field is left; the key resets it when the saved time changes
function StartField({
  saved,
  disabled,
  onSave,
}: {
  saved: string;
  disabled: boolean;
  onSave: (value: string) => void;
}) {
  const [value, setValue] = useState(saved);
  return (
    <div className="w-full sm:w-40">
      <Input
        label="Starts at"
        type="time"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => value !== saved && onSave(value)}
        disabled={disabled}
        className="font-mono tabular-nums"
      />
    </div>
  );
}

export function ProgramPage() {
  const { eventGrade } = useCatalog();
  const [chosen, setChosen] = useState<string | null>(null);
  const { list, competitionId } = useCompetitionChoice(chosen);
  const program = useProgram(competitionId ?? "");
  const generate = useGenerateProgram(competitionId ?? "");
  const setStart = useSetProgramStart(competitionId ?? "");
  const move = useMoveProgramSlotTo(competitionId ?? "");
  const remove = useRemoveProgramSlot(competitionId ?? "");
  const removeAll = useRemoveProgram(competitionId ?? "");
  const [removingAll, setRemovingAll] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const setPosted = useSetProgramPosted(competitionId ?? "");
  // The line being edited, or 'new' while adding a break
  const [editing, setEditing] = useState<ProgramRow | "new" | null>(null);
  const [toRemove, setToRemove] = useState<ProgramRow | null>(null);
  const [placing, setPlacing] = useState<ProgramRow | null>(null);
  // The round whose adjudicators are being chosen; the count says whether the rotate dialog is open
  const [choosing, setChoosing] = useState<ProgramRow | null>(null);
  const [rotating, setRotating] = useState(0);
  if (program.isError)
    return <ErrorState onRetry={() => void program.refetch()} />;

  const rows = program.data?.rows ?? [];
  // Lines that have run or are running stay put, and nothing goes above them
  const firstOpen = rows.reduce(
    (n, r, i) => (r.status === ProgramStatus.Completed || r.status === ProgramStatus.Current ? i + 2 : n),
    1,
  );
  // A redance still waiting goes wherever it will be danced
  const loose = (r: ProgramRow) => r.kind === ProgramKind.Redance && r.status !== ProgramStatus.Completed;
  const movable = (r: ProgramRow) => loose(r) || r.sequence >= firstOpen;
  // The program shows one number for lines danced together, so the dialogs count those numbers
  const lastNumber = rows.at(-1)?.number ?? 0;
  const firstNumber = rows[firstOpen - 1]?.number ?? lastNumber;
  const sequenceOf = (from: ProgramRow, number: number) =>
    (number < from.number ? rows.find((r) => r.number === number) : rows.findLast((r) => r.number === number))?.sequence ?? number;

  const moveTo = (row: ProgramRow, to: number) =>
    to < firstOpen && !loose(row)
      ? toast.error("Place it after the last round that has run.")
      : move.mutate(
      { slotId: row.slotId, to },
      {
        onSuccess: () =>
          toast.success(`Moved ${programLineName(row)} to line ${to}`),
        onError: fail.onError,
      },
    );

  // A competition whose day has passed is a record: its program is only read and printed
  const finished = (list.find((c) => c.id === competitionId)?.date ?? todayIso()) < todayIso();
  const setName = adjudicatorSets(rows);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Program"
        description={
          finished
            ? "This competition is finished, so its program can no longer be changed."
            : program.data?.posted === false && rows.length > 0
            ? "Not posted: the public cannot see this program. When it is final, press Post."
            : "The running order: every round, break and the awarding, with the time each starts. Drag a line to move it."
        }
      />

      <Toolbar>
        <CompetitionSelect
          list={list}
          value={competitionId}
          onChange={setChosen}
        />
        <StartField
          key={program.data?.start ?? ""}
          saved={program.data?.start ?? ""}
          disabled={!competitionId || finished}
          onSave={(value) => setStart.mutate(value || null, fail)}
        />
        <ToolbarActions>
          {!finished && (
            <Button
              variant="secondary"
              disabled={!competitionId || generate.isPending}
              onClick={() =>
                rows.length > 0
                  ? setAdding(true)
                  : generate.mutate(undefined, {
                      ...fail,
                      onSuccess: (result) => {
                        if (result.rows.length > 0) toast.success("Program generated from the events");
                        else toast.error("Nothing to add: no event has any entries yet.");
                      },
                    })
              }
            >
              {generate.isPending
                ? "Generating…"
                : rows.length
                  ? "Add new events"
                  : "Generate"}
            </Button>
          )}
          {!finished && (
            <Button variant="secondary" disabled={!competitionId} onClick={() => setEditing("new")}>
              Add break
            </Button>
          )}
          {!finished && competitionId && rows.length > 0 && <AddRedanceButton competitionId={competitionId} />}
          {!finished && competitionId &&
            rows.some((r) => r.kind === ProgramKind.Round) && (
              <Button
                variant="secondary"
                onClick={() => setRotating((k) => k + 1)}
              >
                Rotate adjudicators
              </Button>
            )}
          {!finished && competitionId && rows.length > 0 && (
            <Button
              variant="secondary"
              disabled={setPosted.isPending}
              onClick={() => {
                const posted = !program.data?.posted;
                setPosted.mutate(posted, {
                  ...fail,
                  onSuccess: () => toast.success(posted ? "Program posted" : "Program unposted"),
                });
              }}
            >
              {program.data?.posted === false ? "Post" : "Unpost"}
            </Button>
          )}
          {!finished && competitionId && rows.length > 0 && (
            <Button variant="secondary" onClick={() => setRemovingAll(true)}>
              Remove program
            </Button>
          )}
          {competitionId && rows.length > 0 && (
            <ButtonLink
              variant="secondary"
              to={programPrintPath(competitionId, "", "all")}
              target="_blank"
            >
              Print
            </ButtonLink>
          )}
          {competitionId && rows.length > 0 && (
            <Button onClick={() => setQrOpen(true)}>
              Generate QR
            </Button>
          )}
        </ToolbarActions>
      </Toolbar>

      <Table<ProgramRow>
        loading={program.isLoading || !competitionId}
        rows={rows}
        rowKey={(r) => r.slotId}
        minWidthClass="min-w-0"
        paginationLabel="Program pagination"
        onReorder={finished ? undefined : (row, target) => moveTo(row, target.sequence)}
        canReorder={(r) => !move.isPending && !finished && movable(r)}
        reorderLabel={(r) =>
          `Drag ${programLineName(r)} to move it. Arrow keys move it one place.`
        }
        detailTitle={programLineName}
        empty={{
          title: "No program yet",
          description:
            "Generate it from the events, then set the start time and add breaks.",
        }}
        columns={[
          {
            key: "time",
            header: "Time",
            cell: (r) => formatClock(r.startTime),
            mono: true,
            widthClass: "w-28",
          },
          {
            key: "seq",
            header: "Sequence no.",
            cell: (r) => r.number,
            mono: true,
            muted: true,
            widthClass: "w-28",
            hideBelow: "sm",
          },
          {
            key: "what",
            header: "Event",
            cell: (r) =>
              r.kind === ProgramKind.Round &&
              r.eventNumber !== null &&
              r.ageGroup &&
              r.class &&
              r.discipline ? (
                <div className="flex flex-col">
                  <span className="font-medium text-neutral-900">
                    <span className="font-mono tabular-nums">
                      {eventCode({ number: r.eventNumber })}
                    </span>{" "}
                    {eventGrade({
                      ageGroup: r.ageGroup,
                      class: r.class,
                      discipline: r.discipline,
                    })}
                  </span>
                  <span className="text-xs text-neutral-500">
                    {eventDances(r)}
                  </span>
                </div>
              ) : (
                <span className="font-medium text-neutral-900">
                  {r.label}{" "}
                  {r.kind !== ProgramKind.Redance && (
                    <span className="font-normal text-neutral-500">
                      · {PROGRAM_KIND_LABEL[r.kind]}
                    </span>
                  )}
                </span>
              ),
          },
          {
            key: "round",
            header: "Round",
            cell: (r) => (r.roundType ? ROUND_TYPE_LABEL[r.roundType] : ""),
            muted: true,
            hideBelow: "sm",
          },
          {
            key: "entries",
            header: "No. of Entries",
            cell: (r) =>
              r.kind === ProgramKind.Round || r.kind === ProgramKind.Redance ? (
                <div className="flex flex-col items-center">
                  <span>{r.entryCount}</span>
                  <HeatSplit heats={r.heats} className="text-xs" />
                </div>
              ) : (
                ""
              ),
            detailCell: (r) =>
              r.kind === ProgramKind.Round || r.kind === ProgramKind.Redance ? (
                <div className="flex flex-col items-start">
                  <span>{r.entryCount}</span>
                  <HeatSplit heats={r.heats} align="left" className="text-xs" />
                </div>
              ) : (
                ""
              ),
            mono: true,
            align: "center",
            hideBelow: "md",
          },
          {
            key: "action",
            header: "Action",
            cell: (r) =>
              r.kind === ProgramKind.Round || r.kind === ProgramKind.Redance ? (
                <span>{programAction(r)}</span>
              ) : (
                ""
              ),
            muted: true,
            hideBelow: "md",
          },
          {
            key: "adj",
            header: "Adjud",
            cell: (r) =>
              r.kind === ProgramKind.Round || r.kind === ProgramKind.Redance ? (
                <span
                  title={`Adjudicators ${letterRanges(r.adjudicators)}`}
                  className={
                    r.customSet ? "font-semibold text-neutral-900" : undefined
                  }
                >
                  {setName(r.adjudicators)}
                </span>
              ) : (
                ""
              ),
            mono: true,
            muted: true,
            hideBelow: "md",
          },
          {
            key: "minutes",
            header: "Min",
            cell: (r) => (r.together ? "–" : r.minutes),
            mono: true,
            align: "right",
            hideBelow: "sm",
          },
          {
            key: "status",
            header: "Status",
            cell: (r) => <ProgramStatusBadge status={r.status} />,
            hideBelow: "md",
          },
          ...(finished ? [] : [{
            key: "actions",
            header: "",
            align: "right" as const,
            widthClass: "w-40",
            cell: (r: ProgramRow) => (
              <div className="flex justify-end gap-0.5">
                {r.kind === ProgramKind.Round && (
                  <IconButton
                    icon={UsersRound}
                    label={`Choose the adjudicators of ${programLineName(r)}`}
                    disabled={r.status !== ProgramStatus.Upcoming}
                    onClick={() => setChoosing(r)}
                  />
                )}
                <IconButton
                  icon={ArrowUpDown}
                  label={`Move ${programLineName(r)} to a position`}
                  disabled={move.isPending || !movable(r)}
                  onClick={() => setPlacing(r)}
                />
                <IconButton
                  icon={Pencil}
                  label={`Edit ${programLineName(r)}`}
                  onClick={() => setEditing(r)}
                />
                <IconButton
                  icon={Trash2}
                  tone="danger"
                  label={`Remove ${programLineName(r)}`}
                  onClick={() => setToRemove(r)}
                />
              </div>
            ),
          }]),
        ]}
      />

      {competitionId && (
        <ProgramLineDialog
          open={editing !== null}
          competitionId={competitionId}
          row={editing === "new" ? null : editing}
          rows={rows}
          onClose={() => setEditing(null)}
        />
      )}

      {competitionId && (
        <RoundSetDialog
          row={choosing}
          competitionId={competitionId}
          onClose={() => setChoosing(null)}
        />
      )}
      {competitionId && (
        <RotateSetsDialog
          key={rotating}
          open={rotating > 0}
          competitionId={competitionId}
          onClose={() => setRotating(0)}
        />
      )}

      {competitionId && (
        <Dialog
          open={qrOpen}
          onClose={() => setQrOpen(false)}
          title="Program QR code"
          description={
            program.data?.posted === false
              ? "Scanning it opens the public program. The public sees the lines only once the program is posted."
              : "Scanning it opens the public program of this competition."
          }
        >
          <div className="px-6 pb-6">
            <PublicPageQr path={`/competitions/${competitionId}/program`} name={list.find((c) => c.id === competitionId)?.name ?? ""} what="program" stacked printPath={`/print/program-qr/${competitionId}`} />
          </div>
        </Dialog>
      )}

      {competitionId && <AddEventsDialog open={adding} competitionId={competitionId} onClose={() => setAdding(false)} />}

      <MovePositionDialog
        title={placing ? programLineName(placing) : null}
        current={placing?.number ?? 1}
        first={placing && loose(placing) ? 1 : firstNumber}
        total={lastNumber}
        onMove={(to) => placing && moveTo(placing, sequenceOf(placing, to))}
        onClose={() => setPlacing(null)}
      />

      <Dialog
        open={removingAll}
        onClose={() => setRemovingAll(false)}
        title="Remove the whole program?"
        description={`${rows.some((r) => r.status !== ProgramStatus.Upcoming) ? "Some rounds have already started. " : ""}All ${rows.length} lines go, including breaks and the awarding, and the public no longer sees a program. Events, entries and results stay.`}
        actions={
          <>
            <Button variant="ghost" onClick={() => setRemovingAll(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={removeAll.isPending}
              onClick={() =>
                removeAll.mutate(undefined, {
                  onSuccess: () => {
                    setRemovingAll(false);
                    toast.success("Program removed");
                  },
                  onError: (e) => {
                    setRemovingAll(false);
                    toast.error(e.message);
                  },
                })
              }
            >
              {removeAll.isPending ? "Removing…" : "Remove program"}
            </Button>
          </>
        }
      />

      <Dialog
        open={toRemove !== null}
        onClose={() => setToRemove(null)}
        title={`Remove ${toRemove ? programLineName(toRemove) : ""}?`}
        description="It leaves the program only; the event and its entries stay. Add new events puts a round back."
        actions={
          <>
            <Button variant="ghost" onClick={() => setToRemove(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={remove.isPending}
              onClick={() =>
                toRemove &&
                remove.mutate(toRemove.slotId, {
                  onSuccess: () => setToRemove(null),
                  onError: (e) => {
                    setToRemove(null);
                    toast.error(e.message);
                  },
                })
              }
            >
              {remove.isPending ? "Removing…" : "Remove"}
            </Button>
          </>
        }
      />
    </div>
  );
}

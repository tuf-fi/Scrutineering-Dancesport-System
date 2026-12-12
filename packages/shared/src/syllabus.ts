// The syllabus box on the adjudicator's page shows the text the secretariat wrote for the event, and nothing when there is none
export function syllabusFor(event: { syllabus?: string }): string {
  return event.syllabus?.trim() ?? ''
}

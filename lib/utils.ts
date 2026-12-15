const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })

/** YYYY-MM-DD → 4 June 2023 */
export function formatDate(date: string): string {
  return DATE.format(new Date(date))
}

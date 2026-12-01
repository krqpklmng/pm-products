/** Plain-words copy for coach screens. */
const ERR: Record<string, (x: { limit?: number }) => string> = {
  coach_limit: (x) => `Your plan allows ${x.limit ?? 3} coaches. Turn one off or ask PickleManage for more.`,
  email_taken: () => "That email already has a PickleManage login. Use another email.",
  bad_email: () => "Check the email address.",
  bad_name: () => "Enter the coach's name.",
  bad_rate: () => "Enter both prices as peso amounts.",
  already_linked: () => "This coach already has a login.",
  not_allowed: () => "Only an admin, owner or superadmin can manage coaches.",
  license_inactive: () => "Coaches isn't active on your plan.",
};
export const coachErrorText = (code: string, x: { limit?: number } = {}) => ERR[code]?.(x) ?? `Couldn't save (${code}).`;
export const venueKeeps = (clientRate: number, payRate: number) => clientRate - payRate;

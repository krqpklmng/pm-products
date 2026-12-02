/** Plain-words copy for coach screens. */
const ERR: Record<string, (x: { limit?: number }) => string> = {
  coach_limit: (x) => `Your plan allows ${x.limit ?? 3} coaches. Turn one off or ask PickleManage for more.`,
  email_taken: () => "That email already has a PickleManage login. Use another email.",
  bad_email: () => "Check the email address.",
  bad_name: () => "Enter the coach's name.",
  already_linked: () => "This coach already has a login.",
  not_allowed: () => "Your role can't manage coach profiles. Ask an owner to change it in Permissions.",
  license_inactive: () => "Coaches isn't active on your plan.",
};
export const coachErrorText = (code: string, x: { limit?: number } = {}) => ERR[code]?.(x) ?? `Couldn't save (${code}).`;

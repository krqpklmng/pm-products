/* The ONLY place Firestore collection names live.
   Change PREFIX here (and in firebase/firestore.rules) to rename every collection. */
export const PREFIX = 'pklmng-';

const n = s => PREFIX + s;

export const COL = Object.freeze({
  // live event (public read, licensed write)
  buckets:        n('buckets'),
  matches:        n('matches'),
  session:        n('session'),        // doc 'state' = current session pointer + court settings
  events:         n('events'),         // live events for TV/OBS (champion, playoffs overlay, obs one-liner…)
  playoffs:       n('playoffs'),
  umpire:         n('umpire'),         // doc per court: live score from the umpire phone
  umpirePresence: n('umpire-presence'),// doc per court: umpire phone heartbeat (admin only, so TVs don't pay a read per beat)
  publicSchedules:n('public-schedules'),
  publicStatus:   n('public-status'),
  publicBoard:    n('public-board'),
  sponsorShows:   n('sponsor-shows'),  // doc 'main' + subcollection 'sponsors'
  // admin only
  participants:   n('participants'),
  checkin:        n('checkin'),        // kiosk check-ins (payment / arrival) per session
  logs:           n('logs'),
  stats:          n('stats'),
  sessions:       n('sessions'),
  snapshots:      n('snapshots'),
  umpireLogins:   n('umpire-logins'),  // doc 'courts' = { [court]: { username, pin, ver } }
  users:          n('users'),          // licenses / accounts
});

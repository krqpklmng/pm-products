/* Admin page entry: login gate first, then the app (admin/app.js). */
import { enableOffline } from '../../shared/firebase.js';
import { startGate } from '../../shared/auth-gate.js';
import '../../shared/game-timer.js';
import '../../shared/umpire-logic.js';
import { runApp } from './app.js';

enableOffline();
startGate({
  ids: { gate: 'pmGate', msg: 'pmGateMsg', spin: 'pmSpin', back: 'pmGateBack' },
  logoutBtn: 'btnLogout',
  onReady(user, profile, isSuper) {
    window.PM = { user, profile, isSuper };
    document.getElementById('pmUser').textContent = '👤 ' + ((profile && (profile.displayName || profile.username)) || user.displayName || user.email || '');
    if (isSuper) document.getElementById('btnPmSuper').style.display = '';
    runApp();
  },
});

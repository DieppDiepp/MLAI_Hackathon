// Where the backend (src/backend) runs. Opened from localhost -> the local backend (npm start, port 3000),
// so new floor files in src/backend/data show up without deploying. Anywhere else -> the VPS.
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
window.API_BASE = LOCAL ? 'http://localhost:3000' : 'https://45-128-222-24.sslip.io';
window.WS_BASE = window.API_BASE.replace(/^http/, 'ws');

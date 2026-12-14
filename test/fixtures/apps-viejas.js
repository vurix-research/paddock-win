// A realistic dock list with every kind of app (scratchpad window, two classes, a process with no window) for the tests of state, jumping and blocks.
const VIEJAS = Object.freeze([
  { id: 'chat-app', nombre: 'Chat App', tipo: 'ventana', clases: ['chat-app'], abrir: 'chat-app', activa: true, bloque: true },
  { id: 'vivaldi', nombre: 'Vivaldi', tipo: 'ventana', clases: ['vivaldi'], abrir: 'vivaldi', activa: true },
  { id: 'google-chrome', nombre: 'Google Chrome', tipo: 'ventana', clases: ['google-chrome', 'google-chrome-stable'], abrir: 'google-chrome-stable', activa: true },
  { id: 'spotify', nombre: 'Spotify', tipo: 'ventana', clases: ['spotify'], abrir: 'spotify-launcher', activa: true },
  { id: 'topbar', nombre: 'Top Bar', tipo: 'proceso', proceso: 'topbar', activa: true },
  { id: 'discord', nombre: 'Discord', tipo: 'ventana', clases: ['discord'], abrir: 'discord', activa: true },
]);
module.exports = { viejas: () => VIEJAS.map((a) => ({ ...a, ...(a.clases ? { clases: [...a.clases] } : {}) })) };

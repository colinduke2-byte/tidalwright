// Parses seafloor.js as a module (node --check treats a .js file here as a script and misses module-only errors).
import './field.mjs';
await import('../../seafloor.js'); console.log('seafloor.js parses as a module');

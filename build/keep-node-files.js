// electron-builder drops every top-level "examples" folder of a dependency.
// Keep three.js examples (three/examples/jsm), which the cloud build needs.
module.exports = (file) => /[\\/]node_modules[\\/]three[\\/]examples([\\/]|$)/.test(file);

// The page's own model code (web/src/0_model.js, 0_wall.js, 1_core.js) loaded into node, for the scripts that study it
// (friction-study.js, sweep.js). Nothing is copied: the three files are read as the page has them, with a stub for the
// little of the browser they touch while loading. Resolves to the page's functions and state.
//   require('./pagecore')().then((page) => ...)
const fs = require('fs'), path = require('path');
const NAMES = ['loadModel', 'runLead', 'runRoute', 'W', 'S', 'SHAPES', 'loadShape', 'wprof', 'makeProf', 'at', 'nearest', 'derive', 'modelRun',
  'rockContacts', 'ropeOver', 'contactRuns', 'ROCK_CONTACT', 'TOUCH_DEG', 'ROCKS', 'rockById', 'BASE', 'newSet', 'EXPONENT', 'DERIVED', 'fitDraws',
  'setDraws', 'validate', 'inRock', 'noGo'];
module.exports = function loadPage() {
  const root = path.join(__dirname, '../..'), src = (f) => fs.readFileSync(path.join(root, 'web/src', f), 'utf8');
  const wasm = fs.readFileSync(path.join(root, 'out/ropefall.wasm')).toString('base64');
  const code = [src('0_model.js').replace('/*__WASM__*/', wasm), src('0_wall.js'), src('1_core.js')].join('\n');
  const window = { matchMedia: () => ({ matches: false }) };
  // rig() draws a figure (2_scene.js); validate() only asks it where the belayer's limbs are, so all at the hip will do
  const rig = (hip) => Object.fromEntries(['head', 'hip', 'neck', 'eL', 'hL', 'eR', 'hR', 'kL', 'fL', 'kR', 'fR'].map((k) => [k, hip]));
  const page = new Function('window', 'rig', code + '\n;return {' + NAMES.join(',') + '};')(window, rig);
  return page.loadModel().then(() => page);
};

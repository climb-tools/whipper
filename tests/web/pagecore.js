// The page's own code loaded into node, for the scripts that study it (test-model.js, sweep.js, friction-study.js,
// fuzz.js). Nothing is copied: the files are read as the page has them, with a stub for the little of the browser they
// touch while loading, and out/whipper.wasm in place of the page's embedded model. Resolves to the page's names.
//   require('./pagecore')().then((page) => ...)              the model, the wall and the core (0_model, 0_wall, 1_core)
//   require('./pagecore')({ model: true })                   the model alone (0_model.js)
//   require('./pagecore')({ dir, tail, names })              another checkout; code run after the page's; more names
const fs = require('fs'), path = require('path');
const MODEL_NAMES = ['loadModel', 'runLead', 'runRoute'];
const NAMES = MODEL_NAMES.concat(['W', 'S', 'SHAPES', 'loadShape', 'wprof', 'makeProf', 'at', 'nearest', 'derive', 'modelRun',
  'rockContacts', 'ropeOver', 'contactRuns', 'ROCK_CONTACT', 'TOUCH_DEG', 'ROCKS', 'rockById', 'BASE', 'newSet', 'EXPONENT', 'DERIVED', 'fitDraws',
  'setDraws', 'validate', 'fixGeo', 'inRock', 'noGo', 'faceAt', 'maxTop', 'MIN_GAP', 'SIDE_MAX', 'BELAY_Y', 'HARNESS_M', 'HX', 'FIELDS', 'segX', 'belayAt']);
module.exports = function loadPage(o = {}) {
  const dir = o.dir || path.join(__dirname, '../..'), src = (f) => fs.readFileSync(path.join(dir, 'web/src', f), 'utf8');
  const wasm = fs.readFileSync(path.join(dir, 'out/whipper.wasm')).toString('base64');
  const files = o.model ? ['0_model.js'] : ['0_model.js', '0_wall.js', '1_core.js'];
  const code = files.map(src).join('\n').replace('/*__WASM__*/', wasm);
  const names = (o.model ? MODEL_NAMES : NAMES).concat(o.names || []);
  const ret = '{' + names.map((n) => `${n}: typeof ${n} === 'undefined' ? undefined : ${n}`).join(',') + '}'; // a name an older page lacks is undefined
  const window = { matchMedia: () => ({ matches: false }) };
  const page = new Function('window', code + '\n;' + (o.tail || '') + '\nreturn ' + ret + ';')(window);
  return page.loadModel().then(() => page);
};

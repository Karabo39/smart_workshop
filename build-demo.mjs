import { readFile, writeFile } from 'node:fs/promises';

const load = name => readFile(new URL('./public/' + name,import.meta.url),'utf8');
const [shell,css,operations,ui,workshop] = await Promise.all([
  load('index.html'),load('workshop.css'),load('operations.js'),load('operations-ui.js'),load('workshop.js'),
]);
const moduleNames = {'operations.js':'operationsModule','operations-ui.js':'operationsUiModule'};
const bindImports = code => code.replace(/import (\{[^}]+\}) from '\.\/([^']+)';/g,(_,names,file) => {
  if (!moduleNames[file]) throw new Error('Unexpected browser module: ' + file);
  return 'const ' + names + ' = ' + moduleNames[file] + ';';
});
function bundleModule(file,code) {
  const names = Array.from(code.matchAll(/^export (?:const|function) (\w+)/gm),match => match[1]);
  return 'const ' + moduleNames[file] + ' = (() => {\n' + bindImports(code).replace(/^export /gm,'') +
    '\nreturn {' + names.join(',') + '};\n})();\n';
}
const script = (bundleModule('operations.js',operations) + bundleModule('operations-ui.js',ui) +
  '(() => {\n' + bindImports(workshop) + '\n})();').replace(/<\/script/gi,'<\\/script');
const demo = shell.replace('<link rel="stylesheet" href="/workshop.css">',() => '<style>\n' + css + '\n</style>')
  .replace('<script type="module" src="/workshop.js"></script>','')
  .replace('</body>',() => '<script>\n"use strict";\n' + script + '\n</script>\n</body>');
await writeFile(new URL('./Smart Workshop Demo.html',import.meta.url),demo);

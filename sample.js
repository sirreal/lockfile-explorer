'use strict';

// The example omits declarations to keep the graph small.
function exampleLock() {
  const packages = { '': {
    name: 'demo-app',
    dependencies: { express: '^4.21.2', morgan: '^1.10.0', chalk: '^4.1.2', dotenv: '^16.4.7' },
    devDependencies: { glob: '^7.2.3', mocha: '^10.8.2', 'kleur': '^4.1.5' },
  } };
  const entries = [
    ['express', '4.21.2', 'accepts debug cookie on-finished body-parser send'],
    ['accepts', '1.3.8', 'mime-types negotiator'], ['negotiator', '0.6.3'],
    ['mime-types', '2.1.35', 'mime-db'], ['mime-db', '1.52.0'],
    ['debug', '2.6.9', 'ms'], ['ms', '2.0.0'], ['cookie', '0.7.1'],
    ['on-finished', '2.4.1', 'ee-first'], ['ee-first', '1.1.1'],
    ['body-parser', '1.20.3', 'bytes debug on-finished raw-body type-is'],
    ['bytes', '3.1.2'], ['raw-body', '2.5.2', 'bytes unpipe'], ['unpipe', '1.0.0'],
    ['type-is', '1.6.18', 'mime-types media-typer'], ['media-typer', '0.3.0'],
    ['send', '0.19.0', 'debug depd encodeurl etag fresh mime statuses'],
    ['depd', '2.0.0'], ['encodeurl', '2.0.0'], ['etag', '1.8.1'], ['fresh', '0.5.2'],
    ['mime', '1.6.0'], ['statuses', '2.0.1'],
    ['morgan', '1.10.0', 'debug on-finished basic-auth depd'],
    ['basic-auth', '2.0.1', 'safe-buffer'], ['safe-buffer', '5.2.1'],
    ['chalk', '4.1.2', 'ansi-styles supports-color'], ['ansi-styles', '4.3.0', 'color-convert'],
    ['color-convert', '2.0.1', 'color-name'], ['color-name', '1.1.4'],
    ['supports-color', '7.2.0', 'has-flag'], ['has-flag', '4.0.0'], ['dotenv', '16.4.7'],
    ['glob', '7.2.3', 'inflight inherits minimatch once'], ['inflight', '1.0.6', 'once wrappy'],
    ['inherits', '2.0.4'], ['minimatch', '3.1.2', 'brace-expansion'], ['once', '1.4.0', 'wrappy'],
    ['wrappy', '1.0.2'], ['brace-expansion', '1.1.11', 'balanced-match concat-map'],
    ['balanced-match', '1.0.2'], ['concat-map', '0.0.1'],
    ['mocha', '10.8.2', 'chalk debug glob ms strip-ansi'], ['strip-ansi', '6.0.1', 'ansi-regex'],
    ['ansi-regex', '5.0.1'], ['mocha/node_modules/debug', '4.3.7', 'ms'],
    ['mocha/node_modules/ms', '2.1.3'], ['kleur', '4.1.5'],
  ];
  for (const [name, version, deps] of entries) {
    packages['node_modules/' + name] = {
      version, dependencies: Object.fromEntries(deps ? deps.split(' ').map(key => [key, '*']) : []),
    };
  }
  return { name: 'demo-app', lockfileVersion: 3, packages };
}

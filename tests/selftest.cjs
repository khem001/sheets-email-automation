const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../src/Code.gs'), 'utf8');
console.log(vm.runInNewContext(source + '\nrunSelfTests();', {}, {timeout: 5000}));

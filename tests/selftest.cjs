const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../src/Code.gs'), 'utf8');
console.log(vm.runInNewContext(source + '\nadmin_=()=>"mock"; runSelfTests();', {}, {timeout: 5000}));

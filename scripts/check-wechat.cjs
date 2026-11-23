const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../apps/wechat');
let files = 0;
function walk(directory) {
  for (const file of fs.readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, file.name);
    if (file.isDirectory()) walk(target);
    else if (target.endsWith('.json')) { JSON.parse(fs.readFileSync(target, 'utf8')); files++; }
    else if (target.endsWith('.js')) { new vm.Script(fs.readFileSync(target, 'utf8'), { filename: target }); files++; }
  }
}
walk(root);
console.log(`WeChat: ${files} JS/JSON files validated.`);

const fs = require('fs');
let appTsx = fs.readFileSync('App.tsx', 'utf8');
appTsx = appTsx.replace(/<a href="data:application\/zip;base64,[^"]+"[^>]*>[\s\S]*?<\/a>/, '');
fs.writeFileSync('App.tsx', appTsx);
console.log('Cleaned App.tsx');

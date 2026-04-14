const fs = require('fs');
const zipData = fs.readFileSync('public/taximetro.zip');
const base64 = zipData.toString('base64');
let appTsx = fs.readFileSync('App.tsx', 'utf8');
appTsx = appTsx.replace('href="/taximetro.zip"', 'href="data:application/zip;base64,' + base64 + '"');
fs.writeFileSync('App.tsx', appTsx);
console.log('Successfully injected base64 zip into App.tsx');

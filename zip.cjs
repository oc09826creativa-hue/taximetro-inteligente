const fs = require('fs');
const path = require('path');
const archiver = require('archiver');

const output = fs.createWriteStream(path.join(__dirname, 'public', 'taximetro.zip'));
const archive = archiver('zip', {
  zlib: { level: 9 } // Sets the compression level.
});

output.on('close', function() {
  console.log(archive.pointer() + ' total bytes');
  console.log('archiver has been finalized and the output file descriptor has closed.');
});

archive.on('error', function(err) {
  throw err;
});

archive.pipe(output);

// Add files
archive.file('App.tsx', { name: 'App.tsx' });
archive.file('index.html', { name: 'index.html' });
archive.file('index.tsx', { name: 'index.tsx' });
archive.file('package.json', { name: 'package.json' });
archive.file('tsconfig.json', { name: 'tsconfig.json' });
archive.file('vite.config.ts', { name: 'vite.config.ts' });
archive.file('constants.ts', { name: 'constants.ts' });
archive.file('types.ts', { name: 'types.ts' });

// Add directories
archive.directory('components/', 'components');
archive.directory('services/', 'services');
archive.directory('utils/', 'utils');

archive.finalize();

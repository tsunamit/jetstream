require('esbuild').buildSync({
  entryPoints:['rich-entry.js'], bundle:true, outfile:'rich.bundle.js', format:'iife',
  platform:'browser', target:'chrome144', minify:true, legalComments:'external'
});

require('esbuild').buildSync({entryPoints:['composer-entry.js'],bundle:true,outfile:'composer.bundle.js',format:'iife',platform:'browser',target:'chrome144',minify:true,legalComments:'external'});

require('./changelog.cjs').write().catch(error => { console.error(error.message); process.exitCode = 1; });

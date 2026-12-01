const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

function resolvePkg(pkg) {
  const candidates = [
    path.resolve(__dirname, 'node_modules', pkg),
    path.resolve(__dirname, '../../node_modules', pkg),
    path.resolve(__dirname, '../web/node_modules', pkg),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
  }
  return candidates[2];
}

async function build() {
  const outDir = path.resolve(__dirname, 'dist');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  // Compile Tailwind CSS v4 to dist/bundle.css using PostCSS directly
  console.log('Compiling Tailwind CSS v4 for Kiosk UI...');
  try {
    const searchPaths = [
      __dirname,
      path.resolve(__dirname, '../..'),
      path.resolve(__dirname, '../web'),
    ];
    const postcss = require(require.resolve('postcss', { paths: searchPaths }));
    const tailwindPostcss = require(require.resolve('@tailwindcss/postcss', { paths: searchPaths }));
    const inputCssPath = path.resolve(__dirname, 'src/index.css');
    const css = fs.readFileSync(inputCssPath, 'utf8');
    const result = await postcss([tailwindPostcss({ base: __dirname })]).process(css, {
      from: inputCssPath,
      to: path.resolve(outDir, 'bundle.css'),
    });
    fs.writeFileSync(path.resolve(outDir, 'bundle.css'), result.css, 'utf8');
    console.log('Compiled dist/bundle.css successfully.');
  } catch (cssErr) {
    console.warn('Tailwind PostCSS build warning:', cssErr);
  }

  // Bundle TypeScript/React UI
  esbuild.buildSync({
    entryPoints: [path.resolve(__dirname, 'src/main.tsx')],
    bundle: true,
    outfile: path.resolve(outDir, 'bundle.js'),
    minify: true,
    loader: { '.tsx': 'tsx', '.ts': 'ts', '.css': 'empty' },
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@heroui/react': path.resolve(__dirname, 'src/heroui-adapter.tsx'),
      '@printmart/shared': path.resolve(__dirname, '../../packages/shared/dist/index.js'),
      'react': resolvePkg('react'),
      'react-dom': resolvePkg('react-dom'),
      'lucide-react': resolvePkg('lucide-react'),
      'qrcode': resolvePkg('qrcode'),
    },
    define: {
      'process.env.NODE_ENV': '"production"',
    },
  });

  let html = fs.readFileSync(path.resolve(__dirname, 'src/index.html'), 'utf8');
  html = html.replace('/src/main.tsx', './bundle.js');
  if (fs.existsSync(path.resolve(outDir, 'bundle.css'))) {
    html = html.replace('</head>', '  <link rel="stylesheet" href="./bundle.css" />\n  </head>');
  }
  fs.writeFileSync(path.resolve(outDir, 'index.html'), html);

  // Copy public assets into dist/
  const publicDir = path.resolve(__dirname, 'public');
  if (fs.existsSync(publicDir)) {
    fs.cpSync(publicDir, outDir, { recursive: true });
  }

  // Copy spooler.ps1 into dist-electron/hardware/
  const srcSpooler = path.resolve(__dirname, 'electron/hardware/spooler.ps1');
  const destHardwareDir = path.resolve(__dirname, 'dist-electron/hardware');
  if (fs.existsSync(srcSpooler)) {
    if (!fs.existsSync(destHardwareDir)) fs.mkdirSync(destHardwareDir, { recursive: true });
    fs.copyFileSync(srcSpooler, path.join(destHardwareDir, 'spooler.ps1'));
  }

  console.log('Kiosk UI & spooler assets built successfully');
}

build().catch((err) => {
  console.error('Build failed:', err);
  process.exit(1);
});

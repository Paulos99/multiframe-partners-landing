#!/bin/sh
# Собирает js/hero.bundle.js: three (только нужное) + GLTFLoader + DRACOLoader + js/hero3d.js. Запуск из корня репозитория.
npx -y esbuild js/hero-entry.js --bundle --minify --format=esm --target=es2020 \
  --alias:three=./assets/vendor/three/three.module.js --legal-comments=none --outfile=js/hero.bundle.js
ls -la js/hero.bundle.js

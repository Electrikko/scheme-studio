#!/usr/bin/env bash
# Crea el repositorio en GitHub (privado), sube el código y lanza la compilación de los instaladores.
# Antes: gh auth login   (lo hace la persona dueña de la cuenta, con su contraseña)
set -euo pipefail
cd "$(dirname "$0")/.."
NOMBRE="${1:-scheme-studio}"
VERSION="v$(node -p 'require("./package.json").version')"
gh auth status >/dev/null || { echo "Primero: gh auth login"; exit 1; }
if ! git remote get-url origin >/dev/null 2>&1; then
  gh repo create "$NOMBRE" --private --source . --remote origin --description "Pídele un esquema eléctrico a tu IA y sale dibujado con la simbología IEC: funcional, multifilar, unifilar, cuadro y planta. Gratis y en tu ordenador."
fi
git push -u origin main
git tag -f "$VERSION"
git push -f origin "$VERSION"
echo "Subido. Los instaladores se compilan en: $(gh repo view --json url -q .url)/actions"
echo "Para hacerlo público cuando des el visto bueno: gh repo edit --visibility public"

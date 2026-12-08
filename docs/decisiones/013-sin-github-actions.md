# 013 · Sin GitHub Actions

- **Fecha:** 08/12/2026.
- **Qué:** no se usan las pruebas automáticas de GitHub (Actions), para no cargar tarjeta ni arriesgar cobros. Se borró
  `.github/workflows/ci.yml` (queda en la historia de git).
- **Cómo se reemplaza:** quien une un cambio corre `npm run verificar` (pruebas, guías y build), `npm run e2e` y, si tocó
  SQL, las pruebas de base. Además Cloudflare corre pruebas y guías antes de cada publicación de `main`: si fallan, no
  publica y queda la versión anterior.
- **Qué se pierde:** nadie corre las pruebas de base ni las de pantallas automáticamente.
- **Cómo se revierte:** recuperar `ci.yml` de la historia de git y, si hace falta, cargar una tarjeta con un presupuesto
  de $0 para Actions (Settings → Billing → Budgets and alerts) para que nunca cobre.
